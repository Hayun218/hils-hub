'use client';
// 증명서 발급 창: 대상(교직원·학생) · 종류 · 용도 · (성적증명서 학년도) → 미리보기 → 발급(번호 매기고 인쇄 창).
// 관리자 직접 발급 또는 신청 승인(학생 신청은 교직원 누구나). 신청에서 열면 대상 · 종류 · 학년도는 신청대로 잠기고, 발급하면 그 신청이 '발급'으로 바뀐다.
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { schoolYear } from '@/lib/rules';
import { backdropClose, ConfirmDialog } from './ui';
import { useHub } from '@/lib/store';
import { useAuth } from '@/lib/auth';
import { getFile } from '@/lib/fileStore';
import { certBody, defaultExpectedGrad, isStaffKind, kindsFor, printCert } from '@/lib/certificates';
import { can, canApproveCert } from '@/lib/permissions';
import type { CertKind, CertRequest, CertificateIssue, HubState } from '@/lib/types';
import { toast } from '@/lib/toast';
import { eul } from '@/lib/messages';
import { defaultTeacher, optionLabel } from '@/lib/staff';
import { today as todayKst } from '@/lib/rules';

const STAFF_FIELDS = ['입사일', '생년월일', '담당업무']; // 교직원 인사 기록 칸 (lib/certificates.ts certBody missing)
const dataUrl = (b: Blob) => new Promise<string>(res => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.readAsDataURL(b); });
/** 직인 이미지(학교 정보, 파일 저장소)를 data URL로. 없으면 직인 없이 인쇄된다 */
export async function sealDataUrl(id?: string) { if (!id) return ''; try { const b = await getFile(id); return b ? await dataUrl(b) : ''; } catch { return ''; } }
/** 발급된 증명서를 그 번호 그대로 다시 인쇄 (새 번호를 쓰지 않는다, check R1 반드시 2) */
export async function reprintCert(hub: HubState, c: CertificateIssue) { printCert(hub, c, await sealDataUrl(hub.schoolInfo?.sealFileId)); }

export default function CertIssue({ init, onClose }: { init?: Partial<CertRequest>; onClose: () => void }) {
  const hub = useHub();
  const auth = useAuth();
  // 기본 대상은 학생(증명서는 학적 메뉴, manager 14:05 권장). 교직원을 정해 열 때만 교직원
  // 고를 수 있는 대상은 승인 권한대로 (canApproveCert: 학생 = 학생 증명서 발급, 교직원 = 계정 관리)
  const targets = [...(canApproveCert(auth.me, 'student') ? ['학생' as const] : []), ...(canApproveCert(auth.me, 'staff') ? ['교직원' as const] : [])];
  // 기본 대상도 고를 수 있는 대상(targets) 안에서만. 고를 대상이 없으면 창을 열지 않는다(아래 return null)
  const [target, setTarget] = useState<'교직원' | '학생'>(init?.teacherId && targets.includes('교직원') ? '교직원' : init?.studentId && targets.includes('학생') ? '학생' : targets[0] || '학생');
  // 교직원을 정해 열면 그 사람(퇴직자 경력증명서 포함), 아니면 퇴직이 아닌 첫 교직원
  const [teacherId, setTeacherId] = useState(() => init?.teacherId || defaultTeacher(hub.teachers, todayKst()));
  const [studentId, setStudentId] = useState(init?.studentId || '');
  const who = target === '교직원' ? { teacherId } : { studentId };
  const kinds = kindsFor(hub, who);
  const [kind, setKind] = useState<CertKind>(init?.kind || kinds[0] || '재직증명서');
  const [purpose, setPurpose] = useState(init?.purpose || '');
  const [year, setYear] = useState(init?.year || schoolYear());
  const [gradDate, setGradDate] = useState(() => defaultExpectedGrad(undefined, hub.calendar));
  const [issuedDate, setIssuedDate] = useState(todayKst()); // 교직원 증명서 발급일: 기본 오늘, 고칠 수 있음 (하윤 2026-12-08)
  const [seal, setSeal] = useState('');
  useEffect(() => { sealDataUrl(hub.schoolInfo?.sealFileId).then(setSeal); }, [hub.schoolInfo?.sealFileId]);
  // 신청을 승인하는 창: 대상 · 종류 · 학년도는 신청대로 잠근다(다른 종류가 필요하면 반려 후 다시 신청 · 관리자 직접 발급). 용도는 오타만 고친다
  const fromReq = !!init?.id;
  const admin = can(auth.me, 'admin');
  useEffect(() => { if (!init?.id && !kinds.includes(kind) && kinds[0]) setKind(kinds[0]); }, [kinds, kind, init?.id]);
  const ready = target === '교직원' ? !!teacherId : !!studentId;
  const body = useMemo(() => (ready && kinds.includes(kind) ? certBody(hub, { kind, ...who, purpose, year, expectedGradDate: kind === '졸업예정증명서' ? gradDate : undefined }) : null), [hub, kind, ready, purpose, year, gradDate, teacherId, studentId, target]);
  // 낼 수 있는 증명서가 하나라도 있는 학생만 (체험입학 · 문의 제외, lib/certificates.ts CERT_TARGET)
  const students = hub.students.filter(s => kindsFor(hub, { studentId: s.id }).length > 0).sort((a, b) => a.name.localeCompare(b.name));
  const [askMissing, setAskMissing] = useState(false);

  const issue = () => {
    if (!purpose.trim()) { toast('용도를 적어 주세요 (예: 대학원 입학 전형 제출용)', 'error'); return; }
    if (kind === '졸업예정증명서') {
      const st = hub.students.find(x => x.id === studentId)?.status;
      if (st !== '재학') { toast(`졸업예정증명서는 재학생만 발급합니다 (현재 ${st || '알 수 없음'})`, 'error'); return; }
      if (!gradDate) { toast('졸업 예정일을 넣어 주세요', 'error'); return; }
    }
    // 이대로는 낼 수 없는 이유(졸업예정 조건 · 성적 0건 성적증명서 등)가 있으면 어떤 종류든 막는다
    if (body?.blocked?.length) { toast(`발급할 수 없습니다: ${body.blocked.join(', ')}`, 'error'); return; }
    if (init?.id && init.kind && kind !== init.kind) { toast('신청한 종류와 다릅니다', 'error'); return; }
    // 빈 칸이 있으면 번호를 매기기 전에 화면 안 확인 창 (번호는 되돌릴 수 없다, check 학적 권장)
    if (body?.missing.length && !askMissing) { setAskMissing(true); return; }
    setAskMissing(false);
    const c = hub.addCertificate({ kind, ...who, purpose: purpose.trim(), submitTo: init?.submitTo, year: kind === '성적증명서' ? year : undefined, expectedGradDate: kind === '졸업예정증명서' ? gradDate : undefined, issuedBy: auth.me?.name, requestId: init?.id, ...(target === '교직원' ? { issuedDate } : {}) });
    printCert({ ...hub, certificates: [...(hub.certificates || []), c] }, c, seal);
    onClose();
  };

  if (!targets.length || !targets.includes(target)) return null;
  return (
    <div className="modal-bg" onClick={backdropClose(onClose)}>
      <div className="modal wide" onClick={e => e.stopPropagation()}>
        <h2>증명서 발급{init?.id && <span className="small muted"> · {init.requestedBy} 신청</span>}</h2>
        <div className="grid g2" style={{ marginTop: 12 }}>
          {/* 신청 승인 창: 대상 · 사람은 신청대로 고정 — 고르는 칸 대신 글 (manager 14:05 반드시 7) */}
          {fromReq
            ? <div className="field"><span>{target}</span><b className="cert-fixed">{target === '교직원' ? hub.teacherName(teacherId) : `${hub.students.find(x => x.id === studentId)?.name || ''} · ${hub.students.find(x => x.id === studentId)?.status || ''}`}</b></div>
            : <label className="field">대상
              <select value={target} onChange={e => setTarget(e.target.value as '교직원' | '학생')}>{targets.map(t => <option key={t}>{t}</option>)}</select>
            </label>}
          {fromReq ? <div /> : target === '교직원'
            ? <label className="field">교직원<select value={teacherId} onChange={e => setTeacherId(e.target.value)}>{hub.teachers.map(t => <option key={t.id} value={t.id}>{optionLabel(t, todayKst())}</option>)}</select></label>
            : <label className="field">학생<select value={studentId} onChange={e => setStudentId(e.target.value)}><option value="">선택</option>{students.map(s => <option key={s.id} value={s.id}>{s.name} · {s.status}</option>)}</select></label>}
          <label className="field">종류<select value={kind} onChange={e => setKind(e.target.value as CertKind)} disabled={fromReq}>{kinds.map(k => <option key={k}>{k}</option>)}</select></label>
          {kind === '성적증명서'
            ? <label className="field">학년도<select value={year} onChange={e => setYear(Number(e.target.value))} disabled={fromReq && !!init?.year}>{[0, 1, 2, 3].map(d => schoolYear() - d).map(y => <option key={y} value={y}>{y}학년도</option>)}</select></label>
            : <label className="field">용도<input value={purpose} onChange={e => setPurpose(e.target.value)} placeholder="예: 대학원 입학 전형 제출용" /></label>}
          {kind === '졸업예정증명서' && <label className="field">졸업 예정일<input type="date" value={gradDate} onChange={e => setGradDate(e.target.value)} /><span className="tiny muted">기본은 학사일정의 그해 4쿼터 끝(없으면 12월 말). 표와 증명 문장에 들어갑니다</span></label>}
          {kind === '성적증명서' && <label className="field" style={{ gridColumn: '1 / -1' }}>용도<input value={purpose} onChange={e => setPurpose(e.target.value)} placeholder="예: 편입학 서류 제출용" /></label>}
          {target === '교직원' && <label className="field">발급일<input type="date" value={issuedDate} min={`${todayKst().slice(0, 4)}-01-01`} max={todayKst()} onChange={e => setIssuedDate(e.target.value || todayKst())} /><span className="tiny muted">올해 안 오늘까지 (번호는 올해 번호)</span></label>}
          {init?.submitTo && <label className="field" style={{ gridColumn: '1 / -1' }}>제출처<input value={init.submitTo} readOnly /></label>}
        </div>
        {fromReq && ready && !kinds.includes(kind) && <div className="callout red small" style={{ marginTop: 12 }}>이 대상에게는 {kind}를 발급할 수 없습니다. 반려하고 사유를 남겨 주세요.</div>}
        {body && <>
          {!!body.blocked?.length && <div className="callout red small" style={{ marginTop: 12 }}>발급할 수 없습니다: {body.blocked.join(', ')}</div>}
          {(() => {
            // 교직원 인사 기록은 여기서 읽기만: 빈 칸은 교직원 탭 그 사람 펼침에서 채운다 (하윤 2026-12-08)
            const hr = admin && isStaffKind(kind) && teacherId ? body.missing.filter(m => STAFF_FIELDS.includes(m)) : [];
            const other = body.missing.filter(m => !hr.includes(m));
            return <>
              {hr.length > 0 && <div className="callout gold small" style={{ marginTop: 12 }}>{eul(hr.join(' · '))} 교직원 탭에서 입력해 주세요. <Link href={`/admin/staff?open=${encodeURIComponent(teacherId)}`} className="linklike" onClick={onClose}>{hub.teacherName(teacherId) || '교직원'} 인사 기록 열기 ›</Link></div>}
              {other.length > 0 && <div className="callout gold small" style={{ marginTop: 12 }}>비어 있는 칸: {other.join(', ')}. {admin ? `${isStaffKind(kind) ? '교직원 탭' : '학생 상세'}와 학교 정보에서 채우면 증명서에 들어갑니다.` : '그대로 발급하면 빈 칸으로 나갑니다. 학교 정보가 비어 있으면 관리자에게 알려 주세요.'}</div>}
            </>;
          })()}
          <table className="t small cert-kv" style={{ marginTop: 12 }}>
            <tbody>{body.rows.map(r => r.length === 4
              ? <tr key={r[0]}><th style={{ width: 110 }}>{r[0]}</th><td>{r[1] || '–'}</td><th style={{ width: 90 }}>{r[2]}</th><td>{r[3] || '–'}</td></tr>
              : <tr key={r[0]}><th style={{ width: 110 }}>{r[0]}</th><td colSpan={3}>{r[1] || '–'}</td></tr>)}</tbody>
          </table>
          {body.table && <p className="small muted">성적 {body.table.body.length}건이 표로 들어갑니다.</p>}
          {/* 아래 작은 글은 직인이 없을 때 한 줄만 (check 학적 권장) */}
          {!hub.schoolInfo?.sealFileId && <p className="tiny muted">{admin ? '직인 이미지가 없어 직인 없이 나갑니다(학교 정보에서 올립니다).' : '직인 이미지가 없어 직인 없이 나갑니다. 관리자에게 알려 주세요.'}</p>}
        </>}
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
          <button className="btn" onClick={onClose}>취소</button>
          <button className="btn primary" onClick={issue} disabled={!body || !!body.blocked?.length}>발급</button>
        </div>
        {askMissing && body && <ConfirmDialog title="빈 칸이 있는 채로 발급하시겠습니까?" ok="발급" onClose={() => setAskMissing(false)} onOk={issue}>
          <p>{body.missing.join(', ')} 칸이 비어 있습니다. 발급 후에는 번호가 매겨져 되돌릴 수 없습니다.</p>
        </ConfirmDialog>}
      </div>
    </div>
  );
}
