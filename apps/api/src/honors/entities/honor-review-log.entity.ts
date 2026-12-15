// Lich su xet duyet va bo sung ho so tuyen duong - CN 2.3
import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { HonorApplication } from './honor-application.entity';

@Index('IDX_honor_review_logs_app', ['applicationId', 'createdAt'])
@Entity('honor_review_logs')
export class HonorReviewLog {
  @PrimaryColumn({ type: 'char', length: 36 })
  id: string;

  @Column({ name: 'application_id', type: 'char', length: 36 })
  applicationId: string;

  @ManyToOne(() => HonorApplication, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'application_id' })
  application?: HonorApplication;

  @Column({ name: 'criterion_id', type: 'char', length: 36, nullable: true })
  criterionId: string | null;

  @Column({ name: 'actor_type', type: 'varchar', length: 10 })
  actorType: 'STUDENT' | 'ADMIN';

  @Column({ name: 'actor_id', type: 'varchar', length: 36, nullable: true })
  actorId: string | null;

  @Column({ type: 'varchar', length: 30 })
  action: string;

  @Column({ name: 'from_status', type: 'varchar', length: 25, nullable: true })
  fromStatus: string | null;

  @Column({ name: 'to_status', type: 'varchar', length: 25, nullable: true })
  toStatus: string | null;

  @Column({ type: 'varchar', length: 1000, nullable: true })
  comment: string | null;

  @Column({ name: 'created_at', type: 'datetime', precision: 3 })
  createdAt: Date;
}
