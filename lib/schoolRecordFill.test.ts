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
