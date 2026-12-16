// E2E test tron luong Tuyen duong (CN 2.1, 2.2, 2.3 & Public Portal):
// nop ho so -> upload anh <= 500KB -> tra cuu MSSV+accessCode -> ra soat & bo sung -> cham Dat/Chua dat -> cap lai ma -> khoa so
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { as, createTestApp, login, makeUser, Session } from './helpers';
import { at, setupWorld, World } from './public-helpers';

const DAY = 86_400_000;
const ymd = (ms: number) => new Date(ms).toISOString().slice(0, 10);
// Anh PNG 1x1 hop le (~67 bytes)
const VALID_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
const TOO_BIG_PNG = Buffer.concat([VALID_PNG, Buffer.alloc(512 * 1024)]);

describe('Tuyen duong & Cong sinh vien Public (CN 2.2, 2.3)', () => {
  let app: INestApplication;
  let ds: DataSource;
  let w: World;
  let admin: Session;
  let cntt: Session;
  let kt: Session;
  let yearId: string;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    w = await setupWorld(app);
    ds = w.ds;
    admin = w.admin;
    cntt = w.cntt;
    await makeUser(ds, { email: 'kt@tdc.edu.vn', unit: 'KT' });
    kt = await login(app, 'kt@tdc.edu.vn');
    yearId = (
      await as(app, admin)
        .post('/api/admin/academic-years')
        .send({ name: '2026-2027', startDate: ymd(Date.now() - 30 * DAY), endDate: ymd(Date.now() + 300 * DAY) })
        .expect(201)
    ).body.id;
  });

  async function createHonor(code = 'SV5T', o: Record<string, unknown> = {}) {
    return (
      await as(app, admin)
        .post('/api/admin/honors')
        .send({
          academicYearId: yearId,
          code,
          title: `Danh hiệu ${code}`,
          description: 'Xét tuyên dương cấp trường',
          openAt: at(-DAY),
          closeAt: at(10 * DAY),
          criteria: [
            { code: 'HOC_TOT', title: 'Học tập tốt', isRequired: true, requiresEvidence: true, maxFiles: 5, sortOrder: 1 },
            { code: 'TINH_NGUYEN', title: 'Tình nguyện tốt', isRequired: false, requiresEvidence: true, maxFiles: 5, sortOrder: 2 },
          ],
          ...o,
        })
        .expect(201)
    ).body;
  }

  it('tron luong nop -> upload <= 500KB -> tra cuu -> bo sung -> cham Dat/Chua dat -> cap lai ma -> khoa so', async () => {
    const h1 = await createHonor('SV5T');
    const h2 = await createHonor('THANH_NIEN_TIEN_TIEN');
    const c1 = h1.criteria[0].id as string;
    const c2 = h1.criteria[1].id as string;

    // 1. Public xem danh sach danh hieu dang mo
    const openRes = await request(app.getHttpServer()).get('/api/public/honors').expect(200);
    expect(openRes.headers['cache-control']).toBe('no-store');
    expect(openRes.body).toHaveLength(2);

    // 2. SV nop ho so danh hieu 1 va nhan AccessCode 8 ky tu 1 lan (chi luu HMAC trong DB)
    const mssv = '24211TM1001';
    const apply1 = await request(app.getHttpServer())
      .post('/api/public/honors/applications')
      .send({
        honorId: h1.id,
        mssv,
        fullName: 'Nguyễn Hồ Tuấn Tài',
        facultyUnitId: w.faculty,
        criteria: [
          {
            criterionId: c1,
            description: 'GPA 3.75/4.0 học kỳ 1',
            achievedOn: ymd(Date.now() - 2 * DAY),
            confirmingUnit: 'Phòng Đào tạo',
            note: 'Bảng điểm học kỳ',
          },
        ],
      })
      .expect(201);

    expect(apply1.headers['cache-control']).toBe('no-store');
    const code1 = apply1.body.accessCode as string;
    expect(code1).toMatch(/^[A-Z0-9]{8}$/);
    const app1Id = apply1.body.application.id as string;

    // DB chi luu HMAC-SHA256, khong luu ma goc
    const dbRows = await ds.query('SELECT code_hmac FROM honor_access_codes WHERE mssv = ?', [mssv]);
    expect(dbRows).toHaveLength(1);
    expect(dbRows[0].code_hmac).toMatch(/^[a-f0-9]{64}$/);
    expect(dbRows[0].code_hmac).not.toBe(code1);

    // 3. Kiem tra upload anh minh chung: > 500KB bi chan, sai dinh dang bi chan, <= 500KB thanh cong, gioi han 5 anh
    await request(app.getHttpServer())
      .post(`/api/public/honors/applications/${app1Id}/criteria/${c1}/evidence`)
      .field('mssv', mssv)
      .field('accessCode', code1)
      .attach('file', TOO_BIG_PNG, 'big.png')
      .expect(400);

    await request(app.getHttpServer())
      .post(`/api/public/honors/applications/${app1Id}/criteria/${c1}/evidence`)
      .field('mssv', mssv)
      .field('accessCode', code1)
      .attach('file', Buffer.from('not-an-image'), 'fake.png')
      .expect(400);

    const up1 = await request(app.getHttpServer())
      .post(`/api/public/honors/applications/${app1Id}/criteria/${c1}/evidence`)
      .field('mssv', mssv)
      .field('accessCode', code1)
      .attach('file', VALID_PNG, 'bangdiem.png')
      .expect(201);
    const file1Id = up1.body.id as string;
    expect(up1.body.logicalPath).toBeUndefined();

    // Kiem tra logical_path trong DB theo MSSV/nam-hoc/danh-hieu/tieu-chi
    const [evRow] = await ds.query('SELECT logical_path FROM honor_evidence_files WHERE id = ?', [file1Id]);
    expect(evRow.logical_path).toContain(`${mssv}/2026-2027/SV5T/HOC_TOT/`);

    // Toi da 5 anh / tieu chi
    for (let i = 0; i < 4; i++) {
      await request(app.getHttpServer())
        .post(`/api/public/honors/applications/${app1Id}/criteria/${c1}/evidence`)
        .field('mssv', mssv)
        .field('accessCode', code1)
        .attach('file', VALID_PNG, `extra-${i}.png`)
        .expect(201);
    }
    await request(app.getHttpServer())
      .post(`/api/public/honors/applications/${app1Id}/criteria/${c1}/evidence`)
      .field('mssv', mssv)
      .field('accessCode', code1)
      .attach('file', VALID_PNG, 'overflow.png')
      .expect(400);

    // 4. Chan trung cung 1 danh hieu; nop danh hieu thu 2 can dung AccessCode cu va khong cap lai ma moi
    await request(app.getHttpServer())
      .post('/api/public/honors/applications')
      .send({ honorId: h1.id, mssv, fullName: 'Nguyễn Hồ Tuấn Tài', facultyUnitId: w.faculty, accessCode: code1 })
      .expect(409);

    await request(app.getHttpServer())
      .post('/api/public/honors/applications')
      .send({ honorId: h2.id, mssv, fullName: 'Nguyễn Hồ Tuấn Tài', facultyUnitId: w.faculty })
      .expect(403);

    const apply2 = await request(app.getHttpServer())
      .post('/api/public/honors/applications')
      .send({ honorId: h2.id, mssv, fullName: 'Nguyễn Hồ Tuấn Tài', facultyUnitId: w.faculty, accessCode: code1 })
      .expect(201);
    expect(apply2.body.accessCode).toBeNull();
    expect(apply2.body.hasExistingAccessCode).toBe(true);

    // 5. Tra cuu bang MSSV + accessCode (no-store, loc rieng tu, xem anh can xac thuc)
    const lookupRes = await request(app.getHttpServer())
      .post('/api/public/honors/lookup')
      .send({ mssv, accessCode: code1 })
      .expect(200);
    expect(lookupRes.headers['cache-control']).toBe('no-store');
    expect(lookupRes.body.applications).toHaveLength(2);
    expect(JSON.stringify(lookupRes.body)).not.toContain('logicalPath');

    await request(app.getHttpServer()).get(`/api/public/honors/evidence/${file1Id}`).expect(401);
    const imgRes = await request(app.getHttpServer())
      .get(`/api/public/honors/evidence/${file1Id}`)
      .set('x-honor-mssv', mssv)
      .set('x-honor-access-code', code1)
      .expect(200);
    expect(imgRes.headers['cache-control']).toBe('no-store');
    expect(imgRes.headers['content-type']).toBe('image/png');

    // 6. Pham vi don vi (UnitScopeService): khoa KT khong xem/duyet/ra soat duoc ho so khoa CNTT
    await as(app, kt).get(`/api/admin/honors/applications/${app1Id}`).expect(404);
    await as(app, kt)
      .post(`/api/admin/honors/applications/${app1Id}/criteria/${c1}/review`)
      .send({ status: 'PASSED' })
      .expect(404);
    await as(app, kt)
      .post(`/api/admin/honors/applications/${app1Id}/faculty-review`)
      .send({ result: 'RECOMMEND_APPROVE' })
      .expect(404);

    // Kiem tra thong bao chuong khi SV nop ho so moi
    const adminNotifAfterSubmit = await as(app, admin).get('/api/admin/notifications').expect(200);
    expect(adminNotifAfterSubmit.body.items.some((n: any) => n.type === 'HONOR_APP_SUBMITTED')).toBe(true);

    // Khoa CNTT cham tieu chi can bo sung va ra soat NEED_SUPPLEMENT
    const revSupp = await as(app, cntt)
      .post(`/api/admin/honors/applications/${app1Id}/criteria/${c1}/review`)
      .send({ status: 'SUPPLEMENT_REQUIRED', comment: 'Ảnh bảng điểm hơi mờ, vui lòng chụp rõ con dấu.' })
      .expect(200);
    expect(revSupp.body.status).toBe('NEED_SUPPLEMENT');

    // Khong duoc chot Dat khi tieu chi bat buoc chua PASSED
    await as(app, admin)
      .post(`/api/admin/honors/applications/${app1Id}/decide`)
      .send({ decision: 'APPROVED' })
      .expect(409);

    // Doan truong cung co the tra ho so o muc toan ho so (trang thai thu 3: NEED_SUPPLEMENT)
    await as(app, admin)
      .post(`/api/admin/honors/applications/${app1Id}/decide`)
      .send({ decision: 'NEED_SUPPLEMENT', note: 'Bổ sung minh chứng bản rõ hơn' })
      .expect(200);

    const cnttNotifs = await as(app, cntt).get('/api/admin/notifications').expect(200);
    expect(cnttNotifs.body.items.some((n: any) => n.type === 'HONOR_NEED_SUPPLEMENT')).toBe(true);

    // 7. SV xem nhan xet va gui bo sung thong tin + thay the anh minh chung
    const afterRev = await request(app.getHttpServer())
      .post('/api/public/honors/lookup')
      .send({ mssv, accessCode: code1 })
      .expect(200);
    const app1View = afterRev.body.applications.find((a: any) => a.id === app1Id);
    expect(app1View.status).toBe('NEED_SUPPLEMENT');
    expect(app1View.criteria[0].entry.reviewComment).toContain('con dấu');

    await request(app.getHttpServer())
      .patch(`/api/public/honors/applications/${app1Id}/criteria/${c1}`)
      .send({
        mssv,
        accessCode: code1,
        description: 'GPA 3.75/4.0 học kỳ 1 (đã bổ sung bản rõ nét)',
        achievedOn: ymd(Date.now() - 2 * DAY),
        confirmingUnit: 'Phòng Đào tạo',
      })
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/public/honors/evidence/${file1Id}/replace`)
      .field('mssv', mssv)
      .field('accessCode', code1)
      .attach('file', VALID_PNG, 'bangdiem-ro.png')
      .expect(200);

    // Khoa CNTT duyet Dat tieu chi bat buoc + gui Khoa ra soat de xuat Dat
    await as(app, cntt)
      .post(`/api/admin/honors/applications/${app1Id}/criteria/${c1}/review`)
      .send({ status: 'PASSED' })
      .expect(200);

    const facRev = await as(app, cntt)
      .post(`/api/admin/honors/applications/${app1Id}/faculty-review`)
      .send({ result: 'RECOMMEND_APPROVE', note: 'Khoa CNTT đề xuất tuyên dương' })
      .expect(200);
    expect(facRev.body.status).toBe('UNDER_REVIEW');
    expect(facRev.body.facultyNote).toBe('Khoa CNTT đề xuất tuyên dương');
    expect(facRev.body.studentReference).toBeDefined();

    // Tieu chi khong bat buoc co the cham FAILED hoac khong nop, ho so van xet duoc
    await request(app.getHttpServer())
      .put(`/api/admin/honors/applications/${app1Id}/criteria/${c2}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ description: 'Tham gia 1 ngày', achievedOn: ymd(Date.now() - DAY), confirmingUnit: 'Đoàn khoa' })
      .expect(200);
    await as(app, cntt)
      .post(`/api/admin/honors/applications/${app1Id}/criteria/${c2}/review`)
      .send({ status: 'FAILED', comment: 'Chưa đủ số ngày tình nguyện' })
      .expect(200);

    // Doan truong chot APPROVED kem Noi dung vinh danh phuc vu CN 4
    const decided = await as(app, admin)
      .post(`/api/admin/honors/applications/${app1Id}/decide`)
      .send({
        decision: 'APPROVED',
        note: 'Đủ điều kiện tuyên dương',
        citationText: 'Đạt danh hiệu Sinh viên 5 Tốt cấp Trường năm học 2026-2027 với GPA 3.75/4.0.',
      })
      .expect(200);
    expect(decided.body.status).toBe('APPROVED');
    expect(decided.body.citationText).toContain('Sinh viên 5 Tốt');
    expect(decided.body.logs.some((l: any) => l.action === 'FACULTY_REVIEW' && l.actorName)).toBe(true);
    expect(decided.body.logs.some((l: any) => l.action === 'DECIDE' && l.toStatus === 'APPROVED')).toBe(true);

    // Cap nhat Noi dung vinh danh rieng (CN 2.3 / CN 4)
    const citUpdated = await as(app, admin)
      .patch(`/api/admin/honors/applications/${app1Id}/citation`)
      .send({ citationText: 'Thành tích xuất sắc học tập và rèn luyện năm học 2026-2027.' })
      .expect(200);
    expect(citUpdated.body.citationText).toBe('Thành tích xuất sắc học tập và rèn luyện năm học 2026-2027.');

    // Khoa khong duoc sua Noi dung vinh danh hay chot ho so
    await as(app, cntt)
      .patch(`/api/admin/honors/applications/${app1Id}/citation`)
      .send({ citationText: 'Unauthorized' })
      .expect(403);

    // Kiem tra thong bao chuong cho Khoa ra soat va Doan truong chot
    const adminNotifs = await as(app, admin).get('/api/admin/notifications').expect(200);
    expect(adminNotifs.body.items.some((n: any) => n.type === 'HONOR_FACULTY_REVIEWED')).toBe(true);
    const cnttNotifsAfterDecide = await as(app, cntt).get('/api/admin/notifications').expect(200);
    expect(cnttNotifsAfterDecide.body.items.some((n: any) => n.type === 'HONOR_DECIDED')).toBe(true);

    // 8. Cap lai ma truy cap -> ma cu mat hieu luc tren toan bo ho so cua SV
    const reissue = await as(app, admin)
      .post(`/api/admin/honors/students/${mssv}/reissue-access-code`)
      .send({ reason: 'Sinh viên xác minh qua văn phòng Đoàn xin cấp lại mã' })
      .expect(200);
    const code2 = reissue.body.accessCode as string;
    expect(code2).toMatch(/^[A-Z0-9]{8}$/);
    expect(code2).not.toBe(code1);

    await request(app.getHttpServer())
      .post('/api/public/honors/lookup')
      .send({ mssv, accessCode: code1 })
      .expect(403);

    const lookupNew = await request(app.getHttpServer())
      .post('/api/public/honors/lookup')
      .send({ mssv, accessCode: code2 })
      .expect(200);
    expect(lookupNew.body.applications).toHaveLength(2);

    // 9. Khoa so danh hieu -> chan moi thao tac dang ky / chinh sua / bo sung / duyet
    await as(app, admin).post(`/api/admin/honors/${h1.id}/lock`).expect(200);

    await request(app.getHttpServer())
      .post('/api/public/honors/applications')
      .send({ honorId: h1.id, mssv: '24211TM1999', fullName: 'Sinh viên trễ', facultyUnitId: w.faculty })
      .expect(409);

    await as(app, admin)
      .post('/api/admin/honors/applications')
      .send({ honorId: h1.id, mssv: '24211TM1998', fullName: 'Sinh viên trễ 2', facultyUnitId: w.faculty })
      .expect(409);

    await as(app, admin)
      .post(`/api/admin/honors/applications/${app1Id}/decide`)
      .send({ decision: 'REJECTED', note: 'Thử khi đã khóa sổ' })
      .expect(409);

    // 10. Chong do ma (5 lan sai khoa tam)
    for (let i = 0; i < 5; i++) {
      await request(app.getHttpServer())
        .post('/api/public/honors/lookup')
        .send({ mssv, accessCode: 'WRONG999' })
        .expect(403);
    }
    await request(app.getHttpServer())
      .post('/api/public/honors/lookup')
      .send({ mssv, accessCode: code2 })
      .expect(429);

    // 11. Tieu chi cung yeu cau anh nhung chua co anh -> bi chan 409 khi chot APPROVED; sau do cham Chua dat cho ho so 2
    const app2Id = apply2.body.application.id as string;
    const h2c1 = h2.criteria[0].id as string;
    await request(app.getHttpServer())
      .put(`/api/admin/honors/applications/${app2Id}/criteria/${h2c1}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ description: 'GPA 3.5', achievedOn: ymd(Date.now() - DAY), confirmingUnit: 'Phòng Đào tạo' })
      .expect(200);
    await as(app, cntt)
      .post(`/api/admin/honors/applications/${app2Id}/criteria/${h2c1}/review`)
      .send({ status: 'PASSED' })
      .expect(200);
    await as(app, admin)
      .post(`/api/admin/honors/applications/${app2Id}/decide`)
      .send({ decision: 'APPROVED' })
      .expect(409);

    const rej = await as(app, admin)
      .post(`/api/admin/honors/applications/${app2Id}/decide`)
      .send({ decision: 'REJECTED', note: 'Chưa đủ minh chứng' })
      .expect(200);
    expect(rej.body.status).toBe('REJECTED');

    await request(app.getHttpServer())
      .post('/api/public/honors/lookup')
      .set('Origin', 'https://evil.example')
      .send({ mssv, accessCode: code2 })
      .expect(403);
  });
});
