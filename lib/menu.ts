// 메뉴 한 곳 (오더 M, 2026-12-07 재정정): 교직원 메뉴 항목과 "핵심 / 보조" 구분.
// 보조 항목(`more: true`)은 따로 모으지 않고 **제 묶음 안에서 가는 구분선 아래**에 흐린 글자로 늘 보인다(하윤: 별도 "더보기"는 어색).
// 핵심 · 보조를 바꾸려면 그 항목의 `more: true` 한 줄만 넣거나 뺀다. 주소 · 권한 · 화면은 그대로.
// Shell(위쪽 탭 메뉴 · 왼쪽 메뉴 · 서랍 · 즐겨찾기 고르기)과 홈("그 밖의 할 일")이 같은 표시를 읽는다.
import type { Permission } from './types';
import { MONTHLY_ON } from './monthlySwitch.ts';

export interface Leaf { href: string; label: string; badge?: string; perm?: Permission; more?: boolean }
export interface Group { id: string; label: string; items: (Leaf | Group)[]; home?: string } // home: 위쪽 탭을 눌렀을 때 열 화면(없으면 첫 항목)
export type Node = Leaf | Group;
export const isGroup = (n: Node): n is Group => 'items' in n;

export const MENU: Node[] = [
  // 홈(대시보드)은 메뉴에 두지 않고 로고를 누르면 간다 (사용자 결정 2026-12-02)
  // 생활 · 기록 = 교사가 적는 일(매일 → 쿼터 → 학기), 학적 = 사람과 신분(입학 → 재학 → 졸업 → 증명) (오더 AB, 하윤 2026-12-08).
  // 묶음 id(students · hakjeok)는 예전 그대로 둔다 — 주소 · 저장된 즐겨찾기(href)는 바뀌지 않는다.
  {
    id: 'students', label: '생활 · 기록', home: '/records/attendance', items: [
      { href: '/records/attendance', label: '출석' },
      { href: '/records/life', label: '생활 기록' },
      { href: '/records/interviews', label: '면담 일지' },
      { href: '/students/kpi', label: '쿼터 성장 목표' },
      { href: '/students/materials', label: '학생 자료' }, // 독서록 · 발표 · 과제 보관 (예전 졸업 요건의 "학생 기록" 탭)
      { href: '/records/schoolrecord', label: '학교생활기록부' },
      { href: '/students/plans', label: '주간 계획', more: true }, // 학생이 쓰는 계획, 교사는 필요할 때 점검만
      ...(MONTHLY_ON ? [{ href: '/students/monthly', label: '월간 일지', more: true }] : []), // B-70: 스위치가 꺼져 있는 동안 메뉴에서 숨김 (lib/monthlySwitch.ts)
    ],
  },
  {
    id: 'hakjeok', label: '학적', home: '/students', items: [
      { href: '/students', label: '학생 명단' }, // 학생 상세(/students/[id])도 여기 — 위쪽 탭은 학적
      { href: '/students/admission', label: '입학' },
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
      { href: '/admin/certificates', label: '증명서' }, // 재직 · 재학 · 졸업 · 성적 증명 (개발자 12/9 학적 → 행정, 주소는 그대로)
      { href: '/admin/routine', label: '정기 업무', more: true },
    ],
  },
  {
    id: 'finance', label: '재무', items: [
      // 모두가 쓰는 구입 신청을 먼저, 회계 권한 메뉴는 뒤에
      { href: '/admin/accounting', label: '구입 신청' },
      { href: '/admin/accounting/approve', label: '결재', perm: 'accounting' },
      { href: '/admin/finance', label: '수납', perm: 'accounting' },
      { href: '/admin/finance/budget', label: '예산 · 결산', perm: 'accounting' }, // 거래 내역 · 예산 · 결산 (수납은 학생 교육비만, 개발자 12/9)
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

/** 관리자만 보는 계정 묶음 (승인 대기 수 배지는 부르는 쪽이 넣는다) */
export const accountsGroup = (pending: number): Group => ({
  id: 'accounts', label: '계정', items: [
    { href: '/admin/staff', label: '교직원' },
    { href: '/admin/users', label: '계정 · 권한', badge: pending ? String(pending) : undefined },
  ],
});

/** 묶음 항목을 핵심 → 보조 순으로 (보조가 있으면 그 앞에 구분선 자리). 권한 거르기는 부르는 쪽 */
export function sections<T extends Node>(items: T[]): { core: T[]; more: T[] } {
  return { core: items.filter(n => isGroup(n) || !n.more), more: items.filter(n => !isGroup(n) && !!n.more) };
}

/** 이 주소가 보조 화면인가 (가장 길게 맞는 메뉴 항목 기준, ?뒤는 무시). 메뉴에 없는 주소는 false */
export function isMoreHref(href: string, nodes: Node[] = [...MENU, accountsGroup(0)]): boolean {
  const path = href.split('?')[0];
  const leaves: Leaf[] = [];
  const walk = (ns: Node[]) => ns.forEach(n => (isGroup(n) ? walk(n.items) : leaves.push(n)));
  walk(nodes);
  const hit = leaves.filter(l => path === l.href || path.startsWith(l.href + '/')).sort((a, b) => b.href.length - a.href.length)[0];
  return !!hit?.more;
}
