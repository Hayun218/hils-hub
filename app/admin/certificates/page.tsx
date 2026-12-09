'use client';
// 증명서 발급 (행정관리): 교직원(재직·경력)·학생(재학·졸업·수료·성적) 증명서를 신청받아 관리자가 발급한다.
// 관리자: 신청 처리 · 직접 발급 · 발급 대장 · 학교 정보(기관명·주소·연혁·직인). 교직원: 본인 증명서 신청과 처리 상태.
import { useRef, useState } from 'react';
import Link from 'next/link';
import { useHub } from '@/lib/store';
import { useAuth } from '@/lib/auth';
import { can, canApproveCert } from '@/lib/permissions';
import { STAFF_KINDS, kindsFor, koDate, rejectRequest } from '@/lib/certificates';
import type { CertKind, CertRequest, CertificateIssue } from '@/lib/types';
import { PageHead, ListTabs, Badge, backdropClose, EmptyState } from '@/components/ui';
import { toast } from '@/lib/toast';
import CertIssue, { reprintCert } from '@/components/CertIssue';
import { SchoolInfoPanel } from '@/components/StaffHR';

type Tab = '신청' | '발급 대장' | '학교 정보' | '내 신청';
const TONE = { 신청: 'gold', 발급: 'green', 반려: 'line' } as const;

export default function CertificatesPage() {
  const hub = useHub();
  const auth = useAuth();
  const admin = can(auth.me, 'admin'); // 학교 정보(직인 · 기관 정보)는 관리자만
  // 승인 · 발급은 종류별로 (개발자 12/9): 학생 증명서 = 학생 증명서 발급 권한(교사 · 학교장), 교직원 증명서 = 계정 관리 권한(학교장). 관리자는 모두
  const canStudent = canApproveCert(auth.me, 'student');
  const canStaff = canApproveCert(auth.me, 'staff');
  const approver = canStudent || canStaff;
  const [tab, setTab] = useState<Tab>(approver ? '신청' : '내 신청');
  const [issuing, setIssuing] = useState<Partial<CertRequest> | null>(null);
  const [more, setMore] = useState(false);
  const [rejecting, setRejecting] = useState<CertRequest | null>(null);
  const mayDecide = (r: { studentId?: string; teacherId?: string }) => (r.studentId ? canStudent : canStaff);
  // 신청 목록: 처리할 수 있는 종류만 (학생 신청 · 교직원 신청)
  const reqs = [...(hub.certRequests || [])].filter(mayDecide).sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
  const pending = reqs.filter(r => r.status === '신청');
  // 발급 대장도 처리할 수 있는 종류만, 최근 것부터
  const ledger = (hub.certificates || []).filter(mayDecide).sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));
  const name = (r: { teacherId?: string; studentId?: string }) => (r.teacherId ? hub.teacherName(r.teacherId) : hub.students.find(s => s.id === r.studentId)?.name || '');

  return (
    <div className="page flat">
      <PageHead title="증명서"
        right={!approver ? undefined : tab === '학교 정보' ? <button className="btn" onClick={() => setTab('신청')}>← 돌아가기</button> : <>
          <button className="btn primary" onClick={() => setIssuing({})}>직접 발급</button>
          {/* 학교 정보(직인 · 주소 · 시작 번호)는 처음 한 번 넣는 설정이라 ⋯ (check 목록 4 L-1) */}
          {admin && <div className="more">
            <button className="btn icon" onClick={() => setMore(!more)} aria-label="더보기" aria-expanded={more}>⋯</button>
            {more && <div className="more-menu" onMouseLeave={() => setMore(false)} onClick={() => setMore(false)}>
              <button onClick={() => setTab('학교 정보')}>학교 정보 <span className="tiny muted">· 직인 · 주소 · 시작 번호</span></button>
            </div>}
          </div>}
        </>} />
      {tab !== '학교 정보' && <ListTabs items={[
        ...(approver ? [{ key: '신청' as Tab, label: canStaff ? '요청' : '학생 요청', count: pending.length }, { key: '발급 대장' as Tab, count: ledger.length }] : []),
        ...(!admin ? [{ key: '내 신청' as Tab, label: '내 증명서 요청' }] : []),
      ]} value={tab} onChange={setTab} />}

      {tab === '신청' && (reqs.length ? (
        <div className="card no-line" style={{ padding: 0, overflowX: 'auto' }}>
          <table className="t t-2line m-rows">
            <thead><tr><th>요청일</th><th>대상</th><th>종류</th><th>용도</th><th>요청한 사람</th><th>상태</th><th /></tr></thead>
            <tbody>{reqs.map(r => (
              <tr key={r.id}>
                <td className="small">{r.requestedAt.slice(0, 10)}</td>
                <td className="m-main"><b>{name(r)}</b> <span className="tiny muted">{r.teacherId ? '교직원' : '학생'}</span></td>
                <td>{r.kind}{r.year ? ` (${r.year})` : ''}</td>
                <td className="small">{r.purpose}{r.submitTo ? ` · ${r.submitTo}` : ''}</td>
                <td className="small" data-label="요청">{r.requestedBy}</td>
                <td className="m-end"><Badge tone={TONE[r.status]}>{r.status === '신청' ? '요청' : r.status}</Badge>{r.certNo && <div className="tiny muted">{r.certNo}</div>}{r.note && <div className="tiny muted">사유: {r.note}</div>}{r.decidedBy && <div className="tiny muted">{r.decidedBy} · {r.decidedAt?.slice(5, 10).replace('-', '/')}</div>}</td>
                <td className="m-line" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{r.status === '신청' && mayDecide(r) && <>
                  <button className="btn sm" onClick={() => setIssuing(r)}>{r.studentId ? '승인 · 발급' : '발급'}</button>{' '}
                  <button className="btn sm" onClick={() => setRejecting(r)}>반려</button>
                </>}{r.status === '발급' && (() => { const c = (hub.certificates || []).find(x => x.id === r.certificateId); return c && <button className="btn sm" title={`${c.no} 그대로 다시 인쇄합니다`} onClick={() => reprintCert(hub, c)}>다시 인쇄</button>; })()}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : <EmptyState>{canStaff ? '아직 요청이 없습니다. 교직원은 마이페이지, 학생은 학생 화면에서 요청합니다.' : '아직 학생 요청이 없습니다. 학생은 학생 화면 "요청"에서 요청합니다.'}</EmptyState>)}
      {tab === '발급 대장' && approver && <Ledger certs={ledger} />}
      {tab === '내 신청' && <MyRequests head={false} />}
      {rejecting && <RejectDialog r={rejecting} by={auth.me?.name || ''} onClose={() => setRejecting(null)} />}
      {tab === '학교 정보' && admin && <SchoolInfoPanel />}
      {issuing && <CertIssue init={issuing} onClose={() => setIssuing(null)} />}
    </div>
  );
}

function Ledger({ certs }: { certs: CertificateIssue[] }) {
  const hub = useHub();
  return certs.length ? (
    <div className="card no-line" style={{ padding: 0, overflowX: 'auto' }}>
      <table className="t m-rows">
        <thead><tr><th>발급번호</th><th>종류</th><th>대상</th><th>용도</th><th>발급일</th><th>발급자</th><th /></tr></thead>
        <tbody>{certs.map(c => (
          <tr key={c.id}><td className="m-end">{c.no}</td><td>{c.kind}{c.year ? ` (${c.year})` : ''}</td><td className="m-main">{c.teacherId ? hub.teacherName(c.teacherId) : hub.students.find(s => s.id === c.studentId)?.name}</td><td className="small">{c.purpose}</td><td className="small">{koDate(c.issuedAt.slice(0, 10))}</td><td className="small" data-label="발급">{c.issuedBy}</td><td className="m-line" style={{ textAlign: 'right' }}><button className="btn sm" onClick={() => reprintCert(hub, c)}>다시 인쇄</button></td></tr>
        ))}</tbody>
      </table>
    </div>
  ) : <EmptyState>아직 발급한 증명서가 없습니다.</EmptyState>;
}

/** 반려: 화면 안 창에서 사유를 적어야 반려된다 (오더 C, prompt 없앰) */
function RejectDialog({ r, by, onClose }: { r: CertRequest; by: string; onClose: () => void }) {
  const hub = useHub();
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const who = r.teacherId ? hub.teacherName(r.teacherId) : hub.students.find(s => s.id === r.studentId)?.name || '';
  const save = () => {
    // 빠진 칸 = 단추는 늘 눌리고 칸 아래 한 줄 + 포커스 (패턴 4-1, check 학적 권장)
    if (!note.trim()) { setErr('반려 사유를 적으세요'); noteRef.current?.focus(); return; }
    const out = rejectRequest(r, note, by, new Date().toISOString());
    if ('error' in out) { toast(out.error, 'error'); return; }
    hub.saveCertRequest(out); toast('증명서 요청을 반려했습니다', 'ok'); onClose();
  };
  return (
    <div className="modal-bg" onClick={backdropClose(onClose)}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <h2>반려 <span className="small muted">· {who} · {r.kind}</span></h2>
        <label className="field" style={{ marginTop: 12 }}>반려 사유 (요청한 사람에게 보입니다)
          <textarea ref={noteRef} rows={3} value={note} onChange={e => { setNote(e.target.value); setErr(''); }} aria-invalid={!!err} placeholder="예: 제출처를 정확히 적어 다시 요청해 주세요" autoFocus />
          {err && <span className="field-err" role="alert">{err}</span>}
        </label>
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
          <button className="btn" onClick={onClose}>취소</button>
          <button className="btn primary" onClick={save}>반려</button>
        </div>
      </div>
    </div>
  );
}

/** 교직원 본인 신청 */
function MyRequests({ head = true }: { head?: boolean }) {
  const hub = useHub();
  const auth = useAuth();
  const tid = auth.me?.teacherId;
  const kinds: CertKind[] = tid ? kindsFor(hub, { teacherId: tid }) : STAFF_KINDS;
  const [kind, setKind] = useState<CertKind>(kinds[0]);
  const [purpose, setPurpose] = useState('');
  const [submitTo, setSubmitTo] = useState('');
  const mine = (hub.certRequests || []).filter(r => r.teacherId && r.teacherId === tid).sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
  const send = () => {
    hub.saveCertRequest({ id: hub.newId('cr'), kind, teacherId: tid, purpose: purpose.trim(), submitTo: submitTo.trim() || undefined, requestedBy: auth.me?.name || '', requestedAt: new Date().toISOString(), status: '신청' });
    setPurpose(''); setSubmitTo('');
  };
  return (
    <div className={head ? 'page flat' : ''}>
      {head && <PageHead title="증명서 요청" />}
      {!tid ? <div className="callout">이 계정과 이어진 교직원을 찾지 못했습니다. {can(auth.me, 'accounts') ? <Link href="/admin/staff">교직원 화면</Link> : '관리자에게 교직원 화면'}에서 계정 연결을 {can(auth.me, 'accounts') ? '해 주세요' : '부탁해 주세요'}.</div> : <>
        <div className="rec-add">
          <select className="input compact" value={kind} onChange={e => setKind(e.target.value as CertKind)}>{kinds.map(k => <option key={k}>{k}</option>)}</select>
          <input className="input compact rec-add-title" value={purpose} onChange={e => setPurpose(e.target.value)} placeholder="용도 (예: 대학원 입학 전형 제출용)" />
          <input className="input compact rec-add-url" value={submitTo} onChange={e => setSubmitTo(e.target.value)} placeholder="제출처 (선택)" />
          <button className="btn sm primary" onClick={send} disabled={!purpose.trim()}>요청</button>
        </div>
        {mine.length ? <ul className="gr-list">{mine.map(r => (
          <li key={r.id}><span className="rec-date">{r.requestedAt.slice(0, 10)}</span><span className="rec-title">{r.kind} · {r.purpose}</span><span className="rec-files"><Badge tone={TONE[r.status]}>{r.status === '신청' ? '요청' : r.status}</Badge>{r.note && <span className="tiny muted">{r.note}</span>}</span><span /></li>
        ))}</ul> : <EmptyState>요청한 증명서가 없습니다.</EmptyState>}
      </>}
    </div>
  );
}
