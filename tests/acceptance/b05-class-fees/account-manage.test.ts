// B-05 1차 범위 추가 7 (개발자 12/9 hub 직접 지시): "계정 관리는 학교장까지도 허용, 완전 삭제 권한은 나한테만". 매니저만 고친다.
// 계정 관리(accounts) = 계정 만들기 · 승인 · 역할 · 권한. 관리자(admin) 표시를 주고 빼기, 관리자 계정 고치기, 완전 삭제(계정 · 교직원)는 관리자만.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { permissionsForRole, can, canEditAccount, canGrant } from '../../../lib/permissions.ts';
import type { Account, Permission } from '../../../lib/types.ts';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const acct = (id: string, permissions: Permission[]): Account => ({ id, email: `${id}@hils-hub.local`, name: '가상', status: '승인', permissions }) as Account;

test('학교장 역할은 계정 관리를 가진다, 다른 역할은 없다', () => {
  assert.ok(permissionsForRole('학교장').includes('accounts'));
  for (const r of ['교사', '파트 교사', '보조 직원'] as const) assert.ok(!permissionsForRole(r).includes('accounts'), r);
  assert.ok(!permissionsForRole('학교장').includes('admin'));
});

test('계정 관리자는 일반 계정을 고치지만, 관리자 계정은 못 고치고 관리자 표시를 줄 수 없다', () => {
  const principal = acct('p', permissionsForRole('학교장'));
  const teacher = acct('t', permissionsForRole('교사'));
  const dev = acct('d', ['admin']);
  assert.equal(can(principal, 'accounts'), true);
  assert.equal(canEditAccount(principal, teacher), true);
  assert.equal(canEditAccount(principal, dev), false, '관리자 계정은 관리자만');
  assert.equal(canGrant(principal, 'private'), true);
  assert.equal(canGrant(principal, 'admin'), false, '관리자 표시는 관리자만 주고 뺀다');
  assert.equal(canGrant(principal, 'accounts'), true);
  assert.equal(canEditAccount(teacher, acct('x', [])), false, '교사는 계정 관리 못 함');
  assert.equal(canEditAccount(dev, principal), true);
  assert.equal(canGrant(dev, 'admin'), true);
});

test('화면 · 서버: 계정 · 권한 화면과 교직원 펼침은 계정 관리 권한으로, 완전 삭제는 관리자만', () => {
  assert.match(read('app/admin/users/page.tsx'), /can\([^)]*'accounts'\)/, '계정 · 권한 화면은 계정 관리 권한으로 연다');
  assert.match(read('components/StaffHR.tsx'), /canEditAccount|can\([^)]*'accounts'\)/, '교직원 펼침 계정 · 권한 고치기');
  const staff = read('app/admin/staff/page.tsx');
  const del = staff.split('\n').find(l => l.includes('>완전 삭제<'))!;
  assert.ok(/'admin'|isAdmin/.test(staff) && del, '교직원 완전 삭제는 관리자만');
  const api = read('app/api/accounts/route.ts');
  assert.match(api, /accounts/, '서버 계정 만들기는 계정 관리 권한도 허용');
  assert.match(api, /DELETE[\s\S]*isAdmin/, '서버 계정 지우기는 관리자만');
});

test('운영 DB 권한 규칙(RLS) 변경은 적용 SQL과 되돌리는 SQL로', () => {
  const dir = path.join(ROOT, 'supabase/changes');
  const f = fs.readdirSync(dir).find(n => /account-manage/.test(n));
  assert.ok(f, 'supabase/changes/*account-manage*.sql');
  const sql = fs.readFileSync(path.join(dir, f!), 'utf8');
  assert.match(sql, /'accounts'/);
  assert.match(sql, /되돌리기/);
  assert.match(sql, /'admin'/, '관리자 계정 · 관리자 표시는 계속 관리자만');
});

test('계정 묶음(교직원 · 계정 · 권한)은 계정 관리 권한이 있는 사람에게만, 증명서 메뉴는 행정으로', async () => {
  const shell = read('components/Shell.tsx');
  assert.match(shell, /can\([^)]*'accounts'\)[\s\S]{0,200}accountsGroup|accountsGroup[\s\S]{0,200}can\([^)]*'accounts'\)/, '계정 묶음은 계정 관리 권한으로 보인다');
  const { MENU } = await import('../../../lib/menu.ts') as { MENU: { id: string; items: { href?: string }[] }[] };
  const group = (id: string) => MENU.find(g => g.id === id)!;
  assert.ok(group('admin').items.some(i => i.href === '/admin/certificates'), '행정 > 증명서');
  assert.ok(!group('hakjeok').items.some(i => i.href === '/admin/certificates'), '학적에서는 뺀다');
});

test('관리자 역할은 관리자만 줄 수 있다', async () => {
  const { canAssignRole } = await import('../../../lib/permissions.ts') as { canAssignRole: (me: Account, r: string) => boolean };
  assert.equal(canAssignRole(acct('p', permissionsForRole('학교장')), '관리자'), false);
  assert.equal(canAssignRole(acct('p', permissionsForRole('학교장')), '교사'), true);
  assert.equal(canAssignRole(acct('d', ['admin']), '관리자'), true);
});
