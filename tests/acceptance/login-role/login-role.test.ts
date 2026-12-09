// B-48 로그인에서 역할을 잘못 고르면 이유 표시 (위키 카드 12/9, P1). 매니저만 고친다.
// 원인(매니저 코드 확인 12/9): 운영 모드 login()이 signInWithPassword로 세션을 먼저 연 뒤 역할 · 상태를 본다.
// 그 사이 onAuthStateChange(SIGNED_IN) → loadMe → me가 잠깐 채워져 Shell이 AuthScreen을 내리고 앱을 그린다.
// 역할이 다르면 signOut → me = null → AuthScreen이 새로 그려져 안내 · 고른 탭 · 입력이 모두 사라진다(= 튕김).
// 고칠 방향: 로그인 확인이 끝날 때까지 인증 이벤트를 화면에 반영하지 않고, 늦게 온 loadMe 결과는 버린다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loginRefusal, createLoginGate } from '../../../lib/loginGate.ts';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('1. 교직원 계정으로 "학생"을 고르면 교직원 안내 + 교직원 쪽으로 가는 길', () => {
  const r = loginRefusal({ role: 'staff', status: '승인' }, 'student');
  assert.ok(r, '막지 않음');
  assert.match(r!.message, /교직원 계정입니다/);
  assert.match(r!.message, /해 주세요$/, '안내 문장은 "~해 주세요" 서술형');
  assert.doesNotMatch(r!.message, /처음 화면/, '같은 화면에 머무르므로 "처음 화면에서"는 맞지 않음');
  assert.equal(r!.switchTo, 'staff');
});

test('2. 학생 계정으로 "교직원"을 고르면 반대 안내가 같은 모양으로', () => {
  const r = loginRefusal({ role: 'student', status: '승인' }, 'staff');
  assert.ok(r);
  assert.match(r!.message, /학생 계정입니다/);
  assert.match(r!.message, /해 주세요$/);
  assert.equal(r!.switchTo, 'student');
});

test('3. 계정 없음 · 승인 대기 · 거절도 이유를 돌려주고, 맞는 계정은 통과', () => {
  assert.match(loginRefusal(null, 'staff')!.message, /계정 정보가 없습니다/);
  assert.match(loginRefusal({ role: 'staff', status: '대기' }, 'staff')!.message, /승인을 기다리/);
  assert.match(loginRefusal({ role: 'staff', status: '거절' }, 'staff')!.message, /승인되지 않았습니다/);
  for (const k of ['대기', '거절'] as const) assert.equal(loginRefusal({ role: 'staff', status: k }, 'staff')!.switchTo, undefined, '역할이 맞으면 가는 길 단추 없음');
  assert.equal(loginRefusal({ role: 'staff', status: '승인' }, 'staff'), null);
  assert.equal(loginRefusal({ role: 'student', status: '승인' }, 'student'), null);
  assert.equal(loginRefusal({ status: '승인' }, 'staff'), null, 'role이 비어 있는 예전 계정은 교직원');
});

test('튕김 0: 로그인 확인 중에는 인증 이벤트를 막고, 늦게 온 결과는 버린다', () => {
  const g = createLoginGate();
  assert.equal(g.blocked(), false);
  g.begin();
  assert.equal(g.blocked(), true, '확인 중인데 이벤트가 통과함');
  g.end();
  assert.equal(g.blocked(), false);
  const a = g.ticket();
  const b = g.ticket();
  assert.equal(g.current(a), false, '먼저 시작한 loadMe 결과가 나중 것을 덮음');
  assert.equal(g.current(b), true);
});

test('운영 모드 로그인이 게이트와 loginRefusal을 쓴다', () => {
  const src = read('lib/auth.tsx');
  const cloud = src.slice(src.indexOf('function CloudAuthProvider'));
  assert.match(cloud, /onAuthStateChange\([\s\S]{0,200}blocked\(\)/, 'onAuthStateChange가 게이트를 보지 않음');
  assert.match(cloud, /\.begin\(\)[\s\S]*signInWithPassword[\s\S]*finally[\s\S]*\.end\(\)/, '로그인 앞뒤로 begin / finally end가 없음');
  assert.match(cloud, /loginRefusal\(/, '역할 · 상태 판단이 한 곳(loginRefusal)이 아님');
  assert.doesNotMatch(src, /처음 화면에서 "/, '옛 안내 문구가 남음');
});

test('로그인 화면: 역할 안내 옆에 맞는 쪽으로 바로 로그인하는 단추, 안내는 알림 역할', () => {
  const src = read('components/AuthScreen.tsx');
  assert.match(src, /switchTo/, '가는 길(switchTo)을 쓰지 않음');
  assert.match(src, /으로 로그인/, '"교직원으로 로그인" · "학생으로 로그인" 단추가 없음');
  assert.match(src, /role="alert"/, '안내가 화면 읽기에 알려지지 않음');
});
