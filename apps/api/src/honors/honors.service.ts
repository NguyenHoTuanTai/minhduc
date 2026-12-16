// Nghiep vu quan ly danh hieu, dang ky ho so, nop/sua minh chung va xet duyet (CN 2.1, 2.2, 2.3)
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { DataSource } from 'typeorm';
import { AcademicYear } from '../activities/entities/academic-year.entity';
import { NotificationsService } from '../activities/notifications.service';
import { AuditService } from '../audit/audit.service';
import { CurrentUser } from '../common/current-user';
import { Page } from '../common/dto/pagination.dto';
import { Err, isDuplicateError } from '../common/errors';
import { escapeLike } from '../common/sql';
import { UnitScopeService } from '../common/unit-scope.service';
import { Student } from '../public/entities/student.entity';
import { PublicLookupService } from '../public/public-lookup.service';
import {
  CreateHonorApplicationDto, CreateHonorDto, CriterionEntryInputDto, DecideApplicationDto,
  FacultyReviewDto, HonorApplicationQuery, ReviewCriterionDto, UpdateHonorDto, UpsertCriterionEntryDto,
} from './dto/honors.dto';
import { Honor } from './entities/honor.entity';
import { HonorAccessCode } from './entities/honor-access-code.entity';
import { HonorApplicationCriterion } from './entities/honor-application-criterion.entity';
import { HonorApplication } from './entities/honor-application.entity';
import { HonorCriterion } from './entities/honor-criterion.entity';
import { HonorEvidenceFile } from './entities/honor-evidence-file.entity';
import { HonorReviewLog } from './entities/honor-review-log.entity';
import { HonorAccessService } from './honor-access.service';
import { HonorFilesService } from './honor-files.service';
import { DEFAULT_MAX_FILES_PER_CRITERION } from './honors.constants';

export interface UploadedImageInput {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

@Injectable()
export class HonorsService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly scope: UnitScopeService,
    private readonly lookup: PublicLookupService,
    private readonly audit: AuditService,
    private readonly access: HonorAccessService,
    private readonly files: HonorFilesService,
    private readonly notify: NotificationsService,
  ) {}

  // ---------- CN 2.1: Danh hieu & tieu chi ----------

  async listHonors(onlyOpen = false) {
    const now = new Date();
    const qb = this.ds
      .createQueryBuilder(Honor, 'h')
      .leftJoinAndSelect('h.academicYear', 'y')
      .leftJoinAndSelect('h.criteria', 'c')
      .orderBy('h.openAt', 'DESC')
      .addOrderBy('c.sortOrder', 'ASC')
      .addOrderBy('c.code', 'ASC');
    if (onlyOpen) {
      qb.where('h.isLocked = :locked AND h.openAt <= :now AND h.closeAt >= :now', { locked: false, now });
    }
    const items = await qb.getMany();
    return items.map((h) => this.toHonorDto(h));
  }

  async getHonor(id: string) {
    const h = await this.ds.getRepository(Honor).findOne({
      where: { id },
      relations: { academicYear: true, criteria: true },
      order: { criteria: { sortOrder: 'ASC', code: 'ASC' } },
    });
    if (!h) throw Err.notFound('danh hiệu');
    return this.toHonorDto(h);
  }

  async createHonor(actor: CurrentUser, dto: CreateHonorDto) {
    if (dto.closeAt <= dto.openAt) {
      throw Err.bad('INVALID_DATE_RANGE', 'Thời gian đóng sổ phải sau thời gian mở đăng ký.');
    }
    const year = await this.ds.getRepository(AcademicYear).findOne({ where: { id: dto.academicYearId } });
    if (!year) throw Err.notFound('năm học');
    if (year.lockedAt) throw Err.conflict('ACADEMIC_YEAR_LOCKED', 'Năm học đã khóa sổ.');

    const honorId = randomUUID();
    try {
      await this.ds.transaction(async (m) => {
        await m.insert(Honor, {
          id: honorId,
          academicYearId: dto.academicYearId,
          code: dto.code.toUpperCase(),
          title: dto.title,
          description: dto.description ?? null,
          openAt: dto.openAt,
          closeAt: dto.closeAt,
          isLocked: false,
          lockedAt: null,
          createdBy: actor.id,
        });
        for (const [idx, c] of dto.criteria.entries()) {
          await m.insert(HonorCriterion, {
            id: randomUUID(),
            honorId,
            code: c.code.toUpperCase(),
            title: c.title,
            description: c.description ?? null,
            type: c.type ?? 'ACHIEVEMENT',
            isRequired: c.isRequired ?? true,
            requiresEvidence: c.requiresEvidence ?? true,
            maxFiles: Math.min(c.maxFiles ?? DEFAULT_MAX_FILES_PER_CRITERION, DEFAULT_MAX_FILES_PER_CRITERION),
            sortOrder: c.sortOrder ?? idx,
          });
        }
      });
    } catch (e) {
      if (isDuplicateError(e)) {
        throw Err.conflict('DUPLICATE_HONOR_CODE', 'Mã danh hiệu hoặc mã tiêu chí đã tồn tại.');
      }
      throw e;
    }
    await this.audit.log(actor, 'HONOR_CREATE', 'honor', honorId, { after: { code: dto.code, title: dto.title } });
    return this.getHonor(honorId);
  }

  async updateHonor(actor: CurrentUser, id: string, dto: UpdateHonorDto) {
    const h = await this.ds.getRepository(Honor).findOne({ where: { id } });
    if (!h) throw Err.notFound('danh hiệu');
    if (h.isLocked) throw Err.conflict('HONOR_LOCKED', 'Danh hiệu đã khóa sổ, không thể chỉnh sửa.');
    const openAt = dto.openAt ?? h.openAt;
    const closeAt = dto.closeAt ?? h.closeAt;
    if (closeAt <= openAt) throw Err.bad('INVALID_DATE_RANGE', 'Thời gian đóng sổ phải sau thời gian mở đăng ký.');
    await this.ds.getRepository(Honor).update({ id }, {
      title: dto.title ?? h.title,
      description: dto.description !== undefined ? dto.description : h.description,
      openAt,
      closeAt,
    });
    await this.audit.log(actor, 'HONOR_UPDATE', 'honor', id, { after: dto });
    return this.getHonor(id);
  }

  async setHonorLock(actor: CurrentUser, id: string, lock: boolean) {
    const h = await this.ds.getRepository(Honor).findOne({ where: { id } });
    if (!h) throw Err.notFound('danh hiệu');
    const now = new Date();
    await this.ds.getRepository(Honor).update({ id }, { isLocked: lock, lockedAt: lock ? now : null });
    await this.audit.log(actor, lock ? 'HONOR_LOCK' : 'HONOR_UNLOCK', 'honor', id);
    return this.getHonor(id);
  }

  // ---------- CN 2.2: Dang ky ho so & nhap tieu chi ----------

  async registerApplication(
    dto: CreateHonorApplicationDto,
    opts: { actor: CurrentUser | null; now?: Date },
  ) {
    const now = opts.now ?? new Date();
    const honor = await this.ds.getRepository(Honor).findOne({
      where: { id: dto.honorId },
      relations: { academicYear: true, criteria: true },
    });
    if (!honor) throw Err.notFound('danh hiệu');
    this.assertHonorEditable(honor, now, !opts.actor);

    const mssv = await this.lookup.validMssv(dto.mssv);
    const student = await this.ds.getRepository(Student).findOne({ where: { mssv } });
    const resolvedName = (dto.fullName?.trim() || student?.fullNameLatest || '').trim();
    const resolvedFaculty = dto.facultyUnitId || student?.facultyUnitId || '';
    if (!resolvedName) throw Err.bad('FULL_NAME_REQUIRED', 'Cần nhập họ tên sinh viên.');
    if (!resolvedFaculty) throw Err.bad('FACULTY_REQUIRED', 'Cần chọn khoa của sinh viên.');
    await this.lookup.assertFaculty(resolvedFaculty);
    if (opts.actor) await this.scope.assertCanAccessUnit(opts.actor, resolvedFaculty);

    const criteriaMap = new Map((honor.criteria ?? []).map((c) => [c.id, c]));
    const entries = dto.criteria ?? [];
    for (const item of entries) {
      if (!criteriaMap.has(item.criterionId)) {
        throw Err.bad('INVALID_CRITERION', 'Tiêu chí không thuộc danh hiệu đã chọn.');
      }
    }

    const appId = randomUUID();
    let issuedCode: string | null = null;
    try {
      await this.ds.transaction(async (m) => {
        await m.insert(HonorApplication, {
          id: appId,
          honorId: honor.id,
          mssv,
          fullName: resolvedName,
          facultyUnitId: resolvedFaculty,
          status: 'SUBMITTED',
          submittedAt: now,
          decidedAt: null,
          decidedBy: null,
          decisionNote: null,
          createdBy: opts.actor?.id ?? null,
        });

        for (const item of entries) {
          await m.insert(HonorApplicationCriterion, {
            id: randomUUID(),
            applicationId: appId,
            criterionId: item.criterionId,
            description: item.description,
            achievedOn: item.achievedOn,
            confirmingUnit: item.confirmingUnit,
            note: item.note ?? null,
            reviewStatus: 'PENDING',
            reviewComment: null,
            reviewedBy: null,
            reviewedAt: null,
          });
        }

        const issued = await this.access.ensureIssued(m, mssv, now);
        issuedCode = issued.code;

        await m.insert(HonorReviewLog, {
          id: randomUUID(),
          applicationId: appId,
          criterionId: null,
          actorType: opts.actor ? 'ADMIN' : 'STUDENT',
          actorId: opts.actor?.id ?? null,
          action: 'SUBMIT',
          fromStatus: null,
          toStatus: 'SUBMITTED',
          comment: null,
          createdAt: now,
        });

        const recipients = [
          ...(await this.notify.unitManagers(m, resolvedFaculty)),
          ...(await this.notify.admins(m)),
        ];
        await this.notify.send(
          m,
          recipients,
          opts.actor?.id ?? '',
          'HONOR_APP_SUBMITTED',
          `Hồ sơ tuyên dương mới: ${resolvedName} (${mssv}) đăng ký ${honor.title}`,
          'honor_application',
          appId,
        );
      });
    } catch (e) {
      if (isDuplicateError(e)) {
        throw Err.conflict('HONOR_ALREADY_APPLIED', 'Sinh viên đã đăng ký danh hiệu này rồi.');
      }
      throw e;
    }

    if (opts.actor) {
      await this.audit.log(opts.actor, 'HONOR_APPLICATION_CREATE', 'honor_application', appId, {
        after: { honorId: honor.id, mssv, facultyUnitId: resolvedFaculty },
      });
    }
    const app = await this.getApplicationDetail(appId);
    return { application: app, accessCode: issuedCode };
  }

  async listApplications(actor: CurrentUser, q: HonorApplicationQuery): Promise<Page<Record<string, unknown>>> {
    const visibleUnits = await this.scope.visibleUnitIds(actor);
    const where: string[] = ['1=1'];
    const args: unknown[] = [];
    if (visibleUnits) {
      where.push(`a.faculty_unit_id IN (${visibleUnits.map(() => '?').join(',') || "''"})`);
      args.push(...visibleUnits);
    }
    if (q.honorId) {
      where.push('a.honor_id = ?');
      args.push(q.honorId);
    }
    if (q.facultyUnitId) {
      where.push('a.faculty_unit_id = ?');
      args.push(q.facultyUnitId);
    }
    if (q.status) {
      where.push('a.status = ?');
      args.push(q.status);
    }
    if (q.q) {
      where.push('(a.mssv LIKE ? OR a.full_name LIKE ?)');
      args.push(`%${escapeLike(q.q)}%`, `%${escapeLike(q.q)}%`);
    }
    const cond = where.join(' AND ');
    const [{ n }] = await this.ds.query(`SELECT COUNT(*) AS n FROM honor_applications a WHERE ${cond}`, args);
    const rows = await this.ds.query(
      `SELECT a.id, a.honor_id AS honorId, h.code AS honorCode, h.title AS honorTitle, h.is_locked AS honorLocked,
              a.mssv, a.full_name AS fullName, a.faculty_unit_id AS facultyUnitId, u.name AS facultyName,
              a.status, a.submitted_at AS submittedAt, a.faculty_reviewed_at AS facultyReviewedAt,
              a.decided_at AS decidedAt, a.citation_text AS citationText
         FROM honor_applications a
         JOIN honors h ON h.id = a.honor_id
         JOIN units u ON u.id = a.faculty_unit_id
        WHERE ${cond}
        ORDER BY a.submitted_at DESC
        LIMIT ? OFFSET ?`,
      [...args, q.limit, (q.page - 1) * q.limit],
    );
    return {
      items: rows.map((r: any) => ({ ...r, honorLocked: Boolean(Number(r.honorLocked)) })),
      total: Number(n),
      page: q.page,
      limit: q.limit,
    };
  }

  async getApplicationForAdmin(actor: CurrentUser, id: string) {
    const app = await this.ds.getRepository(HonorApplication).findOne({ where: { id } });
    if (!app) throw Err.notFound('hồ sơ tuyên dương');
    await this.scope.assertCanAccessUnit(actor, app.facultyUnitId);
    const detail = await this.getApplicationDetail(id);
    const [studentReference, accessRow] = await Promise.all([
      this.loadStudentReference(app.mssv),
      this.ds.getRepository(HonorAccessCode).findOne({ where: { mssv: app.mssv } }),
    ]);
    return {
      ...detail,
      hasAccessCode: Boolean(accessRow),
      accessCodeLockedUntil: accessRow?.lockedUntil ?? null,
      studentReference,
    };
  }

  async getApplicationDetail(id: string) {
    const app = await this.ds.getRepository(HonorApplication).findOne({
      where: { id },
      relations: {
        honor: { academicYear: true, criteria: true },
        faculty: true,
        criteriaEntries: { evidenceFiles: true },
      },
    });
    if (!app || !app.honor) throw Err.notFound('hồ sơ tuyên dương');
    const logs = await this.ds.getRepository(HonorReviewLog).find({
      where: { applicationId: id },
      order: { createdAt: 'ASC' },
    });
    const actorIds = [...new Set(logs.map((l) => l.actorId).filter((x): x is string => Boolean(x)))];
    const actorNames = new Map<string, string>();
    if (actorIds.length > 0) {
      const rows = await this.ds.query(
        `SELECT id, full_name AS fullName FROM admin_users WHERE id IN (${actorIds.map(() => '?').join(',')})`,
        actorIds,
      );
      for (const r of rows) actorNames.set(r.id, r.fullName);
    }
    return this.toApplicationDto(app, logs, actorNames);
  }

  async listApplicationsByMssv(mssv: string) {
    const apps = await this.ds.getRepository(HonorApplication).find({
      where: { mssv },
      relations: {
        honor: { academicYear: true, criteria: true },
        faculty: true,
        criteriaEntries: { evidenceFiles: true },
      },
      order: { submittedAt: 'DESC' },
    });
    return apps.map((a) => this.toApplicationDto(a, []));
  }

  async upsertCriterionEntry(
    applicationId: string,
    criterionId: string,
    dto: UpsertCriterionEntryDto,
    opts: { actor: CurrentUser | null; mssvScope?: string; now?: Date },
  ) {
    const now = opts.now ?? new Date();
    const { app } = await this.loadAppAndCriterion(applicationId, criterionId, opts);
    this.assertHonorEditable(app.honor!, now, !opts.actor);

    const existing = await this.ds.getRepository(HonorApplicationCriterion).findOne({
      where: { applicationId, criterionId },
    });
    if (!opts.actor && existing && existing.reviewStatus !== 'PENDING' && existing.reviewStatus !== 'SUPPLEMENT_REQUIRED') {
      throw Err.conflict('CRITERION_NOT_EDITABLE', 'Tiêu chí này hiện không ở trạng thái cho phép chỉnh sửa hoặc bổ sung.');
    }

    let entryId = existing?.id;
    await this.ds.transaction(async (m) => {
      if (existing) {
        const nextReview = !opts.actor && existing.reviewStatus === 'SUPPLEMENT_REQUIRED' ? 'PENDING' : existing.reviewStatus;
        await m.update(HonorApplicationCriterion, { id: existing.id }, {
          description: dto.description,
          achievedOn: dto.achievedOn,
          confirmingUnit: dto.confirmingUnit,
          note: dto.note ?? null,
          reviewStatus: nextReview,
        });
        if (!opts.actor && app.status === 'NEED_SUPPLEMENT') {
          const stillNeed = await m.count(HonorApplicationCriterion, {
            where: { applicationId, reviewStatus: 'SUPPLEMENT_REQUIRED' },
          });
          if (stillNeed === 0) {
            await m.update(HonorApplication, { id: applicationId }, { status: 'UNDER_REVIEW' });
          }
        }
      } else {
        entryId = randomUUID();
        await m.insert(HonorApplicationCriterion, {
          id: entryId,
          applicationId,
          criterionId,
          description: dto.description,
          achievedOn: dto.achievedOn,
          confirmingUnit: dto.confirmingUnit,
          note: dto.note ?? null,
          reviewStatus: 'PENDING',
          reviewComment: null,
          reviewedBy: null,
          reviewedAt: null,
        });
      }

      await m.insert(HonorReviewLog, {
        id: randomUUID(),
        applicationId,
        criterionId,
        actorType: opts.actor ? 'ADMIN' : 'STUDENT',
        actorId: opts.actor?.id ?? null,
        action: existing ? 'SUPPLEMENT_ENTRY' : 'ADD_ENTRY',
        fromStatus: existing?.reviewStatus ?? null,
        toStatus: 'PENDING',
        comment: null,
        createdAt: now,
      });

      if (!opts.actor && existing?.reviewStatus === 'SUPPLEMENT_REQUIRED') {
        const recipients = [
          ...(await this.notify.unitManagers(m, app.facultyUnitId)),
          ...(await this.notify.admins(m)),
        ];
        await this.notify.send(
          m,
          recipients,
          '',
          'HONOR_SUPPLEMENT_SUBMITTED',
          `Sinh viên ${app.mssv} đã bổ sung thông tin hồ sơ ${app.honor!.title}`,
          'honor_application',
          applicationId,
        );
      }
    });

    if (opts.actor) {
      await this.audit.log(opts.actor, 'HONOR_CRITERION_UPSERT', 'honor_application_criterion', entryId ?? null, {
        after: { applicationId, criterionId, achievedOn: dto.achievedOn },
      });
    }
    return this.getApplicationDetail(applicationId);
  }

  // ---------- Upload / Replace / Delete / View anh minh chung ----------

  async uploadEvidence(
    applicationId: string,
    criterionId: string,
    file: UploadedImageInput,
    opts: { actor: CurrentUser | null; mssvScope?: string; now?: Date; fallbackEntry?: CriterionEntryInputDto },
  ) {
    const now = opts.now ?? new Date();
    const { app, criterion } = await this.loadAppAndCriterion(applicationId, criterionId, opts);
    this.assertHonorEditable(app.honor!, now, !opts.actor);

    let entry = await this.ds.getRepository(HonorApplicationCriterion).findOne({
      where: { applicationId, criterionId },
    });
    if (!entry) {
      if (!opts.fallbackEntry) {
        throw Err.bad('CRITERION_ENTRY_REQUIRED', 'Cần nhập thông tin đáp ứng tiêu chí trước khi tải ảnh minh chứng.');
      }
      await this.upsertCriterionEntry(applicationId, criterionId, opts.fallbackEntry, opts);
      entry = await this.ds.getRepository(HonorApplicationCriterion).findOneOrFail({
        where: { applicationId, criterionId },
      });
    }
    if (!opts.actor && entry.reviewStatus !== 'PENDING' && entry.reviewStatus !== 'SUPPLEMENT_REQUIRED') {
      throw Err.conflict('CRITERION_NOT_EDITABLE', 'Tiêu chí này hiện không ở trạng thái cho phép tải bổ sung ảnh.');
    }

    const limit = Math.min(criterion.maxFiles || DEFAULT_MAX_FILES_PER_CRITERION, DEFAULT_MAX_FILES_PER_CRITERION);
    const count = await this.ds.getRepository(HonorEvidenceFile).count({
      where: { applicationCriterionId: entry.id },
    });
    if (count >= limit) {
      throw Err.bad('MAX_FILES_REACHED', `Mỗi tiêu chí chỉ được tải tối đa ${limit} ảnh minh chứng.`);
    }

    const stored = await this.files.saveImage({
      mssv: app.mssv,
      academicYear: app.honor!.academicYear?.name ?? 'year',
      honorCode: app.honor!.code,
      criterionCode: criterion.code,
      originalName: file.originalname,
      buffer: file.buffer,
    });

    await this.ds.transaction(async (m) => {
      await m.insert(HonorEvidenceFile, {
        id: stored.id,
        applicationCriterionId: entry!.id,
        originalName: stored.originalName,
        mimeType: stored.mimeType,
        sizeBytes: stored.sizeBytes,
        logicalPath: stored.logicalPath,
        sha256: stored.sha256,
        uploadedByType: opts.actor ? 'ADMIN' : 'STUDENT',
        uploadedById: opts.actor?.id ?? null,
      });
      if (!opts.actor && entry!.reviewStatus === 'SUPPLEMENT_REQUIRED') {
        await m.update(HonorApplicationCriterion, { id: entry!.id }, { reviewStatus: 'PENDING' });
        const stillNeed = await m.count(HonorApplicationCriterion, {
          where: { applicationId, reviewStatus: 'SUPPLEMENT_REQUIRED' },
        });
        if (stillNeed === 0 && app.status === 'NEED_SUPPLEMENT') {
          await m.update(HonorApplication, { id: applicationId }, { status: 'UNDER_REVIEW' });
        }
      }
      await m.insert(HonorReviewLog, {
        id: randomUUID(),
        applicationId,
        criterionId,
        actorType: opts.actor ? 'ADMIN' : 'STUDENT',
        actorId: opts.actor?.id ?? null,
        action: 'UPLOAD_EVIDENCE',
        fromStatus: null,
        toStatus: null,
        comment: stored.originalName,
        createdAt: now,
      });

      if (!opts.actor && entry!.reviewStatus === 'SUPPLEMENT_REQUIRED') {
        const recipients = [
          ...(await this.notify.unitManagers(m, app.facultyUnitId)),
          ...(await this.notify.admins(m)),
        ];
        await this.notify.send(
          m,
          recipients,
          '',
          'HONOR_SUPPLEMENT_SUBMITTED',
          `Sinh viên ${app.mssv} đã tải bổ sung ảnh minh chứng cho ${app.honor!.title}`,
          'honor_application',
          applicationId,
        );
      }
    });

    if (opts.actor) {
      await this.audit.log(opts.actor, 'HONOR_EVIDENCE_UPLOAD', 'honor_evidence_file', stored.id, {
        after: { applicationId, criterionId, sizeBytes: stored.sizeBytes, logicalPath: stored.logicalPath },
      });
    }
    return stored;
  }

  async replaceEvidence(
    fileId: string,
    file: UploadedImageInput,
    opts: { actor: CurrentUser | null; mssvScope?: string; now?: Date },
  ) {
    const now = opts.now ?? new Date();
    const ctx = await this.loadEvidenceWithScope(fileId, opts);
    this.assertHonorEditable(ctx.honor, now, !opts.actor);
    if (!opts.actor && ctx.entry.reviewStatus !== 'PENDING' && ctx.entry.reviewStatus !== 'SUPPLEMENT_REQUIRED') {
      throw Err.conflict('CRITERION_NOT_EDITABLE', 'Tiêu chí này hiện không cho phép thay thế ảnh.');
    }

    const stored = await this.files.saveImage({
      mssv: ctx.app.mssv,
      academicYear: ctx.honor.academicYear?.name ?? 'year',
      honorCode: ctx.honor.code,
      criterionCode: ctx.criterion.code,
      originalName: file.originalname,
      buffer: file.buffer,
    });

    const oldPath = ctx.file.logicalPath;
    await this.ds.transaction(async (m) => {
      await m.delete(HonorEvidenceFile, { id: fileId });
      await m.insert(HonorEvidenceFile, {
        id: stored.id,
        applicationCriterionId: ctx.entry.id,
        originalName: stored.originalName,
        mimeType: stored.mimeType,
        sizeBytes: stored.sizeBytes,
        logicalPath: stored.logicalPath,
        sha256: stored.sha256,
        uploadedByType: opts.actor ? 'ADMIN' : 'STUDENT',
        uploadedById: opts.actor?.id ?? null,
      });
      if (!opts.actor && ctx.entry.reviewStatus === 'SUPPLEMENT_REQUIRED') {
        await m.update(HonorApplicationCriterion, { id: ctx.entry.id }, { reviewStatus: 'PENDING' });
      }
    });
    await this.files.deleteImage(oldPath);

    if (opts.actor) {
      await this.audit.log(opts.actor, 'HONOR_EVIDENCE_REPLACE', 'honor_evidence_file', stored.id, {
        before: { id: fileId, logicalPath: oldPath },
        after: { id: stored.id, logicalPath: stored.logicalPath },
      });
    }
    return stored;
  }

  async deleteEvidence(
    fileId: string,
    opts: { actor: CurrentUser | null; mssvScope?: string; now?: Date },
  ) {
    const now = opts.now ?? new Date();
    const ctx = await this.loadEvidenceWithScope(fileId, opts);
    this.assertHonorEditable(ctx.honor, now, !opts.actor);
    if (!opts.actor && ctx.entry.reviewStatus !== 'PENDING' && ctx.entry.reviewStatus !== 'SUPPLEMENT_REQUIRED') {
      throw Err.conflict('CRITERION_NOT_EDITABLE', 'Tiêu chí này hiện không cho phép xóa ảnh.');
    }

    await this.ds.getRepository(HonorEvidenceFile).delete({ id: fileId });
    await this.files.deleteImage(ctx.file.logicalPath);

    if (opts.actor) {
      await this.audit.log(opts.actor, 'HONOR_EVIDENCE_DELETE', 'honor_evidence_file', fileId, {
        before: { logicalPath: ctx.file.logicalPath },
      });
    }
  }

  async readEvidence(fileId: string, opts: { actor: CurrentUser | null; mssvScope?: string }) {
    const ctx = await this.loadEvidenceWithScope(fileId, opts);
    const buffer = await this.files.readImage(ctx.file.logicalPath);
    return { file: ctx.file, buffer };
  }

  async listCriterionEvidence(
    applicationId: string,
    criterionId: string,
    opts: { actor: CurrentUser | null; mssvScope?: string },
  ) {
    await this.loadAppAndCriterion(applicationId, criterionId, opts);
    const entry = await this.ds.getRepository(HonorApplicationCriterion).findOne({
      where: { applicationId, criterionId },
      relations: { evidenceFiles: true },
    });
    return (entry?.evidenceFiles ?? []).map((f) => this.toEvidenceDto(f));
  }

  // ---------- CN 2.3: Xet duyet tung tieu chi & ket luan ho so ----------

  async reviewCriterion(
    actor: CurrentUser,
    applicationId: string,
    criterionId: string,
    dto: ReviewCriterionDto,
  ) {
    const now = new Date();
    const { app, criterion } = await this.loadAppAndCriterion(applicationId, criterionId, { actor });
    if (app.honor!.isLocked) throw Err.conflict('HONOR_LOCKED', 'Danh hiệu đã khóa sổ, không thể xét duyệt.');

    const entry = await this.ds.getRepository(HonorApplicationCriterion).findOne({
      where: { applicationId, criterionId },
    });
    if (!entry) throw Err.notFound('nội dung tiêu chí trong hồ sơ');

    await this.ds.transaction(async (m) => {
      await m.update(HonorApplicationCriterion, { id: entry.id }, {
        reviewStatus: dto.status,
        reviewComment: dto.comment ?? null,
        reviewedBy: actor.id,
        reviewedAt: now,
      });

      const entries = await m.find(HonorApplicationCriterion, { where: { applicationId } });
      const hasSupplement = entries.some((e) => (e.id === entry.id ? dto.status : e.reviewStatus) === 'SUPPLEMENT_REQUIRED');
      const nextAppStatus = hasSupplement ? 'NEED_SUPPLEMENT' : 'UNDER_REVIEW';
      await m.update(HonorApplication, { id: applicationId }, { status: nextAppStatus });

      await m.insert(HonorReviewLog, {
        id: randomUUID(),
        applicationId,
        criterionId: criterion.id,
        actorType: 'ADMIN',
        actorId: actor.id,
        action: 'REVIEW_CRITERION',
        fromStatus: entry.reviewStatus,
        toStatus: dto.status,
        comment: dto.comment ?? null,
        createdAt: now,
      });

      const critRecipients =
        dto.status === 'SUPPLEMENT_REQUIRED'
          ? [...(await this.notify.unitManagers(m, app.facultyUnitId)), ...(await this.notify.admins(m))]
          : actor.role === 'FACULTY_MANAGER'
            ? await this.notify.admins(m)
            : await this.notify.unitManagers(m, app.facultyUnitId);
      const statusLabel = dto.status === 'PASSED' ? 'ĐẠT' : dto.status === 'FAILED' ? 'CHƯA ĐẠT' : 'BỔ SUNG THÔNG TIN';
      await this.notify.send(
        m,
        critRecipients,
        actor.id,
        dto.status === 'SUPPLEMENT_REQUIRED' ? 'HONOR_NEED_SUPPLEMENT' : 'HONOR_CRITERION_REVIEWED',
        `Tiêu chí "${criterion.title}" của SV ${app.mssv} được chấm ${statusLabel}`,
        'honor_application',
        applicationId,
      );
    });

    await this.audit.log(actor, 'HONOR_CRITERION_REVIEW', 'honor_application_criterion', entry.id, {
      before: { reviewStatus: entry.reviewStatus },
      after: { reviewStatus: dto.status, comment: dto.comment ?? null },
    });
    return this.getApplicationForAdmin(actor, applicationId);
  }

  async facultyReview(actor: CurrentUser, applicationId: string, dto: FacultyReviewDto) {
    const now = new Date();
    const app = await this.ds.getRepository(HonorApplication).findOne({
      where: { id: applicationId },
      relations: { honor: true },
    });
    if (!app || !app.honor) throw Err.notFound('hồ sơ tuyên dương');
    await this.scope.assertCanAccessUnit(actor, app.facultyUnitId);
    if (app.honor.isLocked) throw Err.conflict('HONOR_LOCKED', 'Danh hiệu đã khóa sổ, không thể rà soát.');

    const nextStatus = dto.result === 'NEED_SUPPLEMENT' ? 'NEED_SUPPLEMENT' : 'UNDER_REVIEW';
    await this.ds.transaction(async (m) => {
      await m.update(HonorApplication, { id: applicationId }, {
        status: nextStatus,
        facultyReviewedAt: now,
        facultyReviewedBy: actor.id,
        facultyNote: dto.note ?? null,
      });
      await m.insert(HonorReviewLog, {
        id: randomUUID(),
        applicationId,
        criterionId: null,
        actorType: 'ADMIN',
        actorId: actor.id,
        action: 'FACULTY_REVIEW',
        fromStatus: app.status,
        toStatus: nextStatus,
        comment: dto.note ?? dto.result,
        createdAt: now,
      });
      const label =
        dto.result === 'RECOMMEND_APPROVE'
          ? 'Đề xuất ĐẠT'
          : dto.result === 'RECOMMEND_REJECT'
            ? 'Đề xuất CHƯA ĐẠT'
            : 'Yêu cầu BỔ SUNG THÔNG TIN';
      await this.notify.send(
        m,
        await this.notify.admins(m),
        actor.id,
        'HONOR_FACULTY_REVIEWED',
        `Khoa đã rà soát hồ sơ SV ${app.mssv} (${app.honor!.title}): ${label}`,
        'honor_application',
        applicationId,
      );
    });

    await this.audit.log(actor, 'HONOR_FACULTY_REVIEW', 'honor_application', applicationId, {
      before: { status: app.status },
      after: { result: dto.result, status: nextStatus, note: dto.note ?? null },
    });
    return this.getApplicationForAdmin(actor, applicationId);
  }

  async updateCitation(actor: CurrentUser, applicationId: string, citationText: string | null) {
    const now = new Date();
    const app = await this.ds.getRepository(HonorApplication).findOne({
      where: { id: applicationId },
      relations: { honor: true },
    });
    if (!app || !app.honor) throw Err.notFound('hồ sơ tuyên dương');
    if (app.honor.isLocked) throw Err.conflict('HONOR_LOCKED', 'Danh hiệu đã khóa sổ, không thể sửa nội dung vinh danh.');

    await this.ds.transaction(async (m) => {
      await m.update(HonorApplication, { id: applicationId }, { citationText });
      await m.insert(HonorReviewLog, {
        id: randomUUID(),
        applicationId,
        criterionId: null,
        actorType: 'ADMIN',
        actorId: actor.id,
        action: 'UPDATE_CITATION',
        fromStatus: app.status,
        toStatus: app.status,
        comment: citationText ? citationText.slice(0, 1000) : null,
        createdAt: now,
      });
    });

    await this.audit.log(actor, 'HONOR_CITATION_UPDATE', 'honor_application', applicationId, {
      before: { citationText: app.citationText },
      after: { citationText },
    });
    return this.getApplicationForAdmin(actor, applicationId);
  }

  async decideApplication(actor: CurrentUser, applicationId: string, dto: DecideApplicationDto) {
    const now = new Date();
    const app = await this.ds.getRepository(HonorApplication).findOne({
      where: { id: applicationId },
      relations: { honor: { criteria: true }, criteriaEntries: { evidenceFiles: true } },
    });
    if (!app || !app.honor) throw Err.notFound('hồ sơ tuyên dương');
    if (app.honor.isLocked) throw Err.conflict('HONOR_LOCKED', 'Danh hiệu đã khóa sổ, không thể thay đổi quyết định.');

    if (dto.decision === 'APPROVED') {
      const entriesByCrit = new Map((app.criteriaEntries ?? []).map((e) => [e.criterionId, e]));
      const failedHard = (app.honor.criteria ?? []).filter((c) => {
        if (!c.isRequired) return false;
        const entry = entriesByCrit.get(c.id);
        if (!entry || entry.reviewStatus !== 'PASSED') return true;
        if (c.requiresEvidence && (!entry.evidenceFiles || entry.evidenceFiles.length === 0)) return true;
        return false;
      });
      if (failedHard.length > 0) {
        const names = failedHard.map((c) => c.title).join(', ');
        throw Err.conflict(
          'REQUIRED_CRITERIA_NOT_PASSED',
          `Chưa đạt đủ điều kiện tiêu chí cứng (đạt + có ảnh minh chứng nếu yêu cầu): ${names}.`,
        );
      }
    }

    const nextCitation = dto.citationText !== undefined ? dto.citationText : app.citationText;

    await this.ds.transaction(async (m) => {
      await m.update(HonorApplication, { id: applicationId }, {
        status: dto.decision,
        decidedAt: now,
        decidedBy: actor.id,
        decisionNote: dto.note ?? null,
        citationText: nextCitation,
      });
      await m.insert(HonorReviewLog, {
        id: randomUUID(),
        applicationId,
        criterionId: null,
        actorType: 'ADMIN',
        actorId: actor.id,
        action: 'DECIDE',
        fromStatus: app.status,
        toStatus: dto.decision,
        comment: dto.note ?? null,
        createdAt: now,
      });
      const label = dto.decision === 'APPROVED' ? 'ĐẠT' : dto.decision === 'REJECTED' ? 'CHƯA ĐẠT' : 'BỔ SUNG THÔNG TIN';
      await this.notify.send(
        m,
        await this.notify.unitManagers(m, app.facultyUnitId),
        actor.id,
        dto.decision === 'NEED_SUPPLEMENT' ? 'HONOR_NEED_SUPPLEMENT' : 'HONOR_DECIDED',
        `Đoàn trường kết luận hồ sơ SV ${app.mssv} (${app.honor!.title}): ${label}`,
        'honor_application',
        applicationId,
      );
    });

    await this.audit.log(actor, 'HONOR_APPLICATION_DECIDE', 'honor_application', applicationId, {
      before: { status: app.status, citationText: app.citationText },
      after: { status: dto.decision, note: dto.note ?? null, citationText: nextCitation },
    });
    return this.getApplicationForAdmin(actor, applicationId);
  }

  async reissueAccessCode(actor: CurrentUser, rawMssv: string, reason: string) {
    const mssv = await this.lookup.validMssv(rawMssv);
    const hasApp = await this.ds.getRepository(HonorApplication).exists({ where: { mssv } });
    if (!hasApp) throw Err.notFound('hồ sơ tuyên dương của sinh viên');

    const now = new Date();
    let code = '';
    await this.ds.transaction(async (m) => {
      code = await this.access.reissue(m, mssv, now);
    });
    await this.audit.log(actor, 'HONOR_ACCESS_CODE_REISSUE', 'honor_access_code', mssv, { reason });
    return { mssv, accessCode: code };
  }

  // ---------- Helpers ----------

  private assertHonorEditable(honor: Honor, now: Date, checkWindow: boolean) {
    if (honor.isLocked) {
      throw Err.conflict('HONOR_LOCKED', 'Danh hiệu đã khóa sổ, không thể đăng ký hoặc chỉnh sửa.');
    }
    if (checkWindow) {
      if (now < honor.openAt) {
        throw Err.conflict('HONOR_NOT_OPEN', 'Danh hiệu chưa mở thời gian tiếp nhận hồ sơ.');
      }
      if (now > honor.closeAt) {
        throw Err.conflict('HONOR_CLOSED', 'Danh hiệu đã hết hạn tiếp nhận hồ sơ.');
      }
    }
  }

  private async loadAppAndCriterion(
    applicationId: string,
    criterionId: string,
    opts: { actor: CurrentUser | null; mssvScope?: string },
  ) {
    const app = await this.ds.getRepository(HonorApplication).findOne({
      where: { id: applicationId },
      relations: { honor: { academicYear: true } },
    });
    if (!app || !app.honor) throw Err.notFound('hồ sơ tuyên dương');
    if (opts.mssvScope && app.mssv !== opts.mssvScope) throw Err.notFound('hồ sơ tuyên dương');
    if (opts.actor) await this.scope.assertCanAccessUnit(opts.actor, app.facultyUnitId);

    const criterion = await this.ds.getRepository(HonorCriterion).findOne({
      where: { id: criterionId, honorId: app.honorId },
    });
    if (!criterion) throw Err.notFound('tiêu chí danh hiệu');
    return { app, criterion };
  }

  private async loadEvidenceWithScope(
    fileId: string,
    opts: { actor: CurrentUser | null; mssvScope?: string },
  ) {
    const file = await this.ds.getRepository(HonorEvidenceFile).findOne({ where: { id: fileId } });
    if (!file) throw Err.notFound('tệp minh chứng');
    const entry = await this.ds.getRepository(HonorApplicationCriterion).findOne({
      where: { id: file.applicationCriterionId },
    });
    if (!entry) throw Err.notFound('tệp minh chứng');
    const app = await this.ds.getRepository(HonorApplication).findOne({
      where: { id: entry.applicationId },
      relations: { honor: { academicYear: true } },
    });
    if (!app || !app.honor) throw Err.notFound('hồ sơ tuyên dương');
    if (opts.mssvScope && app.mssv !== opts.mssvScope) throw Err.notFound('tệp minh chứng');
    if (opts.actor) await this.scope.assertCanAccessUnit(opts.actor, app.facultyUnitId);
    const criterion = await this.ds.getRepository(HonorCriterion).findOneOrFail({ where: { id: entry.criterionId } });
    return { file, entry, app, honor: app.honor, criterion };
  }

  toHonorDto(h: Honor) {
    const criteria = [...(h.criteria ?? [])].sort((a, b) => a.sortOrder - b.sortOrder || a.code.localeCompare(b.code));
    return {
      id: h.id,
      academicYearId: h.academicYearId,
      academicYearName: h.academicYear?.name ?? null,
      code: h.code,
      title: h.title,
      description: h.description,
      openAt: h.openAt,
      closeAt: h.closeAt,
      isLocked: Boolean(h.isLocked),
      lockedAt: h.lockedAt,
      criteria: criteria.map((c) => ({
        id: c.id,
        code: c.code,
        title: c.title,
        description: c.description,
        type: c.type,
        isRequired: Boolean(c.isRequired),
        requiresEvidence: Boolean(c.requiresEvidence),
        maxFiles: Number(c.maxFiles),
        sortOrder: Number(c.sortOrder),
      })),
    };
  }

  toEvidenceDto(f: HonorEvidenceFile) {
    return {
      id: f.id,
      originalName: f.originalName,
      mimeType: f.mimeType,
      sizeBytes: Number(f.sizeBytes),
      logicalPath: f.logicalPath,
      uploadedByType: f.uploadedByType,
      createdAt: f.createdAt,
    };
  }

  private async loadStudentReference(mssv: string) {
    const student = await this.ds.getRepository(Student).findOne({ where: { mssv } });
    const [summary] = await this.ds.query(
      `SELECT COUNT(*) AS attendanceCount, COALESCE(SUM(a.drl_awarded), 0) AS totalDrl
         FROM attendances a
        WHERE a.voided_at IS NULL AND a.review_status = 'APPROVED'
          AND (a.mssv = ? OR a.mssv IN (SELECT m.mssv FROM students m WHERE m.merged_into = ?))`,
      [mssv, mssv],
    );
    const flagRows = await this.ds.query(
      `SELECT f.code AS code, COUNT(*) AS count
         FROM attendance_flags f
         JOIN attendances a ON a.id = f.attendance_id
        WHERE a.voided_at IS NULL
          AND (a.mssv = ? OR a.mssv IN (SELECT m.mssv FROM students m WHERE m.merged_into = ?))
        GROUP BY f.code
        ORDER BY count DESC, f.code ASC`,
      [mssv, mssv],
    );
    const flags = flagRows.map((r: any) => ({ code: String(r.code), count: Number(r.count) }));
    return {
      foundInAttendance: Boolean(student),
      profileLocked: Boolean(student?.profileLocked),
      mergedInto: student?.mergedInto ?? null,
      attendanceCount: Number(summary?.attendanceCount ?? 0),
      totalDrl: Number(summary?.totalDrl ?? 0),
      flagCount: flags.reduce((sum: number, f: { count: number }) => sum + f.count, 0),
      flags,
    };
  }

  toApplicationDto(app: HonorApplication, logs: HonorReviewLog[], actorNames = new Map<string, string>()) {
    const entriesMap = new Map((app.criteriaEntries ?? []).map((e) => [e.criterionId, e]));
    const criteria = [...(app.honor?.criteria ?? [])].sort((a, b) => a.sortOrder - b.sortOrder || a.code.localeCompare(b.code));
    return {
      id: app.id,
      honorId: app.honorId,
      honorCode: app.honor?.code ?? '',
      honorTitle: app.honor?.title ?? '',
      academicYearName: app.honor?.academicYear?.name ?? null,
      honorLocked: Boolean(app.honor?.isLocked),
      closeAt: app.honor?.closeAt ?? null,
      mssv: app.mssv,
      fullName: app.fullName,
      facultyUnitId: app.facultyUnitId,
      facultyName: app.faculty?.name ?? null,
      status: app.status,
      submittedAt: app.submittedAt,
      facultyReviewedAt: app.facultyReviewedAt,
      facultyNote: app.facultyNote,
      decidedAt: app.decidedAt,
      decisionNote: app.decisionNote,
      citationText: app.citationText,
      criteria: criteria.map((c) => {
        const entry = entriesMap.get(c.id);
        return {
          criterionId: c.id,
          code: c.code,
          title: c.title,
          criterionDescription: c.description,
          type: c.type,
          isRequired: Boolean(c.isRequired),
          requiresEvidence: Boolean(c.requiresEvidence),
          maxFiles: Number(c.maxFiles),
          entry: entry
            ? {
                id: entry.id,
                description: entry.description,
                achievedOn: entry.achievedOn,
                confirmingUnit: entry.confirmingUnit,
                note: entry.note,
                reviewStatus: entry.reviewStatus,
                reviewComment: entry.reviewComment,
                reviewedAt: entry.reviewedAt,
                evidenceFiles: (entry.evidenceFiles ?? []).map((f) => this.toEvidenceDto(f)),
              }
            : null,
        };
      }),
      logs: logs.map((l) => ({
        id: l.id,
        criterionId: l.criterionId,
        actorType: l.actorType,
        actorName: l.actorId ? (actorNames.get(l.actorId) ?? null) : null,
        action: l.action,
        fromStatus: l.fromStatus,
        toStatus: l.toStatus,
        comment: l.comment,
        createdAt: l.createdAt,
      })),
    };
  }
}
