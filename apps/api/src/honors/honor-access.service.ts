// Quan ly AccessCode dung chung theo MSSV: sinh 8 ky tu, chi luu HMAC-SHA256, timingSafeEqual, khoa khi do sai
import { Inject, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { createHmac, randomInt, timingSafeEqual } from 'crypto';
import { DataSource, EntityManager } from 'typeorm';
import { appError } from '../common/errors';
import { APP_ENV } from '../config/app-config.module';
import { AppEnv } from '../config/env';
import { HonorAccessCode } from './entities/honor-access-code.entity';
import {
  ACCESS_CODE_ALPHABET, ACCESS_CODE_LEN, ACCESS_CODE_LOCK_MS, ACCESS_CODE_MAX_FAILS, ACCESS_CODE_RE,
} from './honors.constants';

export interface IssueAccessCodeResult {
  code: string | null;
  isNew: boolean;
}

@Injectable()
export class HonorAccessService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {}

  generatePlainCode(): string {
    let out = '';
    for (let i = 0; i < ACCESS_CODE_LEN; i++) {
      out += ACCESS_CODE_ALPHABET[randomInt(0, ACCESS_CODE_ALPHABET.length)];
    }
    return out;
  }

  normalizeCode(raw: string): string {
    return raw.trim().toUpperCase();
  }

  hmacCode(mssv: string, code: string): string {
    return createHmac('sha256', this.env.deviceSecret)
      .update(`honor-access:${mssv.trim().toUpperCase()}:${this.normalizeCode(code)}`)
      .digest('hex');
  }

  async hasCode(mssv: string): Promise<boolean> {
    return this.ds.getRepository(HonorAccessCode).exists({ where: { mssv } });
  }

  // Tao ma neu SV chua co; neu da co thi giu nguyen ma cu (khong ghi de hay tra lai ma goc)
  async ensureIssued(m: EntityManager, mssv: string, now: Date): Promise<IssueAccessCodeResult> {
    const existing = await m.findOne(HonorAccessCode, { where: { mssv }, lock: { mode: 'pessimistic_write' } });
    if (existing) return { code: null, isNew: false };
    const code = this.generatePlainCode();
    await m.insert(HonorAccessCode, {
      mssv,
      codeHmac: this.hmacCode(mssv, code),
      failCount: 0,
      lockedUntil: null,
      issuedAt: now,
      reissuedAt: null,
    });
    return { code, isNew: true };
  }

  // Cap lai ma moi (sau khi xac minh), lam mat hieu luc ma cu tren toan bo ho so cua MSSV
  async reissue(m: EntityManager, mssv: string, now: Date): Promise<string> {
    const code = this.generatePlainCode();
    const codeHmac = this.hmacCode(mssv, code);
    const existing = await m.findOne(HonorAccessCode, { where: { mssv } });
    if (existing) {
      await m.update(HonorAccessCode, { mssv }, {
        codeHmac,
        failCount: 0,
        lockedUntil: null,
        reissuedAt: now,
      });
    } else {
      await m.insert(HonorAccessCode, {
        mssv,
        codeHmac,
        failCount: 0,
        lockedUntil: null,
        issuedAt: now,
        reissuedAt: now,
      });
    }
    return code;
  }

  // [BM] So sanh hang thoi gian + lay phieu trong DB chong brute-force song song
  async verifyOrThrow(mssv: string, rawCode: string, now = new Date()): Promise<void> {
    const code = this.normalizeCode(rawCode);
    const invalid = () => appError(403, 'INVALID_ACCESS_CODE', 'MSSV hoặc mã truy cập không đúng.');
    if (!ACCESS_CODE_RE.test(code)) throw invalid();

    const row = await this.ds.getRepository(HonorAccessCode).findOne({ where: { mssv } });
    if (!row) throw invalid();

    const take = await this.ds.query(
      `UPDATE honor_access_codes
          SET fail_count = IF(locked_until IS NOT NULL, 1, fail_count + 1),
              locked_until = IF(fail_count >= ?, ?, NULL)
        WHERE mssv = ? AND (locked_until IS NULL OR locked_until <= ?)`,
      [ACCESS_CODE_MAX_FAILS - 1, new Date(now.getTime() + ACCESS_CODE_LOCK_MS), mssv, now],
    );
    if (take.affectedRows === 0) {
      throw appError(429, 'ACCESS_CODE_LOCKED', 'Bạn đã nhập sai mã truy cập quá nhiều lần, vui lòng thử lại sau 15 phút.');
    }

    const given = Buffer.from(this.hmacCode(mssv, code), 'hex');
    const stored = Buffer.from(row.codeHmac, 'hex');
    const ok = given.length === stored.length && timingSafeEqual(given, stored);
    if (!ok) throw invalid();

    await this.ds.query('UPDATE honor_access_codes SET fail_count = 0, locked_until = NULL WHERE mssv = ?', [mssv]);
  }
}
