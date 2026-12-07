import { test } from 'node:test';
import assert from 'node:assert/strict';
import { interviewData, interviewLabel, matchInterview, readInterview } from './interviewKind.ts';
import { interviewTitle } from './rules.ts';

test('예전 "학습" 기록은 읽을 때 신청 + 주제 교과(신청자 미상), 과목은 그대로', () => {
  const m = readInterview({ kind: '학습', subject: '수학', summary: '가상' });
  assert.deepEqual(m, { kind: '신청', topics: ['교과'], subject: '수학', legacy: true });
  assert.equal(interviewLabel(m), '신청 · 신청자 미상 · 교과');
});

test('예전 정기 기록(주제 없음)은 주제 셋 다, 지도는 주제 · 신청자 없음', () => {
  assert.deepEqual(readInterview({ kind: '정기' }).topics, ['교과', '생활', '진로']);
  assert.deepEqual(readInterview({ kind: '정기', topics: '' }).topics, []); // 일부러 끈 것은 그대로
  assert.deepEqual(readInterview({ kind: '지도', step: 1, topics: '진로', requester: '학생' }), { kind: '지도', topics: [] });
});

test('저장 값: 신청 · 학생 · 주제, 지도에는 주제를 넣지 않음, 고쳐 저장하면 새 값', () => {
  assert.deepEqual(interviewData({ kind: '신청', topics: ['진로', '교과'], requester: '학생', subject: '영어' }), { kind: '신청', topics: '교과,진로', requester: '학생', subject: '영어' });
  assert.deepEqual(interviewData({ kind: '지도', topics: ['교과'], requester: '교사' }), { kind: '지도' });
  assert.deepEqual(interviewData({ kind: '정기', topics: ['생활'], subject: '영어' }), { kind: '정기', topics: '생활' }); // 교과가 아니면 과목 안 남김
  const saved = interviewData({ ...readInterview({ kind: '학습', subject: '수학' }), requester: '교사' });
  assert.deepEqual(readInterview(saved), { kind: '신청', topics: ['교과'], requester: '교사', subject: '수학' });
});

test('거르기: 종류 · 주제 (진로만 모아 보기), 예전 학습도 신청 · 교과로 걸린다', () => {
  const rows: Record<string, string | number>[] = [{ kind: '정기' }, { kind: '학습', subject: '수학' }, { kind: '신청', topics: '진로', requester: '학생' }, { kind: '지도', step: 2 }];
  assert.equal(rows.filter(r => matchInterview(r, '전체', '진로')).length, 2); // 예전 정기(셋 다) + 진로 신청
  assert.equal(rows.filter(r => matchInterview(r, '신청', '전체')).length, 2);
  assert.equal(rows.filter(r => matchInterview(r, '신청', '교과')).length, 1);
  assert.equal(rows.filter(r => matchInterview(r, '지도', '전체')).length, 1);
  assert.equal(rows.filter(r => matchInterview(r, '전체', '생활')).length, 1); // 지도는 주제로 걸리지 않는다
});

test('제목: [신청] 학생 · 날짜, 예전 학습은 [학습] 그대로 읽기만', () => {
  assert.equal(interviewTitle('신청', '가상 학생', '2027-03-16'), '[신청] 가상 학생 · 2027-03-16');
  assert.equal(interviewTitle('정기', '가상 학생', '2027-03-16'), '[정기] 가상 학생 · 2027-03-16');
  assert.equal(interviewTitle('지도', '가상 학생', '2027-03-16', { step: 2, reason: '가상 사유' }), '[지도-2단계] 가상 학생 · 가상 사유 · 2027-03-16');
});
