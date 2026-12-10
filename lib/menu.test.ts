import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MENU, accountsGroup, isGroup, isMoreHref, sections, type Group, type Node } from './menu.ts';

const labels = (ns: Node[]): string[] => ns.flatMap(n => (isGroup(n) ? labels(n.items) : [n.label]));
const g = (id: string) => [...MENU, accountsGroup(2)].find(n => isGroup(n) && n.id === id) as Group;

test('묶음 안 핵심 → 보조: 생활 · 기록 6 ┃ 1(월간 일지는 B-70 스위치로 숨김) · 학적 4 · 교과 4 ┃ 2 · 행정 2 ┃ 1, 학적 · 재무 · 계정 · 학칙은 보조 없음 (오더 AB 2026-12-08)', () => {
  const sp = (id: string) => { const x = sections(g(id).items); return [labels(x.core), labels(x.more)]; };
  assert.deepEqual(sp('students'), [['출석', '생활 기록', '면담 일지', '쿼터 성장 목표', '학생 자료', '학교생활기록부'], ['주간 계획']]);
  assert.ok(!labels(MENU).includes('월간 일지'), 'MONTHLY_ON이 꺼져 있는 동안 메뉴에 없다');
  assert.deepEqual(sp('hakjeok'), [['학생 명단', '입학', '졸업 요건'], []]);
  assert.equal(g('hakjeok').home, '/students'); // 학적 탭을 누르면 학생 명단
  assert.equal(g('students').home, '/records/attendance'); // 생활 · 기록 탭을 누르면 출석
  assert.deepEqual(MENU.map(n => n.label), ['생활 · 기록', '학적', '교과', '행정', '재무', '학칙 · 서식']);
  assert.deepEqual(sp('subjects'), [['시간표', '교과 로드맵', '성적', '학습 진도 보고서'], ['과목 운영안', '진단평가']]);
  assert.deepEqual(sp('admin'), [['학사일정', '당번표', '증명서'], ['정기 업무']]);
  for (const id of ['finance', 'accounts', 'rules']) assert.deepEqual(sp(id)[1], [], id);
  assert.deepEqual(sp('finance')[0], ['구입 신청', '결재', '수납', '예산 · 결산', '회계 장부']);
  assert.equal((g('accounts').items[1] as { badge?: string }).badge, '2');
});

test('isMoreHref: 가장 길게 맞는 항목 기준, 쿼리 무시, 재무 · 계정 · 메뉴 밖 주소는 보조가 아니다', () => {
  assert.equal(isMoreHref('/students/monthly'), false); // 꺼져 있는 동안 메뉴 밖 주소 (B-70)
  assert.equal(isMoreHref('/students/kpi?tab=review'), false);
  assert.equal(isMoreHref('/students/plans'), true);
  assert.equal(isMoreHref('/admin/routine'), true);
  assert.equal(isMoreHref('/admin/certificates'), false);
  assert.equal(isMoreHref('/admin/accounting/approve'), false);
  assert.equal(isMoreHref('/admin/users'), false);
  assert.equal(isMoreHref('/records/attendance'), false);
  assert.equal(isMoreHref('/students/s01'), false); // 학생 상세는 학생 명단 아래
  assert.equal(isMoreHref('/students/materials?student=s01'), false);
  assert.equal(isMoreHref('/'), false);
});

test('위쪽 탭: 학생 상세 · 학생 명단은 학적, 학생 자료 · 출석은 생활 · 기록 (가장 길게 맞는 항목의 묶음, Shell과 같은 규칙)', () => {
  const groupOf = (path: string) => {
    const hits: [string, string][] = [];
    for (const n of MENU) if (isGroup(n)) for (const l of n.items) if (!isGroup(l) && (path === l.href || path.startsWith(l.href + '/'))) hits.push([l.href, n.id]);
    return hits.sort((a, b) => b[0].length - a[0].length)[0]?.[1];
  };
  assert.equal(groupOf('/students/s01'), 'hakjeok');
  assert.equal(groupOf('/students'), 'hakjeok');
  assert.equal(groupOf('/students/materials'), 'students');
  assert.equal(groupOf('/students/kpi'), 'students');
  assert.equal(groupOf('/records/attendance'), 'students');
  assert.equal(groupOf('/students/graduation'), 'hakjeok');
});

test('재무: 예산 · 결산 화면에서는 「예산 · 결산」만 켜지고, 학생 수납 상세는 「수납」 (가장 길게 맞는 항목, Shell과 같은 규칙)', () => {
  const leaves = g('finance').items.filter(n => !isGroup(n)).map(n => (n as { href: string }).href);
  const best = (path: string) => leaves.filter(h => path === h || path.startsWith(h + '/')).sort((a, b) => b.length - a.length)[0];
  assert.equal(best('/admin/finance/budget'), '/admin/finance/budget');
  assert.equal(best('/admin/finance'), '/admin/finance');
  assert.equal(best('/admin/finance/student/s01'), '/admin/finance');
});
