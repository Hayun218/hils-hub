// 입학 진행 (기획 2장 · 7장 6번): 문의 → 상담 → 체험 → 합격 → 입학 처리(재학). 한 줄 목록에서 다음 단계만 누른다.
// 학생 상태(status)와 맞춘다: 문의 · 상담 · 보류 = '문의', 체험 · 합격 = '체험입학', 입학 처리 뒤 = '재학'.
import type { AdmissionStage, Student, StudentStatus } from './types';

export const STAGES: AdmissionStage[] = ['문의', '상담', '체험', '합격', '보류'];

/** 지금 단계 (재학 이후는 null) */
export function stageOf(s: Student): AdmissionStage | null {
  if (s.status === '체험입학') return s.admission?.stage === '합격' ? '합격' : '체험';
  if (s.status === '문의') return s.admission?.stage && ['문의', '상담', '보류'].includes(s.admission.stage) ? s.admission.stage : '문의';
  return null;
}

/** 단계마다 담당자가 할 일 (목록의 "다음 할 일" 칸) */
export const NEXT_STEP: Record<AdmissionStage, string> = {
  문의: '상담 날짜 잡기 · 입학 안내 보내기',
  상담: '상담 뒤 체험 입학 시작',
  체험: '체험 끝나면 교사회 심사 (별지 2)',
  합격: '원서(별지 9) · 서약서(별지 11) 받고 입학 처리',
  보류: '다시 연락할 때 문의로 되돌리기',
};

/** 다음 단계로 넘기는 변경 (합격 다음은 입학 처리 창에서) */
export function advance(s: Student, today: string): Partial<Student> | null {
  const st = stageOf(s);
  const a = { stage: '문의' as AdmissionStage, inquiredAt: today, ...s.admission };
  switch (st) {
    case '문의': return { admission: { ...a, stage: '상담', consultAt: today } };
    case '상담': return { status: '체험입학', admission: { ...a, stage: '체험', trialFrom: today } };
    case '체험': return { admission: { ...a, stage: '합격', decidedAt: today } };
    case '보류': return { admission: { ...a, stage: '문의' } };
    default: return null;
  }
}

export const hold = (s: Student, today: string): Partial<Student> => ({ status: '문의', admission: { inquiredAt: today, ...s.admission, stage: '보류' } });

/** 상태가 바뀌면 학적 이력에 한 줄 (store.updateStudent가 부른다) */
export function withHistory(s: Student, patch: Partial<Student>, today: string): Partial<Student> {
  if (!patch.status || patch.status === s.status) return patch;
  const note = patch.status === '퇴교' ? [patch.leaveType, patch.statusReason].filter(Boolean).join(' · ') : patch.statusReason;
  return { ...patch, history: [...(s.history || []), { date: patch.statusDate || today, status: patch.status as StudentStatus, ...(note ? { note } : {}) }] };
}
