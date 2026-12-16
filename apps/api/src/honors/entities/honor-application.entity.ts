// Ho so xet tuyen duong cua sinh vien theo mot danh hieu - CN 2.2 / 2.3
import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, OneToMany, PrimaryColumn, UpdateDateColumn } from 'typeorm';
import { Unit } from '../../units/entities/unit.entity';
import { Honor } from './honor.entity';
import { HonorApplicationCriterion } from './honor-application-criterion.entity';

export type HonorApplicationStatus = 'SUBMITTED' | 'UNDER_REVIEW' | 'NEED_SUPPLEMENT' | 'APPROVED' | 'REJECTED';

@Index('UQ_honor_applications_honor_mssv', ['honorId', 'mssv'], { unique: true })
@Index('IDX_honor_applications_mssv', ['mssv'])
@Index('IDX_honor_applications_faculty_status', ['facultyUnitId', 'status'])
@Entity('honor_applications')
export class HonorApplication {
  @PrimaryColumn({ type: 'char', length: 36 })
  id: string;

  @Column({ name: 'honor_id', type: 'char', length: 36 })
  honorId: string;

  @ManyToOne(() => Honor, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'honor_id' })
  honor?: Honor;

  @Column({ type: 'varchar', length: 20 })
  mssv: string;

  @Column({ name: 'full_name', type: 'varchar', length: 100 })
  fullName: string;

  @Column({ name: 'faculty_unit_id', type: 'varchar', length: 36 })
  facultyUnitId: string;

  @ManyToOne(() => Unit, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'faculty_unit_id' })
  faculty?: Unit;

  @Column({ type: 'varchar', length: 25, default: 'SUBMITTED' })
  status: HonorApplicationStatus;

  @Column({ name: 'submitted_at', type: 'datetime', precision: 3 })
  submittedAt: Date;

  @Column({ name: 'decided_at', type: 'datetime', precision: 3, nullable: true })
  decidedAt: Date | null;

  @Column({ name: 'decided_by', type: 'varchar', length: 36, nullable: true })
  decidedBy: string | null;

  @Column({ name: 'decision_note', type: 'varchar', length: 1000, nullable: true })
  decisionNote: string | null;

  @Column({ name: 'citation_text', type: 'varchar', length: 2000, nullable: true })
  citationText: string | null;

  @Column({ name: 'faculty_reviewed_at', type: 'datetime', precision: 3, nullable: true })
  facultyReviewedAt: Date | null;

  @Column({ name: 'faculty_reviewed_by', type: 'varchar', length: 36, nullable: true })
  facultyReviewedBy: string | null;

  @Column({ name: 'faculty_note', type: 'varchar', length: 1000, nullable: true })
  facultyNote: string | null;

  @Column({ name: 'created_by', type: 'varchar', length: 36, nullable: true })
  createdBy: string | null;

  @OneToMany(() => HonorApplicationCriterion, (c) => c.application)
  criteriaEntries?: HonorApplicationCriterion[];

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 6 })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 6 })
  updatedAt: Date;
}
