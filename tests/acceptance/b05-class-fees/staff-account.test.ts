// B-05 1차 범위 추가 5 (개발자 12/9 hub 직접 지시): 교직원 펼침 안에 계정 · 권한, 완전 삭제는 작은 글자 단추 + 확인 창. 매니저만 고친다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('교직원 펼침에서 연결된 계정의 역할 · 권한을 고친다', () => {
  const src = read('app/admin/staff/page.tsx') + read('components/StaffHR.tsx');
  assert.match(src, /setStaffRole/, '역할 고치기');
  assert.match(src, /setPermissions/, '권한 칸 켜고 끄기');
  assert.match(src, /permissionsForRole/, '기본 권한으로 맞추기');
  assert.match(src, /can\([^)]*'admin'\)/, '관리자만 고칠 수 있다');
});

test('완전 삭제는 작은 글자 단추이고 확인 창을 거친다', () => {
  const page = read('app/admin/staff/page.tsx');
  const line = page.split('\n').find(l => l.includes('>완전 삭제<'));
  assert.ok(line, '완전 삭제 단추');
  assert.doesNotMatch(line!, /className="btn /, '버튼 모양이 아니라 글자 단추');
  assert.match(line!, /linklike/, '기존 글자 단추 모양(linklike)');
  assert.match(line!, /ask\(askRemove/, '취소 / 삭제 확인 창');
});
