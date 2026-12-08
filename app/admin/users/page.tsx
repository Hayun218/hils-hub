'use client';
// 계정 · 권한: 교직원(가입 승인·권한·교사 연결)과 학생(학생 계정 만들기·비밀번호 초기화). 학생 계정은 운영 모드(Supabase)에서만.
import { ask } from '@/components/ui';
import { askRemove, askDo } from '@/lib/messages';
import { useState } from 'react';
import { useAuth } from '@/lib/auth';
import { useHub } from '@/lib/store';
import { PERMISSIONS, TEACHER_PERMISSIONS, can } from '@/lib/permissions';
import type { Account, Permission } from '@/lib/types';
import { PageHead, Badge, ListTabs } from '@/components/ui';
import AccountCreate, { resetPassword } from '@/components/AccountCreate';
import { toast } from '@/lib/toast';
import { optionLabel, pickable } from '@/lib/staff';
import { today as todayKst } from '@/lib/rules';

const TONE = { 대기: 'gold', 승인: 'green', 거절: 'red' } as const;

export default function UsersPage() {
  const auth = useAuth();
  const hub = useHub();
  const [tab, setTab] = useState<'교직원' | '학생'>('교직원');
  const [creating, setCreating] = useState<null | { role: 'staff' | 'student'; studentId?: string; name?: string }>(null);
  if (!can(auth.me, 'admin')) {
    return <div className="page flat"><PageHead title="계정 · 권한" /><div className="callout red">관리자만 볼 수 있습니다.</div></div>;
  }
  const order = { 대기: 0, 승인: 1, 거절: 2 };
  const staff = auth.accounts.filter(a => a.role !== 'student');
  const studentAccounts = auth.accounts.filter(a => a.role === 'student');
  const list = [...staff].sort((a, b) => order[a.status] - order[b.status] || a.createdAt.localeCompare(b.createdAt));
  const pending = list.filter(a => a.status === '대기').length;
  const admins = auth.accounts.filter(a => a.status === '승인' && a.permissions.includes('admin'));

  const toggle = (a: Account, p: Permission, on: boolean) => {
    if (p === 'admin' && !on && admins.length === 1 && admins[0].id === a.id) {
      toast('관리자가 한 명뿐이라 관리자 권한을 끌 수 없습니다. 다른 사람에게 먼저 관리자 권한을 주세요.', 'error');
      return;
    }
    auth.setPermissions(a.id, on ? [...a.permissions, p] : a.permissions.filter(x => x !== p));
  };

  const linkNew = (a: Account) => {
    const t = hub.addTeacher({ name: a.name, subjects: [], areas: [] });
    auth.linkTeacher(a.id, t.id);
  };

  return (
    <div className="page flat">
      <PageHead
        title="계정 · 권한"
        right={auth.cloud && <button className="btn primary" onClick={() => setCreating({ role: tab === '학생' ? 'student' : 'staff' })}>+ {tab} 계정 만들기</button>}
      />
      <ListTabs items={[{ key: '교직원' as const, count: staff.length }, { key: '학생' as const, count: studentAccounts.length }]} value={tab} onChange={setTab} />

      {tab === '학생' ? <StudentAccounts onCreate={(studentId, name) => setCreating({ role: 'student', studentId, name })} /> : <>
      {pending > 0 && <p className="summary-line"><span className="over">승인 대기 <b>{pending}</b>명</span></p>}
      <div className="card no-line" style={{ padding: 0, overflowX: 'auto' }}>
        <table className="t m-rows">
          <thead>
            <tr>
              <th>이름</th><th>상태</th><th>연결된 교사</th>
              {PERMISSIONS.map(p => <th key={p.key} className={`perm-th${p.label.length > 6 ? ' long' : ''}`} title={p.desc} style={{ textAlign: 'center' }}>{p.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {list.map(a => {
              const isMe = a.id === auth.me?.id;
              const isAdmin = a.permissions.includes('admin');
              return (
                <tr key={a.id}>
                  <td>
                    <b>{a.name}</b>{isMe && <span className="tiny muted"> (나)</span>}
                    <div className="tiny muted">{a.email} · {a.createdAt.slice(0, 10)} 가입</div>
                    {auth.cloud && !isMe && a.status === '승인' && <button className="linklike tiny" onClick={() => resetPassword(auth, a)}>비밀번호 초기화</button>}
                  </td>
                  <td className="m-line" style={{ whiteSpace: 'nowrap' }}>
                    <Badge tone={TONE[a.status]}>{a.status}</Badge>
                    <div className="row" style={{ marginTop: 6, gap: 6 }}>
                      {a.status !== '승인' && <button className="btn sm primary" onClick={() => { auth.setStatus(a.id, '승인'); if (!a.permissions.length) auth.setPermissions(a.id, TEACHER_PERMISSIONS); }}>승인</button>}
                      {a.status === '대기' && <button className="btn sm" onClick={() => auth.setStatus(a.id, '거절')}>거절</button>}
                      {a.status === '승인' && !isMe && <button className="btn sm" onClick={async () => { if (await ask(askDo(`${a.name} 계정의 승인을 취소하시겠습니까?`, '승인 취소', '다시 로그인할 수 없게 됩니다.'))) auth.setStatus(a.id, '대기'); }}>승인 취소</button>}
                      {a.status === '거절' && <button className="btn sm" onClick={async () => { if (await ask(askRemove(`${a.name} 계정`))) auth.removeAccount(a.id); }}>삭제</button>}
                    </div>
                  </td>
                  <td data-label="연결된 교사">
                    {/* "새 교사로 등록"은 Select의 마지막 항목 (버튼이 Select 옆 · 아래에 붙어 칸이 넓어지던 것, check 권장) */}
                    <select className="input compact link-select" value={a.teacherId || ''} onChange={e => { if (e.target.value === '__new') linkNew(a); else auth.linkTeacher(a.id, e.target.value || undefined); }} aria-label={`${a.name} 교사 연결`}>
                      <option value="">연결 안 함</option>
                      {pickable(hub.teachers, todayKst(), a.teacherId).map(t => <option key={t.id} value={t.id}>{optionLabel(t, todayKst())}</option>)}
                      {!a.teacherId && <option value="__new">+ 새 교사로 등록</option>}
                    </select>
                  </td>
                  {PERMISSIONS.map(p => (
                    <td key={p.key} style={{ textAlign: 'center' }} data-label={p.label}>
                      <input
                        type="checkbox"
                        aria-label={`${a.name} ${p.label}`}
                        checked={a.permissions.includes(p.key) || (p.key !== 'admin' && isAdmin)}
                        disabled={a.status !== '승인' || (p.key !== 'admin' && isAdmin)}
                        onChange={e => toggle(a, p.key, e.target.checked)}
                      />
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <h3>권한 설명</h3>
        <table className="t small">
          <tbody>{PERMISSIONS.map(p => <tr key={p.key}><td style={{ width: 140 }}><b>{p.label}</b></td><td>{p.desc}</td></tr>)}</tbody>
        </table>
        <p className="tiny muted" style={{ marginBottom: 0 }}>
          {auth.cloud ? '승인된 교직원만 학교 데이터를 읽고 쓸 수 있습니다 (Supabase RLS). 학생 계정은 본인 화면만 봅니다.' : '시안 단계에서는 관리자·학칙 편집 권한만 화면에서 막습니다. 나머지 권한은 Supabase 연결 때 RLS로 함께 적용합니다.'}
        </p>
      </div>
      </>}
      {creating && <AccountCreate role={creating.role} studentId={creating.studentId} defaultName={creating.name} onClose={() => setCreating(null)} />}
    </div>
  );
}

/** 학생 계정: 재학생마다 계정 있음/없음, 만들기·비밀번호 초기화·삭제 */
function StudentAccounts({ onCreate }: { onCreate: (studentId: string, name: string) => void }) {
  const auth = useAuth();
  const hub = useHub();
  const students = hub.students.filter(s => s.status === '재학' || s.status === '체험입학').sort((a, b) => b.birthYear - a.birthYear || a.name.localeCompare(b.name));
  if (!auth.cloud) return <div className="callout">학생 계정은 Supabase 연결 뒤에 만듭니다.</div>;
  return (
    <div className="card no-line" style={{ padding: 0, overflowX: 'auto' }}>
      <table className="t m-rows">
        <thead><tr><th>학생</th><th>반</th><th>아이디</th><th>상태</th><th /></tr></thead>
        <tbody>{students.map(s => {
          const a = auth.accounts.find(x => x.role === 'student' && x.studentId === s.id);
          return (
            <tr key={s.id}>
              <td><b>{s.name}</b></td>
              <td className="small">{s.classGroup || s.schoolLevel}</td>
              <td className="small">{a ? a.email : <span className="muted">없음</span>}</td>
              <td className="m-end">{a ? <Badge tone={a.mustChangePassword ? 'gold' : 'green'}>{a.mustChangePassword ? '첫 로그인 전' : '사용 중'}</Badge> : <span className="tiny muted">-</span>}</td>
              <td className="m-line" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                {a ? <>
                  <button className="btn sm" onClick={() => resetPassword(auth, a)}>비밀번호 초기화</button>{' '}
                  <button className="btn sm warn" onClick={async () => { if (await ask(askRemove(`${s.name} 학생 계정`, { extra: '학생 기록은 그대로 남습니다.' }))) auth.removeAccount(a.id); }}>계정 삭제</button>
                </> : <button className="btn sm primary" onClick={() => onCreate(s.id, s.name)}>계정 만들기</button>}
              </td>
            </tr>
          );
        })}</tbody>
      </table>
    </div>
  );
}
