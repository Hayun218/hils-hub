// B-05 1차 범위 추가 11 (개발자 12/9 hub 직접 지시): 수납 탭을 미납 내역 · 수납 내역으로 나눈다. 매니저만 고친다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const src = fs.readFileSync(path.join(ROOT, 'components/Finance.tsx'), 'utf8');

test('탭 이름: 첫 탭은 「월별 내역」(달 이름 탭 아님), 달은 탭 안에서 고른다 (범위 추가 13)', () => {
  assert.match(src, /label: '월별 내역'/);
  assert.doesNotMatch(src, /label: `\$\{Number\(month/, '달 이름을 탭 이름으로 쓰지 않는다');
});

test('수납 내역: 학생마다 한 줄, 줄을 누르면 학생 수납 상세로 간다 (범위 추가 13)', () => {
  const start = src.search(/(function|const) PaymentsTab/);
  assert.ok(start >= 0, 'PaymentsTab');
  const body = src.slice(start, src.indexOf('\n}', start) + 2);
  assert.match(body, /\/admin\/finance\/student\//);
  assert.match(body, /router\.push|<Link/);
});

test('수납은 학생 교육비만: 탭 순서 월별 내역 · 수납 내역 · 미납 내역 · 설정 (개발자 12/9 범위 추가 15)', () => {
  const tabBar = src.slice(src.indexOf('<ListTabs'), src.indexOf(']}', src.indexOf('<ListTabs')));
  const keys = [...tabBar.matchAll(/\{ key: '([^']+)'/g)].map(m => m[1]);
  assert.deepEqual(keys.slice(1), ['수납 내역', '미납 내역', '설정'], `지금 ${keys.join(' · ')}`);
  for (const k of ['거래 내역', '예산', '결산', '청구']) assert.ok(!keys.includes(k), `${k} 탭은 수납에서 빠진다`);
});

test('거래 내역 · 예산 · 결산은 재무의 따로 된 화면 「예산 · 결산」으로 (개발자 12/9 범위 추가 15)', async () => {
  const page = 'app/admin/finance/budget/page.tsx';
  assert.ok(fs.existsSync(path.join(ROOT, page)), page);
  const b = fs.readFileSync(path.join(ROOT, page), 'utf8');
  for (const k of ['거래 내역', '예산', '결산']) assert.match(b, new RegExp(`'${k}'`), k);
  assert.match(b, /can\([^)]*'accounting'\)/, '회계 권한만');
  const { MENU } = await import('../../../lib/menu.ts') as { MENU: { id: string; items: { href?: string; label?: string; perm?: string }[] }[] };
  const fin = MENU.find(g => g.id === 'finance')!.items;
  const i = fin.findIndex(x => x.href === '/admin/finance/budget');
  assert.ok(i >= 0, '재무 메뉴에 예산 · 결산');
  assert.equal(fin[i].perm, 'accounting');
  assert.ok(i > fin.findIndex(x => x.href === '/admin/finance'), '수납 다음');
});

test('미납은 그달 탭에서 빠지고 미납 내역 탭에만 (누적이라 달 고르기 없음)', () => {
  const month = src.slice(src.indexOf('function MonthTab'), src.indexOf('\n}\n', src.indexOf('function MonthTab')));
  assert.doesNotMatch(month, /familyArrears/, '그달 탭에는 가정별 미납이 없다');
  assert.match(src, /tab === '미납 내역'/);
  assert.match(src, /'미납 내역'[\s\S]{0,300}(누적|모든 달)/, '미납 내역 탭에서는 달 고르기 대신 누적 안내');
});

test('학생 수납 상세로 가는 길은 이름 링크가 아니라 줄 전체(row-link, 다른 표와 같은 모양) (개발자 12/9)', () => {
  assert.doesNotMatch(src, /<Link href=\{`\/admin\/finance\/student\//, '이름만 누르는 링크를 두지 않는다');
  const rows = src.match(/(className="row-link"|\{\.\.\.rowLink\()[\s\S]{0,160}?router\.push\(/g) || [];
  assert.ok(rows.length >= 3, `월별 내역 미리보기 · 미납 내역 펼친 표 · 수납 내역 줄이 모두 row-link (지금 ${rows.length})`);
});
