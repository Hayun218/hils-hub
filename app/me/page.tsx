'use client';
// 마이페이지 (교직원): 내 정보 · 비밀번호 변경 · 내 증명서 신청 · 로그아웃. 오른쪽 위 프로필 → "마이페이지" (사용자 결정 2026-12-03).
// 다른 사람의 계정 · 권한은 "계정" 탭(관리자)에서 다룬다.
import Link from 'next/link';
import { HOMEROOM_ON } from '@/lib/homeroom';
import { useState } from 'react';
import { useAuth } from '@/lib/auth';
import { useHub } from '@/lib/store';
import { PERMISSIONS, can } from '@/lib/permissions';
import { PageHead, EmptyState } from '@/components/ui';
import { toast } from '@/lib/toast';
import { roleLabel } from '@/lib/staff';

export default function MyPage() {
  const auth = useAuth();
  const hub = useHub();
  const me = auth.me;
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [pwErr, setPwErr] = useState('');
  const [cert, setCert] = useState<{ kind: '재직증명서' | '경력증명서'; purpose: string }>({ kind: '재직증명서', purpose: '' });
  if (!me) return null;
  const teacher = hub.teachers.find(t => t.id === me.teacherId);
  const homeroom = teacher ? hub.students.filter(s => s.status === '재학' && s.homeroom === teacher.id) : [];
  const isAdmin = can(me, 'admin');
  const perms = isAdmin ? ['관리자 (모든 권한)'] : PERMISSIONS.filter(p => p.key !== 'admin' && me.permissions.includes(p.key)).map(p => p.label);
  const myReqs = (hub.certRequests || []).filter(r => (me.teacherId ? r.teacherId === me.teacherId : r.requestedBy === me.name)).sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));

  const change = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pw !== pw2) { setPwErr('두 비밀번호가 다릅니다'); return; }
    setBusy(true);
    const r = await auth.changePassword(pw);
    setBusy(false);
    if (r.ok) { toast(r.message, 'ok'); setPw(''); setPw2(''); setPwErr(''); }
    else setPwErr(r.message);
  };

  return (
    <div className="page flat">
      <PageHead title="마이페이지" right={<button className="btn" onClick={auth.logout}>로그아웃</button>} />

      <section className="me-sec">
        <h2>내 정보</h2>
        <dl className="me-dl">
          <dt>이름</dt><dd>{me.name}</dd>
          <dt>아이디</dt><dd>{me.email}</dd>
          <dt>역할</dt><dd>{isAdmin ? '관리자(운영자)' : '교사'}{teacher?.role && teacher.role !== '교사' ? ` · ${roleLabel(teacher.role)}` : ''}</dd>
          <dt>권한</dt><dd>{perms.join(', ') || <span className="muted">없음 · 관리자에게 요청하세요</span>}</dd>
          {HOMEROOM_ON && <><dt>담임</dt><dd>{teacher?.homeroomFor ? `${teacher.homeroomFor} 담임 · 학생 ${homeroom.length}명` : <span className="muted">-</span>}</dd></>}
          <dt>과목</dt><dd>{teacher?.subjects.join(', ') || <span className="muted">-</span>}</dd>
        </dl>
        {!teacher && <p className="small muted">이 계정과 이어진 교직원을 찾지 못했습니다. {can(auth.me, 'accounts') ? <><Link href="/admin/staff">교직원 화면</Link>에서 계정을 연결해 주세요.</> : '관리자에게 교직원 화면에서 계정 연결을 부탁해 주세요.'}</p>}
      </section>

      <section className="me-sec">
        <h2>비밀번호 변경</h2>
        {auth.cloud ? (
          <form className="me-form" onSubmit={change}>
            <label className="field">새 비밀번호<input className="input" type="password" value={pw} onChange={e => { setPw(e.target.value); setPwErr(''); }} autoComplete="new-password" minLength={8} required /></label>
            <label className="field">한 번 더<input className="input" type="password" value={pw2} onChange={e => { setPw2(e.target.value); setPwErr(''); }} autoComplete="new-password" minLength={8} required /></label>
            <p className="small muted" style={{ margin: 0 }}>8자 이상.</p>
            {pwErr && <div className="callout small red">{pwErr}</div>}
            <div><button className="btn primary" type="submit" disabled={busy}>비밀번호 변경</button></div>
          </form>
        ) : <p className="small muted">시안 모드에서는 비밀번호를 바꾸지 않습니다. 운영 서버에서 바꿀 수 있습니다.</p>}
      </section>

      <section className="me-sec">
        <div className="spread"><h2>내 증명서</h2>{isAdmin && <Link className="small" href="/admin/certificates">발급 화면으로</Link>}</div>
        {me.teacherId ? (
          <div className="row me-cert">
            <select className="input" value={cert.kind} onChange={e => setCert({ ...cert, kind: e.target.value as '재직증명서' | '경력증명서' })} aria-label="종류"><option>재직증명서</option><option>경력증명서</option></select>
            <input className="input" value={cert.purpose} onChange={e => setCert({ ...cert, purpose: e.target.value })} placeholder="용도 (예: 은행 제출)" aria-label="용도" />
            <button className="btn" disabled={!cert.purpose.trim()} onClick={() => {
              hub.saveCertRequest({ id: `cr${Date.now().toString(36)}`, kind: cert.kind, teacherId: me.teacherId, purpose: cert.purpose.trim(), requestedBy: me.name, requestedAt: new Date().toISOString(), status: '신청' });
              setCert({ ...cert, purpose: '' }); toast('증명서를 요청했습니다. 관리자가 발급합니다', 'ok');
            }}>요청</button>
          </div>
        ) : <p className="small muted">교직원 명단과 연결된 계정만 증명서를 요청할 수 있습니다. 관리자에게 계정 연결을 요청하세요.</p>}
        {myReqs.length ? (
          <table className="t m-rows">
            <thead><tr><th>요청일</th><th>종류</th><th>용도</th><th>상태</th></tr></thead>
            <tbody>{myReqs.map(r => <tr key={r.id}><td>{r.requestedAt.slice(0, 10)}</td><td className="m-main">{r.kind}</td><td>{r.purpose}</td><td className="m-end">{r.status === '신청' ? '요청' : r.status}</td></tr>)}</tbody>
          </table>
        ) : <EmptyState>요청한 증명서가 없습니다.</EmptyState>}
      </section>
    </div>
  );
}
