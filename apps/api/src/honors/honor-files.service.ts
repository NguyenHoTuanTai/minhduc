// Luu tru va kiem tra anh minh chung (<= 500KB, kiem magic bytes, logical_path theo MSSV/nam-hoc/danh-hieu/tieu-chi)
import { Inject, Injectable } from '@nestjs/common';
import { createHash, randomUUID } from 'crypto';
import { promises as fs } from 'fs';
import { dirname, resolve, sep } from 'path';
import { Err } from '../common/errors';
import { APP_ENV } from '../config/app-config.module';
import { AppEnv } from '../config/env';
import { MAX_EVIDENCE_BYTES } from './honors.constants';

export interface DetectedImage {
  mime: 'image/jpeg' | 'image/png' | 'image/webp';
  ext: 'jpg' | 'png' | 'webp';
}

export interface StoredEvidenceFile {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  logicalPath: string;
  sha256: string;
}

@Injectable()
export class HonorFilesService {
  constructor(@Inject(APP_ENV) private readonly env: AppEnv) {}

  private sanitizeSeg(s: string): string {
    const clean = s.trim().replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '');
    return clean || 'item';
  }

  private resolveSafe(logicalPath: string): string {
    const base = resolve(this.env.honorUploadDir);
    const full = resolve(base, logicalPath);
    if (full !== base && !full.startsWith(base + sep)) {
      throw Err.bad('INVALID_FILE_PATH', 'Đường dẫn tệp không hợp lệ.');
    }
    return full;
  }

  // [BM] Kiem tra dung luong va magic bytes thuc te (khong tin Content-Type cua client)
  validateImage(buffer: Buffer): DetectedImage {
    if (!buffer || buffer.length === 0) {
      throw Err.bad('EMPTY_FILE', 'Tệp ảnh minh chứng rỗng.');
    }
    if (buffer.length > MAX_EVIDENCE_BYTES) {
      throw Err.bad('FILE_TOO_LARGE', 'Ảnh minh chứng vượt quá giới hạn 500KB. Vui lòng nén hoặc chọn ảnh khác.');
    }
    if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
      return { mime: 'image/jpeg', ext: 'jpg' };
    }
    if (
      buffer.length >= 8 &&
      buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47 &&
      buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a
    ) {
      return { mime: 'image/png', ext: 'png' };
    }
    if (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
      return { mime: 'image/webp', ext: 'webp' };
    }
    throw Err.bad('INVALID_IMAGE_FORMAT', 'Chỉ chấp nhận ảnh định dạng JPEG, PNG hoặc WebP hợp lệ.');
  }

  async saveImage(params: {
    mssv: string;
    academicYear: string;
    honorCode: string;
    criterionCode: string;
    originalName: string;
    buffer: Buffer;
  }): Promise<StoredEvidenceFile> {
    const detected = this.validateImage(params.buffer);
    const id = randomUUID();
    const logicalPath = [
      this.sanitizeSeg(params.mssv.toUpperCase()),
      this.sanitizeSeg(params.academicYear),
      this.sanitizeSeg(params.honorCode),
      this.sanitizeSeg(params.criterionCode),
      `${id}.${detected.ext}`,
    ].join('/');
    const diskPath = this.resolveSafe(logicalPath);
    await fs.mkdir(dirname(diskPath), { recursive: true });
    await fs.writeFile(diskPath, params.buffer);
    const sha256 = createHash('sha256').update(params.buffer).digest('hex');
    return {
      id,
      originalName: (params.originalName || `evidence.${detected.ext}`).slice(0, 255),
      mimeType: detected.mime,
      sizeBytes: params.buffer.length,
      logicalPath,
      sha256,
    };
  }

  async readImage(logicalPath: string): Promise<Buffer> {
    const diskPath = this.resolveSafe(logicalPath);
    try {
      return await fs.readFile(diskPath);
    } catch {
      throw Err.notFound('tệp minh chứng');
    }
  }

  async deleteImage(logicalPath: string): Promise<void> {
    const diskPath = this.resolveSafe(logicalPath);
    await fs.unlink(diskPath).catch(() => undefined);
  }
}
