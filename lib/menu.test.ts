import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MENU, accountsGroup, isGroup, isMoreHref, splitMenu, type Group, type Node } from './menu.ts';

const labels = (ns: Node[]): string[] => ns.flatMap(n => (isGroup(n) ? labels(n.items) : [n.label]));

test('핵심 메뉴: 학생 8(입학 → 졸업) · 교과 4 · 행정 3 · 학칙 · 서식 2, 재무는 핵심에 없다 (오더 M 정정)', () => {
  const s = splitMenu(MENU);
  const g = (id: string) => s.find(n => isGroup(n) && n.id === id) as Group | undefined;
  assert.deepEqual(labels(g('students')!.items), ['입학', '학생 명단', '출석', '생활 기록', '쿼터 KPI', '면담 일지', '학교생활기록부', '졸업 요건']);
  assert.deepEqual(labels(g('subjects')!.items), ['시간표', '교과 로드맵', '성적', '학습 진도 보고서']);
  assert.deepEqual(labels(g('admin')!.items), ['학사일정', '당번표', '증명서']);
  assert.deepEqual(labels(g('rules')!.items), ['학칙', '별지 서식']);
  assert.equal(g('finance'), undefined);
  assert.equal(g('students')!.home, '/students'); // 탭을 누르면 학생 명단 (메뉴 첫 항목은 입학)
});

test('더보기는 맨 끝, 원래 묶음 제목별로 (관리자면 계정까지)', () => {
  const s = splitMenu([...MENU, accountsGroup(2)]);
  const more = s[s.length - 1] as Group;
  assert.equal(more.label, '더보기');
  assert.deepEqual(more.items.map(n => n.label), ['학생', '교과', '행정', '재무', '계정']);
  assert.deepEqual(labels((more.items[0] as Group).items), ['주간 계획', '월간 일지']);
  assert.equal((more.items[4] as Group).items[1].label, '계정 · 권한');
  assert.equal(((more.items[4] as Group).items[1] as { badge?: string }).badge, '2');
  // 어떤 항목도 빠지거나 겹치지 않는다
  assert.deepEqual(labels(s).sort(), labels([...MENU, accountsGroup(2)]).sort());
});

test('isMoreHref: 가장 길게 맞는 항목 기준, 쿼리 무시, 메뉴 밖 주소는 핵심 취급', () => {
  assert.equal(isMoreHref('/students/monthly'), true);
  assert.equal(isMoreHref('/students/kpi?tab=review'), false);
  assert.equal(isMoreHref('/students/plans'), true);
  assert.equal(isMoreHref('/admin/certificates'), false);
  assert.equal(isMoreHref('/admin/accounting/approve'), true);
  assert.equal(isMoreHref('/records/attendance'), false);
  assert.equal(isMoreHref('/students/s01'), false); // 학생 상세는 학생 명단 아래
  assert.equal(isMoreHref('/admin/users'), true);
  assert.equal(isMoreHref('/'), false);
});
