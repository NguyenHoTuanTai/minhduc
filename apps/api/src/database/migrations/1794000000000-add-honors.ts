import { MigrationInterface, QueryRunner } from 'typeorm';

// Tuyen duong & minh chung (CN 2.1, 2.2, 2.3): danh hieu, tieu chi, ma truy cap HMAC theo SV, ho so, anh minh chung, lich su duyet.
export class AddHonors1794000000000 implements MigrationInterface {
  name = 'AddHonors1794000000000';

  public async up(q: QueryRunner): Promise<void> {
    const ts = '`created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)';

    await q.query(
      `CREATE TABLE \`honors\` (` +
        `\`id\` char(36) NOT NULL, \`academic_year_id\` char(36) NOT NULL, \`code\` varchar(40) NOT NULL, \`title\` varchar(200) NOT NULL, ` +
        `\`description\` varchar(2000) NULL, \`open_at\` datetime(3) NOT NULL, \`close_at\` datetime(3) NOT NULL, ` +
        `\`is_locked\` tinyint(1) NOT NULL DEFAULT 0, \`locked_at\` datetime(3) NULL, \`created_by\` varchar(36) NOT NULL, ${ts}, ` +
        `UNIQUE INDEX \`UQ_honors_year_code\` (\`academic_year_id\`, \`code\`), INDEX \`IDX_honors_open\` (\`open_at\`, \`close_at\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await q.query('ALTER TABLE `honors` ADD CONSTRAINT `FK_honors_year` FOREIGN KEY (`academic_year_id`) REFERENCES `academic_years`(`id`) ON DELETE RESTRICT');
    await q.query('ALTER TABLE `honors` ADD CONSTRAINT `CHK_honors_range` CHECK (`close_at` > `open_at`)');

    await q.query(
      `CREATE TABLE \`honor_criteria\` (` +
        `\`id\` char(36) NOT NULL, \`honor_id\` char(36) NOT NULL, \`code\` varchar(40) NOT NULL, \`title\` varchar(200) NOT NULL, ` +
        `\`description\` varchar(2000) NULL, \`type\` varchar(30) NOT NULL DEFAULT 'ACHIEVEMENT', \`is_required\` tinyint(1) NOT NULL DEFAULT 1, ` +
        `\`requires_evidence\` tinyint(1) NOT NULL DEFAULT 1, \`max_files\` tinyint NOT NULL DEFAULT 5, \`sort_order\` int NOT NULL DEFAULT 0, ${ts}, ` +
        `UNIQUE INDEX \`UQ_honor_criteria_code\` (\`honor_id\`, \`code\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await q.query('ALTER TABLE `honor_criteria` ADD CONSTRAINT `FK_honor_criteria_honor` FOREIGN KEY (`honor_id`) REFERENCES `honors`(`id`) ON DELETE CASCADE');
    await q.query("ALTER TABLE `honor_criteria` ADD CONSTRAINT `CHK_honor_criteria_type` CHECK (`type` IN ('ACHIEVEMENT','DOCUMENT','PARTICIPATION','OTHER'))");
    await q.query('ALTER TABLE `honor_criteria` ADD CONSTRAINT `CHK_honor_criteria_max_files` CHECK (`max_files` BETWEEN 1 AND 5)');

    await q.query(
      `CREATE TABLE \`honor_access_codes\` (` +
        `\`mssv\` varchar(20) NOT NULL, \`code_hmac\` char(64) NOT NULL, \`fail_count\` int NOT NULL DEFAULT 0, ` +
        `\`locked_until\` datetime(3) NULL, \`issued_at\` datetime(3) NOT NULL, \`reissued_at\` datetime(3) NULL, ${ts}, ` +
        `PRIMARY KEY (\`mssv\`)) ENGINE=InnoDB`,
    );

    await q.query(
      `CREATE TABLE \`honor_applications\` (` +
        `\`id\` char(36) NOT NULL, \`honor_id\` char(36) NOT NULL, \`mssv\` varchar(20) NOT NULL, \`full_name\` varchar(100) NOT NULL, ` +
        `\`faculty_unit_id\` varchar(36) NOT NULL, \`status\` varchar(25) NOT NULL DEFAULT 'SUBMITTED', \`submitted_at\` datetime(3) NOT NULL, ` +
        `\`decided_at\` datetime(3) NULL, \`decided_by\` varchar(36) NULL, \`decision_note\` varchar(1000) NULL, \`created_by\` varchar(36) NULL, ${ts}, ` +
        `UNIQUE INDEX \`UQ_honor_applications_honor_mssv\` (\`honor_id\`, \`mssv\`), INDEX \`IDX_honor_applications_mssv\` (\`mssv\`), ` +
        `INDEX \`IDX_honor_applications_faculty_status\` (\`faculty_unit_id\`, \`status\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await q.query('ALTER TABLE `honor_applications` ADD CONSTRAINT `FK_honor_apps_honor` FOREIGN KEY (`honor_id`) REFERENCES `honors`(`id`) ON DELETE RESTRICT');
    await q.query('ALTER TABLE `honor_applications` ADD CONSTRAINT `FK_honor_apps_faculty` FOREIGN KEY (`faculty_unit_id`) REFERENCES `units`(`id`) ON DELETE RESTRICT');
    await q.query("ALTER TABLE `honor_applications` ADD CONSTRAINT `CHK_honor_apps_status` CHECK (`status` IN ('SUBMITTED','UNDER_REVIEW','NEED_SUPPLEMENT','APPROVED','REJECTED'))");

    await q.query(
      `CREATE TABLE \`honor_application_criteria\` (` +
        `\`id\` char(36) NOT NULL, \`application_id\` char(36) NOT NULL, \`criterion_id\` char(36) NOT NULL, ` +
        `\`description\` varchar(2000) NOT NULL, \`achieved_on\` date NOT NULL, \`confirming_unit\` varchar(200) NOT NULL, ` +
        `\`note\` varchar(1000) NULL, \`review_status\` varchar(25) NOT NULL DEFAULT 'PENDING', \`review_comment\` varchar(1000) NULL, ` +
        `\`reviewed_by\` varchar(36) NULL, \`reviewed_at\` datetime(3) NULL, ${ts}, ` +
        `UNIQUE INDEX \`UQ_honor_app_criteria\` (\`application_id\`, \`criterion_id\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await q.query('ALTER TABLE `honor_application_criteria` ADD CONSTRAINT `FK_honor_app_crit_app` FOREIGN KEY (`application_id`) REFERENCES `honor_applications`(`id`) ON DELETE CASCADE');
    await q.query('ALTER TABLE `honor_application_criteria` ADD CONSTRAINT `FK_honor_app_crit_crit` FOREIGN KEY (`criterion_id`) REFERENCES `honor_criteria`(`id`) ON DELETE RESTRICT');
    await q.query("ALTER TABLE `honor_application_criteria` ADD CONSTRAINT `CHK_honor_app_crit_status` CHECK (`review_status` IN ('PENDING','PASSED','FAILED','SUPPLEMENT_REQUIRED'))");

    await q.query(
      `CREATE TABLE \`honor_evidence_files\` (` +
        `\`id\` char(36) NOT NULL, \`application_criterion_id\` char(36) NOT NULL, \`original_name\` varchar(255) NOT NULL, ` +
        `\`mime_type\` varchar(50) NOT NULL, \`size_bytes\` int NOT NULL, \`logical_path\` varchar(500) NOT NULL, ` +
        `\`sha256\` char(64) NOT NULL, \`uploaded_by_type\` varchar(10) NOT NULL, \`uploaded_by_id\` varchar(36) NULL, ` +
        `\`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), ` +
        `INDEX \`IDX_honor_evidence_criterion\` (\`application_criterion_id\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await q.query('ALTER TABLE `honor_evidence_files` ADD CONSTRAINT `FK_honor_evidence_app_crit` FOREIGN KEY (`application_criterion_id`) REFERENCES `honor_application_criteria`(`id`) ON DELETE CASCADE');
    await q.query('ALTER TABLE `honor_evidence_files` ADD CONSTRAINT `CHK_honor_evidence_size` CHECK (`size_bytes` > 0 AND `size_bytes` <= 512000)');
    await q.query("ALTER TABLE `honor_evidence_files` ADD CONSTRAINT `CHK_honor_evidence_uploader` CHECK (`uploaded_by_type` IN ('STUDENT','ADMIN'))");

    await q.query(
      `CREATE TABLE \`honor_review_logs\` (` +
        `\`id\` char(36) NOT NULL, \`application_id\` char(36) NOT NULL, \`criterion_id\` char(36) NULL, ` +
        `\`actor_type\` varchar(10) NOT NULL, \`actor_id\` varchar(36) NULL, \`action\` varchar(30) NOT NULL, ` +
        `\`from_status\` varchar(25) NULL, \`to_status\` varchar(25) NULL, \`comment\` varchar(1000) NULL, \`created_at\` datetime(3) NOT NULL, ` +
        `INDEX \`IDX_honor_review_logs_app\` (\`application_id\`, \`created_at\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await q.query('ALTER TABLE `honor_review_logs` ADD CONSTRAINT `FK_honor_logs_app` FOREIGN KEY (`application_id`) REFERENCES `honor_applications`(`id`) ON DELETE CASCADE');
  }

  public async down(q: QueryRunner): Promise<void> {
    for (const t of [
      'honor_review_logs',
      'honor_evidence_files',
      'honor_application_criteria',
      'honor_applications',
      'honor_access_codes',
      'honor_criteria',
      'honors',
    ]) {
      await q.query(`DROP TABLE \`${t}\``);
    }
  }
}
