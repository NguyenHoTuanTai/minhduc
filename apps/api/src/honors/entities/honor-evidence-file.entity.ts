// Tep anh minh chung gan voi tung tieu chi (anh luu tren o dia qua logical_path, <= 500KB) - CN 2.2
import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { HonorApplicationCriterion } from './honor-application-criterion.entity';

export type EvidenceUploaderType = 'STUDENT' | 'ADMIN';

@Index('IDX_honor_evidence_criterion', ['applicationCriterionId'])
@Entity('honor_evidence_files')
export class HonorEvidenceFile {
  @PrimaryColumn({ type: 'char', length: 36 })
  id: string;

  @Column({ name: 'application_criterion_id', type: 'char', length: 36 })
  applicationCriterionId: string;

  @ManyToOne(() => HonorApplicationCriterion, (c) => c.evidenceFiles, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'application_criterion_id' })
  applicationCriterion?: HonorApplicationCriterion;

  @Column({ name: 'original_name', type: 'varchar', length: 255 })
  originalName: string;

  @Column({ name: 'mime_type', type: 'varchar', length: 50 })
  mimeType: string;

  @Column({ name: 'size_bytes', type: 'int' })
  sizeBytes: number;

  @Column({ name: 'logical_path', type: 'varchar', length: 500 })
  logicalPath: string;

  @Column({ type: 'char', length: 64 })
  sha256: string;

  @Column({ name: 'uploaded_by_type', type: 'varchar', length: 10 })
  uploadedByType: EvidenceUploaderType;

  @Column({ name: 'uploaded_by_id', type: 'varchar', length: 36, nullable: true })
  uploadedById: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 6 })
  createdAt: Date;
}
