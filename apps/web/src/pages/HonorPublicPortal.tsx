// Cong sinh vien cong khai: bo cuc .shell + .side giong /don-vi, chia luoi can doi tren desktop va responsive tren mobile
import { FormEvent, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { LogoTrio } from '../components/Brand';
import { fmt } from '../format';
import {
  applyHonorApplication, CriterionReviewStatus, deleteHonorEvidence, Faculty, fetchHonorEvidenceBlob,
  HonorApplicationStatus, HonorApplyResult, HonorAuth, listOpenHonors, loadFaculties, lookupHonorApplications,
  PublicError, PublicHonor, PublicHonorApplication, PublicHonorApplicationCriterion, PublicHonorCriterion,
  replaceHonorEvidence, supplementHonorCriterion, uploadHonorEvidence,
} from '../publicApi';
import { compressEvidenceImage } from '../utils/imageCompress';

const APP_STATUS: Record<HonorApplicationStatus, [string, string]> = {
  SUBMITTED: ['Đã nộp', 'info'],
  UNDER_REVIEW: ['Đang xét duyệt', 'wait'],
  NEED_SUPPLEMENT: ['BỔ SUNG THÔNG TIN', 'wait'],
  APPROVED: ['Đạt danh hiệu', 'ok'],
  REJECTED: ['Chưa đạt', 'err'],
};

const CRIT_STATUS: Record<CriterionReviewStatus, [string, string]> = {
  PENDING: ['Chờ xét', 'draft'],
  PASSED: ['Đạt', 'ok'],
  FAILED: ['Chưa đạt', 'err'],
  SUPPLEMENT_REQUIRED: ['BỔ SUNG THÔNG TIN', 'wait'],
};

interface CriterionDraft {
  enabled: boolean;
  description: string;
  achievedOn: string;
  confirmingUnit: string;
  note: string;
  files: Array<{ file: File; originalBytes: number; compressedBytes: number }>;
  fileError: string;
}

function emptyDraft(required: boolean): CriterionDraft {
  return {
    enabled: required,
    description: '',
    achievedOn: '',
    confirmingUnit: '',
    note: '',
    files: [],
    fileError: '',
  };
}

function formatKb(bytes: number): string {
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

async function compressForSlot(
  selected: FileList | null,
  currentCount: number,
  maxFiles: number,
): Promise<{ accepted: Array<{ file: File; originalBytes: number; compressedBytes: number }>; error: string }> {
  if (!selected || selected.length === 0) return { accepted: [], error: '' };
  const remaining = Math.max(0, maxFiles - currentCount);
  if (remaining === 0) {
    return { accepted: [], error: `Tiêu chí chỉ cho phép tối đa ${maxFiles} ảnh minh chứng.` };
  }
  const list = Array.from(selected).slice(0, remaining);
  const accepted: Array<{ file: File; originalBytes: number; compressedBytes: number }> = [];
  const errors: string[] = [];
  if (selected.length > remaining) {
    errors.push(`Chỉ giữ ${remaining} ảnh đầu tiên do giới hạn tối đa ${maxFiles} ảnh.`);
  }
  for (const raw of list) {
    try {
      const res = await compressEvidenceImage(raw);
      accepted.push({ file: res.file, originalBytes: res.originalBytes, compressedBytes: res.compressedBytes });
    } catch (e) {
      errors.push((e as Error).message);
    }
  }
  return { accepted, error: errors.join(' ') };
}

interface HonorPortalNavState {
  tab?: 'submit' | 'lookup';
  auth?: HonorAuth;
}

export function HonorPublicPortal() {
  const loc = useLocation();
  const navState = (loc.state ?? null) as HonorPortalNavState | null;
  const [tab, setTab] = useState<'submit' | 'lookup'>(navState?.tab ?? 'submit');
  const [honors, setHonors] = useState<PublicHonor[] | null>(null);
  const [faculties, setFaculties] = useState<Faculty[]>([]);
  const [loadError, setLoadError] = useState('');
  const [prefillAuth, setPrefillAuth] = useState<HonorAuth | null>(navState?.auth ?? null);

  useEffect(() => {
    if (navState?.auth) {
      setPrefillAuth(navState.auth);
      setTab(navState.tab ?? 'lookup');
    } else if (navState?.tab) {
      setTab(navState.tab);
    }
  }, [navState]);

  useEffect(() => {
    listOpenHonors().then(setHonors).catch((e: PublicError) => setLoadError(e.message));
    loadFaculties().then(setFaculties).catch(() => {});
  }, []);

  function openLookupWith(auth: HonorAuth) {
    setPrefillAuth(auth);
    setTab('lookup');
  }

  return (
    <div className="pub shell">
      <nav className="side" aria-label="Điều hướng cổng tuyên dương">
        <div className="brand"><LogoTrio size={30} /><span>Đoàn - Hội TDC</span></div>
        <div className="group">Tuyên dương</div>
        <div role="tablist" aria-label="Chức năng cổng tuyên dương">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'submit'}
            className={`side-item${tab === 'submit' ? ' active' : ''}`}
            onClick={() => setTab('submit')}
          >
            Nộp hồ sơ
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'lookup'}
            className={`side-item${tab === 'lookup' ? ' active' : ''}`}
            onClick={() => setTab('lookup')}
          >
            Tra cứu &amp; Bổ sung
          </button>
        </div>
        <div className="group">Cán bộ</div>
        <Link to="/dang-nhap">Đăng nhập quản trị</Link>
      </nav>

      <div className="main">
        <header className="top split">
          <span className="sub" style={{ margin: 0 }}>
            Đoàn Thanh niên · Hội Sinh viên — Cổng hồ sơ tuyên dương
          </span>
          <span className="badge info">Cổng sinh viên công khai</span>
        </header>

        <main className="content wide">
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
            <div>
              <h1>{tab === 'submit' ? 'Nộp hồ sơ tuyên dương' : 'Tra cứu & Bổ sung hồ sơ'}</h1>
              <p className="sub">
                {tab === 'submit'
                  ? 'Chọn danh hiệu đang mở, khai báo tiêu chí và tải ảnh minh chứng (tự động nén ≤ 500KB) để nhận mã truy cập.'
                  : 'Nhập MSSV và mã truy cập 8 ký tự để xem nhận xét từng tiêu chí hoặc gửi bổ sung minh chứng.'}
              </p>
            </div>
          </div>

          {tab === 'submit' ? (
            <SubmitTab
              honors={honors}
              faculties={faculties}
              loadError={loadError}
              onGoLookup={openLookupWith}
            />
          ) : (
            <LookupTab initialAuth={prefillAuth} />
          )}
        </main>
      </div>
    </div>
  );
}

// ---------- Tab 1: Xem danh hieu mo, khai bao tieu chi, nen anh <= 500KB & nop ----------

function SubmitTab(p: {
  honors: PublicHonor[] | null;
  faculties: Faculty[];
  loadError: string;
  onGoLookup: (auth: HonorAuth) => void;
}) {
  const [selectedId, setSelectedId] = useState('');
  const [mssv, setMssv] = useState('');
  const [fullName, setFullName] = useState('');
  const [facultyUnitId, setFacultyUnitId] = useState('');
  const [hasExistingCode, setHasExistingCode] = useState(false);
  const [existingCode, setExistingCode] = useState('');
  const [drafts, setDrafts] = useState<Record<string, CriterionDraft>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ result: HonorApplyResult; usedCode: string; uploadWarnings: string[] } | null>(null);
  const [copied, setCopied] = useState(false);

  const selectedHonor = p.honors?.find((h) => h.id === selectedId) ?? null;

  function pickHonor(h: PublicHonor) {
    setSelectedId(h.id);
    setDone(null);
    setError('');
    setCopied(false);
    const next: Record<string, CriterionDraft> = {};
    for (const c of h.criteria) next[c.id] = emptyDraft(c.isRequired);
    setDrafts(next);
  }

  function updateDraft(criterionId: string, patch: Partial<CriterionDraft>) {
    setDrafts((prev) => ({
      ...prev,
      [criterionId]: { ...(prev[criterionId] ?? emptyDraft(false)), ...patch },
    }));
  }

  async function handleSelectFiles(c: PublicHonorCriterion, fileList: FileList | null) {
    const cur = drafts[c.id] ?? emptyDraft(c.isRequired);
    const { accepted, error: msg } = await compressForSlot(fileList, cur.files.length, Math.min(c.maxFiles || 5, 5));
    updateDraft(c.id, {
      files: [...cur.files, ...accepted],
      fileError: msg,
    });
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!selectedHonor) return;
    const cleanMssv = mssv.trim().toUpperCase();
    const cleanName = fullName.trim();
    if (!cleanMssv) return setError('Vui lòng nhập MSSV.');
    if (cleanName.length < 2) return setError('Vui lòng nhập đầy đủ họ và tên.');
    if (!facultyUnitId) return setError('Vui lòng chọn khoa của bạn.');

    const activeCriteria = selectedHonor.criteria.filter((c) => drafts[c.id]?.enabled);
    for (const c of activeCriteria) {
      const d = drafts[c.id];
      if (!d.description.trim() || !d.achievedOn || !d.confirmingUnit.trim()) {
        return setError(`Vui lòng điền đủ mô tả, ngày đạt và đơn vị xác nhận cho tiêu chí "${c.title}".`);
      }
      if (c.requiresEvidence && d.files.length === 0) {
        return setError(`Tiêu chí "${c.title}" yêu cầu tải ít nhất 1 ảnh minh chứng.`);
      }
    }

    setBusy(true);
    setError('');
    try {
      const result = await applyHonorApplication({
        honorId: selectedHonor.id,
        mssv: cleanMssv,
        fullName: cleanName,
        facultyUnitId,
        ...(hasExistingCode && existingCode.trim() ? { accessCode: existingCode.trim().toUpperCase() } : {}),
        criteria: activeCriteria.map((c) => {
          const d = drafts[c.id];
          return {
            criterionId: c.id,
            description: d.description.trim(),
            achievedOn: d.achievedOn,
            confirmingUnit: d.confirmingUnit.trim(),
            ...(d.note.trim() ? { note: d.note.trim() } : {}),
          };
        }),
      });

      const usedCode = result.accessCode ?? existingCode.trim().toUpperCase();
      const uploadWarnings: string[] = [];
      for (const c of activeCriteria) {
        const d = drafts[c.id];
        for (const item of d.files) {
          try {
            await uploadHonorEvidence(result.application.id, c.id, item.file, { mssv: cleanMssv, accessCode: usedCode });
          } catch (err) {
            uploadWarnings.push(`Ảnh "${item.file.name}" (${c.title}): ${(err as PublicError).message}`);
          }
        }
      }
      setDone({ result, usedCode, uploadWarnings });
    } catch (err) {
      const pe = err as PublicError;
      if (pe.code === 'ACCESS_CODE_REQUIRED') setHasExistingCode(true);
      setError(pe.message);
    } finally {
      setBusy(false);
    }
  }

  async function copyCode(code: string) {
    try {
      await navigator.clipboard?.writeText(code);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  if (done) {
    const code = done.result.accessCode;
    return (
      <section className="card" style={{ maxWidth: 680 }}>
        <span className="badge ok">Đã tiếp nhận hồ sơ</span>
        <h2 style={{ marginTop: 10 }}>{done.result.application.honorTitle}</h2>
        <p className="sub" style={{ marginBottom: 12 }}>
          MSSV: <span className="mono">{done.result.application.mssv}</span> · {done.result.application.fullName}
        </p>

        {code ? (
          <div className="ticket-code">
            <span>Mã truy cập hồ sơ (chỉ hiển thị một lần)</span>
            <b className="mono" data-testid="issued-access-code">{code}</b>
            <div style={{ marginTop: 10 }}>
              <button type="button" className="btn" onClick={() => copyCode(code)}>
                {copied ? 'Đã sao chép mã' : 'Sao chép mã'}
              </button>
            </div>
          </div>
        ) : (
          <div className="notice">
            Hồ sơ mới dùng chung <strong>mã truy cập 8 ký tự</strong> đã cấp cho MSSV của bạn trước đó.
          </div>
        )}

        {code && (
          <div className="notice">
            Hãy lưu lại mã này ngay để tra cứu kết quả và bổ sung minh chứng cho tất cả hồ sơ tuyên dương của bạn. Hệ thống không lưu mã gốc; nếu quên mã cần liên hệ Đoàn trường/Khoa xác minh để cấp lại.
          </div>
        )}

        {done.uploadWarnings.length > 0 && (
          <div className="error" role="alert">
            Một số ảnh chưa tải lên được: {done.uploadWarnings.join(' · ')}. Bạn có thể tải lại ở tab Tra cứu &amp; Bổ sung.
          </div>
        )}

        <div className="row" style={{ marginTop: 14 }}>
          <button
            type="button"
            className="btn primary"
            onClick={() => p.onGoLookup({ mssv: done.result.application.mssv, accessCode: done.usedCode })}
          >
            Tra cứu hồ sơ ngay
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => { setDone(null); setSelectedId(''); }}
          >
            Đăng ký danh hiệu khác
          </button>
        </div>
      </section>
    );
  }

  return (
    <>
      {p.loadError && <div className="error" role="alert">{p.loadError}</div>}
      {!p.loadError && !p.honors && <p>Đang tải danh sách danh hiệu…</p>}

      {p.honors && p.honors.length === 0 && (
        <section className="card">
          <p style={{ margin: 0 }}>Hiện chưa có danh hiệu tuyên dương nào đang mở đăng ký.</p>
        </section>
      )}

      {p.honors && p.honors.length > 0 && (
        <section className="card">
          <h2>Danh hiệu đang mở</h2>
          <div className="honor-cards">
            {p.honors.map((h) => {
              const active = h.id === selectedId;
              return (
                <div key={h.id} className={`pub-crit${active ? ' selected' : ''}`}>
                  <div className="pub-crit-head">
                    <div>
                      <strong>{h.title}</strong>
                      <div className="sub" style={{ margin: '2px 0 0' }}>
                        {h.academicYearName ? `Năm học ${h.academicYearName} · ` : ''}Hạn nộp: {fmt(h.closeAt)}
                      </div>
                    </div>
                    <span className="badge info">{h.criteria.length} tiêu chí</span>
                  </div>
                  {h.description && <p className="sub" style={{ margin: '6px 0 10px' }}>{h.description}</p>}
                  <ul className="plain" style={{ fontSize: 13, marginBottom: 14 }}>
                    {h.criteria.map((c) => (
                      <li key={c.id}>
                        • {c.title}{' '}
                        {c.isRequired && <span className="badge wait">Bắt buộc</span>}{' '}
                        {c.requiresEvidence && <span className="badge draft">Cần ảnh</span>}
                      </li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    className={active ? 'btn' : 'btn primary'}
                    style={{ marginTop: 'auto' }}
                    onClick={() => pickHonor(h)}
                  >
                    {active ? 'Đang chọn danh hiệu này' : `Đăng ký ${h.title}`}
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {selectedHonor && (
        <form className="card" onSubmit={handleSubmit}>
          <h2>Đăng ký: {selectedHonor.title}</h2>
          <p className="sub">Thông tin chung chỉ cần nhập một lần cho toàn bộ tiêu chí.</p>
          {error && <div className="error" role="alert">{error}</div>}

          <div className="honor-student-grid">
            <label className="field">
              <span>Mã số sinh viên (MSSV)</span>
              <input
                className="mono"
                required
                maxLength={20}
                placeholder="Ví dụ: 24211TM1152"
                value={mssv}
                onChange={(e) => setMssv(e.target.value)}
              />
            </label>
            <label className="field">
              <span>Họ và tên</span>
              <input
                required
                minLength={2}
                maxLength={100}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </label>
            <label className="field">
              <span>Khoa</span>
              <select required value={facultyUnitId} onChange={(e) => setFacultyUnitId(e.target.value)}>
                <option value="">Chọn khoa</option>
                {p.faculties.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
              </select>
            </label>
          </div>

          <label className="check">
            <input
              type="checkbox"
              checked={hasExistingCode}
              onChange={(e) => setHasExistingCode(e.target.checked)}
            />
            <span>Tôi đã có mã truy cập 8 ký tự từ hồ sơ trước</span>
          </label>

          {hasExistingCode && (
            <label className="field" style={{ maxWidth: 340 }}>
              <span>Mã truy cập hiện tại (8 ký tự)</span>
              <input
                className="mono"
                required
                maxLength={8}
                placeholder="Nhập mã 8 ký tự"
                value={existingCode}
                onChange={(e) => setExistingCode(e.target.value.toUpperCase())}
              />
            </label>
          )}

          <h3 style={{ margin: '18px 0 12px', fontSize: 16 }}>Khai báo minh chứng theo tiêu chí</h3>
          <div className="honor-crit-grid">
            {selectedHonor.criteria.map((c) => {
              const d = drafts[c.id] ?? emptyDraft(c.isRequired);
              const maxFiles = Math.min(c.maxFiles || 5, 5);
              return (
                <div key={c.id} className="pub-crit">
                  <div className="pub-crit-head">
                    <div>
                      <strong>{c.title}</strong>
                      {c.description && <div className="sub" style={{ margin: '2px 0 0' }}>{c.description}</div>}
                    </div>
                    <span className={`badge ${c.isRequired ? 'wait' : 'draft'}`}>
                      {c.isRequired ? 'Bắt buộc' : 'Tùy chọn'}
                    </span>
                  </div>

                  {!c.isRequired && (
                    <label className="check" style={{ marginBottom: 8 }}>
                      <input
                        type="checkbox"
                        checked={d.enabled}
                        onChange={(e) => updateDraft(c.id, { enabled: e.target.checked })}
                      />
                      <span>Khai báo tiêu chí này</span>
                    </label>
                  )}

                  {d.enabled && (
                    <>
                      <label className="field">
                        <span>Mô tả việc đáp ứng tiêu chí *</span>
                        <textarea
                          rows={3}
                          required
                          maxLength={2000}
                          placeholder="Nêu thành tích, điểm số hoặc hoạt động cụ thể…"
                          value={d.description}
                          onChange={(e) => updateDraft(c.id, { description: e.target.value })}
                        />
                      </label>
                      <div className="grid2">
                        <label className="field">
                          <span>Ngày đạt thành tích *</span>
                          <input
                            type="date"
                            required
                            value={d.achievedOn}
                            onChange={(e) => updateDraft(c.id, { achievedOn: e.target.value })}
                          />
                        </label>
                        <label className="field">
                          <span>Đơn vị xác nhận *</span>
                          <input
                            required
                            maxLength={200}
                            placeholder="Ví dụ: Phòng Đào tạo, Đoàn khoa CNTT…"
                            value={d.confirmingUnit}
                            onChange={(e) => updateDraft(c.id, { confirmingUnit: e.target.value })}
                          />
                        </label>
                      </div>
                      <label className="field">
                        <span>
                          Ảnh minh chứng {c.requiresEvidence ? '(bắt buộc, ' : '(tùy chọn, '}tự động nén ≤ 500KB, tối đa {maxFiles} ảnh)
                        </span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          multiple
                          onChange={(e) => {
                            void handleSelectFiles(c, e.target.files);
                            e.target.value = '';
                          }}
                        />
                      </label>
                      {d.fileError && <div className="error" role="alert">{d.fileError}</div>}
                      {d.files.length > 0 && (
                        <ul className="pub-crit-files">
                          {d.files.map((item, idx) => (
                            <li key={`${item.file.name}-${idx}`}>
                              <span>
                                {item.file.name} ({formatKb(item.compressedBytes)}
                                {item.compressedBytes < item.originalBytes ? ` từ ${formatKb(item.originalBytes)}` : ''})
                              </span>
                              <button
                                type="button"
                                className="link danger"
                                onClick={() =>
                                  updateDraft(c.id, { files: d.files.filter((_, i) => i !== idx), fileError: '' })
                                }
                              >
                                Xóa
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                      <label className="field" style={{ marginTop: 10, marginBottom: 0 }}>
                        <span>Ghi chú (không bắt buộc)</span>
                        <input
                          maxLength={1000}
                          value={d.note}
                          onChange={(e) => updateDraft(c.id, { note: e.target.value })}
                        />
                      </label>
                    </>
                  )}
                </div>
              );
            })}
          </div>

          <div className="row" style={{ justifyContent: 'flex-end', marginTop: 18 }}>
            <button className="btn primary" disabled={busy}>
              {busy ? 'Đang gửi hồ sơ…' : 'Nộp hồ sơ tuyên dương'}
            </button>
          </div>
        </form>
      )}
    </>
  );
}

// ---------- Tab 2: Tra cuu bang MSSV + accessCode, xem nhan xet & bo sung minh chung ----------

function LookupTab({ initialAuth }: { initialAuth: HonorAuth | null }) {
  const [mssv, setMssv] = useState(initialAuth?.mssv ?? '');
  const [accessCode, setAccessCode] = useState(initialAuth?.accessCode ?? '');
  const [apps, setApps] = useState<PublicHonorApplication[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function runLookup(targetMssv: string, targetCode: string) {
    const cleanMssv = targetMssv.trim().toUpperCase();
    const cleanCode = targetCode.trim().toUpperCase();
    if (!cleanMssv || !cleanCode) return;
    setBusy(true);
    setError('');
    try {
      const res = await lookupHonorApplications(cleanMssv, cleanCode);
      setApps(res.applications);
    } catch (err) {
      setApps(null);
      setError((err as PublicError).message);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (initialAuth?.mssv && initialAuth?.accessCode) {
      setMssv(initialAuth.mssv);
      setAccessCode(initialAuth.accessCode);
      void runLookup(initialAuth.mssv, initialAuth.accessCode);
    }
  }, [initialAuth]);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void runLookup(mssv, accessCode);
  }

  const activeAuth: HonorAuth = { mssv: mssv.trim().toUpperCase(), accessCode: accessCode.trim().toUpperCase() };

  return (
    <>
      <form className="card" onSubmit={onSubmit}>
        <h2>Tra cứu hồ sơ tuyên dương</h2>
        {error && <div className="error" role="alert">{error}</div>}
        <div className="honor-lookup-grid">
          <label className="field">
            <span>Mã số sinh viên (MSSV)</span>
            <input
              className="mono"
              required
              maxLength={20}
              placeholder="Ví dụ: 24211TM1152"
              value={mssv}
              onChange={(e) => setMssv(e.target.value)}
            />
          </label>
          <label className="field">
            <span>Mã truy cập (8 ký tự)</span>
            <input
              className="mono"
              required
              maxLength={8}
              placeholder="Nhập mã 8 ký tự"
              value={accessCode}
              onChange={(e) => setAccessCode(e.target.value.toUpperCase())}
            />
          </label>
          <button className="btn primary" style={{ padding: '11px 20px' }} disabled={busy}>
            {busy ? 'Đang tra cứu…' : 'Tra cứu hồ sơ'}
          </button>
        </div>
        <span className="hint" style={{ marginTop: 10 }}>
          Quên mã truy cập? Không thể khôi phục mã cũ theo MSSV; vui lòng liên hệ Đoàn trường hoặc Văn phòng Đoàn Khoa để xác minh và được cấp lại mã mới.
        </span>
      </form>

      {apps && apps.length === 0 && (
        <section className="card">
          <p style={{ margin: 0 }}>Chưa có hồ sơ tuyên dương nào cho MSSV này.</p>
        </section>
      )}

      {apps && apps.map((app) => (
        <ApplicationCard
          key={app.id}
          app={app}
          auth={activeAuth}
          onRefresh={() => runLookup(activeAuth.mssv, activeAuth.accessCode)}
        />
      ))}
    </>
  );
}

function ApplicationCard({
  app,
  auth,
  onRefresh,
}: {
  app: PublicHonorApplication;
  auth: HonorAuth;
  onRefresh: () => Promise<void>;
}) {
  const [label, tone] = APP_STATUS[app.status];
  return (
    <section className="card">
      <div className="pub-crit-head" style={{ marginBottom: 12 }}>
        <div>
          <h2 style={{ margin: 0 }}>{app.honorTitle}</h2>
          <div className="sub" style={{ margin: '4px 0 0' }}>
            {app.fullName} ({app.mssv}){app.facultyName ? ` · ${app.facultyName}` : ''}
          </div>
        </div>
        <span className={`badge ${tone}`}>{label}</span>
      </div>

      {app.honorLocked && (
        <div className="notice">Danh hiệu đã khóa sổ, không thể chỉnh sửa hoặc gửi bổ sung.</div>
      )}
      {app.decisionNote && (
        <div className="notice">Kết luận hội đồng: {app.decisionNote}</div>
      )}

      <div className="honor-crit-grid">
        {app.criteria.map((c) => (
          <CriterionStatusCard
            key={c.criterionId}
            app={app}
            criterion={c}
            auth={auth}
            onRefresh={onRefresh}
          />
        ))}
      </div>
    </section>
  );
}

function CriterionStatusCard({
  app,
  criterion,
  auth,
  onRefresh,
}: {
  app: PublicHonorApplication;
  criterion: PublicHonorApplicationCriterion;
  auth: HonorAuth;
  onRefresh: () => Promise<void>;
}) {
  const entry = criterion.entry;
  const status = entry?.reviewStatus ?? 'PENDING';
  const [label, tone] = CRIT_STATUS[status];
  const canEdit =
    !app.honorLocked &&
    (status === 'SUPPLEMENT_REQUIRED' || (status === 'PENDING' && app.status !== 'APPROVED' && app.status !== 'REJECTED'));

  const [editing, setEditing] = useState(status === 'SUPPLEMENT_REQUIRED');
  const [desc, setDesc] = useState(entry?.description ?? '');
  const [achievedOn, setAchievedOn] = useState(entry?.achievedOn ?? '');
  const [unit, setUnit] = useState(entry?.confirmingUnit ?? '');
  const [note, setNote] = useState(entry?.note ?? '');
  const [extraFiles, setExtraFiles] = useState<Array<{ file: File; compressedBytes: number }>>([]);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<{ id: string; url: string; name: string } | null>(null);

  useEffect(() => {
    setDesc(entry?.description ?? '');
    setAchievedOn(entry?.achievedOn ?? '');
    setUnit(entry?.confirmingUnit ?? '');
    setNote(entry?.note ?? '');
    if (status === 'SUPPLEMENT_REQUIRED') setEditing(true);
  }, [entry, status]);

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview.url);
    };
  }, [preview]);

  async function viewImage(fileId: string, name: string) {
    setErr('');
    try {
      const blob = await fetchHonorEvidenceBlob(fileId, auth);
      if (preview) URL.revokeObjectURL(preview.url);
      setPreview({ id: fileId, url: URL.createObjectURL(blob), name });
    } catch (e) {
      setErr((e as PublicError).message);
    }
  }

  async function handleExtraFiles(fileList: FileList | null) {
    const currentCount = (entry?.evidenceFiles.length ?? 0) + extraFiles.length;
    const { accepted, error: cErr } = await compressForSlot(fileList, currentCount, Math.min(criterion.maxFiles || 5, 5));
    setErr(cErr);
    if (accepted.length > 0) {
      setExtraFiles((prev) => [...prev, ...accepted.map((x) => ({ file: x.file, compressedBytes: x.compressedBytes }))]);
    }
  }

  async function handleReplace(fileId: string, fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setBusy(true);
    setErr('');
    try {
      const { file } = await compressEvidenceImage(fileList[0]);
      await replaceHonorEvidence(fileId, file, auth);
      await onRefresh();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(fileId: string) {
    setBusy(true);
    setErr('');
    try {
      await deleteHonorEvidence(fileId, auth);
      if (preview?.id === fileId) {
        URL.revokeObjectURL(preview.url);
        setPreview(null);
      }
      await onRefresh();
    } catch (e) {
      setErr((e as PublicError).message);
    } finally {
      setBusy(false);
    }
  }

  async function submitSupplement(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      await supplementHonorCriterion(app.id, criterion.criterionId, {
        ...auth,
        description: desc.trim(),
        achievedOn,
        confirmingUnit: unit.trim(),
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      for (const item of extraFiles) {
        await uploadHonorEvidence(app.id, criterion.criterionId, item.file, auth);
      }
      setExtraFiles([]);
      setMsg('Đã gửi bổ sung thông tin và minh chứng.');
      setEditing(false);
      await onRefresh();
    } catch (e) {
      setErr((e as PublicError).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="pub-crit">
      <div className="pub-crit-head">
        <strong>{criterion.title}</strong>
        <span className={`badge ${tone}`}>{label}</span>
      </div>

      {entry?.reviewComment && (
        <div className={status === 'FAILED' ? 'error' : 'notice'} role="status">
          <strong>Nhận xét:</strong> {entry.reviewComment}
        </div>
      )}

      {entry ? (
        <div style={{ fontSize: 14 }}>
          <p style={{ margin: '4px 0' }}>{entry.description}</p>
          <p className="sub" style={{ margin: '2px 0' }}>
            Ngày đạt: {entry.achievedOn} · Xác nhận: {entry.confirmingUnit}
          </p>
          {entry.note && <p className="sub" style={{ margin: '2px 0' }}>Ghi chú: {entry.note}</p>}
        </div>
      ) : (
        <p className="sub" style={{ margin: '4px 0' }}>Chưa khai báo tiêu chí này.</p>
      )}

      {entry && entry.evidenceFiles.length > 0 && (
        <ul className="pub-crit-files">
          {entry.evidenceFiles.map((f) => (
            <li key={f.id}>
              <span>{f.originalName} ({formatKb(f.sizeBytes)})</span>
              <span className="row" style={{ gap: 8 }}>
                <button type="button" className="link" onClick={() => void viewImage(f.id, f.originalName)}>
                  Xem
                </button>
                {canEdit && (
                  <>
                    <label className="link" style={{ cursor: 'pointer' }}>
                      Thay
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="sr-only"
                        onChange={(e) => {
                          void handleReplace(f.id, e.target.files);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    <button type="button" className="link danger" onClick={() => void handleDelete(f.id)}>
                      Xóa
                    </button>
                  </>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}

      {preview && (
        <div style={{ marginTop: 8 }}>
          <img className="pub-preview" src={preview.url} alt={preview.name} />
          <div>
            <button
              type="button"
              className="link"
              onClick={() => { URL.revokeObjectURL(preview.url); setPreview(null); }}
            >
              Đóng ảnh
            </button>
          </div>
        </div>
      )}

      {err && <div className="error" role="alert" style={{ marginTop: 8 }}>{err}</div>}
      {msg && <div className="notice" role="status" style={{ marginTop: 8 }}>{msg}</div>}

      {canEdit && !editing && (
        <button
          type="button"
          className="btn"
          style={{ marginTop: 10, alignSelf: 'flex-start' }}
          onClick={() => setEditing(true)}
        >
          {status === 'SUPPLEMENT_REQUIRED' ? 'Gửi bổ sung minh chứng' : 'Chỉnh sửa tiêu chí'}
        </button>
      )}

      {canEdit && editing && (
        <form onSubmit={submitSupplement} style={{ marginTop: 12 }}>
          <label className="field">
            <span>Mô tả việc đáp ứng tiêu chí *</span>
            <textarea rows={3} required maxLength={2000} value={desc} onChange={(e) => setDesc(e.target.value)} />
          </label>
          <div className="grid2">
            <label className="field">
              <span>Ngày đạt thành tích *</span>
              <input type="date" required value={achievedOn} onChange={(e) => setAchievedOn(e.target.value)} />
            </label>
            <label className="field">
              <span>Đơn vị xác nhận *</span>
              <input required maxLength={200} value={unit} onChange={(e) => setUnit(e.target.value)} />
            </label>
          </div>
          <label className="field">
            <span>Ghi chú (không bắt buộc)</span>
            <input maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          <label className="field">
            <span>Tải thêm ảnh minh chứng (nén ≤ 500KB)</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              onChange={(e) => {
                void handleExtraFiles(e.target.files);
                e.target.value = '';
              }}
            />
          </label>
          {extraFiles.length > 0 && (
            <ul className="pub-crit-files" style={{ marginBottom: 10 }}>
              {extraFiles.map((item, i) => (
                <li key={`${item.file.name}-${i}`}>
                  <span>{item.file.name} ({formatKb(item.compressedBytes)})</span>
                  <button
                    type="button"
                    className="link danger"
                    onClick={() => setExtraFiles((prev) => prev.filter((_, idx) => idx !== i))}
                  >
                    Bỏ
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="row">
            <button className="btn primary" disabled={busy}>
              {busy ? 'Đang gửi…' : 'Lưu bổ sung'}
            </button>
            <button type="button" className="btn" onClick={() => setEditing(false)}>
              Hủy
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
