'use client';
import { useState } from 'react';
import { useAuth, AUTO_ADMIN } from '@/lib/auth';
import { hrText } from '@/lib/homeroom';

export default function AuthScreen() {
  const auth = useAuth();
  const first = !auth.cloud && auth.accounts.length === 0;
  const [mode, setMode] = useState<'login' | 'signup'>(first ? 'signup' : 'login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  // switchTo: 고른 역할이 계정과 다를 때 맞는 쪽 (안내 칸 안 단추로 바로 다시 로그인, B-48)
  const [msg, setMsg] = useState<{ ok: boolean; text: string; switchTo?: 'staff' | 'student' } | null>(null);
  const [busy, setBusy] = useState(false);
  // 운영 모드: 한 화면 위쪽에서 학생 / 교직원을 고르고 바로 로그인한다 (단계를 늘리지 않는다, 사용자 결정 2026-12-02)
  const [who, setWho] = useState<'교직원' | '학생'>(auth.cloud ? '학생' : '교직원');
  const pick = (w: '교직원' | '학생') => { setWho(w); setMsg(null); setMode('login'); };

  const login = async (as: '교직원' | '학생') => {
    setBusy(true);
    const r = await auth.login(email, password, as === '학생' ? 'student' : 'staff');
    setBusy(false);
    setMsg(r.message ? { ok: r.ok, text: r.message, switchTo: r.switchTo } : null);
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'login') { await login(who); return; }
    setBusy(true);
    const r = await auth.signup(name, email, password);
    setBusy(false);
    setMsg(r.message ? { ok: r.ok, text: r.message } : null);
    if (r.ok && !first) { setMode('login'); setPassword(''); }
  };
  const switchLogin = (to: 'staff' | 'student') => {
    const w = to === 'student' ? '학생' : '교직원';
    setWho(w);
    login(w);
  };

  return (
    <div className="auth-wrap">
      <form className="auth-card stack" onSubmit={submit}>
        <div>
          <img className="logo" src="/hils-emblem.svg" alt="HILS 로고" />
          <h1>{mode === 'signup' ? '교직원 가입 신청' : 'HILS Hub'}</h1>
          <p className="sub">{mode === 'signup' ? '관리자가 승인하면 로그인할 수 있습니다' : 'HILS 학교 운영 시스템'}</p>
        </div>
        {mode === 'login' && (
          <div className="tabs auth-who" role="tablist" aria-label="들어가는 사람">
            <button type="button" role="tab" aria-selected={who === '학생'} className={who === '학생' ? 'on' : ''} onClick={() => pick('학생')}>학생</button>
            <button type="button" role="tab" aria-selected={who === '교직원'} className={who === '교직원' ? 'on' : ''} onClick={() => pick('교직원')}>교직원</button>
          </div>
        )}
        {mode === 'signup' && (
          <label className="field">이름<input value={name} onChange={e => setName(e.target.value)} autoComplete="name" required /></label>
        )}
        <label className="field">아이디
          <input type="text" value={email} onChange={e => setEmail(e.target.value)} autoComplete="username" autoCapitalize="none" required />
        </label>
        <label className="field">비밀번호
          <input type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required minLength={mode === 'signup' ? 8 : undefined} />
        </label>
        {mode === 'signup' && first && <p className="tiny muted" style={{ margin: 0 }}>처음 가입하는 계정은 관리자가 됩니다.</p>}
        {msg && (
          <div className={`callout small ${msg.ok ? '' : 'red'} auth-msg`} role="alert">
            <span>{msg.text}</span>
            {msg.switchTo && mode === 'login' && (
              <button type="button" className="btn sm" disabled={busy} onClick={() => switchLogin(msg.switchTo!)}>
                {msg.switchTo === 'student' ? '학생으로 로그인' : '교직원으로 로그인'}
              </button>
            )}
          </div>
        )}
        {!auth.cloud && who === '학생' && mode === 'login' && (
          <div className="callout small">학생 로그인은 데이터베이스가 연결된 운영 서버에서만 됩니다. 이 시안 화면은 교직원(관리자)만 들어갑니다.</div>
        )}
        <button className="btn primary lg auth-submit" type="submit" disabled={busy || (!auth.cloud && who === '학생')}>
          {busy ? '확인 중…' : mode === 'login' ? '로그인' : first ? '관리자로 가입' : '가입 신청'}
        </button>
        {AUTO_ADMIN && (
          <button type="button" className="btn auth-submit" onClick={auth.enterAsAdmin}>관리자로 바로 들어가기 (시안)</button>
        )}
        <p className="tiny muted auth-foot">
          {!auth.cloud ? '시안: 계정은 이 브라우저에만 저장됩니다.'
            : mode === 'signup' ? <button type="button" className="linklike" onClick={() => pick('교직원')}>로그인으로 돌아가기</button>
            : who === '학생' ? hrText('아이디와 첫 비밀번호는 담임 선생님께 받습니다.', '아이디와 첫 비밀번호는 선생님께 받습니다.')
            : <>처음이세요? <button type="button" className="linklike" onClick={() => { setMode('signup'); setMsg(null); }}>교직원 가입 신청</button></>}
        </p>
      </form>
    </div>
  );
}

/** 관리자가 만든 첫 비밀번호로 들어오면 먼저 비밀번호를 바꾼다 */
export function ChangePasswordScreen({ onClose }: { onClose?: () => void } = {}) {
  const auth = useAuth();
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pw !== pw2) { setMsg({ ok: false, text: '두 비밀번호가 다릅니다' }); return; }
    setBusy(true);
    const r = await auth.changePassword(pw);
    setBusy(false);
    setMsg({ ok: r.ok, text: r.message });
  };
  return (
    <div className="auth-wrap">
      <form className="auth-card stack" onSubmit={submit}>
        <div>
          <img className="logo" src="/hils-emblem.svg" alt="HILS 로고" />
          <h1>비밀번호 바꾸기</h1>
          <p className="sub">{onClose ? '새 비밀번호를 두 번 넣으세요.' : `${auth.me?.name}님, 처음 받은 비밀번호는 바꿔서 씁니다.`}</p>
        </div>
        <label className="field">새 비밀번호<input type="password" value={pw} onChange={e => setPw(e.target.value)} autoComplete="new-password" minLength={8} required /></label>
        <label className="field">한 번 더<input type="password" value={pw2} onChange={e => setPw2(e.target.value)} autoComplete="new-password" minLength={8} required /></label>
        <p className="tiny muted" style={{ margin: 0 }}>8자 이상.</p>
        {msg && <div className={`callout small ${msg.ok ? '' : 'red'}`}>{msg.text}</div>}
        <button className="btn primary" type="submit" disabled={busy} style={{ justifyContent: 'center' }}>바꾸기</button>
        {onClose
          ? <button type="button" className="btn" style={{ justifyContent: 'center' }} onClick={onClose}>닫기</button>
          : <button type="button" className="btn" style={{ justifyContent: 'center' }} onClick={auth.logout}>로그아웃</button>}
      </form>
    </div>
  );
}
