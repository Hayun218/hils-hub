'use client';
// 교직원 탭 펼침 「인사 기록」(StaffHrFields) · 증명서 탭(StaffCerts: 교직원 증명서 발급 · 발급 대장).
// 교직원 > 학교 정보 · 발급 대장: 증명서에 들어가는 기관명·주소·연혁·직인, 지금까지 낸 증명서.
import { useState } from 'react';
import { useAuth } from '@/lib/auth';
import { PERMISSIONS, STAFF_ROLES, can, canAssignRole, canEditAccount, canApproveCert, canGrant, permissionsForRole, resolveTeacherId, suggestLink } from '@/lib/permissions';
import AccountCreate from './AccountCreate';
import { toast, undoToast } from '@/lib/toast';
import { schoolYear, today as kstToday } from '@/lib/rules';
import { useHub } from '@/lib/store';
import { putFile, openFile } from '@/lib/fileStore';
import type { Account, EmployStatus, Permission, SchoolInfo, StaffAccountRole, Teacher } from '@/lib/types';
import { Badge, DateField, EmptyState } from './ui';
import CellInput from './CellInput';
import CertIssue, { reprintCert } from './CertIssue';
import { koDate, served } from '@/lib/certificates';
import { effectiveStatus, isRetired, remainingWarning, roleLabel, statusLabel } from '@/lib/staff';

const STATUS: EmployStatus[] = ['재직', '휴직', '이직 예정', '퇴직'];

/** 고르는 재직 상태 값: 저장된 상태(예전 leaving 표시 포함). 수 · 배지 · 증명서는 계산된 상태(lib/staff.ts effectiveStatus) */
export const storedStatus = (t: Teacher): EmployStatus => (t.employStatus && t.employStatus !== '재직' ? t.employStatus : t.leaving ? '이직 예정' : t.employStatus || '재직');

/** 교직원 펼침 구역 "인사 기록": 이름표 위 · 입력 아래 격자(웹 3~4열, 휴대폰 2열), 고치는 순간 저장. 근속은 자동(읽기 전용) */
export function StaffHrFields({ t }: { t: Teacher }) {
  const hub = useHub();
  const today = kstToday();
  const up = (p: Partial<Teacher>) => hub.updateTeacher(t.id, p);
  const st = storedStatus(t);
  const label = statusLabel(t, today);
  return (
    <div className="hr-grid">
      <label className="field">재직 상태<select className="input" value={st} onChange={e => up({ employStatus: e.target.value as EmployStatus, leaving: undefined, leaveDate: e.target.value === '퇴직' ? t.leaveDate || today : t.leaveDate })}>{STATUS.map(x => <option key={x}>{x}</option>)}</select>
        {label !== st && <span className="tiny muted">{label}</span>}</label>
      <label className="field">입사일<DateField value={t.hireDate || ''} onChange={d => up({ hireDate: d || undefined })} aria-label="입사일" /></label>
      <label className="field">퇴직(예정)일<DateField value={t.leaveDate || ''} disabled={st !== '퇴직' && st !== '이직 예정'} onChange={d => up({ leaveDate: d || undefined })} aria-label="퇴직(예정)일" title={st === '이직 예정' ? '비우면 미정. 이 날이 지나면 퇴직으로 봅니다' : undefined} /></label>
      <div className="field"><span>근속 <span className="tiny muted">자동</span></span><span className="hr-auto">{served(t.hireDate, effectiveStatus(t, today) === '퇴직' ? t.leaveDate : undefined) || '–'}</span></div>
      <label className="field">직위<input className="input" defaultValue={t.position || ''} onBlur={e => up({ position: e.target.value.trim() || undefined })} placeholder={roleLabel(t.role)} /></label>
      <label className="field hr-span2">담당업무<input className="input" defaultValue={t.duties || ''} onBlur={e => up({ duties: e.target.value.trim() || undefined })} placeholder="예: 영어 교과, 생활교육" /></label>
      <label className="field">생년월일<DateField value={t.birthDate || ''} onChange={d => up({ birthDate: d || undefined })} aria-label="생년월일" /></label>
      <label className="field hr-wide">주소<input className="input" defaultValue={t.address || ''} onBlur={e => up({ address: e.target.value.trim() || undefined })} /></label>
    </div>
  );
}

/** 교직원 > 증명서 탭: 교직원 증명서 발급(재직 · 경력, 발급일 기본 오늘) + 교직원 발급 대장. 인사 기록은 교직원 탭에서 고친다 */
export function StaffCerts() {
  const hub = useHub();
  const auth = useAuth();
  const [issuing, setIssuing] = useState(false);
  const today = kstToday();
  const certs = [...(hub.certificates || [])].filter(c => c.teacherId).sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));
  const warn = hub.teachers.map(t => remainingWarning(t, hub, today)).filter(Boolean);
  return (
    <>
      {warn.map(w => <div key={w} className="callout gold small" style={{ margin: '0 0 6px' }}>{w}</div>)}
      <div className="spread">
        <p className="summary-line" style={{ margin: 0 }}><span>발급 <b>{certs.length}</b>건</span></p>
        {canApproveCert(auth.me, 'staff') && <button className="btn" onClick={() => setIssuing(true)}>증명서 발급</button>}
      </div>
      {certs.length ? (
        <table className="t m-rows" style={{ marginTop: 12 }}>
          <thead><tr><th>발급번호</th><th>종류</th><th>교직원</th><th>용도</th><th>발급일</th><th>발급자</th><th /></tr></thead>
          <tbody>{certs.map(c => (
            <tr key={c.id}><td className="m-end">{c.no}</td><td>{c.kind}</td><td className="m-main"><b>{hub.teacherName(c.teacherId!)}</b></td><td>{c.purpose}</td><td>{koDate(c.issuedAt.slice(0, 10))}</td><td data-label="발급">{c.issuedBy || ''}</td>
              <td className="m-line" style={{ textAlign: 'right' }}><button className="btn sm" onClick={() => reprintCert(hub, c)}>다시 인쇄</button></td></tr>
          ))}</tbody>
        </table>
      ) : <EmptyState>아직 발급한 교직원 증명서가 없습니다. "증명서 발급"으로 재직 · 경력증명서를 발급해 주세요.</EmptyState>}
      {issuing && <CertIssue init={{ teacherId: hub.teachers.find(t => !isRetired(t, today))?.id || hub.teachers[0]?.id }} onClose={() => setIssuing(false)} />}
    </>
  );
}

export function SchoolInfoPanel() {
  const hub = useHub();
  const info: SchoolInfo = hub.schoolInfo || { name: '대안교육기관 HILS', address: '', phone: '', principal: '' };
  const set = (p: Partial<SchoolInfo>) => hub.setSchoolInfo({ ...info, ...p });
  const certs = [...(hub.certificates || [])].sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));
  const year = schoolYear();
  const before = typeof info.certIssuedBefore === 'object' && info.certIssuedBefore ? info.certIssuedBefore : {};
  const prefix = `HILS-${year}-`;
  const next = Math.max(before[String(year)] || 0, ...certs.filter(c => c.no.startsWith(prefix)).map(c => Number(c.no.slice(prefix.length)) || 0)) + 1;
  const field = (k: keyof SchoolInfo, label: string, ph = '') => (
    <label className="field">{label}<input defaultValue={String(info[k] ?? '')} onBlur={e => set({ [k]: e.target.value.trim() })} placeholder={ph} /></label>
  );
  return (
    <>
      <div className="card">
        <h3>학교 정보 <span className="tiny muted">증명서 머리·아래 기관 정보에 들어갑니다</span></h3>
        <div className="grid g2">
          {field('name', '기관명', '대안교육기관 HILS')}
          {field('principal', '학교장')}
          {field('address', '주소')}
          {field('phone', '전화')}
          {field('registration', '등록번호', '예: 제2025-1호')}
          <label className="field">{year}년 이 시스템 전에 낸 마지막 발급번호<input type="number" min={0} value={before[String(year)] || 0} onChange={e => set({ certIssuedBefore: { ...before, [String(year)]: Number(e.target.value) || 0 } })} /></label>
        </div>
        <label className="field" style={{ marginTop: 12 }}>연혁<CellInput defaultValue={info.history || ''} onBlur={e => set({ history: e.target.value.trim() })} placeholder="예: 2020년 1월 6일 개교 / 2025년 5월 8일 대안교육기관 등록" /></label>
        <div className="row" style={{ marginTop: 12 }}>
          <span className="filter-label">직인 이미지</span>
          {info.sealFileId ? <button className="linklike small" onClick={() => openFile(info.sealFileId!, '직인.png')}>올린 직인 보기</button> : <span className="small muted">없음</span>}
          <label className="btn sm">{info.sealFileId ? '바꾸기' : '올리기'}<input type="file" accept="image/png,image/jpeg" hidden onChange={async e => { const f = e.target.files?.[0]; if (f) set({ sealFileId: await putFile(f) }); }} /></label>
          <span className="tiny muted">배경이 투명한 PNG. 직인은 이 시스템의 파일 저장소에만 두고 코드 저장소에는 올리지 않습니다.</span>
        </div>
      </div>
      <div className="card">
        <h3>발급 대장 <span className="tiny muted">{certs.length}건 · 다음 번호 {prefix}{String(next).padStart(4, '0')} (해가 바뀌면 0001부터)</span></h3>
        {certs.length ? <table className="t small m-rows"><thead><tr><th>발급번호</th><th>종류</th><th>대상</th><th>용도</th><th>발급일</th><th>발급자</th></tr></thead>
          <tbody>{certs.map(c => (
            <tr key={c.id}><td className="m-end">{c.no}</td><td><Badge tone={c.teacherId ? 'green' : 'line'}>{c.kind}</Badge></td><td className="m-main">{c.teacherId ? hub.teacherName(c.teacherId) : hub.students.find(x => x.id === c.studentId)?.name || ''}</td><td>{c.purpose}</td><td>{koDate(c.issuedAt.slice(0, 10))}</td><td data-label="발급">{c.issuedBy || ''}</td></tr>
          ))}</tbody></table> : <EmptyState>아직 발급한 증명서가 없습니다.</EmptyState>}
      </div>
    </>
  );
}

/* ── 교직원 계정의 역할 · 권한 (B-05): 계정 · 권한 화면과 교직원 펼침이 같은 코드를 쓴다 ──
   고칠 수 있는 사람: 관리자는 모든 계정, 계정 관리 권한은 관리자 계정이 아닌 계정만(canEditAccount). 관리자 표시 · 관리자 역할은 관리자만(canGrant · canAssignRole).
   역할을 바꿔도 권한은 자동으로 바꾸지 않는다. "기본 권한으로 맞추기"를 눌러야 그 역할 기본(permissionsForRole, 관리자 역할 = 관리자 표시)으로 덮고, 지금 관리자 표시는 남긴다.
   관리자 표시는 칸에서만 뺀다. 관리자가 한 명뿐이면 그 사람의 관리자 표시 끄기는 막는다. */
export function useAccountAccess() {
  const auth = useAuth();
  const admins = auth.accounts.filter(a => a.status === '승인' && a.permissions.includes('admin'));
  const editable = (a: Account) => canEditAccount(auth.me, a);
  const dropsLastAdmin = (a: Account, next: Permission[]) => a.permissions.includes('admin') && !next.includes('admin') && admins.length === 1 && admins[0].id === a.id;
  const lastAdminToast = () => toast('관리자가 한 명뿐이라 관리자 권한을 끌 수 없습니다. 다른 사람에게 먼저 관리자 권한을 주세요.', 'error');
  const toggle = (a: Account, p: Permission, on: boolean) => {
    if (!editable(a) || !canGrant(auth.me, p)) return;
    const next = on ? [...a.permissions, p] : a.permissions.filter(x => x !== p);
    if (dropsLastAdmin(a, next)) { lastAdminToast(); return; }
    auth.setPermissions(a.id, next);
  };
  // 역할 기본 권한 + 지금 관리자 표시는 남긴다(관리자 표시 빼기는 칸에서만, reviewer P2)
  const roleDefaults = (a: Account): Permission[] => [...new Set<Permission>([...permissionsForRole(a.staffRole || '교사'), ...(a.permissions.includes('admin') ? ['admin' as const] : [])])];
  const matchesDefaults = (a: Account) => { const d = roleDefaults(a); return d.length === a.permissions.length && d.every(p => a.permissions.includes(p)); };
  const matchDefaults = (a: Account) => {
    const next = roleDefaults(a);
    if (!editable(a) || (next.includes('admin') !== a.permissions.includes('admin') && !canGrant(auth.me, 'admin'))) return;
    if (dropsLastAdmin(a, next)) { lastAdminToast(); return; }
    auth.setPermissions(a.id, next);
  };
  const setRole = (a: Account, r: StaffAccountRole | undefined) => {
    if (!editable(a) || (r && !canAssignRole(auth.me, r)) || (a.staffRole && !canAssignRole(auth.me, a.staffRole))) return;
    auth.setStaffRole(a.id, r);
  };
  return { editable, canGrant: (p: Permission) => canGrant(auth.me, p), canAssign: (r: StaffAccountRole) => canAssignRole(auth.me, r), toggle, roleDefaults, matchesDefaults, matchDefaults, setRole };
}

/** 역할 고르기 + "기본 권한으로 맞추기" (역할이 있고 권한이 그 기본과 다를 때만). 줄 수 없는 역할은 보이되 고를 수 없다 */
export function AccountRoleField({ a }: { a: Account }) {
  const acc = useAccountAccess();
  const editable = acc.editable(a) && (!a.staffRole || acc.canAssign(a.staffRole));
  return <>
    <select className="input compact" value={a.staffRole || ''} disabled={!editable} onChange={e => acc.setRole(a, (e.target.value || undefined) as StaffAccountRole | undefined)} aria-label={`${a.name} 역할`}>
      <option value="">역할 미정</option>
      {STAFF_ROLES.map(r => <option key={r} value={r} disabled={!acc.canAssign(r)}>{r}</option>)}
    </select>
    {editable && a.staffRole && a.status === '승인' && !acc.matchesDefaults(a) && <div><button className="linklike tiny" onClick={() => acc.matchDefaults(a)}>기본 권한으로 맞추기</button></div>}
  </>;
}

/** 교직원 펼침 구역 "계정 · 권한": 이 교직원과 연결된 계정의 아이디 · 상태 · 역할 · 권한. 고치기는 관리자만 */
export function StaffAccountSection({ t }: { t: Teacher }) {
  const auth = useAuth();
  const acc = useAccountAccess();
  const hub = useHub();
  // 그 교직원의 계정: 저장된 연결, 없으면 같은 이름 교직원이 한 명일 때 이름으로 (resolveTeacherId, 읽기 전용)
  // 저장 연결을 먼저, 없을 때만 이름 추정(다른 계정이 저장 연결한 교직원 제외). 추정 후보 계정이 둘 이상이면 고르지 않는다
  const staffAccts = auth.accounts.filter(x => x.role !== 'student');
  const guessed = staffAccts.filter(x => !x.teacherId && resolveTeacherId(x, hub.teachers, auth.accounts) === t.id);
  const a = staffAccts.find(x => x.teacherId === t.id) || (guessed.length === 1 ? guessed[0] : undefined);
  if (!a) return <StaffAccountNone t={t} />;
  const isAdmin = a.permissions.includes('admin');
  const editable = acc.editable(a); // 관리자, 또는 계정 관리 권한(관리자 계정 제외)
  return (
    <div className="stack">
      <div className="hr-grid">
        <div className="field">아이디<span>{a.email}</span></div>
        <div className="field">상태<span><Badge tone={a.status === '승인' ? 'green' : a.status === '대기' ? 'gold' : 'red'}>{a.status}</Badge></span></div>
        <div className="field">역할{editable ? <span><AccountRoleField a={a} /></span> : <span>{a.staffRole || '역할 미정'}</span>}</div>
      </div>
      {editable ? (
        <div className="export-cols">
          <span className="filter-label">권한</span>
          {PERMISSIONS.map(p => {
            const on = a.permissions.includes(p.key) || (p.key !== 'admin' && isAdmin);
            return (
              <label key={p.key} className={`export-col${on ? ' on' : ''}`} title={p.desc}>
                <input type="checkbox" checked={on} disabled={a.status !== '승인' || (p.key !== 'admin' && isAdmin) || !acc.canGrant(p.key)} onChange={e => acc.toggle(a, p.key, e.target.checked)} />{p.label}
              </label>
            );
          })}
        </div>
      ) : (
        <p className="small" style={{ margin: 0 }}>권한: {isAdmin ? '관리자 (모든 권한)' : PERMISSIONS.filter(p => a.permissions.includes(p.key)).map(p => p.label).join(' · ') || '없음'}</p>
      )}
    </div>
  );
}

/** 연결된 계정이 없을 때: 같은 이름의 연결 안 된 계정이 하나면 「연결」 제안(suggestLink, 누를 때만 연결), 「계정 만들기」는 이 교직원으로 고정해 저절로 연결.
 *  만들기 · 연결은 계정 관리 권한만 */
function StaffAccountNone({ t }: { t: Teacher }) {
  const auth = useAuth();
  const [creating, setCreating] = useState(false);
  const manage = can(auth.me, 'accounts');
  const hint = manage ? suggestLink(t, auth.accounts) : undefined;
  const link = (a: Account) => {
    auth.linkTeacher(a.id, t.id);
    undoToast(`${a.name} 계정을 연결했습니다`, () => auth.linkTeacher(a.id, undefined));
  };
  return (
    <div className="stack">
      <p className="small muted" style={{ margin: 0 }}>연결된 계정이 없습니다.</p>
      {hint && <p className="small" style={{ margin: 0 }}>같은 이름 계정 {hint.name}({hint.email}) <button className="linklike small" onClick={() => link(hint)}>연결</button></p>}
      {manage && auth.cloud && <div><button className="btn sm" onClick={() => setCreating(true)}>계정 만들기</button></div>}
      {creating && <AccountCreate role="staff" defaultName={t.name} fixedTeacherId={t.id} onClose={() => setCreating(false)} />}
    </div>
  );
}
