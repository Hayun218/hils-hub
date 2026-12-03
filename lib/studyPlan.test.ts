import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bookOptions, cleanItems, mondayOf, planProgress, planState } from './studyPlan.ts';

test('mondayOf: 그 주 월요일', () => {
  assert.equal(mondayOf('2027-03-16'), '2027-03-15'); // 화
  assert.equal(mondayOf('2027-03-21'), '2027-03-15'); // 일
  assert.equal(mondayOf('2027-03-15'), '2027-03-15');
});

test('cleanItems: 빈 줄 · 긴 글 · 12줄 초과 · 이상한 값', () => {
  const many = Array.from({ length: 20 }, (_, i) => ({ subject: '수학', book: 'x', amount: String(i), done: i === 0 }));
  const out = cleanItems(many);
  assert.equal(out.length, 12);
  assert.equal(out[0].done, true);
  assert.equal(out[1].done, false);
  assert.deepEqual(cleanItems([{ subject: '', book: '', amount: '' }, { subject: '영어', done: 'yes' }]), [{ id: 'pi2', subject: '영어', book: '', amount: '', done: false }]);
  assert.equal(cleanItems('nope').length, 0);
  assert.equal(cleanItems([{ book: 'a'.repeat(500) }])[0].book.length, 120);
});

test('진도와 상태', () => {
  const p = { id: '1', studentId: 's', week: '2027-03-15', goals: '', reading: '', reflection: '', updatedAt: '', items: [{ id: 'a', subject: '수학', book: '', amount: '1단원', done: true }, { id: 'b', subject: '영어', book: '', amount: 'Unit 3', done: false }] };
  assert.deepEqual(planProgress(p), { done: 1, total: 2 });
  assert.equal(planState(undefined), '미제출');
  assert.equal(planState(p), '진행');
  assert.equal(planState({ ...p, reflection: '수학은 지켰다' }), '돌아보기');
  assert.equal(planState({ ...p, feedback: '좋아요' }), '피드백 완료');
});

test('bookOptions: 학년 열의 교재만, 빈 과목 제외', () => {
  const rms = [
    { subject: '영어', stages: { 초3: { books: '리딩 Preschool Plus', method: '', evaluation: '' } } },
    { subject: '수학', stages: { 초3: { books: '  ', method: '', evaluation: '' } } },
  ] as any;
  assert.deepEqual(bookOptions(rms, '초3'), [{ subject: '영어', book: '리딩 Preschool Plus' }]);
});
