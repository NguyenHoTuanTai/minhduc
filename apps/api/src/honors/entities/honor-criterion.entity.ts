// Tieu chi xet tuyen duong cua mot danh hieu - CN 2.1 / 2.2
import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn, UpdateDateColumn } from 'typeorm';
import { Honor } from './honor.entity';

export type CriterionType = 'ACHIEVEMENT' | 'DOCUMENT' | 'PARTICIPATION' | 'OTHER';

@Index('UQ_honor_criteria_code', ['honorId', 'code'], { unique: true })
@Entity('honor_criteria')
export class HonorCriterion {
  @PrimaryColumn({ type: 'char', length: 36 })
  id: string;

  @Column({ name: 'honor_id', type: 'char', length: 36 })
  honorId: string;

  @ManyToOne(() => Honor, (h) => h.criteria, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'honor_id' })
  honor?: Honor;

  @Column({ type: 'varchar', length: 40 })
  code: string;

  @Column({ type: 'varchar', length: 200 })
  title: string;

  @Column({ type: 'varchar', length: 2000, nullable: true })
  description: string | null;

  @Column({ type: 'varchar', length: 30, default: 'ACHIEVEMENT' })
  type: CriterionType;

  @Column({ name: 'is_required', type: 'boolean', default: true })
  isRequired: boolean;

  @Column({ name: 'requires_evidence', type: 'boolean', default: true })
  requiresEvidence: boolean;

  @Column({ name: 'max_files', type: 'tinyint', default: 5 })
  maxFiles: number;

  @Column({ name: 'sort_order', type: 'int', default: 0 })
  sortOrder: number;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 6 })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 6 })
  updatedAt: Date;
}
