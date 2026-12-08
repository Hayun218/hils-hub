// 휴대폰 화면 전체 검수 · 범위 19: 교직원 화면 정리 (하윤 "지금 카드에서 해줘", 2026-12-08)
// 완전 삭제는 연결된 기록이 하나도 없는 교직원에만. 그 밖에는 "퇴직 처리".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as staff from '../../../lib/staff.ts';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');
type Hub = Record<string, unknown>;
const canRemove = (staff as Record<string, unknown>).canRemoveTeacher as ((id: string, hub: Hub) => boolean) | undefined;
// 시험용 학교 데이터: 적은 모음만 채우고, 나머지 모음은 빈 배열로 읽힌다
const hubOf = (part: Hub): Hub => new Proxy(part, { get: (o, k) => (k in o ? o[k as string] : []) });
const T = (id: string) => ({ id, name: id === 't-a' ? '가상 교사' : '', subjects: [], areas: [], role: '교사' });
const rec = { id: 'r1', studentId: 's01', type: 'merit', date: '2027-03-02', title: '시험', author: 't-a', private: false, data: { points: 1 } };

test('교직원 화면에 "명단에서 빼기"가 없고 "퇴직 처리"가 있다, 탭은 교직원 · 증명서', () => {
  const page = read('app/admin/staff/page.tsx') + read('components/StaffHR.tsx');
  assert.ok(!page.includes('명단에서 빼기'), '"명단에서 빼기"가 남아 있음');
  assert.ok(page.includes('퇴직 처리'), '"퇴직 처리" 단추가 없음');
  assert.ok(!page.includes("'인사 · 증명서'"), '탭 "인사 · 증명서"가 남아 있음');
});

test('lib/staff.ts canRemoveTeacher: 기록을 쓴 교사는 지울 수 없다', () => {
  assert.equal(typeof canRemove, 'function', 'lib/staff.ts에 canRemoveTeacher(id, hub)가 없음');
  assert.equal(canRemove!('t-a', hubOf({ teachers: [T('t-a')], records: [rec] })), false);
});

test('lib/staff.ts canRemoveTeacher: 막 추가해 아무 데도 쓰이지 않은 교직원은 지울 수 있다', () => {
  assert.equal(typeof canRemove, 'function', 'lib/staff.ts에 canRemoveTeacher(id, hub)가 없음');
  assert.equal(canRemove!('t-new', hubOf({ teachers: [T('t-a'), T('t-new')], records: [rec] })), true);
});
