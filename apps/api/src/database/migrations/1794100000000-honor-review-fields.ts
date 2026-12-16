import { MigrationInterface, QueryRunner } from 'typeorm';

// Bo sung truong CN 2.3: Noi dung vinh danh (citation_text) phuc vu CN 4 va thong tin Khoa ra soat
export class HonorReviewFields1794100000000 implements MigrationInterface {
  name = 'HonorReviewFields1794100000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE `honor_applications` ADD `citation_text` varchar(2000) NULL AFTER `decision_note`');
    await q.query('ALTER TABLE `honor_applications` ADD `faculty_reviewed_at` datetime(3) NULL AFTER `citation_text`');
    await q.query('ALTER TABLE `honor_applications` ADD `faculty_reviewed_by` varchar(36) NULL AFTER `faculty_reviewed_at`');
    await q.query('ALTER TABLE `honor_applications` ADD `faculty_note` varchar(1000) NULL AFTER `faculty_reviewed_by`');
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE `honor_applications` DROP COLUMN `faculty_note`');
    await q.query('ALTER TABLE `honor_applications` DROP COLUMN `faculty_reviewed_by`');
    await q.query('ALTER TABLE `honor_applications` DROP COLUMN `faculty_reviewed_at`');
    await q.query('ALTER TABLE `honor_applications` DROP COLUMN `citation_text`');
  }
}
