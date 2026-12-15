// Danh hieu tuyen duong theo nam hoc - CN 2.1 / 2.2
import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, OneToMany, PrimaryColumn, UpdateDateColumn } from 'typeorm';
import { AcademicYear } from '../../activities/entities/academic-year.entity';
import { HonorCriterion } from './honor-criterion.entity';

@Index('UQ_honors_year_code', ['academicYearId', 'code'], { unique: true })
@Entity('honors')
export class Honor {
  @PrimaryColumn({ type: 'char', length: 36 })
  id: string;

  @Column({ name: 'academic_year_id', type: 'char', length: 36 })
  academicYearId: string;

  @ManyToOne(() => AcademicYear, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'academic_year_id' })
  academicYear?: AcademicYear;

  @Column({ type: 'varchar', length: 40 })
  code: string;

  @Column({ type: 'varchar', length: 200 })
  title: string;

  @Column({ type: 'varchar', length: 2000, nullable: true })
  description: string | null;

  @Column({ name: 'open_at', type: 'datetime', precision: 3 })
  openAt: Date;

  @Column({ name: 'close_at', type: 'datetime', precision: 3 })
  closeAt: Date;

  @Column({ name: 'is_locked', type: 'boolean', default: false })
  isLocked: boolean;

  @Column({ name: 'locked_at', type: 'datetime', precision: 3, nullable: true })
  lockedAt: Date | null;

  @Column({ name: 'created_by', type: 'varchar', length: 36 })
  createdBy: string;

  @OneToMany(() => HonorCriterion, (c) => c.honor)
  criteria?: HonorCriterion[];

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 6 })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 6 })
  updatedAt: Date;
}
