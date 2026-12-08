import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildMonthly, monthlyText } from './monthlyLog.ts';

const base = {
  student: { id: 's1', name: '가상학생' }, month: '2027-03',
  attendance: { '2027-03-02': { s1: { status: '출석' } }, '2027-03-03': { s1: { status: '지각' } }, '2027-04-01': { s1: { status: '결석' } } } as any,
  records: [
    { id: 'a', studentId: 's1', type: 'merit', date: '2027-03-05', title: '봉사', author: '', private: false, data: { points: 2 } },
    { id: 'b', studentId: 's1', type: 'demerit', date: '2027-03-03', title: '지각', author: '', private: false, data: { points: 1 } },
    { id: 'c', studentId: 's1', type: 'incident', date: '2027-03-06', title: '비밀 지도 사유', author: '', private: true, data: { fact: '비밀 내용' } },
    { id: 'd', studentId: 's1', type: 'interview', date: '2027-03-07', title: '지도 면담 비밀', author: '', private: true, data: { story: '비밀 면담' } },
    { id: 'e', studentId: 's1', type: 'interview', date: '2027-03-08', title: '정기 면담', author: '', private: false, data: { story: '면담 내용' } },
    { id: 'f', studentId: 's1', type: 'reading', date: '2027-03-09', title: '어린 왕자', author: '', private: false, data: {} },
    { id: 'g', studentId: 's2', type: 'merit', date: '2027-03-05', title: '다른 학생', author: '', private: false, data: { points: 9 } },
  ] as any,
  grades: [{ id: 'g1', kind: '단원평가', subject: '수학', title: '4단원', date: '2027-03-10', columns: ['점수'], students: ['s1'], scores: { s1: { 점수: '90' } } }] as any,
  studyPlans: [{ id: 'p', studentId: 's1', week: '2027-03-08', items: [{ id: '1', subject: '수학', book: '', amount: '', done: true }, { id: '2', subject: '영어', book: '', amount: '', done: false }], goals: '', reading: '', reflection: '', feedback: '꾸준해요', updatedAt: '' }] as any,
  calendar: [{ id: 'c1', start: '2027-04-19', title: '2쿼터 개학', kind: '학사' }, { id: 'c2', start: '2027-03-20', title: '지난 일정', kind: '행사' }] as any,
};

test('월간 일지: 비공개 기록 · 면담 내용 · 다른 학생은 절대 들어가지 않는다 (제38조)', () => {
  const d = buildMonthly(base);
  const text = monthlyText('가상학생', '2027-03', d, '');
  for (const secret of ['비밀', '면담 내용', '지도 사유', '다른 학생']) assert.ok(!text.includes(secret), secret);
  assert.equal(d.merit, 2);
  assert.equal(d.demerit, 1);
});

test('월간 일지: 그 달 것만 세고 다음 달 일정을 붙인다', () => {
  const d = buildMonthly(base);
  assert.deepEqual([d.attendance.출석, d.attendance.지각, d.attendance.결석, d.attendance.days], [1, 1, 0, 2]);
  assert.deepEqual(d.reading, ['어린 왕자']);
  assert.equal(d.grades[0].score, '90');
  assert.deepEqual(d.plans, { weeks: 1, done: 1, total: 2, feedback: '꾸준해요' });
  assert.deepEqual(d.next, [{ date: '2027-04-19', title: '2쿼터 개학' }]);
  assert.equal(d.billing, undefined); // 회계 자료가 없으면 납부 안내 없음
});

test('월간 일지: 청구가 있으면 남은 금액, 면제는 뺀다', () => {
  const d = buildMonthly({ ...base, invoices: [
    { id: 'i1', studentId: 's1', feeId: 'f', feeName: '교육비', period: '2027-03', amount: 300000, paid: 100000, due: '2027-03-10', status: '부분납', txIds: [] },
    { id: 'i2', studentId: 's1', feeId: 'f2', feeName: '급식비', period: '2027-03', amount: 50000, paid: 0, due: '2027-03-10', status: '면제', txIds: [] },
  ] as any });
  assert.equal(d.billing?.items.length, 1);
  assert.equal(d.billing?.unpaid, 200000);
  const t = monthlyText('가상학생', '2027-03', d, '이번 달 잘 지냈습니다.');
  assert.match(t, /남은 금액 200,000원/);
  assert.match(t, /교사 한마디\n이번 달 잘 지냈습니다/);
});
