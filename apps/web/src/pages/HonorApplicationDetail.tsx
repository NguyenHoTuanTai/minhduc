// Chi tiet & xet duyet ho so tuyen duong (CN 2.2, 2.3): tien trinh, doi chieu DRL/co, anh minh chung + lightbox, cham 3 trang thai, Khoa ra soat, Doan truong chot & noi dung vinh danh.
import { ChangeEvent, FormEvent, useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  api, ApiError, apiForm, CriterionReviewStatus, FacultyReviewResult, fetchBlobUrl,
  HonorApplicationCriterionDetail, HonorApplicationDetail as DetailDto, HonorDecision, HonorEvidenceFile,
} from '../api';
import { useAuth } from '../auth';
import { Dialog } from '../components/Dialog';
import { ReasonDialog } from '../components/ReasonDialog';
import {
  CRITERION_TYPE_LABEL, CriterionStatusBadge, dmy, FACULTY_REVIEW_LABEL, FLAG_LABEL, fmt,
  HONOR_APP_STATUS, HONOR_LOG_ACTION, HonorStatusBadge,
} from '../format';

const MAX_IMAGE_BYTES = 500 * 1024;
type Dlg = null | 'faculty' | 'decide' | 'reissue';

function missingHardCriteria(app: DetailDto): HonorApplicationCriterionDetail[] {
  return app.criteria.filter((c) => {
    if (!c.isRequired) return false;
    if (!c.entry || c.entry.reviewStatus !== 'PASSED') return true;
    if (c.requiresEvidence && c.entry.evidenceFiles.length === 0) return true;
    return false;
  });
}

export function HonorApplicationDetail() {
  const { id = '' } = useParams();
  const { user } = useAuth();
  const isSchool = user?.role === 'SCHOOL_ADMIN';

  const [app, setApp] = useState<DetailDto | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [dlg, setDlg] = useState<Dlg>(null);
  const [citationDraft, setCitationDraft] = useState('');
  const [citationMsg, setCitationMsg] = useState('');
  const [reissuedCode, setReissuedCode] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<{ url: string; file: HonorEvidenceFile } | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const data = await api<DetailDto>('GET', `/admin/honors/applications/${id}`);
      setApp(data);
      setCitationDraft(data.citationText ?? '');
      setError('');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Không tải được chi tiết hồ sơ.');
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!lightbox) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setLightbox(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightbox]);

  async function saveCitation(e: FormEvent) {
    e.preventDefault();
    if (!app) return;
    setBusy(true);
    setError('');
    setCitationMsg('');
    try {
      const updated = await api<DetailDto>('PATCH', `/admin/honors/applications/${app.id}/citation`, {
        citationText: citationDraft.trim() || null,
      });
      setApp(updated);
      setCitationDraft(updated.citationText ?? '');
      setCitationMsg('Đã lưu nội dung vinh danh.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không lưu được nội dung vinh danh.');
    } finally {
      setBusy(false);
    }
  }

  async function copyText(text: string, label: string) {
    try {
      await navigator.clipboard?.writeText(text);
      setNotice(`Đã sao chép ${label}.`);
    } catch {
      setNotice(`${label}: ${text}`);
    }
  }

  async function deleteEvidence(fileId: string) {
    setBusy(true);
    setError('');
    try {
      await api('DELETE', `/admin/honors/evidence/${fileId}`);
      if (lightbox?.file.id === fileId) setLightbox(null);
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Không xóa được ảnh minh chứng.');
    } finally {
      setBusy(false);
    }
  }

  if (!app) {
    return (
      <>
        {error ? <div className="error" role="alert">{error}</div> : <p>Đang tải…</p>}
        <p><Link to="/tuyen-duong">← Danh sách hồ sơ tuyên dương</Link></p>
      </>
    );
  }

  const locked = app.honorLocked;
  const hardFails = missingHardCriteria(app);
  const hardTotal = app.criteria.filter((c) => c.isRequired).length;
  const hardPassed = hardTotal - hardFails.length;
  const criterionNames = new Map(app.criteria.map((c) => [c.criterionId, `${c.code} · ${c.title}`]));
  const supplementUrl = `${window.location.origin}/nop-ho-so-tuyen-duong`;
  const ref = app.studentReference;

  // Stepper 4 buoc cua quy trinh 3 trang thai
  const stepDone1 = app.status !== 'SUBMITTED';
  const stepDone2 = Boolean(app.facultyReviewedAt) || app.status === 'APPROVED' || app.status === 'REJECTED';
  const stepDone3 = app.status === 'APPROVED' || app.status === 'REJECTED';
  const steps: Array<{ label: string; cls: string; current?: boolean }> = [
    { label: 'Đã nộp hồ sơ', cls: stepDone1 ? 'done' : 'now', current: app.status === 'SUBMITTED' },
    {
      label: app.status === 'NEED_SUPPLEMENT' ? 'Bổ sung thông tin' : 'Khoa rà soát',
      cls: app.status === 'NEED_SUPPLEMENT' ? 'warn now' : stepDone2 ? 'done' : app.status === 'UNDER_REVIEW' ? 'now' : '',
      current: app.status === 'NEED_SUPPLEMENT' || (app.status === 'UNDER_REVIEW' && !app.facultyReviewedAt),
    },
    {
      label: 'Đoàn trường xét duyệt',
      cls: stepDone3 ? 'done' : (app.status === 'UNDER_REVIEW' && app.facultyReviewedAt) ? 'now' : '',
      current: app.status === 'UNDER_REVIEW' && Boolean(app.facultyReviewedAt),
    },
    {
      label: app.status === 'REJECTED' ? 'Chưa đạt' : 'Hoàn tất (Đạt)',
      cls: app.status === 'APPROVED' ? 'done' : app.status === 'REJECTED' ? 'err' : '',
      current: app.status === 'APPROVED' || app.status === 'REJECTED',
    },
  ];

  return (
    <>
      <p><Link to="/tuyen-duong">← Danh sách hồ sơ tuyên dương</Link></p>

      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <h1 style={{ marginBottom: 4 }}>
            <span className="mono">{app.mssv}</span> · {app.fullName}
          </h1>
          <p className="sub">
            <span className="mono">{app.honorCode}</span> · {app.honorTitle}
            {app.academicYearName ? ` · ${app.academicYearName}` : ''} · {app.facultyName ?? '—'}{' '}
            <HonorStatusBadge status={app.status} />{' '}
            {locked && <span className="badge draft">Danh hiệu đã khóa sổ</span>}
          </p>
        </div>
        <div className="row">
          <button type="button" className="btn" onClick={() => copyText(supplementUrl, 'link bổ sung hồ sơ')}>
            Sao chép link bổ sung
          </button>
          {!locked && (
            <button type="button" className="btn" onClick={() => setDlg('faculty')}>
              Khoa rà soát
            </button>
          )}
          {isSchool && !locked && (
            <button type="button" className="btn primary" onClick={() => setDlg('decide')}>
              Đoàn trường chốt
            </button>
          )}
        </div>
      </div>

      {error && <div className="error" role="alert">{error}</div>}
      {notice && <div className="notice" role="status">{notice}</div>}

      {reissuedCode && (
        <div className="code-reveal" role="status">
          <b>Mã truy cập mới đã được cấp (chỉ hiển thị một lần — vui lòng gửi cho sinh viên {app.mssv}):</b>
          <div>
            <span className="code-val">{reissuedCode}</span>
            <button type="button" className="btn" onClick={() => copyText(reissuedCode, `mã truy cập ${reissuedCode}`)}>
              Sao chép mã
            </button>
          </div>
        </div>
      )}

      {app.status === 'NEED_SUPPLEMENT' && (
        <div className="error" role="status">
          <b>Hồ sơ đang yêu cầu bổ sung thông tin.</b>{' '}
          {app.decisionNote || app.facultyNote || 'Xem nhận xét ở từng tiêu chí bên dưới.'}
        </div>
      )}
      {locked && <div className="notice">Danh hiệu đã khóa sổ: chỉ xem lịch sử và minh chứng, không thể sửa hoặc đổi kết luận.</div>}

      <ol className="stepper" aria-label="Tiến trình xét duyệt">
        {steps.map((s) => (
          <li key={s.label} className={s.cls} aria-current={s.current ? 'step' : undefined}>{s.label}</li>
        ))}
      </ol>

      <div className="cols2">
        <div>
          <div className="card">
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
              <h2 style={{ margin: 0 }}>Tiêu chí &amp; minh chứng ({app.criteria.length})</h2>
              <span className="badge info">Tiêu chí cứng đạt: {hardPassed}/{hardTotal}</span>
            </div>

            {app.criteria.map((c) => (
              <CriterionBlock
                key={c.criterionId}
                appId={app.id}
                criterion={c}
                locked={locked}
                parentBusy={busy}
                onUpdated={(updated) => { setApp(updated); setError(''); }}
                onReload={load}
                onError={setError}
                onPreview={(url, file) => setLightbox({ url, file })}
                onDeleteEvidence={deleteEvidence}
              />
            ))}
          </div>
        </div>

        <div>
          <div className="card">
            <h2>Sinh viên &amp; đối chiếu điểm danh</h2>
            <dl className="kv">
              <dt>MSSV</dt><dd className="mono">{app.mssv}</dd>
              <dt>Họ tên</dt><dd>{app.fullName}</dd>
              <dt>Khoa</dt><dd>{app.facultyName ?? '—'}</dd>
              <dt>Nộp lúc</dt><dd>{fmt(app.submittedAt)}</dd>
              <dt>Mã truy cập</dt>
              <dd>
                {app.hasAccessCode ? 'Đã cấp (mã cũ chỉ xem 1 lần)' : 'Chưa có'}
                {app.accessCodeLockedUntil && (
                  <small className="hint" style={{ color: 'var(--err-fg)' }}>
                    Tạm khóa nhập sai tới {fmt(app.accessCodeLockedUntil)}
                  </small>
                )}
                {isSchool && (
                  <div style={{ marginTop: 6 }}>
                    <button type="button" className="btn" onClick={() => setDlg('reissue')}>Cấp lại mã truy cập</button>
                  </div>
                )}
              </dd>
            </dl>

            <hr style={{ border: 0, borderTop: '1px solid var(--divider)', margin: '14px 0' }} />

            {!ref && <p className="sub" style={{ margin: 0 }}>Không có dữ liệu đối chiếu.</p>}
            {ref && !ref.foundInAttendance && (
              <div className="notice" style={{ marginBottom: 0 }}>
                Sinh viên chưa có hồ sơ trong hệ thống điểm danh (chưa từng check-in sự kiện).
              </div>
            )}
            {ref && ref.foundInAttendance && (
              <>
                <div className="row" style={{ marginBottom: 10 }}>
                  <span className="badge info">Đã duyệt: {ref.attendanceCount} sự kiện</span>
                  <span className="badge ok">Tổng ĐRL: {ref.totalDrl} điểm</span>
                  {ref.profileLocked && <span className="badge wait">Hồ sơ ĐRL đang khóa</span>}
                  {ref.mergedInto && <span className="badge wait">Đã gộp vào {ref.mergedInto}</span>}
                </div>
                {ref.flagCount > 0 ? (
                  <div className="error" style={{ marginBottom: 0 }}>
                    <b>Cảnh báo điểm danh ({ref.flagCount} cờ):</b>
                    <div style={{ marginTop: 6 }}>
                      {ref.flags.map((f) => (
                        <span key={f.code} className={`flag ${f.code === 'MANUAL_ENTRY' ? 'info' : ''}`}>
                          {FLAG_LABEL[f.code] ?? f.code} × {f.count}
                        </span>
                      ))}
                    </div>
                  </div>
                ) : (
                  <p className="sub" style={{ margin: 0 }}>Không có cờ cảnh báo điểm danh.</p>
                )}
              </>
            )}
          </div>

          <div className="card citation-box">
            <h2>Nội dung vinh danh (CN 4)</h2>
            <p className="sub" style={{ marginBottom: 10 }}>
              Lưu trích dẫn thành tích tiêu biểu phục vụ xuất giấy khen và ấn phẩm tuyên dương.
            </p>
            {isSchool && !locked ? (
              <form onSubmit={saveCitation}>
                <label className="field" style={{ marginBottom: 10 }}>
                  <span>Nội dung vinh danh</span>
                  <textarea
                    rows={3}
                    maxLength={2000}
                    placeholder="Ví dụ: Đạt danh hiệu Sinh viên 5 tốt cấp Trường, tích cực trong hoạt động tình nguyện khoa CNTT..."
                    value={citationDraft}
                    onChange={(e) => { setCitationDraft(e.target.value); setCitationMsg(''); }}
                  />
                </label>
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <button type="submit" className="btn primary" disabled={busy}>Lưu nội dung vinh danh</button>
                  {citationMsg && <span className="badge ok" role="status">{citationMsg}</span>}
                </div>
              </form>
            ) : (
              <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>
                {app.citationText || <span className="sub">Chưa soạn nội dung vinh danh.</span>}
              </p>
            )}
          </div>

          <div className="card">
            <h2>Kết quả Khoa &amp; Đoàn trường</h2>
            <dl className="kv">
              <dt>Khoa rà soát</dt>
              <dd>
                {app.facultyReviewedAt ? (
                  <>
                    <b>{fmt(app.facultyReviewedAt)}</b>
                    {app.facultyNote && <div style={{ marginTop: 4 }}>{app.facultyNote}</div>}
                  </>
                ) : <span className="sub">Chưa rà soát</span>}
              </dd>
              <dt>Đoàn trường chốt</dt>
              <dd>
                {app.decidedAt ? (
                  <>
                    <HonorStatusBadge status={app.status} /> · <b>{fmt(app.decidedAt)}</b>
                    {app.decisionNote && <div style={{ marginTop: 4 }}>{app.decisionNote}</div>}
                  </>
                ) : <span className="sub">Chưa có quyết định cuối</span>}
              </dd>
            </dl>
          </div>

          <div className="card">
            <h2>Lịch sử xét duyệt ({app.logs.length})</h2>
            {app.logs.length === 0 && <p className="sub" style={{ margin: 0 }}>Chưa có lịch sử thao tác.</p>}
            <ul className="timeline">
              {[...app.logs].reverse().map((l) => (
                <li key={l.id}>
                  <div>
                    <b>{HONOR_LOG_ACTION[l.action] ?? l.action}</b>
                    {l.criterionId && criterionNames.get(l.criterionId) && (
                      <span className="sub"> · {criterionNames.get(l.criterionId)}</span>
                    )}
                  </div>
                  <div className="when">
                    {l.actorName ?? (l.actorType === 'STUDENT' ? 'Sinh viên' : 'Hệ thống')} · {fmt(l.createdAt)}
                  </div>
                  {(l.fromStatus || l.toStatus) && l.fromStatus !== l.toStatus && (
                    <div className="sub" style={{ margin: '2px 0' }}>
                      {l.fromStatus ? `${statusText(l.fromStatus)} → ` : ''}{l.toStatus ? statusText(l.toStatus) : ''}
                    </div>
                  )}
                  {l.comment && <div style={{ marginTop: 2 }}>{l.comment}</div>}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {dlg === 'faculty' && (
        <FacultyReviewDialog
          currentNote={app.facultyNote ?? ''}
          onClose={() => setDlg(null)}
          onSubmit={async (result, note) => {
            const updated = await api<DetailDto>('POST', `/admin/honors/applications/${app.id}/faculty-review`, {
              result,
              ...(note ? { note } : {}),
            });
            setApp(updated);
            setNotice(`Đã ghi nhận Khoa rà soát: ${FACULTY_REVIEW_LABEL[result]}.`);
          }}
        />
      )}

      {dlg === 'decide' && (
        <DecideDialog
          initialCitation={citationDraft}
          failedHard={hardFails}
          onClose={() => setDlg(null)}
          onSubmit={async (decision, note, citationText) => {
            const updated = await api<DetailDto>('POST', `/admin/honors/applications/${app.id}/decide`, {
              decision,
              ...(note ? { note } : {}),
              citationText: citationText || null,
            });
            setApp(updated);
            setCitationDraft(updated.citationText ?? '');
            setNotice(`Đã kết luận hồ sơ: ${HONOR_APP_STATUS[decision][0]}.`);
          }}
        />
      )}

      {dlg === 'reissue' && (
        <ReasonDialog
          title={`Cấp lại mã truy cập cho ${app.mssv}`}
          label="Lý do cấp lại mã"
          confirmText="Cấp lại mã"
          onClose={() => setDlg(null)}
          onSubmit={async (reason) => {
            const res = await api<{ mssv: string; accessCode: string }>(
              'POST',
              `/admin/honors/students/${app.mssv}/reissue-access-code`,
              { reason },
            );
            setReissuedCode(res.accessCode);
            await load();
          }}
        />
      )}

      {lightbox && (
        <div
          className="overlay"
          role="dialog"
          aria-modal="true"
          aria-label={`Xem ảnh ${lightbox.file.originalName}`}
          onClick={(e) => { if (e.target === e.currentTarget) setLightbox(null); }}
        >
          <div className="lightbox-box">
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <div>
                <b>{lightbox.file.originalName}</b>
                <span className="sub">
                  {' '}· {Math.max(1, Math.round(lightbox.file.sizeBytes / 1024))} KB ·{' '}
                  {lightbox.file.uploadedByType === 'STUDENT' ? 'Sinh viên tải lên' : 'Cán bộ tải lên'} · {fmt(lightbox.file.createdAt)}
                </span>
              </div>
              <div className="row">
                <a className="btn" href={lightbox.url} download={lightbox.file.originalName}>Tải xuống</a>
                <button type="button" className="btn primary" onClick={() => setLightbox(null)}>Đóng</button>
              </div>
            </div>
            <img className="lightbox-img" src={lightbox.url} alt={lightbox.file.originalName} />
          </div>
        </div>
      )}
    </>
  );
}

function statusText(code: string): string {
  return (HONOR_APP_STATUS as Record<string, [string, string]>)[code]?.[0]
    ?? (code === 'PASSED' ? 'Đạt' : code === 'FAILED' ? 'Chưa đạt' : code === 'SUPPLEMENT_REQUIRED' ? 'Bổ sung thông tin' : code === 'PENDING' ? 'Chờ chấm' : code);
}

interface CriterionBlockProps {
  appId: string;
  criterion: HonorApplicationCriterionDetail;
  locked: boolean;
  parentBusy: boolean;
  onUpdated: (app: DetailDto) => void;
  onReload: () => Promise<void>;
  onError: (msg: string) => void;
  onPreview: (url: string, file: HonorEvidenceFile) => void;
  onDeleteEvidence: (fileId: string) => Promise<void>;
}

function CriterionBlock({
  appId, criterion: c, locked, parentBusy, onUpdated, onReload, onError, onPreview, onDeleteEvidence,
}: CriterionBlockProps) {
  const entry = c.entry;
  const [reviewStatus, setReviewStatus] = useState<Exclude<CriterionReviewStatus, 'PENDING'>>(
    entry && entry.reviewStatus !== 'PENDING' ? entry.reviewStatus : 'PASSED',
  );
  const [comment, setComment] = useState(entry?.reviewComment ?? '');
  const [localErr, setLocalErr] = useState('');
  const [busy, setBusy] = useState(false);

  const [editingEntry, setEditingEntry] = useState(false);
  const [description, setDescription] = useState(entry?.description ?? '');
  const [achievedOn, setAchievedOn] = useState(entry?.achievedOn ?? '');
  const [confirmingUnit, setConfirmingUnit] = useState(entry?.confirmingUnit ?? '');
  const [entryNote, setEntryNote] = useState(entry?.note ?? '');

  useEffect(() => {
    if (!entry) return;
    setReviewStatus(entry.reviewStatus !== 'PENDING' ? entry.reviewStatus : 'PASSED');
    setComment(entry.reviewComment ?? '');
    setDescription(entry.description);
    setAchievedOn(entry.achievedOn);
    setConfirmingUnit(entry.confirmingUnit);
    setEntryNote(entry.note ?? '');
  }, [entry]);

  async function submitReview(e: FormEvent) {
    e.preventDefault();
    if (reviewStatus !== 'PASSED' && !comment.trim()) {
      setLocalErr('Cần nhập nhận xét khi chấm Chưa đạt hoặc Bổ sung thông tin.');
      return;
    }
    setBusy(true);
    setLocalErr('');
    onError('');
    try {
      const updated = await api<DetailDto>(
        'POST',
        `/admin/honors/applications/${appId}/criteria/${c.criterionId}/review`,
        { status: reviewStatus, ...(comment.trim() ? { comment: comment.trim() } : {}) },
      );
      onUpdated(updated);
    } catch (err) {
      setLocalErr(err instanceof ApiError ? err.message : 'Không lưu được kết quả chấm tiêu chí.');
    } finally {
      setBusy(false);
    }
  }

  async function saveEntry(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setLocalErr('');
    try {
      const updated = await api<DetailDto>(
        'PUT',
        `/admin/honors/applications/${appId}/criteria/${c.criterionId}`,
        {
          description: description.trim(),
          achievedOn,
          confirmingUnit: confirmingUnit.trim(),
          note: entryNote.trim() || null,
        },
      );
      setEditingEntry(false);
      onUpdated(updated);
    } catch (err) {
      setLocalErr(err instanceof ApiError ? err.message : 'Không lưu được thông tin tiêu chí.');
    } finally {
      setBusy(false);
    }
  }

  async function handleUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_IMAGE_BYTES) {
      setLocalErr('Ảnh minh chứng vượt quá 500KB. Vui lòng chọn ảnh nhẹ hơn.');
      return;
    }
    setBusy(true);
    setLocalErr('');
    try {
      const form = new FormData();
      form.append('file', file);
      await apiForm('POST', `/admin/honors/applications/${appId}/criteria/${c.criterionId}/evidence`, form);
      await onReload();
    } catch (err) {
      setLocalErr(err instanceof ApiError ? err.message : 'Không tải lên được ảnh minh chứng.');
    } finally {
      setBusy(false);
    }
  }

  const disabled = busy || parentBusy;

  return (
    <section className="honor-criterion" aria-label={`Tiêu chí ${c.code}`}>
      <div className="honor-criterion-head">
        <div>
          <b><span className="mono">{c.code}</span> · {c.title}</b>
          <div style={{ marginTop: 4 }} className="row">
            <span className={`badge ${c.isRequired ? 'info' : 'draft'}`}>
              {c.isRequired ? 'Tiêu chí cứng' : 'Khuyến khích'}
            </span>
            {c.requiresEvidence && <span className="badge wait">Cần ảnh minh chứng</span>}
            <span className="badge draft">{CRITERION_TYPE_LABEL[c.type]}</span>
          </div>
        </div>
        <div>
          {entry ? <CriterionStatusBadge status={entry.reviewStatus} /> : <span className="badge draft">Chưa khai báo</span>}
        </div>
      </div>

      {c.criterionDescription && <p className="sub" style={{ marginBottom: 8 }}>{c.criterionDescription}</p>}

      {localErr && <div className="error" role="alert">{localErr}</div>}

      {!entry && !editingEntry && (
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span className="sub" style={{ margin: 0 }}>Sinh viên chưa khai báo tiêu chí này.</span>
          {!locked && (
            <button type="button" className="btn" onClick={() => setEditingEntry(true)}>+ Nhập hộ thông tin</button>
          )}
        </div>
      )}

      {editingEntry && (
        <form onSubmit={saveEntry} className="honor-review-box" style={{ marginBottom: 10 }}>
          <label className="field">
            <span>Mô tả thành tích / đáp ứng *</span>
            <textarea rows={2} required value={description} onChange={(e) => setDescription(e.target.value)} />
          </label>
          <div className="grid2">
            <label className="field">
              <span>Ngày đạt *</span>
              <input type="date" required value={achievedOn} onChange={(e) => setAchievedOn(e.target.value)} />
            </label>
            <label className="field">
              <span>Đơn vị xác nhận *</span>
              <input required value={confirmingUnit} onChange={(e) => setConfirmingUnit(e.target.value)} />
            </label>
          </div>
          <label className="field">
            <span>Ghi chú thêm</span>
            <input value={entryNote} onChange={(e) => setEntryNote(e.target.value)} />
          </label>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn" onClick={() => setEditingEntry(false)}>Hủy</button>
            <button type="submit" className="btn primary" disabled={disabled}>Lưu khai báo</button>
          </div>
        </form>
      )}

      {entry && !editingEntry && (
        <>
          <dl className="kv" style={{ marginBottom: 10 }}>
            <dt>Khai báo</dt><dd>{entry.description}</dd>
            <dt>Ngày đạt</dt><dd>{dmy(entry.achievedOn)}</dd>
            <dt>Đơn vị xác nhận</dt><dd>{entry.confirmingUnit}</dd>
            {entry.note && <><dt>Ghi chú SV</dt><dd>{entry.note}</dd></>}
          </dl>

          <div style={{ marginBottom: 10 }}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <b style={{ fontSize: 14 }}>Ảnh minh chứng ({entry.evidenceFiles.length}/{c.maxFiles})</b>
              <div className="row">
                {!locked && (
                  <button type="button" className="link" onClick={() => setEditingEntry(true)}>Sửa nội dung</button>
                )}
                {!locked && entry.evidenceFiles.length < c.maxFiles && (
                  <label className="btn" style={{ padding: '5px 10px', fontSize: 13 }}>
                    + Tải ảnh
                    <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={handleUpload} disabled={disabled} />
                  </label>
                )}
              </div>
            </div>
            {entry.evidenceFiles.length === 0 ? (
              <p className="sub" style={{ margin: '4px 0 0' }}>
                {c.requiresEvidence ? 'Chưa có ảnh minh chứng (bắt buộc để chốt Đạt).' : 'Chưa có ảnh minh chứng.'}
              </p>
            ) : (
              <div className="evidence-grid">
                {entry.evidenceFiles.map((f) => (
                  <EvidenceThumb
                    key={f.id}
                    file={f}
                    canDelete={!locked && !disabled}
                    onPreview={onPreview}
                    onDelete={() => onDeleteEvidence(f.id)}
                  />
                ))}
              </div>
            )}
          </div>

          {!locked ? (
            <form onSubmit={submitReview} className="honor-review-box">
              <div className="review-pills" role="group" aria-label={`Trạng thái tiêu chí ${c.code}`}>
                <button
                  type="button"
                  className={`review-pill ok${reviewStatus === 'PASSED' ? ' on' : ''}`}
                  aria-pressed={reviewStatus === 'PASSED'}
                  onClick={() => { setReviewStatus('PASSED'); setLocalErr(''); }}
                >
                  Đạt
                </button>
                <button
                  type="button"
                  className={`review-pill wait${reviewStatus === 'SUPPLEMENT_REQUIRED' ? ' on' : ''}`}
                  aria-pressed={reviewStatus === 'SUPPLEMENT_REQUIRED'}
                  onClick={() => { setReviewStatus('SUPPLEMENT_REQUIRED'); setLocalErr(''); }}
                >
                  Bổ sung thông tin
                </button>
                <button
                  type="button"
                  className={`review-pill err${reviewStatus === 'FAILED' ? ' on' : ''}`}
                  aria-pressed={reviewStatus === 'FAILED'}
                  onClick={() => { setReviewStatus('FAILED'); setLocalErr(''); }}
                >
                  Chưa đạt
                </button>
              </div>
              <div className="row" style={{ alignItems: 'flex-end' }}>
                <label className="field" style={{ flex: 1, marginBottom: 0 }}>
                  <span>Nhận xét tiêu chí {reviewStatus !== 'PASSED' ? '*' : '(không bắt buộc)'}</span>
                  <input
                    value={comment}
                    maxLength={1000}
                    placeholder="Nhận xét chi tiết gửi Khoa / Sinh viên"
                    onChange={(e) => setComment(e.target.value)}
                  />
                </label>
                <button type="submit" className="btn primary" disabled={disabled}>Lưu đánh giá</button>
              </div>
              {entry.reviewedAt && (
                <small className="hint">Cập nhật chấm gần nhất lúc {fmt(entry.reviewedAt)}.</small>
              )}
            </form>
          ) : (
            entry.reviewComment && (
              <div className="honor-review-box">
                <b>Nhận xét:</b> {entry.reviewComment}
              </div>
            )
          )}
        </>
      )}
    </section>
  );
}

function EvidenceThumb({
  file, canDelete, onPreview, onDelete,
}: {
  file: HonorEvidenceFile;
  canDelete: boolean;
  onPreview: (url: string, file: HonorEvidenceFile) => void;
  onDelete: () => void;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let created: string | null = null;
    fetchBlobUrl(`/admin/honors/evidence/${file.id}`)
      .then((u) => {
        if (cancelled) {
          URL.revokeObjectURL?.(u);
          return;
        }
        created = u;
        setUrl(u);
        setFailed(false);
      })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => {
      cancelled = true;
      if (created) URL.revokeObjectURL?.(created);
    };
  }, [file.id]);

  return (
    <div className="evidence-item">
      <button
        type="button"
        className="evidence-thumb"
        disabled={!url}
        aria-label={`Phóng to ${file.originalName}`}
        onClick={() => url && onPreview(url, file)}
      >
        {url && <img src={url} alt={file.originalName} />}
        {!url && <span className="sub" style={{ fontSize: 12 }}>{failed ? 'Lỗi tải ảnh' : 'Đang tải…'}</span>}
      </button>
      <div className="evidence-name" title={file.originalName}>{file.originalName}</div>
      {canDelete && (
        <button type="button" className="link danger" style={{ fontSize: 12, textAlign: 'left' }} onClick={onDelete}>
          Xóa ảnh
        </button>
      )}
    </div>
  );
}

function FacultyReviewDialog({
  currentNote, onClose, onSubmit,
}: {
  currentNote: string;
  onClose: () => void;
  onSubmit: (result: FacultyReviewResult, note: string) => Promise<void>;
}) {
  const [result, setResult] = useState<FacultyReviewResult>('RECOMMEND_APPROVE');
  const [note, setNote] = useState(currentNote);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const needNote = result !== 'RECOMMEND_APPROVE';

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (needNote && !note.trim()) {
      setError('Cần nhập ghi chú khi đề xuất Chưa đạt hoặc Yêu cầu bổ sung.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onSubmit(result, note.trim());
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không gửi được kết quả rà soát.');
      setBusy(false);
    }
  }

  return (
    <Dialog title="Khoa rà soát hồ sơ" onClose={onClose}>
      <form onSubmit={submit}>
        {error && <div className="error" role="alert">{error}</div>}
        {(['RECOMMEND_APPROVE', 'NEED_SUPPLEMENT', 'RECOMMEND_REJECT'] as const).map((k) => (
          <label key={k} className="check">
            <input type="radio" name="facultyResult" value={k} checked={result === k} onChange={() => setResult(k)} />
            <span>{FACULTY_REVIEW_LABEL[k]}</span>
          </label>
        ))}
        <label className="field">
          <span>Ghi chú rà soát{needNote ? ' *' : ' (không bắt buộc)'}</span>
          <textarea rows={3} maxLength={1000} required={needNote} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn" onClick={onClose}>Hủy</button>
          <button type="submit" className="btn primary" disabled={busy || (needNote && !note.trim())}>
            {busy ? 'Đang gửi…' : 'Gửi kết quả rà soát'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function DecideDialog({
  initialCitation, failedHard, onClose, onSubmit,
}: {
  initialCitation: string;
  failedHard: HonorApplicationCriterionDetail[];
  onClose: () => void;
  onSubmit: (decision: HonorDecision, note: string, citationText: string) => Promise<void>;
}) {
  const [decision, setDecision] = useState<HonorDecision>(failedHard.length === 0 ? 'APPROVED' : 'NEED_SUPPLEMENT');
  const [note, setNote] = useState('');
  const [citationText, setCitationText] = useState(initialCitation);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const needNote = decision !== 'APPROVED';

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (needNote && !note.trim()) {
      setError('Cần nhập nhận xét khi kết luận Chưa đạt hoặc Yêu cầu bổ sung.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onSubmit(decision, note.trim(), citationText.trim());
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không lưu được quyết định.');
      setBusy(false);
    }
  }

  return (
    <Dialog title="Đoàn trường xét duyệt & chốt hồ sơ" onClose={onClose}>
      <form onSubmit={submit}>
        {error && <div className="error" role="alert">{error}</div>}
        <label className="check">
          <input type="radio" name="decision" value="APPROVED" checked={decision === 'APPROVED'} onChange={() => setDecision('APPROVED')} />
          <span>Đạt — Công nhận danh hiệu</span>
        </label>
        <label className="check">
          <input type="radio" name="decision" value="NEED_SUPPLEMENT" checked={decision === 'NEED_SUPPLEMENT'} onChange={() => setDecision('NEED_SUPPLEMENT')} />
          <span>Bổ sung thông tin — Yêu cầu hoàn thiện</span>
        </label>
        <label className="check">
          <input type="radio" name="decision" value="REJECTED" checked={decision === 'REJECTED'} onChange={() => setDecision('REJECTED')} />
          <span>Chưa đạt — Không công nhận danh hiệu</span>
        </label>

        {decision === 'APPROVED' && failedHard.length > 0 && (
          <div className="error">
            Còn {failedHard.length} tiêu chí cứng chưa đạt hoặc thiếu ảnh minh chứng: {failedHard.map((c) => c.title).join(', ')}.
          </div>
        )}

        <label className="field">
          <span>Nhận xét kết luận{needNote ? ' *' : ' (không bắt buộc)'}</span>
          <textarea rows={3} maxLength={1000} required={needNote} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        <label className="field">
          <span>Nội dung vinh danh (CN 4 — giấy khen / ấn phẩm)</span>
          <textarea rows={2} maxLength={2000} value={citationText} onChange={(e) => setCitationText(e.target.value)} />
        </label>
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn" onClick={onClose}>Hủy</button>
          <button type="submit" className="btn primary" disabled={busy || (needNote && !note.trim())}>
            {busy ? 'Đang lưu…' : 'Xác nhận quyết định'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
