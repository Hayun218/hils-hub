// B-70 월간 일지 숨김 (위키 카드 12/9, 학부모 보고는 쿼터 말 B-69로 일원화). 매니저만 고친다.
// 숨김 = 스위치 하나로 꺼 두기. 화면 · 코드 · 저장 데이터는 그대로 (lib/homeroomSwitch.ts 선례).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { MENU, isGroup, type Node } from '../../../lib/menu.ts';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const exists = (p: string) => fs.existsSync(path.join(ROOT, p));
const hrefs = (ns: Node[]): string[] => ns.flatMap(n => (isGroup(n) ? hrefs(n.items) : [n.href]));

test('스위치 하나: lib/monthlySwitch.ts MONTHLY_ON = false', async () => {
  assert.ok(exists('lib/monthlySwitch.ts'));
  const m = await import('../../../lib/monthlySwitch.ts');
  assert.equal(m.MONTHLY_ON, false);
});

test('메뉴에 월간 일지가 없다 (스위치가 꺼져 있는 동안)', () => {
  assert.ok(!hrefs(MENU).includes('/students/monthly'));
  assert.match(read('lib/menu.ts'), /MONTHLY_ON/, '지우지 않고 스위치로 거른다');
});

test('홈 할 일 「지난달 월간 일지 보내기」는 스위치로 꺼진다', () => {
  const src = read('app/page.tsx');
  assert.match(src, /MONTHLY_ON/);
  const i = src.indexOf('지난달 월간 일지 보내기');
  assert.ok(i > 0);
  assert.ok(src.slice(Math.max(0, i - 300), i).includes('MONTHLY_ON'), '그 할 일 바로 앞에서 스위치를 본다');
});

test('정기 업무 예시 · 흐름 화면 안내에서 월간 일지가 빠진다', () => {
  const routine = read('app/admin/routine/page.tsx');
  assert.match(routine, /MONTHLY_ON/);
  const flow = read('app/flow/page.tsx');
  assert.match(flow, /MONTHLY_ON/);
});

test('화면 · 계산 · 저장은 그대로 남는다 (다시 켤 수 있게)', () => {
  assert.ok(exists('app/students/monthly/page.tsx'));
  assert.ok(exists('lib/monthlyLog.ts'));
  assert.match(read('lib/store.tsx'), /saveMonthlyLog/);
  assert.match(read('lib/types.ts'), /monthlyLogs\?:/);
});
