// 메뉴 한 곳 (오더 M, 2026-12-07): 교직원 메뉴 항목과 "핵심 / 더보기" 구분.
// 핵심 · 더보기를 바꾸려면 그 항목의 `more: true` 한 줄만 넣거나 뺀다. 주소 · 권한 · 화면은 그대로이고, 메뉴에서 보이는 자리만 바뀐다.
// Shell(위쪽 탭 · 왼쪽 메뉴 · 서랍)과 홈("그 밖의 할 일")이 같은 표시를 읽는다.
import type { Permission } from './types';

export interface Leaf { href: string; label: string; badge?: string; perm?: Permission; more?: boolean }
export interface Group { id: string; label: string; items: (Leaf | Group)[]; keep?: boolean; home?: string } // keep: 보이는 항목이 하나여도 묶음 제목을 남긴다. home: 위쪽 탭을 눌렀을 때 열 화면(없으면 첫 항목)
export type Node = Leaf | Group;
export const isGroup = (n: Node): n is Group => 'items' in n;

export const MENU: Node[] = [
  // 홈(대시보드)은 메뉴에 두지 않고 로고를 누르면 간다 (사용자 결정 2026-12-02)
  {
    id: 'students', label: '학생', home: '/students', items: [ // 탭을 누르면 학생 명단(메뉴 순서는 입학부터)
      // 핵심은 학생의 입학부터 졸업까지 한 줄로 (들어온다 → 다닌다 → 기록한다 → 졸업한다, 하윤 2026-12-07)
      { href: '/students/admission', label: '입학' },
      { href: '/students', label: '학생 명단' },
      { href: '/records/attendance', label: '출석' },
      { href: '/records/life', label: '생활 기록' },
      { href: '/students/plans', label: '주간 계획', more: true }, // 학생이 쓰는 계획, 교사는 필요할 때 점검만
      { href: '/students/kpi', label: '쿼터 KPI' },
      { href: '/records/interviews', label: '면담 일지' },
      { href: '/students/monthly', label: '월간 일지', more: true },
      { href: '/records/schoolrecord', label: '학교생활기록부' },
      { href: '/students/graduation', label: '졸업 요건' },
    ],
  },
  {
    id: 'subjects', label: '교과', items: [
      { href: '/admin/timetable', label: '시간표' },
      { href: '/subjects/roadmap', label: '교과 로드맵' },
      { href: '/subjects/plans', label: '과목 운영안', more: true },
      { href: '/records/diagnosis', label: '진단평가', more: true },
      { href: '/records/grades', label: '성적' },
      { href: '/reports', label: '학습 진도 보고서' },
    ],
  },
  {
    id: 'admin', label: '행정', items: [
      { href: '/admin/calendar', label: '학사일정' },
      { href: '/admin/duty', label: '당번표' },
      { href: '/admin/certificates', label: '증명서' },
      { href: '/admin/routine', label: '정기 업무', more: true },
    ],
  },
  {
    id: 'finance', label: '재무', items: [
      // 모두가 쓰는 구입 신청을 먼저, 회계 권한 메뉴는 뒤에
      { href: '/admin/accounting', label: '구입 신청', more: true },
      { href: '/admin/accounting/approve', label: '결재', perm: 'accounting', more: true },
      { href: '/admin/finance', label: '수납', perm: 'accounting', more: true },
      { href: '/admin/accounting/ledger', label: '회계 장부', perm: 'accounting', more: true },
    ],
  },
  {
    id: 'rules', label: '학칙 · 서식', items: [
      { href: '/hakchik', label: '학칙' },
      { href: '/forms', label: '별지 서식' },
    ],
  },
];

/** 관리자만 보는 계정 묶음 (승인 대기 수 배지는 부르는 쪽이 넣는다) */
export const accountsGroup = (pending: number): Group => ({
  id: 'accounts', label: '계정', items: [
    { href: '/admin/staff', label: '교직원', more: true },
    { href: '/admin/users', label: '계정 · 권한', badge: pending ? String(pending) : undefined, more: true },
  ],
});

export const MORE_ID = 'more';

/** 핵심 묶음들(더보기 항목을 뺀 것) + 맨 끝 "더보기" 묶음(원래 묶음 제목별로). 빈 묶음은 뺀다 */
export function splitMenu(nodes: Node[]): Node[] {
  const pick = (ns: Node[], more: boolean): Node[] => ns.flatMap((n): Node[] => {
    if (!isGroup(n)) return !!n.more === more ? [n] : [];
    const items = pick(n.items, more);
    return items.length ? [{ ...n, items }] : [];
  });
  const core = pick(nodes, false);
  const moreGroups = (pick(nodes, true) as Group[]).map(g => ({ ...g, id: `${MORE_ID}-${g.id}`, keep: true }));
  return moreGroups.length ? [...core, { id: MORE_ID, label: '더보기', items: moreGroups }] : core;
}

/** 이 주소가 더보기 화면인가 (가장 길게 맞는 메뉴 항목 기준, ?뒤는 무시). 메뉴에 없는 주소는 false */
export function isMoreHref(href: string, nodes: Node[] = [...MENU, accountsGroup(0)]): boolean {
  const path = href.split('?')[0];
  const leaves: Leaf[] = [];
  const walk = (ns: Node[]) => ns.forEach(n => (isGroup(n) ? walk(n.items) : leaves.push(n)));
  walk(nodes);
  const hit = leaves.filter(l => path === l.href || path.startsWith(l.href + '/')).sort((a, b) => b.href.length - a.href.length)[0];
  return !!hit?.more;
}
