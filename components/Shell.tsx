'use client';
import { ask, CloseIcon, PageLoading, StudentPicker, useBlankCells } from '@/components/ui';
import { askDo, eul, PICKER } from '@/lib/messages';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition, type ReactNode } from 'react';
import { useHub } from '@/lib/store';
import { useAuth } from '@/lib/auth';
import { can } from '@/lib/permissions';
import { MENU, accountsGroup, isGroup, sections, type Group, type Leaf, type Node } from '@/lib/menu';
import { today, QUARTER_LABEL, quarterOf } from '@/lib/rules';
import AuthScreen, { ChangePasswordScreen } from './AuthScreen';
import CloudBanner from './CloudBanner';
import StudentHome from './StudentHome';
import { PREVIEW_PREFIX, previewAllowed } from '@/lib/preview';
import { CLOUD } from '@/lib/supabase';
import { exportAll } from '@/lib/exportData';
import { toast } from '@/lib/toast';

// 메뉴 항목과 핵심 / 보조 구분은 lib/menu.ts 한 곳 (오더 M 재정정: 보조는 묶음 안 구분선 아래)

const OPEN_KEY = 'hils-hub-menu-v4';

export default function Shell({ children }: { children: ReactNode }) {
  const path = usePathname() || '/';
  useBlankCells(); // 휴대폰 목록 표 2줄의 빈 칸 · "-" 칸 숨김 표시
  const hub = useHub();
  const auth = useAuth();
  const [open, setOpen] = useState<Record<string, boolean>>({}); // 기본: 지금 화면이 있는 묶음만 펼침
  useEffect(() => {
    try { const raw = localStorage.getItem(OPEN_KEY); if (raw) setOpen(JSON.parse(raw)); } catch {}
  }, []);
  // 모바일: 메뉴는 왼쪽에서 열리는 서랍. 다른 화면으로 가면 닫는다
  const [drawer, setDrawer] = useState(false);
  // 서랍(휴대폰 · 태블릿)의 큰 묶음은 하나만 펼친다(하윤 2026-12-08): undefined = 현재 화면이 속한 묶음, null = 모두 접힘
  const [drawerGroup, setDrawerGroup] = useState<string | null | undefined>(undefined);
  useEffect(() => { if (drawer) setDrawerGroup(undefined); }, [drawer]);
  // 아래 탭 "학생 찾기": 학생 고르기 목록(StudentPicker) → 학생 상세
  const [finding, setFinding] = useState(false);
  const router = useRouter();
  // 휴대폰 학생 찾기: 고르면 시트를 닫고 바로 본문 자리에 로딩을 보인다(새 화면이 올 때까지 이전 화면이 가만히 있지 않게, B-61)
  const [navPending, startNav] = useTransition();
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
  useEffect(() => { setDrawer(false); setTabOpen(null); setFinding(false); }, [path]);
  // 화면 안 "⋯" · "기록 쓰기 ▾" 메뉴(.more)는 Esc로 닫는다: 열린 메뉴의 단추를 한 번 눌러 그 화면의 상태로 닫고 포커스를 단추에 (check 권장)
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // 열린 창(.modal-bg)은 바깥을 누른 것과 같게 닫는다: 적어 둔 글이 있으면 묻는 backdropClose를 그대로 탄다 (check 권장)
      const bgs = document.querySelectorAll<HTMLElement>('.modal-bg');
      // 먼저 지금 칸에서 포커스를 뺀다: 칸을 떠날 때 저장하는 칸(CellInput, 교직원 상세)이 저장된 뒤 닫히게 (check 12:49)
      if (bgs.length) { (document.activeElement as HTMLElement | null)?.blur?.(); bgs[bgs.length - 1].dispatchEvent(new MouseEvent('click', { bubbles: true })); return; }
      const btn = document.querySelector<HTMLButtonElement>('.main .more > button[aria-expanded="true"]');
      if (btn) { btn.click(); btn.focus(); }
    };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, []);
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

  // 학생 찾기 목록 = 학생 명단의 재학 탭과 같은 값 · 순서 (어린 학년 → 이름)
  const activeStudents = hub.students.filter(s => s.status === '재학').sort((a, b) => b.birthYear - a.birthYear || a.name.localeCompare(b.name));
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
  // 메뉴: 묶음마다 핵심 → 가는 구분선 → 보조(흐린 글자, lib/menu.ts more). 위쪽 탭 · 왼쪽 · 서랍 · 즐겨찾기 고르기가 같은 순서
  // 계정 묶음(교직원 · 계정 · 권한)과 승인 대기 배지는 계정 관리 권한(학교장 기본, 관리자는 모두)
  const canAccounts = can(auth.me, 'accounts');
  const fullMenu: Node[] = canAccounts ? [...MENU, accountsGroup(pending)] : MENU;
  const menu = fullMenu;

  // 권한이 없는 메뉴는 숨기고, 항목이 하나뿐인 그룹은 접기 없이 그 항목만 보인다
  const allowed = (ns: Node[]): Node[] => ns.flatMap((n): Node[] => {
    if (!isGroup(n)) return !n.perm || can(auth.me, n.perm) ? [n] : [];
    const items = allowed(n.items);
    if (!items.length) return [];
    if (items.length === 1 && !isGroup(items[0])) return [{ ...(items[0] as Leaf), label: n.label }];
    return [{ ...n, items } as Group];
  });
  // 핵심 항목 다음 구분선, 그 아래 보조 항목 (접지 않고 늘 보인다)
  const withSep = (nodes: Node[], one: (n: Node) => ReactNode, key: string): ReactNode => {
    const { core, more } = sections(nodes);
    return <>{core.map(one)}{core.length > 0 && more.length > 0 && <div key={`sep-${key}`} className="nav-sep" role="separator" />}{more.map(one)}</>;
  };
  const render = (nodes: Node[], depth: number, key = 'top'): ReactNode => withSep(allowed(nodes), n => {
    if (!isGroup(n)) {
      return (
        <Link key={n.href} href={n.href} className={`nav-leaf d${depth}${n.more ? ' sec' : ''}${on(n.href) ? ' on' : ''}`}>
          <span>{n.label}</span>
          {n.badge && <span className="n">{n.badge}</span>}
        </Link>
      );
    }
    // 큰 묶음(d0)은 하나만 열린다: 하나를 열면 열려 있던 다른 묶음은 닫힌다. 그 안의 작은 묶음은 예전처럼 따로
    const isOpen = depth === 0 ? (drawerGroup === undefined ? contains(n) : drawerGroup === n.id) : open[n.id] ?? contains(n);
    return (
      <div key={n.id} className={`nav-group-wrap d${depth}`}>
        <button type="button" className={`nav-toggle d${depth}${contains(n) ? ' has-on' : ''}`} aria-expanded={isOpen} onClick={() => (depth === 0 ? setDrawerGroup(isOpen ? null : n.id) : toggle(n.id))}>
          <span className={`caret${isOpen ? ' open' : ''}`} aria-hidden>▸</span>{n.label}{!isOpen && hasUsers(n) && pendingBadge}
        </button>
        {isOpen && <div className="nav-children">{render(n.items, depth + 1, n.id)}</div>}
      </div>
    );
  }, key);

  // 상단 탭(1단계) = 묶음, 왼쪽 메뉴(2단계) = 고른 묶음의 세부 메뉴 (사용자 결정 2026-12-02). 휴대폰 · 태블릿 서랍은 전체 메뉴.
  const tops = allowed(menu);
  // 탭을 눌렀을 때 열 화면: 묶음의 home(보이는 항목일 때) → 첫 항목
  const firstHref = (n: Node): string => {
    if (!isGroup(n)) return n.href;
    const vis: string[] = []; const w = (ns: Node[]) => ns.forEach(x => (isGroup(x) ? w(x.items) : vis.push(x.href))); w(n.items);
    return n.home && vis.includes(n.home) ? n.home : firstHref(n.items[0]);
  };
  // 승인 대기 수는 계정 · 권한이 든 묶음에 같은 배지 (위쪽 탭 · 서랍의 접힌 묶음)
  const hasUsers = (n: Node): boolean => (isGroup(n) ? n.items.some(hasUsers) : n.href === '/admin/users');
  const pendingBadge = canAccounts && pending ? <span className="n">{pending}</span> : null;
  const topOn = (n: Node) => (isGroup(n) ? contains(n) : on(n.href));
  // 보이는 세부 메뉴가 하나뿐이라 상단 탭이 그 메뉴 하나로 접힌 묶음(예: 교사 계정의 재무 → 구입 신청)도
  // 왼쪽에는 즐겨찾기가 아니라 그 묶음의 메뉴 한 줄을 보인다
  const current = (tops.find(n => isGroup(n) && contains(n)) as Group | undefined)
    ?? menu.filter(isGroup).map(g => ({ ...g, items: allowed(g.items) }) as Group).find(g => g.items.length > 0 && contains(g));
  const leafLabel = (() => {
    let found = '';
    const walk = (ns: Node[]) => ns.forEach(n => { if (isGroup(n)) walk(n.items); else if (!found && on(n.href)) found = n.label; });
    walk(fullMenu);
    return found;
  })();
  const SHORT: Record<string, string> = { subjects: '교과', admin: '행정', finance: '재무', rules: '학칙 · 서식', accounts: '계정' };
  const flat = (g: Group): ReactNode => withSep(allowed(g.items), n => isGroup(n)
    ? <div key={n.id} className="nav-sub-group"><div className="nav-sub-title">{n.label}</div>{flat(n)}</div>
    : <div key={n.href} className="nav-row"><Link href={n.href} className={`nav-leaf d1${n.more ? ' sec' : ''}${on(n.href) ? ' on' : ''}`}><span>{n.label}</span>{n.badge && <span className="n">{n.badge}</span>}</Link>{star(n.href, n.label)}</div>, g.id);
  // 즐겨찾기: 메뉴 줄에 마우스를 올리면 ☆, 누르면 홈 왼쪽 "즐겨찾기"에 들어간다 (계정마다, 이 브라우저에 저장)
  const labelOf = new Map<string, string>();
  const walkLabels = (ns: Node[]) => ns.forEach(n => (isGroup(n) ? walkLabels(n.items) : labelOf.set(n.href, n.label)));
  walkLabels(allowed(fullMenu));
  const favList = (favs ?? []).filter(h => labelOf.has(h));
  const star = (href: string, label: string) => {
    const onFav = favList.includes(href);
    return <button type="button" className={`fav-star${onFav ? ' on' : ''}`} aria-pressed={onFav} aria-label={onFav ? `${label} 즐겨찾기 해제` : `${label} 즐겨찾기 추가`} title={onFav ? '즐겨찾기 해제' : '즐겨찾기 추가'}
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
          <div className="profile-head"><b>{auth.me!.name}</b><span>{isAdmin ? '관리자' : auth.me!.staffRole || '교사'} · {QUARTER_LABEL[quarterOf(today())]}</span></div>
          <Link role="menuitem" href="/me">마이페이지</Link>
          {!CLOUD && <>
            <div className="profile-sep" />
            <div className="profile-label">시안 데이터</div>
            <button type="button" role="menuitem" onClick={async () => { const r = await exportAll(); toast(`${eul(r.name)} 저장했습니다 (파일 ${r.files}개, ${Math.round(r.bytes / 1024)}KB)`, 'ok'); }}>데이터 내보내기</button>
            <button type="button" role="menuitem" onClick={async () => { if (await ask(askDo('입력한 기록을 모두 삭제하시겠습니까?', '삭제', '삭제한 뒤에는 복구할 수 없고, 명단은 처음 상태로 돌아갑니다(계정은 그대로). 먼저 "데이터 내보내기"로 백업해 주세요.'))) hub.reset(); }}>데이터 초기화</button>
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
                  {/* 탭을 누르면 그 묶음의 첫 화면(home, 학생 = 학생 명단) */}
                  <Link href={firstHref(n)} className={topOn(n) ? 'on' : ''} aria-current={topOn(n) ? 'true' : undefined}>{label}{hasUsers(n) && pendingBadge}</Link>
                  {/* 마우스를 올리면 그 묶음의 세부 메뉴가 작게 펼쳐진다 (왼쪽 메뉴를 접어도 바로 이동) */}
                  {leaves.length > 1 && <div className="tab-menu" role="menu">
                    {withSep(leaves, x => { const l = x as Leaf; return <Link key={l.href} role="menuitem" href={l.href} className={`${l.more ? 'sec' : ''}${on(l.href) ? ' on' : ''}`} onClick={e => { (e.currentTarget as HTMLElement).blur(); setTabOpen(null); }}>{l.label}{l.badge && <span className="n">{l.badge}</span>}</Link>; }, key)}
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
      {/* 서랍 안 링크를 누르면 닫는다: 경로가 그대로인 링크(같은 화면 · 주소 뒤 ?만 다른 것)도 닫히게 — 경로가 바뀌면 위 useEffect가 닫는다 */}
      <aside className="side" aria-label="메뉴" onClick={e => { if (drawer && (e.target as HTMLElement).closest('a')) setDrawer(false); }}>
        <button type="button" className="btn icon drawer-close" aria-label="메뉴 닫기" title="메뉴 닫기" onClick={() => setDrawer(false)}><CloseIcon /></button>
        <Link href="/" className="brand" aria-label="HILS Hub 홈" title="홈으로"><img className="brand-logo" src="/hils-emblem.svg" alt="" /><div><b>HILS Hub</b><span>학교 운영 시스템</span></div></Link>
        <nav className={`nav nav-full${current ? ' has-sub' : ''}`}>{render(menu, 0)}</nav>
        <nav className="nav nav-sub" aria-label={current ? `${current.label} 메뉴` : '즐겨찾기'}>
          {!current && <div className="nav-sub-head"><span>즐겨찾기</span></div>}
          {current ? flat(current) : favEdit ? <>
            {/* 즐겨찾기 고르기: 모든 메뉴를 묶음별로, ☆로 넣고 뺀다 */}
            {allowed(fullMenu).filter(isGroup).map(g => <div key={g.id} className="nav-sub-group"><div className="nav-sub-title">{g.label}</div>
              {withSep(allowed(g.items).filter((n): n is Leaf => !isGroup(n)), x => { const n = x as Leaf; return <div key={n.href} className="nav-row fav-pick"><span className={`nav-leaf d1${n.more ? ' sec' : ''}`}><span>{n.label}</span></span>{star(n.href, n.label)}</div>; }, g.id)}</div>)}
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
        {navPending ? <PageLoading /> : children}
      </div>
      <nav className="tabbar no-print" aria-label="자주 쓰는 메뉴">
        {TABBAR.map(t => {
          const on = t.href === '/' ? path === '/' : path.startsWith(t.href);
          return <Link key={t.href} href={t.href} className={on ? 'on' : ''} aria-current={on ? 'page' : undefined}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={t.icon} /></svg><span>{t.label}</span></Link>;
        })}
        <button type="button" aria-haspopup="dialog" aria-expanded={finding} onClick={() => setFinding(true)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4" /></svg><span>학생 찾기</span></button>
        <button type="button" aria-expanded={drawer} onClick={() => setDrawer(true)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg><span>메뉴</span></button>
      </nav>
      {finding && <StudentPicker bar={false} open title={PICKER.findTitle} students={activeStudents} onOpenChange={setFinding} onChange={id => { setFinding(false); startNav(() => router.push(`/students/${id}`)); }} />}
    </div>
  );
}

/** 휴대폰(≤760) 아래 탭 (하윤 2026-12-08): 출석 · 생활 기록 · 홈(가운데) · 학생 찾기 · 메뉴(서랍). 교사가 폰으로 매일 체크 · 검토하는 것만 */
const TABBAR = [
  { href: '/records/attendance', label: '출석', icon: 'M9 11l3 3 8-8M20 12v7a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h11' },
  { href: '/records/life', label: '생활 기록', icon: 'M8 4h8M9 2v4M15 2v4M6 4h12a1 1 0 0 1 1 1v15a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM9 11h6M9 15h4' },
  { href: '/', label: '홈', icon: 'M4 11l8-7 8 7v9a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1z' },
];
