'use client';
// 증명서 발급 (행정관리): 교직원(재직·경력)·학생(재학·졸업·수료·성적) 증명서를 신청받아 관리자가 발급한다.
// 관리자: 신청 처리 · 직접 발급 · 발급 대장 · 학교 정보(기관명·주소·연혁·직인). 교직원: 본인 증명서 신청과 처리 상태.
import { useState } from 'react';
import { useHub } from '@/lib/store';
import { useAuth } from '@/lib/auth';
import { can } from '@/lib/permissions';
import { STAFF_KINDS, kindsFor, koDate } from '@/lib/certificates';
import type { CertKind, CertRequest } from '@/lib/types';
import { PageHead, ListTabs, Badge } from '@/components/ui';
import CertIssue from '@/components/CertIssue';
import { SchoolInfoPanel } from '@/components/StaffHR';

type Tab = '신청' | '발급 대장' | '학교 정보';
const TONE = { 신청: 'gold', 발급: 'green', 반려: 'line' } as const;

export default function CertificatesPage() {
  const hub = useHub();
  const auth = useAuth();
  const admin = can(auth.me, 'admin');
  const [tab, setTab] = useState<Tab>('신청');
  const [issuing, setIssuing] = useState<Partial<CertRequest> | null>(null);
  const [more, setMore] = useState(false);
  const reqs = [...(hub.certRequests || [])].sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
  const pending = reqs.filter(r => r.status === '신청');
  const name = (r: { teacherId?: string; studentId?: string }) => (r.teacherId ? hub.teacherName(r.teacherId) : hub.students.find(s => s.id === r.studentId)?.name || '');

  if (!admin) return <MyRequests />;
  return (
    <div className="page flat">
      <PageHead title="증명서"
        desc="신청을 확인해 발급하거나 바로 발급합니다."
        right={tab === '학교 정보' ? <button className="btn" onClick={() => setTab('신청')}>← 돌아가기</button> : <>
          <button className="btn primary" onClick={() => setIssuing({})}>직접 발급</button>
          {/* 학교 정보(직인 · 주소 · 시작 번호)는 처음 한 번 넣는 설정이라 ⋯ (check 목록 4 L-1) */}
          <div className="more">
            <button className="btn icon" onClick={() => setMore(!more)} aria-label="더보기" aria-expanded={more}>⋯</button>
            {more && <div className="more-menu" onMouseLeave={() => setMore(false)} onClick={() => setMore(false)}>
              <button onClick={() => setTab('학교 정보')}>학교 정보 <span className="tiny muted">· 직인 · 주소 · 시작 번호</span></button>
            </div>}
          </div>
        </>} />
      {tab !== '학교 정보' && <ListTabs items={[{ key: '신청' as Tab, label: '신청', count: pending.length }, { key: '발급 대장' as Tab, count: (hub.certificates || []).length }]} value={tab} onChange={setTab} />}

      {tab === '신청' && (reqs.length ? (
        <div className="card no-line" style={{ padding: 0, overflowX: 'auto' }}>
          <table className="t">
            <thead><tr><th>신청일</th><th>대상</th><th>종류</th><th>용도</th><th>신청한 사람</th><th>상태</th><th /></tr></thead>
            <tbody>{reqs.map(r => (
              <tr key={r.id}>
                <td className="small">{r.requestedAt.slice(0, 10)}</td>
                <td><b>{name(r)}</b> <span className="tiny muted">{r.teacherId ? '교직원' : '학생'}</span></td>
                <td>{r.kind}{r.year ? ` (${r.year})` : ''}</td>
                <td className="small">{r.purpose}{r.submitTo ? ` · ${r.submitTo}` : ''}</td>
                <td className="small">{r.requestedBy}</td>
                <td><Badge tone={TONE[r.status]}>{r.status}</Badge>{r.note && <div className="tiny muted">{r.note}</div>}</td>
                <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{r.status === '신청' && <>
                  <button className="btn sm primary" onClick={() => setIssuing(r)}>발급</button>{' '}
                  <button className="btn sm" onClick={() => { const note = prompt('반려 사유 (신청한 사람에게 보입니다)'); if (note !== null) hub.saveCertRequest({ ...r, status: '반려', note }); }}>반려</button>
                </>}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : <p className="rec-empty">아직 신청이 없습니다. 교직원은 마이페이지, 학생은 학생 화면에서 신청합니다.</p>)}
      {tab === '발급 대장' && <Ledger />}
      {tab === '학교 정보' && <SchoolInfoPanel />}
      {issuing && <CertIssue init={issuing} onClose={() => setIssuing(null)} />}
    </div>
  );
}

function Ledger() {
  const hub = useHub();
  const certs = [...(hub.certificates || [])].sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));
  return certs.length ? (
    <div className="card no-line" style={{ padding: 0, overflowX: 'auto' }}>
      <table className="t">
        <thead><tr><th>발급번호</th><th>종류</th><th>대상</th><th>용도</th><th>발급일</th><th>발급자</th></tr></thead>
        <tbody>{certs.map(c => (
          <tr key={c.id}><td>{c.no}</td><td>{c.kind}{c.year ? ` (${c.year})` : ''}</td><td>{c.teacherId ? hub.teacherName(c.teacherId) : hub.students.find(s => s.id === c.studentId)?.name}</td><td className="small">{c.purpose}</td><td className="small">{koDate(c.issuedAt.slice(0, 10))}</td><td className="small">{c.issuedBy}</td></tr>
        ))}</tbody>
      </table>
    </div>
  ) : <p className="rec-empty">아직 발급한 증명서가 없습니다.</p>;
}

/** 교직원 본인 신청 */
function MyRequests() {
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
    <div className="page flat">
      <PageHead title="증명서 신청" desc="재직·경력증명서를 신청하면 관리자가 발급합니다." />
      {!tid ? <div className="callout">이 계정은 교직원 명단과 연결되어 있지 않습니다. 관리자에게 계정 · 권한에서 교사 연결을 부탁하세요.</div> : <>
        <div className="rec-add">
          <select className="input compact" value={kind} onChange={e => setKind(e.target.value as CertKind)}>{kinds.map(k => <option key={k}>{k}</option>)}</select>
          <input className="input compact rec-add-title" value={purpose} onChange={e => setPurpose(e.target.value)} placeholder="용도 (예: 대학원 입학 전형 제출용)" />
          <input className="input compact rec-add-url" value={submitTo} onChange={e => setSubmitTo(e.target.value)} placeholder="제출처 (선택)" />
          <button className="btn sm primary" onClick={send} disabled={!purpose.trim()}>신청</button>
        </div>
        {mine.length ? <ul className="gr-list">{mine.map(r => (
          <li key={r.id}><span className="rec-date">{r.requestedAt.slice(0, 10)}</span><span className="rec-title">{r.kind} · {r.purpose}</span><span className="rec-files"><Badge tone={TONE[r.status]}>{r.status}</Badge>{r.note && <span className="tiny muted">{r.note}</span>}</span><span /></li>
        ))}</ul> : <p className="rec-empty">신청한 증명서가 없습니다.</p>}
      </>}
    </div>
  );
}
