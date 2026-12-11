// B-63 ②-a 쿼터 성장 목표: 나의 목표 → 공통 목표 카드 → 본인 지표 5개 · 주간 계획 미작성 알림. 매니저만 고친다.
// 개발자 12/10: 공통 목표 = 학교가 쿼터마다 정하는 필수 지표(독서 국문 3 · 영문 2, 어니스트도 같음 — 레벨로 교재가 다름).
// 교사 손 줄이기: 다음 쿼터는 지난 값이 자동으로 이어진다. 실적은 독서록 「읽기 완료」로 자동(교사 등록 종이 독서록 포함).
// 이름은 가상.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as cg from '../../../lib/commonGoal.ts';
import { studentKpi, KPI_MAX } from '../../../lib/quarterKpi.ts';
import * as sp from '../../../lib/studyPlan.ts';
import type { KpiItem, QuarterKpi, Submission } from '../../../lib/types.ts';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const api = cg as any;

const log = (id: string, title: string, extra: Partial<Submission> = {}): Submission =>
  ({ id, studentId: 's1', kind: '독서록', title, date: '2027-04-01', ...extra }) as Submission;
const Q2 = { start: '2027-04-01', end: '2027-06-30' };

test('기본 공통 목표: 독서 국문 3 · 영문 2, 대상은 전체 반', () => {
  const goals = api.commonGoalsFor([], '2027-Q2');
  assert.equal(goals.length, 2);
  const ko = goals.find((g: any) => g.lang === '국문'), en = goals.find((g: any) => g.lang === '영문');
  assert.equal(ko.target, 3);
  assert.equal(en.target, 2);
  assert.ok(!ko.classes?.length && !en.classes?.length, '반을 고르지 않으면 전체');
});

test('다음 쿼터는 지난 쿼터 값이 자동으로 이어진다 (교사가 다시 넣지 않음)', () => {
  const sets = [{ period: '2027-Q1', items: [{ id: 'g1', name: '독서 국문', lang: '국문', target: 4 }] }];
  const q3 = api.commonGoalsFor(sets, '2027-Q3');
  assert.equal(q3.length, 1);
  assert.equal(q3[0].target, 4);
  const q2027q1 = api.commonGoalsFor([...sets, { period: '2027-Q3', items: [{ id: 'g2', name: '독서 영문', lang: '영문', target: 1 }] }], '2027-Q2');
  assert.equal(q2027q1[0].target, 4, '뒤 쿼터에 바꾼 값은 앞 쿼터에 번지지 않는다');
});

test('반을 고른 공통 목표는 그 반 학생에게만', () => {
  const sets = [{ period: '2027-Q2', items: [
    { id: 'g1', name: '독서 국문', lang: '국문', target: 3 },
    { id: 'g2', name: '발표', target: 1, classes: ['콜링반'] },
  ] }];
  assert.equal(api.goalsForStudent(sets, '2027-Q2', '어니스트반').length, 1);
  assert.equal(api.goalsForStudent(sets, '2027-Q2', '콜링반').length, 2);
});

test('국문 · 영문은 제목으로 자동 판정, 저장된 값이 있으면 그 값', () => {
  assert.equal(api.bookLang(log('a', '어린 왕자')), '국문');
  assert.equal(api.bookLang(log('b', 'Charlotte\'s Web')), '영문');
  assert.equal(api.bookLang(log('c', 'Wonder', { lang: '국문' } as any)), '국문', '고친 값이 이긴다');
});

test('실적: 그 쿼터 안에 읽기 완료한 독서록만, 지난 쿼터에 시작해도 이번에 끝내면 센다', () => {
  const subs = [
    log('1', '어린 왕자', { doneAt: '2027-04-10' }),
    log('2', '모모', { date: '2027-03-20', doneAt: '2027-04-02' }),
    log('3', '나니아 연대기'), // 읽는 중
    log('4', '해리 포터', { doneAt: '2027-03-30' }), // 지난 쿼터
    log('5', 'Wonder', { doneAt: '2027-05-01' }),
    { ...log('6', '다른 학생 책', { doneAt: '2027-04-11' }), studentId: 's2' },
    { ...log('7', '보고서', { doneAt: '2027-04-11' }), kind: '독서 보고서' } as Submission,
  ];
  const goals = api.commonGoalsFor([], '2027-Q2');
  const p = api.commonProgress(subs, 's1', Q2, goals);
  const ko = p.find((x: any) => x.goal.lang === '국문'), en = p.find((x: any) => x.goal.lang === '영문');
  assert.equal(ko.done, 2);
  assert.deepEqual(ko.books.slice().sort(), ['모모', '어린 왕자'], '셈에 든 책 제목을 보여 준다');
  assert.equal(en.done, 1);
});

test('교사가 등록한 종이 독서록도 센다 (등록한 날 기준)', () => {
  const subs = [log('t1', '강아지똥', { by: 'teacher', date: '2027-04-15', fileId: 'f1' })];
  const p = api.commonProgress(subs, 's1', Q2, api.commonGoalsFor([], '2027-Q2'));
  assert.equal(p.find((x: any) => x.goal.lang === '국문').done, 1);
});

test('본인 지표는 5개까지, 공통 목표는 개수에 들지 않는다 · 학생 말투 안내', () => {
  assert.equal(KPI_MAX, 5);
  const item = (n: number): KpiItem => ({ id: `k${n}`, kind: '학업 결과', name: `목표${n}`, measure: '횟수', unit: '회', start: 0, target: 3, log: {} });
  const ctx = { sid: 's1', period: '2027-Q2', calling: false, now: '2027-04-05T00:00:00Z', week: '2027-04-05', finalOpen: false, range: Q2 };
  const ok = studentKpi([], { op: 'save', items: [1, 2, 3, 4, 5].map(item) }, ctx);
  assert.ok(Array.isArray(ok), '5개는 저장된다');
  const six = studentKpi([], { op: 'save', items: [1, 2, 3, 4, 5, 6].map(item) }, ctx) as { error: string };
  assert.equal(six.error, '본인 지표는 5개까지 쓸 수 있어요.');
});

test('나의 목표가 비어 있으면 성장 목표를 보내기 전에 먼저 쓰게 한다', () => {
  const item: KpiItem = { id: 'k1', kind: '학업 결과', name: '수학 문제집', measure: '쪽', unit: '쪽', start: 0, target: 100, log: {} };
  const ctx = { sid: 's1', period: '2027-Q2', calling: false, now: '2027-04-05T00:00:00Z', week: '2027-04-05', finalOpen: false, range: Q2 };
  const r = studentKpi([], { op: 'send', items: [item] }, ctx) as { error: string };
  assert.ok('error' in r && /나의 목표/.test(r.error));
  const withSentence: QuarterKpi[] = [{ id: 'kpi-s1-2027-Q2', studentId: 's1', period: '2027-Q2', status: '작성 중', items: [item], history: [], sentence: '끝까지 묻는 연구자', updatedAt: '' }];
  assert.ok(Array.isArray(studentKpi(withSentence, { op: 'send' }, ctx)));
});

test('주간 계획 미작성: 잠금 날(월요일)부터 그 주 계획이 없는 재학생', () => {
  const f = (sp as any).planMissing;
  assert.equal(typeof f, 'function');
  const students = [{ id: 's1', status: '재학' }, { id: 's2', status: '재학' }, { id: 's3', status: '졸업' }] as any;
  const plans = [{ id: 'p1', studentId: 's1', week: '2027-04-05', items: [{ subject: '수학', book: '', amount: '10쪽', done: false }], goals: '', reading: '', reflection: '' }] as any;
  const noClass = () => false;
  assert.deepEqual(f(plans, students, '2027-04-05', noClass), ['s2'], '월요일(잠금 날)부터 센다');
  assert.deepEqual(f(plans, students, '2027-04-03', noClass), [], '작성 기간(금~월) 전에는 세지 않는다');
});

test('저장 · 화면 연결: 타입 ↔ 스키마, 독서록 언어 칸, 쿼터 성장 목표 화면 · 교사 홈', () => {
  assert.match(read('lib/types.ts'), /commonGoals\?:/);
  assert.match(read('lib/types.ts'), /lang\?:\s*'국문' \| '영문'/);
  assert.match(read('supabase/schema.sql'), /common_goals/);
  assert.match(read('app/students/kpi/page.tsx'), /공통 목표/);
  assert.match(read('components/StudentKpi.tsx'), /commonProgress/);
  assert.match(read('app/page.tsx'), /planMissing/);
});
