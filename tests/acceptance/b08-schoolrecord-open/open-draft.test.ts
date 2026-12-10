// B-08 생기부가 목록에서 열기만 해도 한 부 생기는 문제 (백로그 S-07). 매니저만 고친다.
// 열기 = 저장 안 된 초안. 처음 고칠 때 저장된다. 이미 생긴 빈 기록은 미작성 · 할 일 미완료로 센다. 이름은 가상.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as model from '../../../lib/schoolRecordModel.ts';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('열기만 하면 저장하지 않는다: open()에서 saveSchoolRecord를 부르지 않는다', () => {
  const src = read('app/records/schoolrecord/page.tsx');
  const i = src.indexOf('const open =');
  assert.ok(i > 0);
  const body = src.slice(i, src.indexOf('const doc =', i));
  assert.ok(!body.includes('saveSchoolRecord'), 'open 안에서 저장 금지');
});

test('빈 기록 판정 한 곳: isEmptyRecord (작성중 · 채운 항목 0)', () => {
  const f = (model as any).isEmptyRecord;
  assert.equal(typeof f, 'function');
  const blank = (model as any).blankRecord('s1', 2027, 'sr1');
  assert.equal(f(blank), true);
  assert.equal(f({ ...blank, behavior: '수업 태도가 성실함' }), false);
  assert.equal(f({ ...blank, status: '확정' }), false);
});

test('학기 할 일 「학교생활기록부」는 빈 기록을 고친 기록으로 세지 않는다', () => {
  const src = read('components/CadenceTodos.tsx');
  assert.match(src, /isEmptyRecord/);
});

test('목록 상태도 같은 판정을 쓴다', () => {
  assert.match(read('app/records/schoolrecord/page.tsx'), /isEmptyRecord/);
});
