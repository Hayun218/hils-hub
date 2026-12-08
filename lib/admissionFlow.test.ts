import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canRedecide, decide, missingDocs, nextAction, nowLine, removeConsult, resume, saveConsult, startTrial, stepOf, isClosed, wordOf, trialPeriod, trialLastWeek, trialDue, setTrialPeriod, trialEndDefault } from './admissionFlow.ts';
import { stageOf, withHistory } from './admission.ts';
import type { AdmissionConsult, FormRecord, Student } from './types';

const base = (): Student => ({ id: 'x1', name: '가상 지원', birthYear: 2014, schoolLevel: '중고등', classGroup: '드림반', boarding: false, status: '문의', admission: { stage: '문의', inquiredAt: '2027-02-01' } } as Student);
const form = (no: number, status: FormRecord['status'] = '완료', values: FormRecord['values'] = {}): FormRecord =>
  ({ id: `f${no}`, formNo: no, title: '', studentId: 'x1', date: '2027-02-10', author: '', values, status, private: false, updatedAt: '1' });
const consult = (id = 'c1', date = '2027-02-05'): AdmissionConsult => ({ id, date, time: '14:00', by: 't-head', attendees: ['학생', '어머니'], traits: '가상 특이 사항' });
const apply = (s: Student, p: Partial<Student>, d: string) => ({ ...s, ...withHistory(s, p, d) });

test('다섯 단계를 가상 학생 하나로 처음부터 끝까지 (문의 → 상담 → 체험 입학 → 합격 여부 → 입학)', () => {
  let s = base();
  let forms: FormRecord[] = [];
  assert.equal(stepOf(s, forms), '문의');
  assert.deepEqual(nextAction(s, forms), { kind: 'consult', label: '상담 일지 쓰기' });

  s = apply(s, saveConsult(s, consult(), '2027-02-05'), '2027-02-05');
  assert.equal(stepOf(s, forms), '상담');
  assert.equal(s.admission?.consultAt, '2027-02-05');
  assert.equal(s.history?.at(-1)?.note, '상담');
  assert.equal(nextAction(s, forms)?.kind, 'start-trial');
  assert.equal(nowLine(s, forms), '상담 1회 · 입학원서 안 씀');

  // 원서가 없어도 체험 시작은 막지 않는다
  s = apply(s, startTrial(s, '2027-02-12'), '2027-02-12');
  assert.equal(s.status, '체험입학');
  assert.equal(stepOf(s, forms), '체험 입학');
  const a = nextAction(s, forms);
  assert.equal(a?.kind, 'href');
  // 체험 입학 진단(별지 2)은 마지막 주에 한 번 쓴다 (오더 AE 가): 다섯 구역이 아니라 한 장
  assert.equal(a && 'href' in a && a.href, '/students/x1?form=trial');
  assert.equal(a?.label, '체험 입학 진단 쓰기');
  assert.deepEqual(trialPeriod(s.admission), { from: '2027-02-12', to: '2027-03-04' });
  assert.equal(s.admission?.trialTo, '2027-03-04');
  assert.equal(trialLastWeek(s.admission, '2027-02-25'), false);
  assert.equal(trialLastWeek(s.admission, '2027-02-26'), true);
  assert.equal(nowLine(s, forms, '2027-02-20'), '체험 2/12 ~ 3/4 · 마지막 주에 진단');
  assert.equal(nowLine(s, forms, '2027-02-27'), '체험 입학 진단 다음에 쓸 것');
  assert.equal(trialDue(s, forms, '2027-02-20'), false);
  assert.equal(trialDue(s, forms, '2027-02-27'), true);
  // 체험 기간 고치기 (오더 AE 추가 2): 끝 < 시작이면 막는다, 끝이 바뀌면 마지막 주도 따라간다, 이력은 남기지 않는다
  assert.deepEqual(setTrialPeriod(s, '2027-02-12', '2027-02-10'), { error: '끝 날짜가 시작보다 빠릅니다.' });
  const moved = setTrialPeriod(s, '2027-02-12', '2027-02-20');
  assert.ok(!('error' in moved));
  const s2 = apply(s, moved as Partial<Student>, '2027-02-13');
  assert.equal(s2.history?.length, s.history?.length);
  assert.equal(trialLastWeek(s2.admission, '2027-02-14'), true);
  assert.deepEqual(startTrial(base(), '2027-02-12', '2027-02-25').admission?.trialTo, '2027-02-25');
  // 끝을 기록하지 않은 예전 학생: 시작 + 3주
  assert.deepEqual(trialPeriod({ stage: '체험', inquiredAt: '2027-02-01', trialFrom: '2027-02-12' }), { from: '2027-02-12', to: '2027-03-04' });

  forms = [form(2, '작성중', { '3. 체험 기간 관찰|표:주차/학습 태도|1주|학습 태도': '가상' })];
  assert.equal(stepOf(s, forms), '체험 입학');
  assert.equal(nowLine(s, forms, '2027-02-27'), '체험 입학 진단 쓰는 중');
  assert.equal(trialDue(s, forms, '2027-02-27'), true);

  // 별지 2 "완료로 표시" = 합격 여부를 고를 수 있다
  forms = [form(2, '완료')];
  assert.equal(stepOf(s, forms), '합격 여부');
  assert.equal(nowLine(s, forms), '별지 2 완료 · 최종 심사 안 씀');
  assert.equal(nextAction(s, forms)?.kind, 'decide');

  s = apply(s, decide(s, '합격', '2027-03-02'), '2027-03-02');
  assert.equal(stepOf(s, forms), '입학');
  assert.deepEqual(missingDocs(forms, 'x1'), [9, 11]);
  assert.equal(nextAction(s, forms)?.label, '입학원서 받기');
  forms.push(form(9));
  assert.equal(nextAction(s, forms)?.label, '서약서 받기');
  forms.push(form(11, '작성중'));
  assert.equal(nowLine(s, forms), '입학원서 씀 · 서약서 쓰는 중');
  forms[forms.length - 1] = form(11);
  assert.deepEqual(nextAction(s, forms), { kind: 'admit', label: '입학 처리' });
  assert.deepEqual(s.history?.map(h => h.note), ['상담', '체험', '합격']);
});

test('불합격 · 보류는 status 문의로 빠지고, 보류는 다시 진행하면 체험 입학으로', () => {
  const s = { ...base(), status: '체험입학', admission: { stage: '체험', inquiredAt: '2027-02-01', trialFrom: '2027-02-12', consults: [consult()] } } as Student;
  const no = { ...s, ...decide(s, '불합격', '2027-03-02') };
  assert.deepEqual([no.status, stageOf(no), stepOf(no, []), isClosed(no), nextAction(no, [])?.kind, canRedecide(no)], ['문의', '불합격', null, true, 'resume', true]);
  // 불합격 → 다시 진행: 체험 입학으로(별지 2가 완료면 합격 여부)
  const again = { ...no, ...resume(no) };
  const done2 = [{ id: 'f2', formNo: 2, title: '', studentId: 'x1', date: '2027-02-20', author: '', values: {}, status: '완료', private: false, updatedAt: '1' } as FormRecord];
  assert.deepEqual([again.status, stepOf(again, done2)], ['체험입학', '합격 여부']);
  // 불합격 → 결과 바꾸기 합격: 입학 단계(status 체험입학)
  const pass = { ...no, ...decide(no, '합격', '2027-03-03') };
  assert.deepEqual([pass.status, stepOf(pass, done2)], ['체험입학', '입학']);
  const hold = { ...s, ...decide(s, '보류', '2027-03-02') };
  assert.deepEqual([hold.status, stageOf(hold), nextAction(hold, [])?.kind], ['문의', '보류', 'resume']);
  const back = { ...hold, ...resume(hold) };
  assert.deepEqual([back.status, stageOf(back)], ['체험입학', '체험']);
  const early = { ...base(), admission: { stage: '보류', inquiredAt: '2027-02-01', consults: [consult()] } } as Student;
  assert.equal(stageOf({ ...early, ...resume(early) }), '상담');
});

test('상담 일지: 여러 번, 고치면 같은 줄, 지워도 단계는 그대로, 첫 상담 날짜 유지', () => {
  let s = base();
  s = { ...s, ...saveConsult(s, consult('c1', '2027-02-05'), '2027-02-05') };
  s = { ...s, ...saveConsult(s, consult('c2', '2027-02-08'), '2027-02-08') };
  s = { ...s, ...saveConsult(s, { ...consult('c1', '2027-02-05'), family: '가상 요청' }, '2027-02-09') };
  assert.equal(s.admission?.consults?.length, 2);
  assert.equal(s.admission?.consults?.[0].family, '가상 요청');
  assert.equal(s.admission?.stage, '상담');
  s = { ...s, ...removeConsult(s, 'c2') };
  assert.deepEqual([s.admission?.consults?.length, s.admission?.stage, s.admission?.consultAt], [1, '상담', '2027-02-05']);
  // 상담 일지가 없어지면 다음 할 일은 다시 "상담 일지 쓰기"
  s = { ...s, ...removeConsult(s, 'c1') };
  assert.equal(nextAction(s, [])?.kind, 'consult');
});

test('상태 낱말 한 벌: 완료 = 씀, 장이 있으면 쓰는 중, 없으면 다음에 쓸 것 / 안 씀', () => {
  const f = (status: FormRecord['status']) => ({ id: 'f', formNo: 9, title: '', studentId: 'x1', date: '2027-02-10', author: '', values: {}, status, private: false, updatedAt: '1' } as FormRecord);
  assert.deepEqual([wordOf(f('완료')), wordOf(f('작성중')), wordOf(f('작성중'), true), wordOf(undefined, true), wordOf(undefined)], ['씀', '쓰는 중', '쓰는 중', '다음에 쓸 것', '안 씀']);
});
