import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gedLine, gradeRows, readingRows } from './schoolRecordFill.ts';
import type { GedExam, GradeSheet, Submission } from './types';

const g = (p: Partial<GradeSheet>): GradeSheet => ({ id: 'g', subject: '수학', kind: '단원평가', title: 't', date: '2027-04-01', columns: ['점수'], scores: {}, ...p } as GradeSheet);

test('gradeRows: 학기 · 과목 평균, 빈 점수 · 진단평가 · 다른 해 · 이미 있는 줄은 뺀다', () => {
  const rows = gradeRows([
    g({ scores: { a: { 점수: '80' } } }),
    g({ scores: { a: { 점수: '40' } }, max: 50 }),
    g({ scores: { a: { 점수: '' } } }),
    g({ subject: '영어', date: '2027-09-01', scores: { a: { 점수: '70' } } }),
    g({ subject: '국어', kind: '검정고시 진단평가', scores: { a: { 점수: '90' } } }),
    g({ subject: '과학', date: '2026-04-01', scores: { a: { 점수: '90' } } }),
  ], 'a', 2027, []);
  assert.deepEqual(rows.map(r => [r.semester, r.subject, r.score]), [['1', '수학', '80'], ['2', '영어', '70']]);
  assert.equal(gradeRows([g({ scores: { a: { 점수: '80' } } })], 'a', 2027, rows).length, 0);
});

test('readingRows: 영역 · 학기별로 묶는다', () => {
  const s = (title: string, date: string, category?: string) => ({ id: title, studentId: 'a', kind: '독서록', title, author: '지은이', date, content: category ? { category } : {} } as unknown as Submission);
  assert.deepEqual(readingRows([s('가', '2027-03-02'), s('나', '2027-05-02'), s('다', '2027-10-02', '문학'), s('라', '2026-03-02')], 'a', 2027),
    [{ area: '공통', semester: '1', books: '가(지은이), 나(지은이)' }, { area: '문학', semester: '2', books: '다(지은이)' }]);
});

test('gedLine: 그 해 합격만', () => {
  const e = (level: string, status: string, date: string) => ({ id: level, studentId: 'a', level, status, date } as unknown as GedExam);
  assert.equal(gedLine([e('고졸', '합격', '2027-05-15'), e('중졸', '불합격', '2027-05-15'), e('중졸', '합격', '2026-05-15')], 'a', 2027), '2027.05.15. 고등학교 졸업학력 검정고시 합격');
});

test('기록 반영(syncPlan): 출결 · 성적 · 독서 · 검정고시 · 듣는 수업을 한 번에, 바뀌는 것 요약 · 손으로 고친 칸은 고르게 (오더 AD 나 5)', async () => {
  const { syncPlan, applySync, takenSubjects } = await import('./schoolRecordFill.ts');
  const { blankRecord, blankSubject } = await import('./schoolRecordModel.ts');
  const d = { ...blankRecord('s1', 2027, 'sr1'),
    subjects: [{ ...blankSubject('일반', '1'), area: '수학', subject: '수학', score: '70' }],
    reading: [{ area: '공통', semester: '1', books: '책 가(지은이)' }],
    attendance: { days: 3, perfect: true, grid: { 결석: { 질병: 0, 미인정: 0, 기타: 0 }, 지각: { 질병: 0, 미인정: 0, 기타: 0 }, 조퇴: { 질병: 0, 미인정: 0, 기타: 0 }, 결과: { 질병: 0, 미인정: 0, 기타: 0 } } } };
  const att = { days: 5, perfect: false, grid: { 결석: { 질병: 1, 미인정: 0, 기타: 0 }, 지각: { 질병: 0, 미인정: 0, 기타: 0 }, 조퇴: { 질병: 0, 미인정: 0, 기타: 0 }, 결과: { 질병: 0, 미인정: 0, 기타: 0 } } };
  const fresh = {
    attendance: att,
    subjects: [{ ...blankSubject('일반', '1'), area: '수학', subject: '수학', score: '80' }, { ...blankSubject('일반', '1'), area: '영어', subject: '영어', score: '90' }],
    reading: [{ area: '공통', semester: '1', books: '책 가(지은이), 책 나(지은이)' }],
    special: '2027.04.10. 중학교 졸업학력 검정고시 합격',
    taken: [{ semester: '1', subject: '과학' }, { semester: '1', subject: '영어' }],
  };
  const plan = syncPlan(d, fresh);
  assert.deepEqual(plan.summary, ['출결 수업일 3일 → 5일 · 결석 0 → 1', '성적 1과목 추가', '독서 1권 → 2권', '검정고시 1줄 추가', '듣는 수업 1과목 추가']);
  // 수학 점수 70(손으로 고침) → 80: 고를 칸
  assert.deepEqual(plan.conflicts.map(c => [c.key, c.from, c.to]), [['score|1|수학', '70', '80'], ['reading|공통|1', '책 가(지은이)', '책 가(지은이), 책 나(지은이)']]);
  const keep = applySync(d, fresh, new Set(), '2027-05-01T00:00:00Z');
  assert.equal(keep.subjects.find(x => x.subject === '수학')!.score, '70');
  assert.equal(keep.reading[0].books, '책 가(지은이)');
  assert.deepEqual(keep.subjects.map(x => x.subject), ['수학', '영어', '과학']);
  assert.equal(keep.attendance!.days, 5);
  assert.equal(keep.special, '2027.04.10. 중학교 졸업학력 검정고시 합격');
  assert.equal(keep.syncedAt, '2027-05-01T00:00:00Z');
  const take = applySync(d, fresh, new Set(['score|1|수학', 'reading|공통|1']), 't');
  assert.equal(take.subjects.find(x => x.subject === '수학')!.score, '80');
  assert.equal(take.reading[0].books, '책 가(지은이), 책 나(지은이)');
  // 다시 눌러도 늘지 않는다
  assert.deepEqual(syncPlan(take, fresh).summary, []);
  // 빈 점수는 묻지 않고 채운다
  const blank = { ...d, subjects: [{ ...blankSubject('일반', '1'), area: '수학', subject: '수학', score: '' }] };
  assert.deepEqual(syncPlan(blank, fresh).conflicts.filter(c => c.key.startsWith('score')), []);
  assert.ok(syncPlan(blank, fresh).summary.includes('성적 1과목 점수 채움'));
  // 듣는 수업: 학생이 든 블록, 고정 일과 빼고, 보관 시간표는 그 학년도 · 쿼터로 학기
  const blocks = [{ id: 'b1', day: 0, start: '09:00', end: '10:00', subject: '과학', group: '', students: ['s1'] }, { id: 'b2', day: 0, start: '08:00', end: '08:30', subject: '아침 예배', group: '', students: ['s1'], fixed: true }, { id: 'b3', day: 1, start: '09:00', end: '10:00', subject: '미술', group: '', students: ['s2'] }];
  const archives = [{ id: 'a1', kind: 'timetable', year: 2027, label: '2027학년도 1쿼터', savedAt: '2027-03-01', data: [{ id: 'x', day: 2, start: '09:00', end: '10:00', subject: '역사', group: '', students: ['s1'] }] }, { id: 'a2', kind: 'timetable', year: 2026, label: '2026학년도 4쿼터', savedAt: '2026-12-01', data: [{ id: 'y', day: 2, start: '09:00', end: '10:00', subject: '지리', group: '', students: ['s1'] }] }];
  assert.deepEqual(takenSubjects(blocks as never, archives as never, 's1', 2027, '2027-09-01'), [{ semester: '2', subject: '과학' }, { semester: '1', subject: '역사' }]);
});

test('isEmptyRecord: 작성중 · 채운 항목 0만 빈 기록 (B-08)', async () => {
  const { blankRecord, blankSubject, filledOf, isEmptyRecord } = await import('./schoolRecordModel.ts');
  const b = blankRecord('s1', 2027, 'sr1');
  assert.equal(filledOf(b), 0);
  assert.equal(isEmptyRecord(b), true);
  assert.equal(isEmptyRecord({ ...b, status: '검토' }), false);
  assert.equal(isEmptyRecord({ ...b, behavior: '  ' }), true);
  assert.equal(isEmptyRecord({ ...b, activities: { ...b.activities, club: { ...b.activities.club, text: '독서 동아리' } } }), false);
  assert.equal(isEmptyRecord({ ...b, subjects: [blankSubject('일반')] }), true); // 세부 비면 항목 아님
  assert.equal(isEmptyRecord({ ...b, subjects: [{ ...blankSubject('일반'), detail: '탐구 태도가 좋음' }] }), false);
  assert.equal(isEmptyRecord({ ...b, reading: [{ semester: '1', area: '', books: '가상 책' } as never] }), false);
});
