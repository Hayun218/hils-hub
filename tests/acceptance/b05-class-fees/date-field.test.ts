// B-05 1차 범위 추가 6 (개발자 12/9 hub 직접 지시): 교직원 인사 기록의 날짜 칸을 브라우저 달력이 아니라 우리 달력으로. 매니저만 고친다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('공통 날짜 칸 부품이 있다 (DateNav와 같은 달력 판을 쓴다)', () => {
  const ui = read('components/ui.tsx');
  assert.match(ui, /export function DateField\(/);
});

test('교직원 인사 기록(입사일 · 퇴직(예정)일 · 생년월일)은 DateField, 브라우저 날짜 칸 없음', () => {
  const hr = read('components/StaffHR.tsx');
  assert.doesNotMatch(hr, /type="date"/);
  const n = (hr.match(/<DateField\b/g) || []).length;
  assert.ok(n >= 3, `DateField ${n}개`);
});
