'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useHub } from '@/lib/store';
import { useAuth } from '@/lib/auth';
import { can } from '@/lib/permissions';
import type { Permission } from '@/lib/types';
import { today, QUARTER_LABEL, quarterOf } from '@/lib/rules';
import AuthScreen, { ChangePasswordScreen } from './AuthScreen';
import CloudBanner from './CloudBanner';
import StudentHome from './StudentHome';
import { PREVIEW_PREFIX, previewAllowed } from '@/lib/preview';
import { CLOUD } from '@/lib/supabase';
import { exportAll } from '@/lib/exportData';
import { toast } from '@/lib/toast';

interface Leaf { href: string; label: string; badge?: string; perm?: Permission }
interface Group { id: string; label: string; items: (Leaf | Group)[] }
type Node = Leaf | Group;
const isGroup = (n: Node): n is Group => 'items' in n;

const MENU: Node[] = [
  // 홈(대시보드)은 메뉴에 두지 않고 로고를 누르면 간다 (사용자 결정 2026-12-02)
  {
    id: 'students', label: '학생', items: [
      // 매일 쓰는 것부터 (명단 → 출석 → 생활 기록 → 면담 → 학기 단위)
      { href: '/students', label: '학생 명단' },
      { href: '/students/admission', label: '입학' },
      { href: '/records/attendance', label: '출석' },
      { href: '/records/life', label: '생활 기록' },
      { href: '/students/plans', label: '주간 계획' },
      { href: '/students/kpi', label: '쿼터 KPI' },
      { href: '/records/interviews', label: '면담 일지' },
      { href: '/students/monthly', label: '월간 일지' },
      { href: '/records/schoolrecord', label: '학교생활기록부' },
      { href: '/students/graduation', label: '졸업 요건' },
    ],
  },
  {
    id: 'subjects', label: '교과', items: [
      { href: '/subjects/roadmap', label: '교과 로드맵' },
      { href: '/subjects/plans', label: '과목 운영안' },
      { href: '/admin/timetable', label: '시간표' },
      { href: '/records/diagnosis', label: '진단평가' },
      { href: '/records/grades', label: '성적' },
      { href: '/reports', label: '학습 진도 보고서' },
    ],
  },
  {
    id: 'admin', label: '행정', items: [
      { href: '/admin/calendar', label: '학사일정' },
      { href: '/admin/duty', label: '당번표' },
      { href: '/admin/certificates', label: '증명서' },
      { href: '/admin/routine', label: '정기 업무' },
    ],
  },
  {
    id: 'finance', label: '재무', items: [
      // 모두가 쓰는 구입 신청을 먼저, 회계 권한 메뉴는 뒤에
      { href: '/admin/accounting', label: '구입 신청' },
      { href: '/admin/accounting/approve', label: '결재', perm: 'accounting' },
      { href: '/admin/finance', label: '수납', perm: 'accounting' },
      { href: '/admin/accounting/ledger', label: '회계 장부', perm: 'accounting' },
    ],
  },
  {
    id: 'rules', label: '학칙 · 서식', items: [
      { href: '/hakchik', label: '학칙' },
      { href: '/forms', label: '별지 서식' },
    ],
  },
];

const OPEN_KEY = 'hils-hub-menu-v4';

export default function Shell({ children }: { children: ReactNode }) {
  const path = usePathname() || '/';
  const hub = useHub();
  const auth = useAuth();
  const [open, setOpen] = useState<Record<string, boolean>>({}); // 기본: 지금 화면이 있는 묶음만 펼침
  useEffect(() => {
    try { const raw = localStorage.getItem(OPEN_KEY); if (raw) setOpen(JSON.parse(raw)); } catch {}
  }, []);
  // 모바일: 메뉴는 왼쪽에서 열리는 서랍. 다른 화면으로 가면 닫는다
  const [drawer, setDrawer] = useState(false);
  // 위쪽 탭의 펼친 세부 메뉴는 늘 하나: 마우스 · 키보드가 같은 값을 쓴다 (전에는 :hover와 :focus-within이 따로라 눌렀던 탭 메뉴가 남았다)
  const [tabOpen, setTabOpen] = useState<string | null>(null);
  const escTab = useRef(false); // Esc로 닫고 탭 링크로 포커스를 돌릴 때 그 포커스로 다시 열지 않게
  const [profileOpen, setProfileOpen] = useState(false);
  // 위쪽 막대에 떠 있는 메뉴는 하나만: 프로필을 열면 탭 메뉴를 닫고, 탭에 들어가면 프로필을 닫는다. Esc로 프로필도 닫힌다
  useEffect(() => {
    if (!profileOpen) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setProfileOpen(false); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [profileOpen]);
  const [pwOpen, setPwOpen] = useState(false);
  const favKey = `hils-hub-favs-${auth.me?.id || 'anon'}`;
  const [favs, setFavs] = useState<string[] | null>(null);
  const [favEdit, setFavEdit] = useState(false);
  useEffect(() => { try { const v = localStorage.getItem(favKey); setFavs(v ? JSON.parse(v) : null); } catch { setFavs(null); } }, [favKey]);
  const saveFavs = (list: string[]) => { setFavs(list); try { localStorage.setItem(favKey, JSON.stringify(list)); } catch {} };
  // 왼쪽 메뉴 접기 (데스크톱, 상태 기억)
  // 접힘 상태는 layout의 짧은 스크립트가 그리기 전에 <html data-side>로 넣는다 (새로고침 때 튀지 않게). 움직임은 CSS가 0.2초로 미끄러지게
  const [collapsed, setCollapsed] = useState(() => typeof document !== 'undefined' && document.documentElement.dataset.side === 'collapsed');
  useEffect(() => { setCollapsed(document.documentElement.dataset.side === 'collapsed'); const t = setTimeout(() => document.documentElement.classList.add('side-anim'), 50); return () => clearTimeout(t); }, []);
  const toggleSide = () => setCollapsed(c => {
    const next = !c;
    document.documentElement.dataset.side = next ? 'collapsed' : 'open';
    try { localStorage.setItem('hils-hub-side-collapsed', next ? '1' : '0'); } catch {}
    return next;
  });
  // 단축키 [ : 왼쪽 메뉴 접기 · 펼치기 (입력 중에는 무시)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '[' || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      toggleSide();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  useEffect(() => { setDrawer(false); setTabOpen(null); }, [path]);
  useEffect(() => {
    if (!drawer) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setDrawer(false); };
    window.addEventListener('keydown', esc);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', esc); document.body.style.overflow = ''; };
  }, [drawer]);
  const toggle = (id: string) => setOpen(o => {
    const next = { ...o, [id]: !o[id] };
    try { localStorage.setItem(OPEN_KEY, JSON.stringify(next)); } catch {}
    return next;
  });

  if (!auth.ready) return null;
  if (!auth.me) return <AuthScreen />;
  if (auth.me.mustChangePassword) return <ChangePasswordScreen />;
  if (auth.me.role === 'student') return <StudentHome />;
  // 로컬 모드 미리보기(/preview/…)는 교직원 틀 없이 그 화면만 (운영 모드에서는 경로 자체가 404)
  if (path.startsWith(PREVIEW_PREFIX) && previewAllowed()) return <>{children}</>;

  const leaves: string[] = [];
  const collect = (ns: Node[]) => ns.forEach(n => (isGroup(n) ? collect(n.items) : leaves.push(n.href)));
  collect(MENU);
  // 가장 길게 맞는 메뉴 하나만 켠다 (하위 경로가 겹치면 더 긴 쪽)
  const best = leaves.filter(h => (h === '/' ? path === '/' : path === h || path.startsWith(h + '/'))).sort((a, b) => b.length - a.length)[0];
  const on = (href: string) => href === best || (href === '/subjects/roadmap' && path.startsWith('/subjects/books')) || // 교재는 교과 로드맵 안의 화면
    (href === '/admin/staff' && path.startsWith('/admin/staff')) || (href === '/admin/users' && path.startsWith('/admin/users'));
  const contains = (g: Group): boolean => g.items.some(n => (isGroup(n) ? contains(n) : on(n.href)));
  const isAdmin = can(auth.me, 'admin');
  const pending = auth.accounts.filter(a => a.status === '대기').length;
  const menu: Node[] = isAdmin ? [...MENU, {
    id: 'accounts', label: '계정', items: [
      { href: '/admin/staff', label: '교직원' },
      { href: '/admin/users', label: '계정 · 권한', badge: pending ? String(pending) : undefined },
    ],
  }] : MENU;

  // 권한이 없는 메뉴는 숨기고, 항목이 하나뿐인 그룹은 접기 없이 그 항목만 보인다
  const allowed = (ns: Node[]): Node[] => ns.flatMap((n): Node[] => {
    if (!isGroup(n)) return !n.perm || can(auth.me, n.perm) ? [n] : [];
    const items = allowed(n.items);
    if (!items.length) return [];
    if (items.length === 1 && !isGroup(items[0])) return [{ ...(items[0] as Leaf), label: n.label }];
    return [{ ...n, items } as Group];
  });
  const render = (nodes: Node[], depth: number): ReactNode => allowed(nodes).map(n => {
    if (!isGroup(n)) {
      return (
        <Link key={n.href} href={n.href} className={`nav-leaf d${depth}${on(n.href) ? ' on' : ''}`}>
          <span>{n.label}</span>
          {n.badge && <span className="n">{n.badge}</span>}
        </Link>
      );
    }
    const isOpen = open[n.id] ?? contains(n);
    return (
      <div key={n.id} className={`nav-group-wrap d${depth}`}>
        <button type="button" className={`nav-toggle d${depth}${contains(n) ? ' has-on' : ''}`} aria-expanded={isOpen} onClick={() => toggle(n.id)}>
          <span className={`caret${isOpen ? ' open' : ''}`} aria-hidden>▸</span>{n.label}
        </button>
        {isOpen && <div className="nav-children">{render(n.items, depth + 1)}</div>}
      </div>
    );
  });

  // 상단 탭(1단계) = 묶음, 왼쪽 메뉴(2단계) = 고른 묶음의 세부 메뉴 (사용자 결정 2026-12-02). 휴대폰 · 태블릿 서랍은 전체 메뉴.
  const tops = allowed(menu);
  const firstHref = (n: Node): string => (isGroup(n) ? firstHref(n.items[0]) : n.href);
  const topOn = (n: Node) => (isGroup(n) ? contains(n) : on(n.href));
  // 보이는 세부 메뉴가 하나뿐이라 상단 탭이 그 메뉴 하나로 접힌 묶음(예: 교사 계정의 재무 → 구입 신청)도
  // 왼쪽에는 즐겨찾기가 아니라 그 묶음의 메뉴 한 줄을 보인다
  const current = (tops.find(n => isGroup(n) && contains(n)) as Group | undefined)
    ?? menu.filter(isGroup).map(g => ({ ...g, items: allowed(g.items) }) as Group).find(g => g.items.length > 0 && contains(g));
  const leafLabel = (() => {
    let found = '';
    const walk = (ns: Node[]) => ns.forEach(n => { if (isGroup(n)) walk(n.items); else if (!found && on(n.href)) found = n.label; });
    walk(menu);
    return found;
  })();
  const SHORT: Record<string, string> = { students: '학생', subjects: '교과', admin: '행정', finance: '재무', rules: '학칙 · 서식', accounts: '계정' };
  const flat = (g: Group): ReactNode => allowed(g.items).map(n => isGroup(n)
    ? <div key={n.id} className="nav-sub-group"><div className="nav-sub-title">{n.label}</div>{flat(n)}</div>
    : <div key={n.href} className="nav-row"><Link href={n.href} className={`nav-leaf d1${on(n.href) ? ' on' : ''}`}><span>{n.label}</span>{n.badge && <span className="n">{n.badge}</span>}</Link>{star(n.href, n.label)}</div>);
  // 즐겨찾기: 메뉴 줄에 마우스를 올리면 ☆, 누르면 홈 왼쪽 "즐겨찾기"에 들어간다 (계정마다, 이 브라우저에 저장)
  const labelOf = new Map<string, string>();
  const walkLabels = (ns: Node[]) => ns.forEach(n => (isGroup(n) ? walkLabels(n.items) : labelOf.set(n.href, n.label)));
  walkLabels(allowed(menu));
  const favList = (favs ?? []).filter(h => labelOf.has(h));
  const star = (href: string, label: string) => {
    const onFav = favList.includes(href);
    return <button type="button" className={`fav-star${onFav ? ' on' : ''}`} aria-pressed={onFav} aria-label={onFav ? `${label} 즐겨찾기에서 빼기` : `${label} 즐겨찾기에 넣기`} title={onFav ? '즐겨찾기에서 빼기' : '즐겨찾기에 넣기'}
      onClick={() => saveFavs(onFav ? favList.filter(h => h !== href) : [...favList, href])}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" /></svg>
    </button>;
  };

  // 오른쪽 위 프로필: 내 계정만(비밀번호 · 로그아웃). 교직원 · 학생 계정과 권한은 상단 "계정 관리" 탭 (사용자 결정 2026-12-02). 데이터 내보내기 · 초기화는 시안 모드에만
  // 컴포넌트(<Profile />)가 아니라 함수 호출: Shell 렌더마다 새 컴포넌트가 되면 버튼이 다시 만들어져 탭 메뉴가 닫히며 렌더될 때 첫 클릭이 사라졌다 (check F1 R2)
  const profile = () => (
    <div className="profile">
      <button type="button" className="profile-btn" aria-haspopup="menu" aria-expanded={profileOpen} onClick={() => { setTabOpen(null); setProfileOpen(o => !o); }}>
        <span className="avatar" aria-hidden>{(auth.me!.name || '?').slice(0, 1)}</span>
        <span className="profile-name">{auth.me!.name}</span>
      </button>
      {profileOpen && <>
        <div className="profile-scrim" onClick={() => setProfileOpen(false)} aria-hidden />
        <div className="profile-menu" role="menu" onClick={() => setProfileOpen(false)}>
          <div className="profile-head"><b>{auth.me!.name}</b><span>{isAdmin ? '관리자' : '교사'} · {QUARTER_LABEL[quarterOf(today())]}</span></div>
          <Link role="menuitem" href="/me">마이페이지</Link>
          {!CLOUD && <>
            <div className="profile-sep" />
            <div className="profile-label">시안 데이터</div>
            <button type="button" role="menuitem" onClick={async () => { const r = await exportAll(); toast(`${r.name} 저장 (파일 ${r.files}개, ${Math.round(r.bytes / 1024)}KB)`, 'ok'); }}>데이터 내보내기</button>
            <button type="button" role="menuitem" onClick={() => { if (confirm('입력한 기록을 모두 지우고 명단을 처음 상태로 되돌릴까요? (계정은 그대로)\n\n되돌릴 수 없습니다. 먼저 "데이터 내보내기"로 백업하세요.') && confirm('정말 지울까요?')) hub.reset(); }}>데이터 초기화</button>
          </>}
          <div className="profile-sep" />
          <button type="button" role="menuitem" onClick={auth.logout}>로그아웃</button>
        </div>
      </>}
    </div>
  );

  return (
    <div className={`app${drawer ? ' drawer-open' : ''}`}>
      <header className="mobile-bar no-print">
        <button type="button" className="mobile-menu" aria-label="메뉴 열기" aria-expanded={drawer} onClick={() => setDrawer(true)}><span /><span /><span /></button>
        <Link href="/" className="mobile-brand" aria-label="HILS Hub 홈"><img src="/hils-emblem.svg" alt="" /><b>HILS Hub</b></Link>
        {profile()}
      </header>
        {/* 데스크톱 틀 (사용자 결정 2026-12-03): 위쪽 막대 = 로고 · 1단계 묶음 탭 · 프로필, 왼쪽 = 2단계 세부 메뉴(접기 · 펼치기) */}
        <header className="topnav no-print">
          <div className="topnav-brandcell">
            <Link href="/" className="topnav-brand" aria-label="HILS Hub 홈" title="홈으로"><img src="/hils-emblem.svg" alt="" /><b>HILS Hub</b></Link>
          </div>
          <nav className={`topnav-tabs${profileOpen ? ' prof-open' : ''}`} aria-label="메뉴 묶음">
            {tops.map(n => {
              const key = isGroup(n) ? n.id : n.href;
              const label = isGroup(n) ? (SHORT[n.id] || n.label) : n.label;
              const leaves: Leaf[] = [];
              const collectLeaves = (ns: Node[]) => ns.forEach(x => (isGroup(x) ? collectLeaves(allowed(x.items)) : leaves.push(x)));
              if (isGroup(n)) collectLeaves(allowed(n.items));
              return (
                <div key={key} className={`tab-wrap${topOn(n) ? ' on' : ''}${tabOpen === key ? ' open' : ''}`}
                  onMouseEnter={() => { setTabOpen(key); setProfileOpen(false); }} onMouseLeave={() => setTabOpen(o => (o === key ? null : o))}
                  onFocus={() => { if (escTab.current) { escTab.current = false; return; } setTabOpen(key); setProfileOpen(false); }} onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget as globalThis.Node | null)) setTabOpen(o => (o === key ? null : o)); }}
                  onKeyDown={e => {
                    if (e.key !== 'Escape') return;
                    setTabOpen(null);
                    // 숨은 세부 메뉴 항목에 포커스가 남지 않게 그 탭 링크로 돌려준다
                    const tab = e.currentTarget.querySelector<HTMLElement>(':scope > a');
                    if (tab && document.activeElement !== tab) { escTab.current = true; tab.focus(); }
                  }}>
                  <Link href={firstHref(n)} className={topOn(n) ? 'on' : ''} aria-current={topOn(n) ? 'true' : undefined}>{label}{isGroup(n) && n.id === 'accounts' && pending ? <span className="n">{pending}</span> : null}</Link>
                  {/* 마우스를 올리면 그 묶음의 세부 메뉴가 작게 펼쳐진다 (왼쪽 메뉴를 접어도 바로 이동) */}
                  {leaves.length > 1 && <div className="tab-menu" role="menu">
                    {leaves.map(l => <Link key={l.href} role="menuitem" href={l.href} className={on(l.href) ? 'on' : ''} onClick={e => { (e.currentTarget as HTMLElement).blur(); setTabOpen(null); }}>{l.label}</Link>)}
                  </div>}
                </div>
              );
            })}
          </nav>
          {!CLOUD && <span className="mode-badge" title="데이터베이스 연결 전 시안입니다. 입력한 기록은 이 브라우저에만 저장되고, 학생 이름은 가상입니다.">시안 · 이 브라우저에만 저장</span>}
          {profile()}
        </header>
      {/* 왼쪽 메뉴 접기 · 펼치기: 메뉴 경계선 위 둥근 손잡이 (Atlassian 방식). 접으면 가는 띠 끝에 그대로 남는다 */}
      <button type="button" className="side-handle no-print" onClick={toggleSide} aria-expanded={!collapsed} aria-label={collapsed ? '메뉴 펼치기' : '메뉴 접기'} title={collapsed ? '메뉴 펼치기 ( [ )' : '메뉴 접기 ( [ )'}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={collapsed ? 'M10 7l5 5-5 5' : 'M14 7l-5 5 5 5'} /></svg>
      </button>
      {drawer && <div className="drawer-scrim no-print" onClick={() => setDrawer(false)} aria-hidden />}
      <aside className="side" aria-label="메뉴">
        <button type="button" className="drawer-close" aria-label="메뉴 닫기" onClick={() => setDrawer(false)}>×</button>
        <Link href="/" className="brand" aria-label="HILS Hub 홈" title="홈으로"><img className="brand-logo" src="/hils-emblem.svg" alt="" /><div><b>HILS Hub</b><span>학교 운영 시스템</span></div></Link>
        <nav className={`nav nav-full${current ? ' has-sub' : ''}`}>{render(menu, 0)}</nav>
        <nav className="nav nav-sub" aria-label={current ? `${current.label} 메뉴` : '즐겨찾기'}>
          {!current && <div className="nav-sub-head"><span>즐겨찾기</span></div>}
          {current ? flat(current) : favEdit ? <>
            {/* 즐겨찾기 고르기: 모든 메뉴를 묶음별로, ☆로 넣고 뺀다 */}
            {allowed(menu).filter(isGroup).map(g => <div key={g.id} className="nav-sub-group"><div className="nav-sub-title">{g.label}</div>
              {allowed(g.items).filter((n): n is Leaf => !isGroup(n)).map(n => <div key={n.href} className="nav-row fav-pick"><span className="nav-leaf d1"><span>{n.label}</span></span>{star(n.href, n.label)}</div>)}</div>)}
            <button type="button" className="btn sm fav-done" onClick={() => setFavEdit(false)}>완료</button>
          </> : <>
            {favList.map(h => <div key={h} className="nav-row"><Link href={h} className="nav-leaf d1"><span>{labelOf.get(h)}</span></Link>{star(h, labelOf.get(h) || '')}</div>)}
            {!favList.length && <p className="fav-empty">자주 쓰는 화면을 모아 두면 홈에서 바로 갈 수 있습니다.</p>}
            <button type="button" className="fav-add" onClick={() => setFavEdit(true)}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>{favList.length ? '즐겨찾기 편집' : '즐겨찾기 추가'}
            </button>
          </>}
        </nav>
      </aside>
      <div className="main">
        {pwOpen && <div className="pw-overlay"><ChangePasswordScreen onClose={() => setPwOpen(false)} /></div>}
        {CLOUD ? <CloudBanner /> : <div className="demo-banner demo-only no-print"><span className="banner-long">2027학년도부터 사용할 HILS 학교 운영 시스템 <b>시안</b>입니다. 데이터베이스 연결 전이라 입력한 기록은 이 브라우저에만 저장되고, 학생 이름은 가상입니다.</span><span className="banner-short"><b>시안</b> · 입력한 기록은 이 브라우저에만 저장되고, 학생 이름은 가상입니다.</span></div>}
        {children}
      </div>
      <nav className="tabbar no-print" aria-label="자주 쓰는 메뉴">
        {TABBAR.map(t => {
          const on = t.href === '/' ? path === '/' : path.startsWith(t.href);
          return <Link key={t.href} href={t.href} className={on ? 'on' : ''} aria-current={on ? 'page' : undefined}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={t.icon} /></svg><span>{t.label}</span></Link>;
        })}
        <button type="button" aria-expanded={drawer} onClick={() => setDrawer(true)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg><span>더보기</span></button>
      </nav>
    </div>
  );
}

/** 휴대폰(≤760) 아래 탭: 매일 쓰는 것만. 나머지는 더보기(서랍) */
const TABBAR = [
  { href: '/', label: '홈', icon: 'M4 11l8-7 8 7v9a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1z' },
  { href: '/students', label: '학생', icon: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M17 11a3 3 0 1 0 0-6M22 21a5 5 0 0 0-4-4.9' },
  { href: '/records/attendance', label: '출석', icon: 'M9 11l3 3 8-8M20 12v7a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h11' },
  { href: '/admin/calendar', label: '일정', icon: 'M7 3v3M17 3v3M4 8h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z' },
];
