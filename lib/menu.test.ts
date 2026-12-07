import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MENU, accountsGroup, isGroup, isMoreHref, sections, type Group, type Node } from './menu.ts';

const labels = (ns: Node[]): string[] => ns.flatMap(n => (isGroup(n) ? labels(n.items) : [n.label]));
const g = (id: string) => [...MENU, accountsGroup(2)].find(n => isGroup(n) && n.id === id) as Group;

test('묶음 안 핵심 → 보조: 학생 5 ┃ 2 · 학적 4 · 교과 4 ┃ 2 · 행정 2 ┃ 1, 학적 · 재무 · 계정 · 학칙은 보조 없음 (학적 분리 2026-12-07)', () => {
  const sp = (id: string) => { const x = sections(g(id).items); return [labels(x.core), labels(x.more)]; };
  assert.deepEqual(sp('students'), [['학생 명단', '출석', '생활 기록', '쿼터 KPI', '면담 일지'], ['주간 계획', '월간 일지']]);
  assert.deepEqual(sp('hakjeok'), [['입학', '학교생활기록부', '졸업 요건', '증명서'], []]);
  assert.equal(g('hakjeok').home, '/students/admission');
  assert.deepEqual(MENU.map(n => n.label), ['학생', '학적', '교과', '행정', '재무', '학칙 · 서식']);
  assert.deepEqual(sp('subjects'), [['시간표', '교과 로드맵', '성적', '학습 진도 보고서'], ['과목 운영안', '진단평가']]);
  assert.deepEqual(sp('admin'), [['학사일정', '당번표'], ['정기 업무']]);
  for (const id of ['finance', 'accounts', 'rules']) assert.deepEqual(sp(id)[1], [], id);
  assert.equal(g('students').home, '/students'); // 탭을 누르면 학생 명단
  assert.equal((g('accounts').items[1] as { badge?: string }).badge, '2');
});

test('isMoreHref: 가장 길게 맞는 항목 기준, 쿼리 무시, 재무 · 계정 · 메뉴 밖 주소는 보조가 아니다', () => {
  assert.equal(isMoreHref('/students/monthly'), true);
  assert.equal(isMoreHref('/students/kpi?tab=review'), false);
  assert.equal(isMoreHref('/students/plans'), true);
  assert.equal(isMoreHref('/admin/routine'), true);
  assert.equal(isMoreHref('/admin/certificates'), false);
  assert.equal(isMoreHref('/admin/accounting/approve'), false);
  assert.equal(isMoreHref('/admin/users'), false);
  assert.equal(isMoreHref('/records/attendance'), false);
  assert.equal(isMoreHref('/students/s01'), false); // 학생 상세는 학생 명단 아래
  assert.equal(isMoreHref('/'), false);
});
