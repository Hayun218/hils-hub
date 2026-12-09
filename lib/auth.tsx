'use client';
// 시안용 로그인: 계정을 브라우저 localStorage에 둔다 (이 브라우저에서만 유효).
// 운영 단계에서는 같은 함수 이름을 유지한 채 Supabase Auth + staff 테이블로 바꾼다.
// 규칙
// 1. 처음 가입한 계정은 관리자로 바로 승인된다 (학교 시스템을 처음 여는 사람).
// 2. 그다음부터 가입한 계정은 '대기' 상태이고, 관리자가 승인해야 들어올 수 있다.
// 3. 권한은 관리자가 계정마다 부여한다 (lib/permissions.ts).
// 4. 시안 단계 편의: 개발 서버와 Vercel 시안 배포 모두 로그인 없이 관리자로 바로 들어간다.
//    로그아웃하면 그 탭에서는 로그인 화면이 보인다. 끄려면 환경 변수 NEXT_PUBLIC_AUTO_ADMIN=off
//    (Supabase Auth로 바꿀 때 이 자동 진입은 없앤다)
// 운영 모드(CLOUD, lib/supabase.ts): Supabase Auth + profiles 표(supabase/hub_phase1.sql). 아이디(예: hils1103) 또는 이메일로 로그인하고,
// 자동 관리자 진입은 없다. 관리자가 만든 계정은 첫 로그인 때 비밀번호를 바꾼다.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Account, AccountStatus, Permission, StaffAccountRole, Teacher } from './types';
import { isStaffRole, resolveTeacherId } from './permissions';
import { CLOUD, supabase, toEmail, toLoginId } from './supabase';
import { toast } from '@/lib/toast';
import { passwordErrorMessage } from './passwordError';
import { createLoginGate, loginRefusal, type LoginRole } from './loginGate';

const KEY = 'hils-hub-auth-v1';
const MANUAL = 'hils-hub-manual-login'; // sessionStorage: 이 탭에서 로그아웃함
export const AUTO_ADMIN = !CLOUD && process.env.NEXT_PUBLIC_AUTO_ADMIN !== 'off';
const DEV_ADMIN_EMAIL = 'admin@hils.local';

/** 승인된 관리자 계정을 찾고, 없으면 개발용 관리자 계정을 만든다 */
function withDevAdmin(x: Saved): Saved {
  const admin = x.accounts.find(a => a.status === '승인' && a.permissions.includes('admin'));
  if (admin) return { ...x, session: admin.id };
  const dev: Account = {
    id: crypto.randomUUID(), email: DEV_ADMIN_EMAIL, name: '관리자', status: '승인', permissions: ['admin'],
    createdAt: new Date().toISOString(), salt: '', hash: '', // 비밀번호 없음: 자동 진입 전용
  };
  return { accounts: [...x.accounts, dev], session: dev.id };
}

interface Saved { accounts: Account[]; session: string | null }

interface Auth {
  ready: boolean;
  cloud: boolean; // Supabase 운영 모드
  /** 관리자가 계정을 만들거나 고치는 서버 호출에 붙이는 토큰 (운영 모드) */
  token: () => Promise<string | null>;
  changePassword: (password: string) => Promise<{ ok: boolean; message: string }>;
  reloadAccounts: () => Promise<void>;
  me: Account | null;
  accounts: Account[];
  signup: (name: string, email: string, password: string) => Promise<{ ok: boolean; message: string }>;
  /** switchTo: 고른 역할이 계정과 다를 때 맞는 쪽 (로그인 화면이 그쪽으로 바로 로그인하는 단추를 보인다) */
  login: (email: string, password: string, as?: LoginRole) => Promise<{ ok: boolean; message: string; switchTo?: LoginRole }>;
  logout: () => void;
  enterAsAdmin: () => void;
  setStatus: (id: string, status: AccountStatus) => void;
  setPermissions: (id: string, permissions: Permission[]) => void;
  /** 교직원 역할만 저장 (권한은 바꾸지 않는다) */
  setStaffRole: (id: string, role: StaffAccountRole | undefined) => void;
  linkTeacher: (id: string, teacherId: string | undefined) => void;
  removeAccount: (id: string) => void;
}

const Ctx = createContext<Auth | null>(null);

const norm = (e: string) => e.trim().toLowerCase();

async function hashPassword(password: string, salt: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}:${password}`));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}

function LocalAuthProvider({ children }: { children: ReactNode }) {
  const [saved, setSaved] = useState<Saved>({ accounts: [], session: null });
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let x: Saved = { accounts: [], session: null };
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) x = JSON.parse(raw);
    } catch {}
    let manual = false;
    try { manual = sessionStorage.getItem(MANUAL) === '1'; } catch {}
    if (AUTO_ADMIN && !manual && !x.accounts.some(a => a.id === x.session)) x = withDevAdmin(x);
    setSaved(x);
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch {}
  }, [saved, ready]);

  const auth = useMemo<Auth>(() => {
    const update = (id: string, patch: Partial<Account>) =>
      setSaved(x => ({ ...x, accounts: x.accounts.map(a => (a.id === id ? { ...a, ...patch } : a)) }));
    const me = saved.accounts.find(a => a.id === saved.session) || null;
    return {
      ready,
      cloud: false,
      token: async () => null,
      changePassword: async () => ({ ok: false, message: '시안 모드에서는 비밀번호를 변경할 수 없습니다' }),
      reloadAccounts: async () => {},
      me,
      accounts: saved.accounts,
      signup: async (name, email, password) => {
        if (!name.trim() || !email.trim()) return { ok: false, message: '이름과 아이디를 입력해 주세요' };
        if (password.length < 8) return { ok: false, message: '비밀번호는 8자 이상으로 정하세요' };
        if (saved.accounts.some(a => norm(a.email) === norm(email))) return { ok: false, message: '이미 가입한 아이디입니다' };
        // 개발용 자동 관리자 계정은 '첫 계정' 판정에서 뺀다
        const first = !saved.accounts.some(a => a.email !== DEV_ADMIN_EMAIL);
        const firstAdmin = first && !saved.accounts.some(a => a.status === '승인' && a.permissions.includes('admin'));
        const salt = crypto.randomUUID();
        const account: Account = {
          id: crypto.randomUUID(),
          email: norm(email),
          name: name.trim(),
          status: firstAdmin ? '승인' : '대기',
          permissions: firstAdmin ? ['admin'] : [],
          createdAt: new Date().toISOString(),
          salt,
          hash: await hashPassword(password, salt),
        };
        setSaved(x => ({ accounts: [...x.accounts, account], session: firstAdmin ? account.id : x.session }));
        return firstAdmin
          ? { ok: true, message: '첫 계정이라 관리자로 승인되었습니다' }
          : { ok: true, message: '가입 신청을 받았습니다. 관리자가 승인하면 로그인할 수 있습니다' };
      },
      login: async (email, password) => {
        // 아이디로 로그인 (운영 모드와 같게): @가 없으면 아이디@hils-hub.local, 있으면 그대로. 예전에 이메일 · 아이디 그대로 저장한 계정도 찾는다
        const a = saved.accounts.find(x => norm(x.email) === toEmail(email)) || saved.accounts.find(x => norm(x.email) === norm(email));
        if (!a || !a.hash || (await hashPassword(password, a.salt)) !== a.hash) return { ok: false, message: '아이디 또는 비밀번호가 맞지 않습니다' };
        const refused = loginRefusal({ status: a.status }); // 로컬 계정은 역할을 보지 않는다 (학생 로그인은 화면에서 막음)
        if (refused) return { ok: false, message: refused.message };
        setSaved(x => ({ ...x, session: a.id }));
        return { ok: true, message: '' };
      },
      logout: () => {
        try { sessionStorage.setItem(MANUAL, '1'); } catch {}
        setSaved(x => ({ ...x, session: null }));
      },
      enterAsAdmin: () => {
        try { sessionStorage.removeItem(MANUAL); } catch {}
        setSaved(x => withDevAdmin(x));
      },
      setStatus: (id, status) => update(id, { status, approvedBy: status === '승인' ? me?.id : undefined }),
      setPermissions: (id, permissions) => update(id, { permissions }),
      setStaffRole: (id, staffRole) => update(id, { staffRole }),
      linkTeacher: (id, teacherId) => update(id, { teacherId }),
      removeAccount: (id) => setSaved(x => ({ ...x, accounts: x.accounts.filter(a => a.id !== id) })),
    };
  }, [saved, ready]);

  return <Ctx.Provider value={auth}>{children}</Ctx.Provider>;
}

/** 운영: Supabase Auth 세션 + profiles 한 줄 = 계정 */
type ProfileRow = { id: string; login_id: string; name: string; role: 'staff' | 'student'; status: AccountStatus; permissions: string[]; teacher_id: string | null; student_id: string | null; must_change_password: boolean; approved_by: string | null; created_at: string; staff_role?: string | null };
const toAccount = (p: ProfileRow): Account => ({
  id: p.id, email: p.login_id, name: p.name, status: p.status, permissions: p.permissions as Permission[], teacherId: p.teacher_id || undefined, staffRole: isStaffRole(p.staff_role) ? p.staff_role : undefined,
  createdAt: p.created_at, approvedBy: p.approved_by || undefined, salt: '', hash: '', role: p.role, studentId: p.student_id || undefined, mustChangePassword: p.must_change_password,
});

function CloudAuthProvider({ children }: { children: ReactNode }) {
  const sb = supabase!;
  const [ready, setReady] = useState(false);
  const [me, setMe] = useState<Account | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  // 로그인 확인 중에는 인증 이벤트를 화면에 반영하지 않고(튕김 방지), 늦게 끝난 loadMe 결과는 버린다 (B-48)
  const gate = useRef(createLoginGate()).current;

  const loadMe = useCallback(async (uid: string | undefined) => {
    const t = gate.ticket();
    if (!uid) { setMe(null); setAccounts([]); return; }
    const { data } = await sb.from('profiles').select('*').eq('id', uid).maybeSingle();
    if (!gate.current(t)) return;
    const a = data ? toAccount(data as ProfileRow) : null;
    setMe(a);
    if (a && a.role !== 'student' && a.status === '승인') {
      const { data: all } = await sb.from('profiles').select('*').order('created_at');
      if (!gate.current(t)) return;
      setAccounts(((all || []) as ProfileRow[]).map(toAccount));
    } else setAccounts(a ? [a] : []);
  }, [sb, gate]);

  useEffect(() => {
    sb.auth.getSession().then(async ({ data }) => { await loadMe(data.session?.user.id); setReady(true); });
    const { data: sub } = sb.auth.onAuthStateChange((_e, session) => { if (gate.blocked()) return; loadMe(session?.user.id); });
    return () => sub.subscription.unsubscribe();
  }, [sb, loadMe, gate]);

  const auth = useMemo<Auth>(() => {
    const patch = async (id: string, p: Partial<ProfileRow>) => {
      const { error } = await sb.from('profiles').update(p).eq('id', id);
      if (error) toast(`저장하지 못했습니다: ${error.message}`, 'error');
      await loadMe(me?.id);
    };
    return {
      ready, cloud: true, me, accounts,
      token: async () => (await sb.auth.getSession()).data.session?.access_token || null,
      reloadAccounts: () => loadMe(me?.id),
      signup: async (name, email, password) => {
        if (!name.trim() || !email.trim()) return { ok: false, message: '이름과 아이디를 입력해 주세요' };
        if (password.length < 8) return { ok: false, message: '비밀번호는 8자 이상으로 정하세요' };
        const { data, error } = await sb.auth.signUp({ email: toEmail(email), password });
        if (error || !data.user) return { ok: false, message: error?.message || '가입하지 못했습니다' };
        if (data.session) {
          await sb.from('profiles').insert({ id: data.user.id, login_id: toLoginId(toEmail(email)), name: name.trim(), role: 'staff', status: '대기', permissions: [] });
          await sb.auth.signOut();
        }
        return { ok: true, message: data.session ? '가입 신청을 받았습니다. 관리자가 승인하면 로그인할 수 있습니다' : '확인 메일을 보냈습니다. 메일의 링크를 누른 뒤 관리자 승인을 기다리세요' };
      },
      login: async (id, password, as) => {
        gate.begin();
        try {
          const { data, error } = await sb.auth.signInWithPassword({ email: toEmail(id), password });
          if (error || !data.user) return { ok: false, message: '아이디 또는 비밀번호가 맞지 않습니다' };
          const { data: p } = await sb.from('profiles').select('*').eq('id', data.user.id).maybeSingle();
          const refused = loginRefusal(p as ProfileRow | null, as);
          if (refused) {
            await sb.auth.signOut();
            gate.ticket(); // 그 사이 시작된 loadMe 결과는 버린다
            return { ok: false, message: refused.message, switchTo: refused.switchTo };
          }
          await loadMe(data.user.id);
          return { ok: true, message: '' };
        } finally {
          gate.end();
        }
      },
      changePassword: async (password) => {
        if (password.length < 8) return { ok: false, message: '비밀번호는 8자 이상으로 정하세요' };
        const { error } = await sb.auth.updateUser({ password });
        if (error) return { ok: false, message: passwordErrorMessage(error) };
        await sb.rpc('password_changed');
        await loadMe(me?.id);
        return { ok: true, message: '비밀번호를 변경했습니다' };
      },
      logout: () => { sb.auth.signOut(); },
      enterAsAdmin: () => {},
      setStatus: (id, status) => patch(id, { status, approved_by: status === '승인' ? me?.id || null : null }),
      setPermissions: (id, permissions) => patch(id, { permissions }),
      // staff_role 칸이 아직 운영 DB에 없으면(SQL 적용 전) 저장 실패 알림만 뜨고 다른 저장은 그대로 된다
      setStaffRole: (id, role) => patch(id, { staff_role: role || null }),
      linkTeacher: (id, teacherId) => patch(id, { teacher_id: teacherId || null }),
      removeAccount: async (id) => {
        const t = (await sb.auth.getSession()).data.session?.access_token;
        const r = await fetch('/api/accounts', { method: 'DELETE', headers: { 'content-type': 'application/json', authorization: `Bearer ${t}` }, body: JSON.stringify({ id }) });
        if (!r.ok) toast((await r.json().catch(() => ({}))).error || '지우지 못했습니다', 'error');
        await loadMe(me?.id);
      },
    };
  }, [sb, ready, me, accounts, loadMe, gate]);

  return <Ctx.Provider value={auth}>{children}</Ctx.Provider>;
}

export const AuthProvider = CLOUD ? CloudAuthProvider : LocalAuthProvider;

/** 교직원 명단 (HubProvider가 넣어 준다). useAuth가 로그인한 나(me)의 교직원 연결을 이름으로 찾는 데 쓴다 */
export const TeachersCtx = createContext<Pick<Teacher, 'id' | 'name'>[]>([]);

/** 계정. me.teacherId는 resolveTeacherId로 채운다: 저장된 연결이 명단에 있으면 그것, 없으면 같은 이름 교직원이 한 명일 때 그 사람
 *  (화면에서만 읽는 값, 저장값 · 운영 DB는 바꾸지 않음). 명단이 아직 없으면(불러오는 중 · HubProvider 밖) 저장값 그대로 */
export function useAuth(): Auth {
  const v = useContext(Ctx);
  const teachers = useContext(TeachersCtx);
  if (!v) throw new Error('AuthProvider가 필요합니다');
  const me = v.me;
  // 계정 목록을 받아야 추정한다(다른 계정이 저장 연결한 교직원은 빼려고). 못 받으면 저장값만
  const tid = me && me.role !== 'student' && teachers.length && v.accounts.length ? resolveTeacherId(me, teachers, v.accounts) : me?.teacherId;
  return useMemo(() => (me && tid !== me.teacherId ? { ...v, me: { ...me, teacherId: tid } } : v), [v, me, tid]);
}
