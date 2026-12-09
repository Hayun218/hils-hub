// B-05 1차 범위 추가 8 (개발자 12/9 hub 직접 지시): "학생의 증명서 발급 승인은 교사까지도, 본인 것 신청은 모두가". 매니저만 고친다.
// 학생 증명서(재학 · 졸업 · 수료 · 성적) 승인 = 교사 · 학교장 · 관리자. 교직원 증명서(재직 · 경력) 승인 = 학교장(계정 관리) · 관리자.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { permissionsForRole, canApproveCert } from '../../../lib/permissions.ts';
import type { Account, Permission } from '../../../lib/types.ts';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const acct = (permissions: Permission[]): Account => ({ id: 'x', email: 'x@hils-hub.local', name: '가상', status: '승인', permissions }) as Account;

test('학생 증명서 승인: 교사 · 학교장 · 관리자 / 파트 교사 · 보조 직원은 아님', () => {
  for (const r of ['관리자', '학교장', '교사'] as const) assert.equal(canApproveCert(acct(permissionsForRole(r)), 'student'), true, r);
  for (const r of ['파트 교사', '보조 직원'] as const) assert.equal(canApproveCert(acct(permissionsForRole(r)), 'student'), false, r);
});

test('교직원 증명서 승인: 학교장 · 관리자만', () => {
  for (const r of ['관리자', '학교장'] as const) assert.equal(canApproveCert(acct(permissionsForRole(r)), 'staff'), true, r);
  for (const r of ['교사', '파트 교사', '보조 직원'] as const) assert.equal(canApproveCert(acct(permissionsForRole(r)), 'staff'), false, r);
});

test('증명서 화면 · 발급 창은 canApproveCert로 승인 단추를 가린다', () => {
  const src = read('app/admin/certificates/page.tsx') + read('components/CertIssue.tsx');
  assert.match(src, /canApproveCert/);
});

test('교직원 증명서 발급 길은 교직원 화면에서도 canApproveCert(staff)로만 (reviewer P1)', () => {
  const staff = read('app/admin/staff/page.tsx') + read('components/StaffHR.tsx');
  assert.match(staff, /canApproveCert\([^)]*'staff'\)/);
  const issue = read('components/CertIssue.tsx');
  assert.match(issue, /targets/, '대상 기본값은 고를 수 있는 대상 안에서만');
});

test('교직원 화면은 계정 관리 권한이 없으면 막는다 (reviewer P2)', () => {
  assert.match(read('app/admin/staff/page.tsx'), /can\([^)]*'accounts'\)/);
});

test('가입 신청자가 역할을 스스로 넣지 못한다 · 승인 기본 권한에 관리자 표시 없음 (reviewer P2)', () => {
  const dir = path.join(ROOT, 'supabase/changes');
  const sql = fs.readFileSync(path.join(dir, fs.readdirSync(dir).find(n => /staff-role/.test(n))!), 'utf8');
  assert.match(sql, /profiles_signup/);
  assert.match(sql, /staff_role is null/);
});
