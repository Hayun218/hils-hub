// 디자인 전체 검수 · 묶음 1(공통): 빈 화면은 한 가지 부품으로 보인다.
// 완료 기준: 표 밖의 빈 화면은 components/ui.tsx의 EmptyState 하나만 쓴다(표 안은 .empty-cell 그대로).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e =>
  e.isDirectory() ? walk(path.join(dir, e.name)) : e.name.endsWith('.tsx') ? [path.join(dir, e.name)] : []);
const files = [...walk(path.join(ROOT, 'app')), ...walk(path.join(ROOT, 'components'))];

test('공통 부품 EmptyState가 components/ui.tsx에 있다', () => {
  const ui = fs.readFileSync(path.join(ROOT, 'components/ui.tsx'), 'utf8');
  assert.match(ui, /export function EmptyState\b/);
});

test('교직원 화면이 화면마다 따로 만든 빈 화면 모양을 쓰지 않는다', () => {
  const OLD = /className="[^"]*\b(routine-empty|rec-empty|sd-empty|cur-empty|empty-cta)\b/;
  const hits = files.filter(f => OLD.test(fs.readFileSync(f, 'utf8'))).map(f => path.relative(ROOT, f));
  assert.deepEqual(hits, []);
});
