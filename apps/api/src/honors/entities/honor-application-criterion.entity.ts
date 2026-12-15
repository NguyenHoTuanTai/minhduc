// Noi dung khai bao va ket qua xet duyet tung tieu chi trong ho so - CN 2.2 / 2.3
import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, OneToMany, PrimaryColumn, UpdateDateColumn } from 'typeorm';
import { HonorApplication } from './honor-application.entity';
import { HonorCriterion } from './honor-criterion.entity';
import { HonorEvidenceFile } from './honor-evidence-file.entity';

export type CriterionReviewStatus = 'PENDING' | 'PASSED' | 'FAILED' | 'SUPPLEMENT_REQUIRED';

@Index('UQ_honor_app_criteria', ['applicationId', 'criterionId'], { unique: true })
@Entity('honor_application_criteria')
export class HonorApplicationCriterion {
  @PrimaryColumn({ type: 'char', length: 36 })
  id: string;

  @Column({ name: 'application_id', type: 'char', length: 36 })
  applicationId: string;

  @ManyToOne(() => HonorApplication, (a) => a.criteriaEntries, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'application_id' })
  application?: HonorApplication;

  @Column({ name: 'criterion_id', type: 'char', length: 36 })
  criterionId: string;

  @ManyToOne(() => HonorCriterion, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'criterion_id' })
  criterion?: HonorCriterion;

  @Column({ type: 'varchar', length: 2000 })
  description: string;

  @Column({ name: 'achieved_on', type: 'date' })
  achievedOn: string;

  @Column({ name: 'confirming_unit', type: 'varchar', length: 200 })
  confirmingUnit: string;

  @Column({ type: 'varchar', length: 1000, nullable: true })
  note: string | null;

  @Column({ name: 'review_status', type: 'varchar', length: 25, default: 'PENDING' })
  reviewStatus: CriterionReviewStatus;

  @Column({ name: 'review_comment', type: 'varchar', length: 1000, nullable: true })
  reviewComment: string | null;

  @Column({ name: 'reviewed_by', type: 'varchar', length: 36, nullable: true })
  reviewedBy: string | null;

  @Column({ name: 'reviewed_at', type: 'datetime', precision: 3, nullable: true })
  reviewedAt: Date | null;

  @OneToMany(() => HonorEvidenceFile, (f) => f.applicationCriterion)
  evidenceFiles?: HonorEvidenceFile[];

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 6 })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 6 })
  updatedAt: Date;
}
