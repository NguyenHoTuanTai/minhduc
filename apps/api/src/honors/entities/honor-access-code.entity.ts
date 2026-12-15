// Ma truy cap 8 ky tu dung chung theo MSSV (chi luu HMAC-SHA256) - CN 2.2
import { Column, CreateDateColumn, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

@Entity('honor_access_codes')
export class HonorAccessCode {
  @PrimaryColumn({ type: 'varchar', length: 20 })
  mssv: string;

  @Column({ name: 'code_hmac', type: 'char', length: 64 })
  codeHmac: string;

  @Column({ name: 'fail_count', type: 'int', default: 0 })
  failCount: number;

  @Column({ name: 'locked_until', type: 'datetime', precision: 3, nullable: true })
  lockedUntil: Date | null;

  @Column({ name: 'issued_at', type: 'datetime', precision: 3 })
  issuedAt: Date;

  @Column({ name: 'reissued_at', type: 'datetime', precision: 3, nullable: true })
  reissuedAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 6 })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 6 })
  updatedAt: Date;
}
