// B-05 1차 범위 추가 9 (개발자 12/9 hub 직접 지시): "연결된 교사 열 없애줘". 매니저만 고친다.
// 계정 ↔ 교직원 연결은 남기되(교사 칸 자동 등 20곳이 씀) 사람이 고르는 열을 없앤다. 교직원 펼침에서 계정을 만들면 저절로 연결.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { suggestLink } from '../../../lib/permissions.ts';
import type { Account, Teacher } from '../../../lib/types.ts';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const acc = (id: string, name: string, teacherId?: string) => ({ id, email: `${id}@hils-hub.local`, name, status: '승인', permissions: [], role: 'staff', teacherId }) as unknown as Account;
const t = (id: string, name: string) => ({ id, name }) as unknown as Teacher;

test('계정 · 권한 화면에 「연결된 교사」 열이 없다', () => {
  const users = read('app/admin/users/page.tsx');
  assert.doesNotMatch(users, /연결된 교사/);
  assert.doesNotMatch(users, /link-select/);
});

test('교직원 펼침: 연결된 계정이 없으면 계정 만들기(저절로 연결) · 같은 이름 계정 연결 제안', () => {
  const src = read('components/StaffHR.tsx') + read('app/admin/staff/page.tsx');
  assert.match(src, /AccountCreate/, '그 교직원으로 계정 만들기');
  assert.match(src, /suggestLink/, '같은 이름 계정 연결 제안');
  assert.match(read('components/AccountCreate.tsx'), /teacherId/, '만들 때 교직원 연결');
});

test('같은 이름 제안: 연결 안 된 교직원 계정 중 이름이 같은 것이 하나일 때만', () => {
  const teachers = [t('t1', '가상하나'), t('t2', '가상둘')];
  const accounts = [acc('a1', '가상하나'), acc('a2', '가상둘', 't9'), acc('a3', '가상셋')];
  assert.equal(suggestLink(teachers[0], accounts, teachers)?.id, 'a1');
  assert.equal(suggestLink(teachers[1], accounts, teachers), undefined, '이미 다른 교직원에 연결된 계정은 제안하지 않음');
  assert.equal(suggestLink(teachers[0], [...accounts, acc('a4', '가상하나')], teachers), undefined, '같은 이름이 둘이면 제안 안 함');
});

test('연결은 화면에 따로 표시하지 않는다 (개발자 12/9: "그걸 명시하는 게 이상한 거야")', () => {
  assert.doesNotMatch(read('app/admin/users/page.tsx'), /연결 없음/);
});

test('저장된 연결이 비어 있으면 같은 이름 교직원 한 명으로 읽는다 (저장값은 바꾸지 않음)', async () => {
  const { resolveTeacherId } = await import('../../../lib/permissions.ts') as { resolveTeacherId: (a: Account, ts: Teacher[]) => string | undefined };
  const teachers = [t('t1', '가상하나'), t('t2', '가상둘'), t('t3', '가상둘')];
  assert.equal(resolveTeacherId(acc('a1', '가상하나'), teachers), 't1');
  assert.equal(resolveTeacherId(acc('a1', '가상 하나'), teachers), 't1', '띄어쓰기 무시');
  assert.equal(resolveTeacherId(acc('a2', '가상둘'), teachers), undefined, '같은 이름 둘이면 추정 안 함');
  assert.equal(resolveTeacherId(acc('a3', '가상하나', 't2'), teachers), 't2', '저장된 연결이 먼저');
  assert.match(read('lib/auth.tsx'), /resolveTeacherId/, '로그인한 나(me)에 적용');
});

test('다른 계정이 저장 연결한 교직원은 같은 이름 계정에 추정하지 않는다 (reviewer P2)', async () => {
  const { resolveTeacherId } = await import('../../../lib/permissions.ts') as { resolveTeacherId: (a: Account, ts: Teacher[], accounts?: Account[]) => string | undefined };
  const teachers = [t('t1', '가상하나')];
  const a = acc('a', '가상하나', 't1');
  const b = acc('b', '가상하나');
  assert.equal(resolveTeacherId(b, teachers, [a, b]), undefined, 't1은 이미 a에 연결');
  assert.equal(resolveTeacherId(b, teachers, [b]), 't1', '저장 연결이 없으면 추정');
  assert.equal(resolveTeacherId(a, teachers, [a, b]), 't1', '저장 연결은 그대로');
});
