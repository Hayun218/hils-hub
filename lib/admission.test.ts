import { test } from 'node:test';
import assert from 'node:assert/strict';
import { advance, hold, stageOf, withHistory } from './admission.ts';

const base = { id: 's', name: '가상', birthYear: 2015, schoolLevel: '초등', boarding: false, homeroom: '', guardian: '', guardianPhone: '', consent: false, devicesSubmitted: false } as any;

test('입학 진행: 문의 → 상담 → 체험(체험입학) → 합격, 보류 → 문의', () => {
  let s = { ...base, status: '문의' };
  assert.equal(stageOf(s), '문의');
  s = { ...s, ...advance(s, '2027-03-01') };
  assert.equal(stageOf(s), '상담');
  assert.equal(s.admission.consultAt, '2027-03-01');
  s = { ...s, ...advance(s, '2027-03-05') };
  assert.equal(s.status, '체험입학');
  assert.equal(stageOf(s), '체험');
  s = { ...s, ...advance(s, '2027-03-20') };
  assert.equal(stageOf(s), '합격');
  assert.equal(advance(s, '2027-03-21'), null); // 합격 다음은 입학 처리 창
  const h = { ...s, ...hold(s, '2027-03-22') };
  assert.equal(h.status, '문의');
  assert.equal(stageOf(h), '보류');
  assert.equal(stageOf({ ...h, ...advance(h, '2027-04-01') }), '문의');
  assert.equal(stageOf({ ...base, status: '재학' }), null);
  assert.equal(stageOf({ ...base, status: '체험입학' }), '체험'); // 예전 체험입학 학생 (진행 기록 없음)
});

test('학적 이력: 상태가 바뀔 때만 한 줄, 퇴교는 구분 · 사유', () => {
  const s = { ...base, status: '재학', history: [{ date: '2026-03-02', status: '재학' }] };
  assert.equal(withHistory(s, { guardian: 'x' }, '2027-03-16').history, undefined);
  assert.equal(withHistory(s, { status: '재학' }, '2027-03-16').history, undefined);
  const p = withHistory(s, { status: '퇴교', leaveType: '자퇴', statusReason: '이사', statusDate: '2027-03-10' } as any, '2027-03-16');
  assert.deepEqual(p.history?.[1], { date: '2027-03-10', status: '퇴교', note: '자퇴 · 이사' });
});
