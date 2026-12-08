// 입학 절차 다섯 단계 (오더 AA 2026-12-08, 제28조 제1항 순서): 문의 → 상담 → 체험 입학 → 합격 여부 → 입학.
// 저장 모양은 그대로(Student.status · admission.stage · FormRecord). 단계는 읽을 때 정한다:
//   문의 = stage 문의 · 상담 = stage 상담 · 체험 입학 = 체험(별지 2 미완료) · 합격 여부 = 체험 + 별지 2 "완료로 표시" · 입학 = 합격.
//   보류 · 불합격은 합격 여부의 결과 — 단계 목록 밖(입학 화면 아래 "불합격 · 보류").
// 단계마다 서류: 상담 = 상담 일지(admission.consults) · 입학원서(별지 9) · 자기소개서(별지 10, 선택),
//   체험 입학 = 별지 2 다섯 구역, 입학 = (빠진 원서) · 서약서 및 동의서(별지 11) · 입학 처리. 원서가 없어도 체험 시작은 막지 않고, 입학 처리 전에는 있어야 한다.
import type { AdmissionConsult, FormRecord, Student } from './types';
import { stageOf } from './admission.ts';
import { studentForms, trialForms, trialHref, trialStatus } from './trialForm.ts';
import type { Admission } from './types';

export type Step = '문의' | '상담' | '체험 입학' | '합격 여부' | '입학';
export const STEPS: Step[] = ['문의', '상담', '체험 입학', '합격 여부', '입학'];
export type Decision = '합격' | '불합격' | '보류';

export type DocNo = 9 | 10 | 11;
export const DOC_TITLE: Record<DocNo, string> = { 9: '입학원서 · 학부모 질문지', 10: '자기소개서', 11: '학부모 서약서 및 동의서' };
/** 입학 처리 전에 있어야 하는 서류 (자기소개서는 선택) */
export const REQUIRED_DOCS: DocNo[] = [9, 11];

/** 이 학생의 별지 N 한 장 (학생 안 양식이 이어 쓰는 것과 같은 장: 가장 최근) */
export const formOf = (forms: FormRecord[], studentId: string, no: number): FormRecord | undefined => studentForms(forms, studentId, no).cur;
/** 상태 낱말 한 벌 (펼친 줄 · 접힌 줄 · 입학 화면 "지금" 한 줄 공용, check AA 2라운드 반드시 2 · manager 결정 2) */
export type Word = '씀' | '쓰는 중' | '다음에 쓸 것' | '안 씀';
export const WORD_TONE: Record<Word, 'ok' | 'caution' | 'neutral'> = { 씀: 'ok', '쓰는 중': 'caution', '다음에 쓸 것': 'caution', '안 씀': 'neutral' };
/** 서류 한 장: 완료 = 씀, 장이 있으면 쓰는 중, 없으면 다음에 쓸 것(그 단계의 다음 일일 때) / 안 씀 */
export const wordOf = (f: FormRecord | undefined, next = false): Word => (f?.status === '완료' ? '씀' : f ? '쓰는 중' : next ? '다음에 쓸 것' : '안 씀');
/** 별지 2 구역 · 상담 일지처럼 "썼는가"만 있는 줄 */
export const partWord = (written: boolean, next = false): Word => (written ? '씀' : next ? '다음에 쓸 것' : '안 씀');
export const docState = (f: FormRecord | undefined) => wordOf(f);

export const trialDone = (forms: FormRecord[], sid: string) => trialForms(forms, sid).cur?.status === '완료';

// 체험 입학 기간 (제15조 · 제28조: 3주). 진단(별지 2)은 마지막 주에 한 번 쓴다 (오더 AE 가, 하윤 12/8) — 일찍 써도 막지 않는다.
// 끝 날짜는 체험 시작 때 admission.trialTo로 남긴다(시작 + 20일). 예전 학생(trialTo 없음)은 같은 셈으로 읽는다.
export const TRIAL_DAYS = 21;
const addDays = (d: string, n: number) => { const t = new Date(`${d}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
export function trialPeriod(a?: Admission): { from: string; to: string } | null {
  if (!a?.trialFrom) return null;
  return { from: a.trialFrom, to: a.trialTo || addDays(a.trialFrom, TRIAL_DAYS - 1) };
}
/** 마지막 주(끝 날짜 6일 전부터)에 들어왔나 */
export const trialLastWeek = (a: Admission | undefined, today: string) => { const p = trialPeriod(a); return !!p && today >= addDays(p.to, -6); };
/** 홈 할 일: 체험 입학 단계 · 마지막 주부터 · 진단 미완료 */
export const trialDue = (s: Student, forms: FormRecord[], today: string) => stepOf(s, forms) === '체험 입학' && trialLastWeek(s.admission, today);

/** 지금 단계 (입학 절차 밖 — 재학 이후 · 보류 · 불합격 — 은 null) */
export function stepOf(s: Student, forms: FormRecord[]): Step | null {
  const st = stageOf(s);
  if (st === '문의') return '문의';
  if (st === '상담') return '상담';
  if (st === '체험') return trialDone(forms, s.id) ? '합격 여부' : '체험 입학';
  if (st === '합격') return '입학';
  return null;
}
export const isClosed = (s: Student) => { const st = stageOf(s); return st === '보류' || st === '불합격'; };
/** 결과 바꾸기: 체험 입학을 거쳐 결과를 정한 학생(보류 · 불합격)만 — 같은 결과 창 */
export const canRedecide = (s: Student) => isClosed(s) && !!s.admission?.trialFrom;

export const missingDocs = (forms: FormRecord[], sid: string): DocNo[] => REQUIRED_DOCS.filter(no => docState(formOf(forms, sid, no)) !== '씀');

export type Action =
  | { kind: 'href'; label: string; href: string }
  | { kind: 'consult' | 'start-trial' | 'decide' | 'admit' | 'resume'; label: string };

export const formHref = (sid: string, no: number) => `/students/${sid}?form=${no}`;

/** 단계마다 다음 할 일 하나 (입학 화면 줄의 단추 · 학생 상세 입학 절차의 주요 단추) */
export function nextAction(s: Student, forms: FormRecord[]): Action | null {
  const step = stepOf(s, forms);
  const consults = s.admission?.consults || [];
  switch (step) {
    case '문의': return { kind: 'consult', label: '상담 일지 쓰기' };
    case '상담': return consults.length ? { kind: 'start-trial', label: '체험 입학 시작' } : { kind: 'consult', label: '상담 일지 쓰기' };
    case '체험 입학': return { kind: 'href', label: '체험 입학 진단 쓰기', href: trialHref(s.id) };
    case '합격 여부': return { kind: 'decide', label: '결과 정하기' };
    case '입학': {
      const miss = missingDocs(forms, s.id)[0];
      return miss ? { kind: 'href', label: miss === 9 ? '입학원서 받기' : '서약서 받기', href: formHref(s.id, miss) } : { kind: 'admit', label: '입학 처리' };
    }
    default: return isClosed(s) ? { kind: 'resume', label: '다시 진행' } : null;
  }
}

/** 목록의 "지금" 한 줄 (서류 · 진행) */
export function nowLine(s: Student, forms: FormRecord[], today = ''): string {
  const step = stepOf(s, forms);
  const n = (s.admission?.consults || []).length;
  const doc = (no: DocNo) => `${no === 9 ? '입학원서' : no === 11 ? '서약서' : '자기소개서'} ${wordOf(formOf(forms, s.id, no))}`;
  switch (step) {
    case '문의': return s.admission?.note || s.note || '';
    case '상담': return [n ? `상담 ${n}회` : '상담 일지 없음', doc(9)].join(' · ');
    case '체험 입학': {
      const p = trialPeriod(s.admission);
      const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
      const f = trialForms(forms, s.id).cur;
      if (p && today && !trialLastWeek(s.admission, today) && !f) return `체험 ${md(p.from)} ~ ${md(p.to)} · 마지막 주에 진단`;
      return `체험 입학 진단 ${wordOf(f, true)}`;
    }
    // 안 쓴 구역이 있는 채 완료한 학생도 있다 (check AA 권장 1): 최종 심사가 비었으면 그 낱말
    case '합격 여부': return trialStatus(trialForms(forms, s.id).cur?.values)[4].written ? '별지 2 완료' : '별지 2 완료 · 최종 심사 안 씀';
    case '입학': return [doc(9), doc(11)].join(' · ');
    default: return stageOf(s) || '';
  }
}

// ── 바꾸기 (store.updateStudent에 넘길 patch, 학적 이력은 withHistory가 남긴다) ──

/** 상담 일지 넣기 · 고치기: 문의 단계면 상담 단계로, 첫 상담 날짜를 consultAt에 */
export function saveConsult(s: Student, c: AdmissionConsult, today: string): Partial<Student> {
  const a = { stage: '문의' as const, inquiredAt: today, ...s.admission };
  const list = a.consults || [];
  const consults = list.some(x => x.id === c.id) ? list.map(x => (x.id === c.id ? c : x)) : [...list, c];
  const first = [...consults].sort((x, y) => x.date.localeCompare(y.date))[0]?.date;
  return { admission: { ...a, stage: a.stage === '문의' ? '상담' : a.stage, consults, consultAt: a.consultAt || first } };
}
export function removeConsult(s: Student, id: string): Partial<Student> {
  const a = s.admission!;
  return { admission: { ...a, consults: (a.consults || []).filter(x => x.id !== id) } };
}

/** 체험 시작: 시작 · 끝 두 칸(끝 기본값 = 시작 + 3주, 오더 AE 추가 2) */
export const startTrial = (s: Student, today: string, to?: string, start?: string): Partial<Student> => {
  const from = start || s.admission?.trialFrom || today;
  return { status: '체험입학', admission: { inquiredAt: today, ...s.admission, stage: '체험', trialFrom: from, trialTo: to || s.admission?.trialTo || trialEndDefault(from) } };
};
export const trialEndDefault = (from: string) => addDays(from, TRIAL_DAYS - 1);
/** 체험 기간 고치기: 끝 < 시작이면 막는다. 단계 변화가 아니라 학적 이력에는 남지 않는다(withHistory는 단계 · 상태가 바뀔 때만) */
export function setTrialPeriod(s: Student, from: string, to: string): Partial<Student> | { error: string } {
  if (!from || !to) return { error: '시작과 끝 날짜를 모두 적어 주세요.' };
  if (to < from) return { error: '끝 날짜가 시작보다 빠릅니다.' };
  return { admission: { ...s.admission!, trialFrom: from, trialTo: to } };
}

/** 합격 여부의 결과: 합격 → 입학 단계, 불합격 · 보류 → status 문의(체험 목록에서 빠짐) */
export function decide(s: Student, d: Decision, today: string): Partial<Student> {
  const a = { inquiredAt: today, ...s.admission };
  // 합격: 불합격 · 보류에서 결과를 바꿔도 체험입학(입학 단계)으로
  if (d === '합격') return { status: '체험입학', admission: { ...a, stage: '합격', decidedAt: today } };
  return { status: '문의', admission: { ...a, stage: d, decidedAt: today } };
}

/** 보류 · 불합격에서 다시: 체험을 했으면 체험 입학(별지 2가 완료면 곧 합격 여부), 상담 일지가 있으면 상담, 아니면 문의 */
export function resume(s: Student): Partial<Student> {
  const a = s.admission!;
  if (a.trialFrom) return { status: '체험입학', admission: { ...a, stage: '체험' } };
  return { status: '문의', admission: { ...a, stage: (a.consults || []).length ? '상담' : '문의' } };
}
