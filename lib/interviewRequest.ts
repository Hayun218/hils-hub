// 학생 자기 평가 · 면담 신청 (기획 U3 "학생: 자기 평가 · 질문 쓰기 → 담임 면담"). 서버(/api/me)와 교사 화면이 같은 규칙을 쓴다.
import type { InterviewRequest } from './types';

const cut = (v: unknown, n: number) => String(v ?? '').trim().slice(0, n);
const DIAG = ['영어', '수학', '문해력'] as const;

/** 학생이 보낸 값을 거른다. 자기 평가는 쿼터마다 하나 — 아직 면담 전(신청)이면 그것을 고친다. 면담 신청은 새로 쌓인다.
 *  돌려주는 목록이 저장할 전체 목록이다 (다른 학생 것은 그대로) */
export function upsertRequest(list: InterviewRequest[], raw: Partial<InterviewRequest>, sid: string, period: string, now: string, newId: string): InterviewRequest[] | { error: string } {
  const kind: InterviewRequest['kind'] = raw.kind === '면담 신청' ? '면담 신청' : '자기 평가';
  const good = cut(raw.good, 1000), hard = cut(raw.hard, 1000), ask = cut(raw.ask, 1000);
  if (kind === '면담 신청' && !ask) return { error: '면담하고 싶은 이야기를 적어 주세요' };
  if (kind === '자기 평가' && !good && !hard) return { error: '잘한 것이나 어려운 것을 적어 주세요' };
  const wantDiagnosis = DIAG.find(d => d === raw.wantDiagnosis);
  const base = { studentId: sid, kind, period, good, hard, ask, wantDiagnosis, createdAt: now, status: '신청' as const };
  if (kind === '자기 평가') {
    const old = list.find(r => r.studentId === sid && r.kind === '자기 평가' && r.period === period);
    if (old && old.status !== '신청') return { error: '이번 쿼터 면담이 끝나 고칠 수 없습니다' };
    if (old) return list.map(r => (r.id === old.id ? { ...base, id: old.id } : r));
  } else {
    const open = list.filter(r => r.studentId === sid && r.kind === '면담 신청' && r.status === '신청').length;
    if (open >= 3) return { error: '면담 신청이 3개 기다리고 있어요. 담임 선생님과 먼저 이야기해요' };
  }
  return [...list, { ...base, id: newId }];
}

/** 교사 화면: 아직 면담에 반영하지 않은 신청 (담임이면 내 담임만은 화면에서 거른다) */
export const openRequests = (list: InterviewRequest[] | undefined) => (list || []).filter(r => r.status === '신청').sort((a, b) => a.createdAt.localeCompare(b.createdAt));
