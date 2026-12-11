// B-82 학칙 별표 8 벌점 한 줄 추가 — 기숙사 점검(불시 점검 포함) 청결 불량, 생활 1점. 매니저만 고친다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DEMERIT_ITEMS } from '../../../lib/rules.ts';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const LABEL = '기숙사 점검(불시 점검 포함) 청결 불량';

test('학칙 별표 8 벌점 표: 청소·당번 불이행 바로 아래 기숙사 점검 한 줄', () => {
  const lines = fs.readFileSync(path.join(ROOT, 'content/hakchik.md'), 'utf8').split('\n');
  const i = lines.indexOf('| 생활 | 청소·당번 불이행 | 1 |  |');
  assert.ok(i >= 0, '청소·당번 불이행 줄');
  assert.equal(lines[i + 1], `| 생활 | ${LABEL} | 1 |  |`);
  assert.equal(lines.filter((l) => l.includes(LABEL)).length, 1, '한 번만');
});

test('벌점 고르기 목록(DEMERIT_ITEMS): 같은 낱말 · 생활 · 1점, 청소·당번 바로 다음', () => {
  const i = DEMERIT_ITEMS.findIndex((d) => d.label === '청소·당번 불이행');
  const item = DEMERIT_ITEMS[i + 1];
  assert.deepEqual({ area: item?.area, label: item?.label, points: item?.points }, { area: '생활', label: LABEL, points: 1 });
  assert.equal(item.action, undefined, '즉시 조치 없음');
});
