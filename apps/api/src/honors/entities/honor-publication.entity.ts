// Mau thiet ke vinh danh dung chung va lich su phat hanh san pham (CN 4)
import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn, UpdateDateColumn } from 'typeorm';
import { HonorApplication } from './honor-application.entity';
import { HonorFile } from './honor-file.entity';
import { HonorTitle } from './honor-title.entity';

export type HonorTemplateKind = 'CERTIFICATE' | 'AVATAR_FRAME' | 'BANNER' | 'ROSTER_POSTER';
export type HonorPublicationFormat = 'PNG' | 'JPG' | 'PDF';

@Index('IDX_honor_templates_kind_active', ['kind', 'isActive'])
@Entity('honor_templates')
export class HonorTemplate {
  @PrimaryColumn({ type: 'char', length: 36 })
  id: string;

  @Column({ type: 'varchar', length: 160 })
  name: string;

  @Column({ type: 'varchar', length: 20 })
  kind: HonorTemplateKind;

  @Column({ name: 'bg_file_id', type: 'char', length: 36, nullable: true })
  bgFileId: string | null;

  @ManyToOne(() => HonorFile, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'bg_file_id' })
  bgFile?: HonorFile | null;

  @Column({ name: 'config_json', type: 'json' })
  configJson: Record<string, unknown>;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive: boolean;

  @Column({ name: 'created_by', type: 'varchar', length: 36, nullable: true })
  createdBy: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 6 })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 6 })
  updatedAt: Date;
}

@Index('IDX_honor_pubs_title_time', ['titleId', 'createdAt'])
@Index('IDX_honor_pubs_app', ['applicationId'])
@Entity('honor_publications')
export class HonorPublication {
  @PrimaryColumn({ type: 'char', length: 36 })
  id: string;

  @Column({ name: 'template_id', type: 'char', length: 36 })
  templateId: string;

  @ManyToOne(() => HonorTemplate, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'template_id' })
  template?: HonorTemplate;

  @Column({ name: 'title_id', type: 'char', length: 36 })
  titleId: string;

  @ManyToOne(() => HonorTitle, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'title_id' })
  title?: HonorTitle;

  @Column({ name: 'application_id', type: 'char', length: 36, nullable: true })
  applicationId: string | null;

  @ManyToOne(() => HonorApplication, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'application_id' })
  application?: HonorApplication | null;

  @Column({ type: 'varchar', length: 10 })
  format: HonorPublicationFormat;

  @Column({ name: 'batch_count', type: 'int', default: 1 })
  batchCount: number;

  @Column({ name: 'overrides_json', type: 'json', nullable: true })
  overridesJson: Record<string, unknown> | null;

  @Column({ name: 'created_by', type: 'varchar', length: 36, nullable: true })
  createdBy: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 6 })
  createdAt: Date;
}
