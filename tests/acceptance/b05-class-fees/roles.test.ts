// B-05 1차 범위 추가 (개발자 12/9 hub 직접 승인): 역할별 권한 + 비용표 · 감면 줄 누르기 편집. 매니저만 고친다.
// 역할을 고르면 기본 권한이 채워지고 관리자가 칸별로 바꾼다. 장학 승인은 따로 두지 않고 회계 승인(accounting)으로 통으로.
// 관리자(admin)는 역할과 따로 붙이는 표시이고 모든 권한을 가진다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { STAFF_ROLES, permissionsForRole, can } from '../../../lib/permissions.ts';
import type { Account, Permission } from '../../../lib/types.ts';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const sorted = (a: Permission[]) => [...a].sort();
const acct = (permissions: Permission[]): Account => ({ id: 'x', email: 'x@hils-hub.local', name: '가상', status: '승인', permissions }) as Account;

test('역할 다섯 가지 (개발자 12/9: 관리자 역할 추가)', () => {
  assert.deepEqual([...STAFF_ROLES], ['관리자', '학교장', '교사', '파트 교사', '보조 직원']);
});

test('관리자 역할 = 관리자 표시(모든 권한), 관리자만 줄 수 있다', () => {
  assert.deepEqual(permissionsForRole('관리자'), ['admin']);
  assert.match(fs.readFileSync(path.join(ROOT, 'supabase/changes', fs.readdirSync(path.join(ROOT, 'supabase/changes')).find(n => /staff-role/.test(n))!), 'utf8'), /'관리자'/, 'staff_role 값 제한에 관리자');
});

test('역할별 기본 권한 (개발자 표 12/9)', () => {
  assert.deepEqual(sorted(permissionsForRole('학교장')), sorted(['private', 'accounting', 'students', 'schedule', 'hakchik', 'accounts', 'certificates']), '개발자 12/9: 계정 관리까지');
  assert.deepEqual(sorted(permissionsForRole('교사')), sorted(['private', 'accounting', 'students', 'schedule', 'certificates']), '개발자 12/9: 학생 증명서 승인까지');
  assert.deepEqual(sorted(permissionsForRole('파트 교사')), sorted(['private', 'students', 'schedule']), '개발자 12/9: 파트 교사도 학생 관리 · 시간표 · 당번표');
  assert.deepEqual(permissionsForRole('보조 직원'), ['students'], '개발자 12/9: 보조 직원도 학생 관리 · 성적 기입은 한다');
  for (const r of STAFF_ROLES) if (r !== '관리자') assert.ok(!permissionsForRole(r).includes('admin'), `${r}에는 관리자 표시 없음`);
});

test('보조 직원: 비공개 · 회계 막힘 / 파트 교사: 비공개 열람, 회계 막힘', () => {
  const aide = acct(permissionsForRole('보조 직원'));
  assert.equal(can(aide, 'private'), false);
  assert.equal(can(aide, 'accounting'), false);
  const part = acct(permissionsForRole('파트 교사'));
  assert.equal(can(part, 'private'), true);
  assert.equal(can(part, 'accounting'), false);
});

test('관리자는 모든 권한', () => {
  const admin = acct(['admin']);
  for (const p of ['private', 'accounting', 'students', 'schedule', 'hakchik'] as Permission[]) assert.equal(can(admin, p), true, p);
});

test('장학 승인 권한을 따로 만들지 않는다 (회계 승인으로 통으로)', () => {
  assert.doesNotMatch(read('lib/types.ts'), /'scholarship'|장학 승인/);
  assert.match(read('lib/permissions.ts'), /장학/, '회계 승인 설명에 장학이 들어 있다');
});

test('계정에 역할 칸 · 운영 DB 적용 SQL과 되돌리는 SQL', () => {
  assert.match(read('lib/types.ts'), /staffRole\?:/);
  const dir = path.join(ROOT, 'supabase/changes');
  const f = fs.readdirSync(dir).find(n => /staff-role/.test(n));
  assert.ok(f, 'supabase/changes/*staff-role*.sql');
  const sql = fs.readFileSync(path.join(dir, f!), 'utf8');
  assert.match(sql, /add column if not exists staff_role/i, '적용');
  assert.match(sql, /drop column if exists staff_role/i, '되돌리기');
  assert.match(sql, /학교장|교사|파트 교사|보조 직원/, '값 제한(check)');
});

test('계정 만들기는 역할로 기본 권한을 채우고, 새 계정 기본이 "관리자 빼고 모두"가 아니다', () => {
  const ac = read('components/AccountCreate.tsx');
  assert.match(ac, /permissionsForRole/);
  assert.doesNotMatch(ac, /TEACHER_PERMISSIONS/);
  assert.doesNotMatch(read('app/admin/users/page.tsx'), /TEACHER_PERMISSIONS/, '승인할 때도 역할 기준');
  assert.match(read('app/api/accounts/route.ts'), /staff_role|staffRole/, '서버가 역할을 저장');
});

test('비용표 · 감면 목록은 줄을 누르면 그 줄 아래에서 고친다 (공통 펼침 부품)', () => {
  const fin = read('components/Finance.tsx');
  assert.match(fin, /useExpand/);
  assert.match(fin, /ExpandItem/);
});
