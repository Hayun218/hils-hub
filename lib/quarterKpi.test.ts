import { test } from 'node:test';
import assert from 'node:assert/strict';
import { achievement, currentOf, quarterRate, validateItems, sameStartTarget, canAcceptDraft, weekInQuarter, kpiWindow, editedSinceReturn, shownStatus, studentKpi, staffKpi, kpiId, KPI_EXAMPLES, PRESENT_GRADES, dropStudents, missingFinal, KPI_MAX, numErrors, exampleItems } from './quarterKpi.ts';
import type { CalendarEvent, KpiItem, QuarterKpi } from './types';

const it = (o: Partial<KpiItem>): KpiItem => ({ id: 'a', kind: '학업 결과', name: '수학 단원', measure: '지금까지 통과한 단원 수', unit: '단원', start: 2, target: 6, log: {}, ...o });
const range = { start: '2027-01-07', end: '2027-04-14' };
const sctx = (o: Record<string, unknown> = {}) => ({ sid: 's1', period: '2027-Q1', calling: false, now: 't', week: '2027-01-11', finalOpen: false, range, ...o });
const tctx = (o: Record<string, unknown> = {}) => ({ sid: 's1', period: '2027-Q1', by: 't1', byName: '교사', now: 't', calling: false, ...o });
const one = (l: QuarterKpi[] | { error: string }) => { assert.ok(Array.isArray(l), JSON.stringify(l)); return (l as QuarterKpi[])[0]; };
const ok = (s: QuarterKpi | { error: string }) => { assert.ok(!('error' in s), JSON.stringify(s)); return s as QuarterKpi; };

test('달성률: 출발점부터', () => {
  assert.equal(achievement(it({ log: { '2027-01-11': 4 } })), 0.5);
  assert.equal(achievement(it({ start: 0, target: 10, log: { '2027-01-11': 13 } })), 1.3);
  assert.equal(achievement(it({ start: 40, target: 20, log: { '2027-01-11': 30 } })), 0.5);
  assert.equal(achievement(it({ log: { '2027-01-11': 1 } })), 0);
  assert.equal(achievement(it({ start: 5, target: 5, log: { '2027-01-11': 5 } })), 1);
  assert.equal(achievement(it({ start: 5, target: 5, log: { '2027-01-11': 4 } })), 0);
  assert.equal(achievement(it({})), null);
  assert.equal(currentOf(it({ log: { '2027-01-18': 5, '2027-01-11': 3 } })), 5);
});

test('쿼터 달성률은 모든 목표의 평균(100%에서 자름), 기록 없는 목표는 0%', () => {
  const s = { items: [it({ start: 0, target: 10, log: { w: 13 } }), it({ id: 'b', kind: '학업 과정', log: { w: 4 } }), it({ id: 'c', kind: '성장·진로' })] } as unknown as QuarterKpi;
  assert.equal(quarterRate(s), 0.5); // (1 + 0.5 + 0) ÷ 3 — 기록 없는 c를 빼면 0.75로 올라가던 것
  // manager가 본 경우: 50% · 80% · 기록 없음 → 평균 65%가 아니라 약 43%
  const m = { items: [it({ start: 0, target: 10, log: { w: 5 } }), it({ id: 'b', start: 0, target: 10, log: { w: 8 } }), it({ id: 'c' })] } as unknown as QuarterKpi;
  assert.equal(Math.round(quarterRate(m)! * 100), 43);
  assert.deepEqual(missingFinal(m).map(x => x.id), ['c']);
  // 모두 기록 없음 → null(—)
  assert.equal(quarterRate({ items: [it({}), it({ id: 'b' })] } as unknown as QuarterKpi), null);
  // 확정 장도 같은 식
  assert.equal(quarterRate({ ...m, status: '확정' } as unknown as QuarterKpi), quarterRate(m));
  assert.equal(quarterRate({ items: [it({})] } as unknown as QuarterKpi), null);
});

test('예시 틀 그대로는 못 보낸다 · 출발 = 목표면 학생 보내기 · 교사 승인 모두 막는다 (오더 AE 추가 4)', () => {
  assert.equal(validateItems([it({ name: '예시 · 독서 권수' })], false), '예시를 내 목표로 고쳐 주세요');
  assert.deepEqual(sameStartTarget([it({ start: 0, target: 0 })]), ['수학 단원']);
  const items = [it({ start: 3, target: 3 })];
  const withSentence = studentKpi([], { op: 'sentence', sentence: '끝까지 묻는 연구자' }, sctx()) as QuarterKpi[]; // 나의 목표 없이는 보내기 전에 막힌다 (B-63)
  const r = studentKpi(withSentence, { op: 'send', items }, sctx());
  assert.deepEqual(r, { error: '시작과 목표 값이 같은 목표가 있어요' });
  const sheet: QuarterKpi = { id: kpiId('s1', '2027-Q1'), studentId: 's1', period: '2027-Q1', status: '검토 대기', items, history: [], updatedAt: 't' };
  assert.deepEqual(staffKpi(sheet, { op: 'approve' }, tctx()), { error: '시작과 목표 값이 같은 목표가 있습니다' });
  // 교사 초안은 숫자가 비어도 넣을 수 있다(학생이 채움)
  assert.equal(ok(staffKpi(undefined, { op: 'draft', items: [it({ start: null, target: null })] }, tctx())).items[0].start, null);
  // 다 빈 줄은 초안에 넣지 않는다
  assert.equal(ok(staffKpi(undefined, { op: 'draft', items: [it({}), it({ id: 'e', name: '', measure: '', unit: '', start: null, target: null })] }, tctx())).items.length, 1);
});

test('canAcceptDraft: 교사가 숫자까지 넣은 개별 초안만', () => {
  const base: QuarterKpi = { id: 'x', studentId: 's1', period: '2027-Q1', status: '작성 중', items: [it({})], history: [], updatedAt: 't' };
  assert.equal(canAcceptDraft({ ...base, draftedBy: 't1' }), true);
  assert.equal(canAcceptDraft(base), false);
  assert.equal(canAcceptDraft({ ...base, draftedBy: 't1', items: [it({ name: '예시 · 독서 권수' })] }), false);
  assert.equal(canAcceptDraft({ ...base, draftedBy: 't1', items: [it({ start: 0, target: 0 })] }), false);
});

test('주 경계: 개학 주 월요일(1/4)은 허용, 12/28 거절, 방학 주 거절', () => {
  assert.equal(weekInQuarter('2027-01-04', range), true);
  assert.equal(weekInQuarter('2026-12-28', range), false);
  assert.equal(weekInQuarter('2027-04-12', range), true);
  assert.equal(weekInQuarter('2027-04-19', range), false);
});

test('검사: 1~KPI_MAX개 · 구분은 겹쳐도 됨 · 필수 칸 · 숫자 지표 필수 · 콜링 ③ (오더 AE 추가)', () => {
  assert.equal(KPI_MAX, 5);
  assert.equal(validateItems([], false), '목표를 하나 이상 적어 주세요');
  const six = Array.from({ length: 6 }, (_, i) => it({ id: `x${i}` }));
  assert.equal(validateItems(six, false), '본인 지표는 5개까지 쓸 수 있어요.');
  assert.equal(validateItems(six.slice(0, 5), false), null); // 5개 · 구분 겹침 허용
  assert.equal(validateItems([it({}), it({ id: 'b' })], false), null);
  // 빈 칸(null)은 숫자가 아니다. 0은 직접 적으면 인정
  assert.equal(validateItems([it({ start: null })], false), '시작 · 목표는 숫자로 적어요');
  assert.equal(validateItems([it({ start: 0, target: 3 })], false), null);
  assert.deepEqual(numErrors(it({ start: null, target: null })), { start: '시작을 숫자로 적어 주세요.', target: '목표 값을 숫자로 적어 주세요.' });
  assert.deepEqual(numErrors(it({ start: 2, target: 2 })), { target: '시작과 목표 값이 같습니다.' });
  assert.deepEqual(numErrors(it({ unit: '' })), { unit: '단위를 적어 주세요.' });
  assert.deepEqual(numErrors(it({})), {});
  // 저장 길: 빈 칸은 0이 아니라 null로 남는다
  const saved = studentKpi([], { op: 'save', items: [it({ start: null, target: null })] }, { sid: 's1', period: '2027-Q1', calling: false, now: 'n', week: '2027-01-04', finalOpen: false, range: { start: '2027-01-01', end: '2027-03-31' } });
  assert.ok(!('error' in saved));
  assert.equal((saved as QuarterKpi[])[0].items[0].start, null);
  // 예시 초안은 숫자가 비어 있다 (0 · 0이 채워진 것처럼 보이지 않게)
  assert.equal(exampleItems('초등')[0].start, null);
  assert.equal(validateItems([it({ name: '' })], false), '이름 · 측정 방법 · 단위를 적어 주세요');
  assert.equal(validateItems([it({ target: Number.NaN })], false), '시작 · 목표는 숫자로 적어요');
  assert.equal(validateItems([it({})], true), '콜링반은 성장·진로 목표가 꼭 있어야 해요');
  assert.equal(validateItems([it({}), it({ id: 'c', kind: '성장·진로' })], true), null);
});

test('학생 전이: 보내기 → 회수 → 다시 보내기, 승인 뒤엔 log만', () => {
  let l = studentKpi([], { op: 'save', items: [it({})] }, sctx()) as QuarterKpi[];
  assert.equal(one(l).status, '작성 중');
  l = studentKpi(l, { op: 'sentence', sentence: '끝까지 묻는 연구자' }, sctx()) as QuarterKpi[]; // 나의 목표가 있어야 보낸다 (B-63)
  assert.equal(one(l).id, 'kpi-s1-2027-Q1');
  l = studentKpi(l, { op: 'send' }, sctx()) as QuarterKpi[];
  assert.equal(one(l).status, '검토 대기');
  assert.deepEqual(studentKpi(l, { op: 'save', items: [it({ target: 9 })] }, sctx()), { error: '지금은 고칠 수 없어요' });
  l = studentKpi(l, { op: 'recall' }, sctx()) as QuarterKpi[];
  assert.equal(one(l).status, '작성 중');
  l = studentKpi(l, { op: 'send' }, sctx()) as QuarterKpi[];
  const approved = ok(staffKpi(one(l), { op: 'approve' }, tctx()));
  l = [approved];
  assert.deepEqual(studentKpi(l, { op: 'save', items: [it({ target: 9 })] }, sctx()), { error: '지금은 고칠 수 없어요' });
  l = studentKpi(l, { op: 'log', itemId: 'a', week: '2027-01-11', value: 3 }, sctx()) as QuarterKpi[];
  assert.equal(one(l).items[0].log['2027-01-11'], 3);
  assert.equal(one(l).items[0].target, 6);
});

test('학생이 보낸 status · presentation · history · period는 버린다', () => {
  const dirty = [{ ...it({}), status: '확정', presentation: { grade: '우수' }, history: [{ text: 'x' }], period: '2020-Q1', log: { '2027-01-11': 99 } }] as unknown as KpiItem[];
  const s = one(studentKpi([], { op: 'save', items: dirty }, sctx()));
  assert.equal(s.status, '작성 중');
  assert.equal(s.period, '2027-Q1');
  assert.equal(s.presentation, undefined);
  assert.deepEqual(Object.keys(s.items[0]).sort(), ['id', 'kind', 'log', 'measure', 'name', 'start', 'target', 'unit']);
  assert.deepEqual(s.items[0].log, {});
  const other: QuarterKpi = { id: 'kpi-s2-2027-Q1', studentId: 's2', period: '2027-Q1', status: '승인', items: [], history: [], updatedAt: 't' };
  const l = studentKpi([other], { op: 'save', items: [it({})] }, sctx()) as QuarterKpi[];
  assert.equal(l.length, 2);
  assert.equal(l.find(x => x.studentId === 's2'), other);
});

test('log: 미래 주 · 쿼터 밖 · 같은 주 덮어씀', () => {
  const s: QuarterKpi = { id: kpiId('s1', '2027-Q1'), studentId: 's1', period: '2027-Q1', status: '승인', items: [it({})], history: [], updatedAt: 't' };
  assert.deepEqual(studentKpi([s], { op: 'log', itemId: 'a', week: '2027-01-18', value: 3 }, sctx()), { error: '아직 오지 않은 주예요' });
  assert.deepEqual(studentKpi([s], { op: 'log', itemId: 'a', week: '2026-12-28', value: 3 }, sctx()), { error: '이번 쿼터의 주가 아니에요' });
  assert.deepEqual(studentKpi([s], { op: 'log', itemId: 'a', week: '2027-01-11', value: Number.NaN }, sctx()), { error: '숫자로 적어 주세요' });
  let l = studentKpi([s], { op: 'log', itemId: 'a', week: '2027-01-11', value: 3 }, sctx()) as QuarterKpi[];
  l = studentKpi(l, { op: 'log', itemId: 'a', week: '2027-01-11', value: 4 }, sctx()) as QuarterKpi[];
  assert.deepEqual(one(l).items[0].log, { '2027-01-11': 4 });
});

test('log: 칸을 비우면(null) 그 주 값을 지운다 · 음수는 거절 (오더 Q R4)', () => {
  const s: QuarterKpi = { id: kpiId('s1', '2027-Q1'), studentId: 's1', period: '2027-Q1', status: '승인', items: [it({ log: { '2027-01-04': 2, '2027-01-11': 3 } })], history: [], updatedAt: 't' };
  const l = studentKpi([s], { op: 'log', itemId: 'a', week: '2027-01-11', value: null }, sctx()) as QuarterKpi[];
  assert.deepEqual(one(l).items[0].log, { '2027-01-04': 2 });
  assert.deepEqual(studentKpi([s], { op: 'log', itemId: 'a', week: '2027-01-11', value: -5 }, sctx()), { error: '0 이상인 숫자로 적어 주세요' });
  assert.ok(!('error' in (studentKpi([s], { op: 'log', itemId: 'a', week: '2027-01-11', value: 0 }, sctx()) as object))); // 0은 값이다
});

test('마감 제출은 finalOpen일 때만, 그 뒤엔 아무것도 못 고침', () => {
  const s: QuarterKpi = { id: kpiId('s1', '2027-Q1'), studentId: 's1', period: '2027-Q1', status: '승인', items: [it({})], history: [], updatedAt: 't' };
  assert.deepEqual(studentKpi([s], { op: 'close' }, sctx()), { error: '마감 제출은 쿼터 끝 2주 전부터예요' });
  const l = studentKpi([s], { op: 'close' }, sctx({ finalOpen: true, week: '2027-04-05' })) as QuarterKpi[];
  assert.equal(one(l).status, '마감 제출');
  assert.deepEqual(studentKpi(l, { op: 'log', itemId: 'a', week: '2027-04-05', value: 5 }, sctx({ week: '2027-04-05' })), { error: '지금은 고칠 수 없어요' });
});

test('교사: 고쳐서 승인은 이력 한 줄(toStudent), 돌려보내기는 한마디 필수, 콜링 ③ 없으면 승인 불가', () => {
  const s: QuarterKpi = { id: 'x', studentId: 's1', period: '2027-Q1', status: '검토 대기', items: [it({ target: 8 })], history: [], updatedAt: 't' };
  const a = ok(staffKpi(s, { op: 'approve', items: [it({ target: 6 })] }, tctx()));
  assert.equal(a.items[0].target, 6);
  assert.equal(a.approvedBy, 't1');
  assert.deepEqual(a.history.at(-1), { at: 't', by: '교사', text: '교사가 수학 단원 목표 8 → 6 단원으로 고쳐 승인', toStudent: true });
  assert.deepEqual(staffKpi(s, { op: 'return', note: ' ' }, tctx()), { error: '돌려보낼 때는 한마디를 적어 주세요' });
  const r = ok(staffKpi(s, { op: 'return', note: '숫자로 세어 봐요' }, tctx()));
  assert.equal(r.status, '돌려받음');
  assert.equal(r.returnNote, '숫자로 세어 봐요');
  assert.deepEqual(staffKpi(s, { op: 'approve' }, tctx({ calling: true })), { error: '콜링반은 성장·진로 목표가 꼭 있어야 해요' });
  const e = ok(staffKpi(a, { op: 'editTarget', itemId: 'a', target: 5, reason: '교재 변경' }, tctx()));
  assert.equal(e.items[0].target, 5);
  assert.equal(e.history.at(-1)!.toStudent, true);
  assert.deepEqual(staffKpi(a, { op: 'editTarget', itemId: 'a', target: 5, reason: '' }, tctx()), { error: '목표를 고친 까닭을 적어 주세요' });
});

test('교사: 대신 마감 · 발표 평가 → 확정, 확정 뒤 reopen 외 모든 op 거절', () => {
  const s: QuarterKpi = { id: 'x', studentId: 's1', period: '2027-Q1', status: '승인', items: [it({})], history: [], updatedAt: 't' };
  assert.deepEqual(staffKpi(s, { op: 'closeFor' }, tctx()), { error: '대신 마감은 쿼터 끝 2주 전부터예요' });
  const c = ok(staffKpi(s, { op: 'closeFor' }, tctx({ finalOpen: true })));
  assert.equal(c.status, '마감 제출');
  assert.equal(c.closedBy, 't1');
  const f = ok(staffKpi(c, { op: 'evaluate', grade: '충족', note: '잘했어요' }, tctx()));
  assert.equal(f.status, '확정');
  assert.deepEqual(f.presentation, { grade: '충족', note: '잘했어요', by: 't1', at: 't' });
  assert.deepEqual(staffKpi(f, { op: 'evaluate', grade: '우수' }, tctx()), { error: '지금은 고칠 수 없어요' });
  assert.deepEqual(staffKpi(f, { op: 'closeFor' }, tctx()), { error: '지금은 고칠 수 없어요' });
  assert.deepEqual(staffKpi(c, { op: 'evaluate', grade: '최고' as never }, tctx()), { error: '발표 평가를 골라 주세요' });
  assert.deepEqual([...PRESENT_GRADES], ['우수', '충족', '보완']);
});

test('확정 풀기: 사유 필수, 확정 → 마감 제출, 발표 평가 지움, 이력 한 줄', () => {
  const f: QuarterKpi = { id: 'x', studentId: 's1', period: '2027-Q1', status: '확정', items: [it({})], presentation: { grade: '보완', by: 't1', at: 't' }, history: [], updatedAt: 't' };
  assert.deepEqual(staffKpi(f, { op: 'reopen', reason: '' }, tctx()), { error: '확정을 풀 때는 사유를 적어 주세요' });
  const r = ok(staffKpi(f, { op: 'reopen', reason: '평가를 잘못 누름' }, tctx()));
  assert.equal(r.status, '마감 제출');
  assert.equal(r.presentation, undefined);
  assert.equal(r.history.at(-1)!.text, '확정 풀기: 평가를 잘못 누름');
});

test('교사 초안: 없음 · 작성 중 · 돌려받음에만, draftedBy', () => {
  const d = ok(staffKpi(undefined, { op: 'draft', items: [it({})] }, tctx()));
  assert.equal(d.status, '작성 중');
  assert.equal(d.draftedBy, 't1');
  assert.equal(d.id, 'kpi-s1-2027-Q1');
  const w = { ...d, status: '검토 대기' as const };
  assert.deepEqual(staffKpi(w, { op: 'draft', items: [it({})] }, tctx()), { error: '지금은 고칠 수 없어요' });
  assert.equal(ok(staffKpi({ ...d, status: '돌려받음' }, { op: 'draft', items: [it({ target: 7 })] }, tctx())).status, '작성 중');
});

test('예시 틀은 학교급마다 이름이 "예시 · "로 시작하고 숫자는 0', () => {
  for (const t of ['초등', '중등', '고등'] as const) {
    assert.ok(KPI_EXAMPLES[t].length >= 1);
    for (const x of KPI_EXAMPLES[t]) assert.ok(x.name.startsWith('예시 · '));
  }
});

test('shownStatus: 저장하지 않는 계산 값', () => {
  const s = (status: QuarterKpi['status']) => ({ status } as QuarterKpi);
  assert.equal(shownStatus(undefined, false), '미작성');
  assert.equal(shownStatus(undefined, true), '작성 안 함');
  for (const st of ['작성 중', '돌려받음', '검토 대기'] as const) assert.equal(shownStatus(s(st), true), '작성 안 함');
  for (const st of ['승인', '마감 제출', '확정'] as const) assert.equal(shownStatus(s(st), true), st);
  assert.equal(shownStatus(s('검토 대기'), false), '검토 대기');
});

test('kpiWindow: 2027 1쿼터 첫 주는 1/7~1/13, 마감 창은 3/31부터 (개학 1/7, 방학 4/15 → 끝 4/14)', () => {
  const cal = [{ start: '2027-01-07', title: '1쿼터 개학' }, { start: '2027-04-15', title: '1쿼터 방학' }] as CalendarEvent[];
  assert.deepEqual({ ...kpiWindow(cal, '2027-Q1', '2027-01-07'), firstWeek: undefined, lastWeek: undefined, finalOpen: undefined, ended: undefined }, { start: '2027-01-07', end: '2027-04-14', firstWeek: undefined, lastWeek: undefined, finalOpen: undefined, ended: undefined });
  assert.equal(kpiWindow(cal, '2027-Q1', '2027-01-13').firstWeek, true);
  assert.equal(kpiWindow(cal, '2027-Q1', '2027-01-14').firstWeek, false);
  assert.equal(kpiWindow(cal, '2027-Q1', '2027-01-06').firstWeek, false);
  assert.equal(kpiWindow(cal, '2027-Q1', '2027-03-31').finalOpen, true);
  assert.equal(kpiWindow(cal, '2027-Q1', '2027-03-30').finalOpen, false);
  assert.equal(kpiWindow(cal, '2027-Q1', '2027-04-08').lastWeek, true);  // 끝에서 수업일 5일: 4/8 · 4/9 · 4/12 · 4/13 · 4/14
  assert.equal(kpiWindow(cal, '2027-Q1', '2027-04-07').lastWeek, false);
  assert.equal(kpiWindow(cal, '2027-Q1', '2027-04-15').ended, true);
  assert.equal(kpiWindow(cal, '2027-Q1', '2027-04-14').ended, false);
  const none = kpiWindow([], '2027-Q1', '2027-03-31');
  assert.equal(none.start, '2027-01-01');
  assert.equal(none.end, '2027-03-31');
});

test('동시 쓰기(merge3): 학생 log ‖ 교사 승인 · 목표 수정은 둘 다 남고, 같은 주는 내 값', async () => {
  const { merge3 } = await import('./kv.ts');
  const base: QuarterKpi = { id: 'kpi-s1-2027-Q1', studentId: 's1', period: '2027-Q1', status: '승인', items: [it({ target: 8 })], history: [], updatedAt: 't0' };
  const student = { ...base, items: [{ ...base.items[0], log: { '2027-01-11': 3 } }], updatedAt: 't1' };
  const teacher = { ...base, items: [{ ...base.items[0], target: 6 }], history: [{ at: 't2', by: '교사', text: '고침', toStudent: true }], updatedAt: 't2' };
  const m = (merge3([base], [teacher], [student]) as QuarterKpi[])[0];
  assert.equal(m.items[0].target, 6);
  assert.deepEqual(m.items[0].log, { '2027-01-11': 3 });
  assert.equal(m.history.length, 1);
  const pending = { ...base, status: '검토 대기' as const };
  const approved = { ...pending, status: '승인' as const, approvedBy: 't1' };
  const logged = { ...pending, items: [{ ...pending.items[0], log: { '2027-01-04': 1 } }] };
  const m2 = (merge3([pending], [approved], [logged]) as QuarterKpi[])[0];
  assert.equal(m2.status, '승인');
  assert.deepEqual(m2.items[0].log, { '2027-01-04': 1 });
  const mine = { ...base, items: [{ ...base.items[0], log: { '2027-01-11': 5 } }] };
  const theirs = { ...base, items: [{ ...base.items[0], log: { '2027-01-11': 4 } }] };
  assert.equal((merge3([base], [mine], [theirs]) as QuarterKpi[])[0].items[0].log['2027-01-11'], 5);
});

test('명단에서 지운 학생의 목표 장은 빠진다', () => {
  const a = { id: 'kpi-r1-2027-Q1', studentId: 'r1' } as QuarterKpi;
  const b = { id: 'kpi-r2-2027-Q1', studentId: 'r2' } as QuarterKpi;
  assert.deepEqual(dropStudents([a, b], new Set(['r1'])), [b]);
  assert.equal(dropStudents(undefined, new Set(['r1'])), undefined);
});

test('새지 않음: 진도 보고서 · 월간 일지 · AI 코드는 quarterKpis를 읽지 않고, 월간 일지 결과에 목표가 없다', async () => {
  const fs = await import('node:fs');
  for (const f of ['components/ReportSheet.tsx', 'components/Roadmap.tsx', 'lib/reports.ts', 'lib/monthlyLog.ts', 'lib/ai.ts'])
    assert.ok(!fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8').includes('quarterKpis'), f);
  const { buildMonthly } = await import('./monthlyLog.ts');
  const x = { student: { id: 's1', name: '가상' }, month: '2027-03', attendance: {}, records: [], grades: [], studyPlans: [], calendar: [], quarterKpis: [{ studentId: 's1', items: [{ name: '목표표식XYZ' }] }] };
  assert.ok(!JSON.stringify(buildMonthly(x as never)).includes('목표표식XYZ'));
});

test('kpiTodos: 미작성은 마감 창 전까지(첫 주가 지나면 late), 검토 대기는 늘, 발표 평가 대기는 지난 쿼터 장도, 마감 안 함은 마지막 주에만', async () => {
  const { kpiTodos } = await import('./kpiTodos.ts');
  const cal = [{ start: '2027-01-07', title: '1쿼터 개학' }, { start: '2027-04-15', title: '1쿼터 방학' }, { start: '2027-04-27', title: '2쿼터 개학' }, { start: '2027-07-10', title: '2쿼터 방학' }] as CalendarEvent[];
  const stu = (id: string) => ({ id, name: id, status: '재학', birthYear: 2012 }) as never;
  const students = [stu('a'), stu('b'), stu('c')];
  const sheet = (sid: string, period: string, status: QuarterKpi['status']) => ({ id: kpiId(sid, period), studentId: sid, period, status, items: [], history: [], updatedAt: 't' }) as QuarterKpi;
  const list = [sheet('a', '2027-Q1', '검토 대기')];
  assert.deepEqual(kpiTodos(list, students, cal, '2027-01-12'), { confirm: 1, review: 1, missing: 2, late: false, evaluate: 0, notClosed: 0 }); // confirm = 지금 할 일(검토 대기 포함)
  assert.deepEqual([kpiTodos(list, students, cal, '2027-01-20').missing, kpiTodos(list, students, cal, '2027-01-20').late], [2, true]); // 첫 주가 지나도 사라지지 않고 빨강
  assert.equal(kpiTodos(list, students, cal, '2027-04-05').missing, 0); // 마감 창(끝 14일 전)부터는 세지 않는다
  // 기본 틀을 넣어도(작성 중) · 돌려받아도 아직 안 낸 학생으로 센다
  assert.equal(kpiTodos([...list, sheet('b', '2027-Q1', '작성 중'), sheet('c', '2027-Q1', '돌려받음')], students, cal, '2027-01-12').missing, 2);
  const later = [sheet('a', '2027-Q1', '마감 제출'), sheet('b', '2027-Q2', '승인')];
  assert.equal(kpiTodos(later, students, cal, '2027-05-03').evaluate, 1); // 지난 쿼터 장도 센다
  assert.equal(kpiTodos(later, students, cal, '2027-07-09').notClosed, 1); // 2쿼터 마지막 주
  assert.equal(kpiTodos(later, students, cal, '2027-06-01').notClosed, 0);
  assert.equal(kpiTodos([sheet('z', '2027-Q1', '검토 대기')], students, cal, '2027-01-12').review, 0); // 범위 밖 학생
});

test('새지 않음: 월간 일지 결과에 목표가 없고, 진도 보고서 · 월간 일지 · AI 소스는 quarterKpis를 읽지 않는다', async () => {
  const fs = await import('node:fs');
  const { buildMonthly, monthlyText } = await import('./monthlyLog.ts');
  const d = buildMonthly({ student: { id: 's1', name: '가상' }, month: '2027-02', attendance: {}, records: [], grades: [], studyPlans: [], calendar: [],
    quarterKpis: [{ id: 'kpi-s1-2027-Q1', studentId: 's1', period: '2027-Q1', status: '승인', items: [it({ name: '목표표식XYZ' })], history: [], updatedAt: 't' }] } as never);
  assert.ok(!JSON.stringify(d).includes('목표표식XYZ'));
  assert.ok(!monthlyText('가상', '2027-02', d, '').includes('목표표식XYZ'));
  for (const f of ['components/ReportSheet.tsx', 'components/Roadmap.tsx', 'lib/reports.ts', 'lib/monthlyLog.ts', 'lib/ai.ts']) {
    assert.ok(!fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8').includes('quarterKpis'), f);
  }
});

test('승인: 창을 연 뒤 학생이 회수 · 다시 보냈으면 막는다 (seen = 연 때의 updatedAt)', () => {
  const s = { id: kpiId('s1', '2027-Q1'), studentId: 's1', period: '2027-Q1', status: '검토 대기', items: [it({})], history: [], updatedAt: 't2' } as QuarterKpi;
  assert.deepEqual(staffKpi(s, { op: 'approve', seen: 't1' }, tctx()), { error: '학생이 그 사이 고쳐 보냈어요. 다시 열어 보세요' });
  assert.equal(ok(staffKpi(s, { op: 'approve', seen: 't2' }, tctx())).status, '승인');
});

test('editedSinceReturn: 돌려받은 뒤 저장된 장이면 true (화면 상태가 아니라 저장된 장으로)', () => {
  const base = { id: 'x', studentId: 's1', period: '2027-Q1', items: [], history: [{ at: '2027-03-02T09:00', by: '교사', text: '돌려보냄: 가상 사유', toStudent: true }] } as unknown as QuarterKpi;
  assert.equal(editedSinceReturn({ ...base, status: '돌려받음', updatedAt: '2027-03-02T09:00' }), false);
  assert.equal(editedSinceReturn({ ...base, status: '돌려받음', updatedAt: '2027-03-02T10:00' }), true);
  assert.equal(editedSinceReturn({ ...base, status: '작성 중', updatedAt: '2027-03-02T10:00' }), false);
});

test('kpiNow: 홈 배지 = 목표 화면 지금 할 일(이번 쿼터) + 지난 쿼터 줄, 돌아보기는 목표 상태와 무관 · 피드백 남기면 빠짐 · 기간 · 범위', async () => {
  const { kpiTodos, kpiNow } = await import('./kpiTodos.ts');
  const cal = [{ start: '2027-01-07', title: '1쿼터 개학' }, { start: '2027-04-15', title: '1쿼터 방학' }, { start: '2027-04-27', title: '2쿼터 개학' }, { start: '2027-07-10', title: '2쿼터 방학' }] as CalendarEvent[];
  const stu = (id: string) => ({ id, name: id, status: '재학', birthYear: 2012 }) as never;
  const students = [stu('a'), stu('b'), stu('c'), stu('d')];
  const sheet = (sid: string, period: string, status: QuarterKpi['status']) => ({ id: kpiId(sid, period), studentId: sid, period, status, items: [], history: [], updatedAt: 't' }) as QuarterKpi;
  const rf = (sid: string, period: string, extra: Record<string, unknown> = {}) => ({ id: `r-${sid}-${period}`, studentId: sid, kind: '자기 평가', period, good: '가상', hard: '', ask: '', createdAt: 't', status: '신청', submittedAt: 't', ...extra }) as never;
  // a 마감 제출 · b 진행 중(승인) + 돌아보기 · c 쓰는 중 + 돌아보기 · d 돌아보기 썼지만 제출 전
  const list = [sheet('a', '2027-Q1', '마감 제출'), sheet('b', '2027-Q1', '승인'), sheet('c', '2027-Q1', '작성 중')];
  const reqs = [rf('a', '2027-Q1'), rf('b', '2027-Q1'), rf('c', '2027-Q1'), rf('d', '2027-Q1', { submittedAt: undefined, draft: true }), rf('z', '2027-Q1')];
  const same = (d: string, l = list, r = reqs, st = students) => { const rows = kpiNow(l, st, cal, d, r); assert.equal(kpiTodos(l, st, cal, d, r).confirm, rows.length); return rows; };
  const ids = (rows: { sid: string; period: string }[]) => rows.map(x => `${x.sid}@${x.period}`).sort().join(',');
  assert.equal(ids(same('2027-03-16')), 'a@2027-Q1');                         // 평소: 돌아보기는 세지 않음
  const end = same('2027-04-14');                                               // 끝 2주 전: 진행 중 b도 (manager 12:40), 제출 전 d · 범위 밖 z는 빼고
  assert.equal(ids(end), 'a@2027-Q1,b@2027-Q1,c@2027-Q1');
  assert.deepEqual(end.find(x => x.sid === 'a'), { sid: 'a', period: '2027-Q1', review: false, evaluate: true, reflection: true }); // 한 학생 한 줄
  assert.equal(ids(same('2027-04-28')), 'a@2027-Q1,b@2027-Q1,c@2027-Q1');      // 다음 쿼터 첫 주: 지난 쿼터 줄로
  assert.equal(ids(same('2027-05-12')), 'a@2027-Q1');                         // 그 뒤: 돌아보기는 빠지고 발표 평가 대기만
  assert.equal(ids(same('2027-04-14', list, [rf('b', '2027-Q1', { feedback: '가상 피드백' })])), 'a@2027-Q1'); // 피드백을 남기면 빠짐
  // 다음 쿼터 첫 주: 지난 쿼터 것은 피드백과 무관하게 확정 안 된 것 전부 (manager 13:00) — 피드백 있음 + KPI 쓰는 중인 c
  const fbC = [rf('c', '2027-Q1', { feedback: '가상 피드백' })];
  assert.equal(ids(same('2027-04-28', list, fbC)), 'a@2027-Q1,c@2027-Q1');
  assert.equal(ids(same('2027-05-12', list, fbC)), 'a@2027-Q1');                        // 첫 주 뒤: 홈에서는 빠짐
  assert.equal(ids(kpiNow(list, students, cal, '2027-05-12', fbC, '2027-Q1')), 'a@2027-Q1,c@2027-Q1'); // KPI 화면에서 그 쿼터를 고르면 남아 보임
  assert.equal(ids(same('2027-04-14', list, [rf('b', '2027-Q1', { confirmedAt: 't' })])), 'a@2027-Q1');     // 확정되면 빠짐
  assert.equal(ids(same('2027-04-14', list, reqs, [stu('b')])), 'b@2027-Q1');  // 범위(넘긴 학생만)
  assert.equal(ids(same('2027-01-12', [sheet('a', '2027-Q1', '검토 대기')], [])), 'a@2027-Q1'); // 검토 대기도 같은 목록
});

test('reflectionCheckPeriods: 홈 할 일 · 목표 목록 탭이 같이 쓰는 돌아보기 확인 기간', async () => {
  const { reflectionCheckPeriods } = await import('./kpiTodos.ts');
  const cal = [{ start: '2027-01-07', title: '1쿼터 개학' }, { start: '2027-04-15', title: '1쿼터 방학' }, { start: '2027-04-27', title: '2쿼터 개학' }, { start: '2027-07-10', title: '2쿼터 방학' }] as CalendarEvent[];
  assert.deepEqual([...reflectionCheckPeriods(cal, '2027-03-16')], []);          // 평소: 없음
  assert.deepEqual([...reflectionCheckPeriods(cal, '2027-04-14')], ['2027-Q1']); // 끝 2주 전부터
  assert.deepEqual([...reflectionCheckPeriods(cal, '2027-04-28')], ['2027-Q1']); // 다음 쿼터 첫 주: 지난 쿼터
});

test('reflectionCheckPeriods · kpiNow: 1쿼터 첫 주에는 지난해 4쿼터 돌아보기를 센다 (해가 바뀌는 때)', async () => {
  const { kpiNow, reflectionCheckPeriods } = await import('./kpiTodos.ts');
  const cal = [{ start: '2026-10-05', title: '4쿼터 개학' }, { start: '2026-12-19', title: '4쿼터 방학' }, { start: '2027-01-07', title: '1쿼터 개학' }, { start: '2027-04-15', title: '1쿼터 방학' }] as CalendarEvent[];
  assert.deepEqual([...reflectionCheckPeriods(cal, '2027-01-11')], ['2026-Q4']);
  const stu = [{ id: 'a', name: 'a', status: '재학', birthYear: 2012 }] as never;
  const rf = (period: string) => ({ id: `r-${period}`, studentId: 'a', kind: '자기 평가', period, good: '가상', hard: '', ask: '', createdAt: 't', status: '신청', submittedAt: 't' }) as never;
  assert.equal(kpiNow([], stu, cal, '2027-01-11', [rf('2026-Q4')]).length, 1); // 지난해 4쿼터 → 셈
  assert.equal(kpiNow([], stu, cal, '2027-01-11', [rf('2027-Q1')]).length, 0); // 이번 쿼터 것은 첫 주에 세지 않음
});

test('성장 목표 변경 요청: 진행 중(승인)에만 · 한 번에 하나 · 사유 필수 → 교사 승인이면 값이 바뀌고 이력, 반려는 사유 필수 (오더 AD 나 4)', () => {
  const base = { id: kpiId('s1', '2027-Q1'), studentId: 's1', period: '2027-Q1', status: '승인', items: [it({})], history: [], updatedAt: 't' } as QuarterKpi;
  // 승인 전에는 요청 대신 직접 고친다
  assert.ok('error' in (studentKpi([{ ...base, status: '작성 중' }], { op: 'requestChange', itemId: 'a', field: 'target', to: '8', why: '진도가 빨라서' }, sctx()) as object));
  assert.deepEqual(studentKpi([base], { op: 'requestChange', itemId: 'a', field: 'target', to: '8', why: ' ' }, sctx()), { error: '바꾸려는 까닭을 적어 주세요' });
  assert.deepEqual(studentKpi([base], { op: 'requestChange', itemId: 'a', field: 'target', to: '여덟', why: 'x' }, sctx()), { error: '목표 값은 숫자로 적어 주세요' });
  const sent = one(studentKpi([base], { op: 'requestChange', itemId: 'a', field: 'target', to: '8', why: '진도가 빨라서' }, sctx()));
  assert.equal(sent.changeRequest?.status, '대기');
  assert.equal(sent.items[0].target, 6); // 요청만으로는 안 바뀐다
  assert.deepEqual(studentKpi([sent], { op: 'requestChange', itemId: 'a', field: 'name', to: '새 이름', why: 'x' }, sctx()), { error: '기다리는 변경 요청이 있어요' });
  // 학생은 승인 뒤 목표 · 항목 · 측정 방법을 직접 못 고친다 (값 입력은 된다)
  assert.ok('error' in (studentKpi([sent], { op: 'save', items: [it({ target: 9 })] }, sctx()) as object));
  assert.ok(!('error' in (studentKpi([sent], { op: 'log', itemId: 'a', week: '2027-01-11', value: 3 }, sctx()) as object)));
  // 교사 반려: 사유 필수
  assert.deepEqual(staffKpi(sent, { op: 'rejectChange', note: '' }, tctx()), { error: '반려 사유를 적어 주세요' });
  const rej = ok(staffKpi(sent, { op: 'rejectChange', note: '이번 쿼터는 그대로' }, tctx()));
  assert.equal(rej.changeRequest?.status, '반려');
  assert.equal(rej.items[0].target, 6);
  assert.ok(rej.history.at(-1)!.toStudent);
  // 반려 뒤 다시 요청할 수 있다 → 승인하면 그 값으로
  const again = one(studentKpi([rej], { op: 'requestChange', itemId: 'a', field: 'measure', to: '통과한 단원 수(단원평가 80점 이상)', why: '기준을 분명히' }, sctx()));
  const appr = ok(staffKpi(again, { op: 'approveChange' }, tctx()));
  assert.equal(appr.items[0].measure, '통과한 단원 수(단원평가 80점 이상)');
  assert.equal(appr.changeRequest?.status, '승인');
  assert.match(appr.history.at(-1)!.text, /변경 요청 승인/);
  // 기다리는 요청이 없으면 승인 · 반려 없음
  assert.ok('error' in (staffKpi(appr, { op: 'approveChange' }, tctx()) as object));
});

test('나의 목표 한 문장 (B-61): 그 쿼터 장에만 저장, 지표와 같이 작성 중 · 돌려받음일 때만 고침, 40자까지, 다른 쿼터 장은 그대로', () => {
  const past: QuarterKpi = { id: kpiId('s1', '2026-Q4'), studentId: 's1', period: '2026-Q4', status: '확정', items: [], history: [], sentence: '끝까지 묻는 연구자', updatedAt: 'x' };
  let l = studentKpi([past], { op: 'sentence', sentence: '  매일 쓰는   작가 ' }, sctx()) as QuarterKpi[];
  assert.ok(Array.isArray(l));
  const cur = l.find(x => x.id === kpiId('s1', sctx().period))!;
  assert.equal(cur.sentence, '매일 쓰는 작가');
  assert.equal(l.find(x => x.period === '2026-Q4')!.sentence, '끝까지 묻는 연구자');
  assert.ok('error' in (studentKpi(l, { op: 'sentence', sentence: '가'.repeat(41) }, sctx()) as object));
  l = studentKpi(l, { op: 'save', items: [it({})] }, sctx()) as QuarterKpi[];
  l = studentKpi(l, { op: 'send' }, sctx()) as QuarterKpi[];
  assert.ok(Array.isArray(l));
  assert.ok('error' in (studentKpi(l, { op: 'sentence', sentence: '바뀐 문장' }, sctx()) as object), '검토 대기 · 승인 뒤에는 잠김');
});
