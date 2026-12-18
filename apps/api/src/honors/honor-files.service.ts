// Kiem tra anh minh chung (<= 500KB, magic bytes JPEG/PNG/WebP) va luu nhi phan vao bang honor_files (tuong thich read_only Docker)
import { Injectable } from '@nestjs/common';
import { createHash, randomUUID } from 'crypto';
import { EntityManager } from 'typeorm';
import { Err } from '../common/errors';
import { HonorFile } from './entities';
import { MAX_EVIDENCE_BYTES } from './honors.constants';

export interface DetectedImage {
  mime: 'image/jpeg' | 'image/png' | 'image/webp';
  ext: 'jpg' | 'png' | 'webp';
}

export interface StoredHonorFileMeta {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  logicalPath: string;
  sha256: string;
}

@Injectable()
export class HonorFilesService {
  private sanitizeSeg(s: string): string {
    const clean = s.trim().replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '');
    return clean || 'item';
  }

  // [BM] Kiem tra dung luong va magic bytes thuc te (khong tin Content-Type tu client)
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

  buildLogicalPath(params: {
    mssv: string;
    academicYear: string;
    titleCode: string;
    criterionKey: string;
    fileId: string;
    ext: string;
  }): string {
    return [
      this.sanitizeSeg(params.mssv.toUpperCase()),
      this.sanitizeSeg(params.academicYear),
      this.sanitizeSeg(params.titleCode),
      this.sanitizeSeg(params.criterionKey),
      `${params.fileId}.${params.ext}`,
    ]
      .join('/')
      .slice(0, 300);
  }

  async saveToDb(
    m: EntityManager,
    params: {
      mssv: string;
      academicYear: string;
      titleCode: string;
      criterionKey: string;
      originalName: string;
      buffer: Buffer;
      uploadedBy: string | null;
    },
  ): Promise<StoredHonorFileMeta> {
    const detected = this.validateImage(params.buffer);
    const id = randomUUID();
    const logicalPath = this.buildLogicalPath({
      mssv: params.mssv,
      academicYear: params.academicYear,
      titleCode: params.titleCode,
      criterionKey: params.criterionKey,
      fileId: id,
      ext: detected.ext,
    });
    const sha256 = createHash('sha256').update(params.buffer).digest('hex');

    await m.insert(HonorFile, {
      id,
      logicalPath,
      mimeType: detected.mime,
      sizeBytes: params.buffer.length,
      sha256,
      data: params.buffer,
      uploadedBy: params.uploadedBy,
    });

    return {
      id,
      originalName: (params.originalName || `evidence.${detected.ext}`).slice(0, 255),
      mimeType: detected.mime,
      sizeBytes: params.buffer.length,
      logicalPath,
      sha256,
    };
  }
}
