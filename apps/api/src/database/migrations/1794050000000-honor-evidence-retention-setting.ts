import { MigrationInterface, QueryRunner } from 'typeorm';

// Them cau hinh luu tru anh minh chung tuyen duong (mac dinh 24 thang = 2 nam)
export class HonorEvidenceRetentionSetting1794050000000 implements MigrationInterface {
  name = 'HonorEvidenceRetentionSetting1794050000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(
      'INSERT IGNORE INTO `system_settings` (`key`, `value_json`) VALUES (?, ?)',
      ['honor_evidence_retention_months', JSON.stringify(24)],
    );
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query("DELETE FROM `system_settings` WHERE `key` = 'honor_evidence_retention_months'");
  }
}
