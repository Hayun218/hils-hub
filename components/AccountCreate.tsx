'use client';
// 계정 만들기 (운영 모드, 관리자): 아이디 + 첫 비밀번호. 만든 사람은 첫 로그인 때 비밀번호를 바꾼다 (app/api/accounts).
import { ask } from '@/components/ui';
import { askDo } from '@/lib/messages';
import { useState } from 'react';
import { backdropClose } from './ui';
import { useAuth } from '@/lib/auth';
import { useHub } from '@/lib/store';
import { PERMISSIONS, STAFF_ROLES, canAssignRole, canGrant, permissionsForRole, roleDesc } from '@/lib/permissions';
import type { Account, Permission, StaffAccountRole } from '@/lib/types';
import { toast } from '@/lib/toast';
import { optionLabel, pickable } from '@/lib/staff';
import { today as todayKst } from '@/lib/rules';

/** 읽기 쉬운 첫 비밀번호 (헷갈리는 글자 0·O·1·l 빼고 10자) */
export const makePassword = () => {
  const c = 'abcdefghjkmnpqrstuvwxyz23456789';
  const r = crypto.getRandomValues(new Uint32Array(10));
  return Array.from(r, x => c[x % c.length]).join('');
};

type AuthApi = ReturnType<typeof useAuth>;
export async function resetPassword(auth: AuthApi, a: Account) {
  const pw = makePassword();
  if (!await ask(askDo(`${a.name} 계정의 비밀번호를 새 첫 비밀번호로 바꾸시겠습니까?`, '바꾸기', '다음 로그인 때 본인이 다시 바꿉니다.'))) return;
  const r = await fetch('/api/accounts', { method: 'PATCH', headers: { 'content-type': 'application/json', authorization: `Bearer ${await auth.token()}` }, body: JSON.stringify({ id: a.id, password: pw }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { toast(j.error || '바꾸지 못했습니다', 'error'); return; }
  await auth.reloadAccounts();
  prompt(`새 첫 비밀번호입니다. ${a.name}에게 직접 전해 주세요 (다시 볼 수 없습니다).`, pw);
}

/** fixedTeacherId: 교직원 펼침에서 열면 그 교직원으로 고정(이름 · 연결 교사 잠금, 만든 계정은 저절로 연결) */
export default function AccountCreate({ role, studentId, defaultName, fixedTeacherId, onClose }: { role: 'staff' | 'student'; studentId?: string; defaultName?: string; fixedTeacherId?: string; onClose: () => void }) {
  const auth = useAuth();
  const hub = useHub();
  const [name, setName] = useState(defaultName || '');
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState(makePassword());
  const [sid, setSid] = useState(studentId || '');
  const [teacherId, setTeacherId] = useState(fixedTeacherId || '');
  // 역할을 고르면 그 역할 기본 권한으로 채우고, 아래 칸에서 관리자가 하나씩 다시 켜고 끈다 (관리자 표시는 그대로 남김)
  const [staffRole, setStaffRole] = useState<StaffAccountRole>('교사');
  const [perms, setPerms] = useState<Permission[]>(role === 'staff' ? permissionsForRole('교사') : []);
  // 관리자 역할 · 관리자 표시는 관리자만 줄 수 있다 (canAssignRole · canGrant)
  const pickRole = (r: StaffAccountRole) => { if (!canAssignRole(auth.me, r)) return; setStaffRole(r); setPerms(permissionsForRole(r)); };
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState('');
  const students = hub.students.filter(s => s.status === '재학' || s.status === '체험입학');

  const save = async () => {
    setBusy(true);
    const r = await fetch('/api/accounts', {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${await auth.token()}` },
      body: JSON.stringify({ loginId, name, password, role, permissions: perms, staffRole: role === 'staff' ? staffRole : undefined, teacherId: teacherId || undefined, studentId: role === 'student' ? sid : undefined }),
    });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { toast(j.error || '만들지 못했습니다', 'error'); return; }
    if (j.warning) toast(j.warning, 'error');
    await auth.reloadAccounts();
    setDone(`아이디 ${loginId.trim().toLowerCase()} · 첫 비밀번호 ${password}`);
  };

  return (
    <div className="modal-bg" onClick={backdropClose(onClose)}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <h2>{role === 'student' ? '학생' : '교직원'} 계정 만들기</h2>
        {done ? <>
          <p className="small">계정을 만들었습니다. 아래 내용을 본인에게 직접 전해 주세요. 첫 로그인 때 비밀번호를 바꿉니다. 이 창을 닫으면 비밀번호를 다시 볼 수 없습니다.</p>
          <div className="callout gold"><b>{done}</b></div>
          <div className="row" style={{ justifyContent: 'flex-end', marginTop: 16 }}><button className="btn primary" onClick={onClose}>닫기</button></div>
        </> : <>
          <div className="grid g2" style={{ marginTop: 12 }}>
            {role === 'student'
              ? <label className="field">학생<select value={sid} onChange={e => { setSid(e.target.value); setName(students.find(s => s.id === e.target.value)?.name || ''); }}><option value="">선택</option>{students.map(s => <option key={s.id} value={s.id}>{s.name} ({s.classGroup || s.schoolLevel})</option>)}</select></label>
              : fixedTeacherId ? <div className="field"><span>이름</span><b>{name}</b></div> : <label className="field">이름<input value={name} onChange={e => setName(e.target.value)} /></label>}
            <label className="field">아이디<input value={loginId} onChange={e => setLoginId(e.target.value.replace(/\s/g, ''))} placeholder="영문·숫자 (예: hils2027a)" autoCapitalize="none" /></label>
            <label className="field">첫 비밀번호<input value={password} onChange={e => setPassword(e.target.value)} /></label>
            {role === 'staff' && <label className="field">역할<select value={staffRole} onChange={e => pickRole(e.target.value as StaffAccountRole)}>{STAFF_ROLES.map(r => <option key={r} value={r} disabled={!canAssignRole(auth.me, r)}>{r}</option>)}</select><span className="tiny muted">{roleDesc(staffRole)}</span></label>}
            {role === 'staff' && !fixedTeacherId && <label className="field">연결할 교사<select value={teacherId} onChange={e => setTeacherId(e.target.value)}><option value="">연결 안 함</option>{pickable(hub.teachers, todayKst(), teacherId).map(t => <option key={t.id} value={t.id}>{optionLabel(t, todayKst())}</option>)}</select></label>}
          </div>
          {role === 'staff' && (
            <div className="export-cols">
              <span className="filter-label">권한</span>
              {PERMISSIONS.map(p => (
                <label key={p.key} className={`export-col${perms.includes(p.key) ? ' on' : ''}`} title={p.desc}>
                  <input type="checkbox" checked={perms.includes(p.key)} disabled={!canGrant(auth.me, p.key)} onChange={e => setPerms(e.target.checked ? [...perms, p.key] : perms.filter(x => x !== p.key))} />{p.label}
                </label>
              ))}
            </div>
          )}
          <div className="row" style={{ justifyContent: 'flex-end', marginTop: 18 }}>
            <button className="btn" onClick={onClose}>취소</button>
            <button className="btn primary" onClick={save} disabled={busy || !loginId.trim() || !name.trim() || password.length < 8 || (role === 'student' && !sid)}>{busy ? '만드는 중…' : '만들기'}</button>
          </div>
        </>}
      </div>
    </div>
  );
}
