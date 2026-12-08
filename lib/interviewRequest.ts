// 학생 자기 평가 · 면담 신청 (기획 U3 "학생: 자기 평가 · 질문 쓰기 → 담임 면담"). 서버(/api/me)와 교사 화면이 같은 규칙을 쓴다.
import type { InterviewRequest } from './types';
import { hrText } from './homeroom.ts';

const cut = (v: unknown, n: number) => String(v ?? '').trim().slice(0, n);

/** 학생이 보낸 값을 거른다. 자기 평가는 쿼터마다 하나 — 아직 면담 전(신청)이면 그것을 고친다. 면담 신청은 새로 쌓인다.
 *  돌려주는 목록이 저장할 전체 목록이다 (다른 학생 것은 그대로) */
export function upsertRequest(list: InterviewRequest[], raw: Partial<InterviewRequest>, sid: string, period: string, now: string, newId: string): InterviewRequest[] | { error: string } {
  // 쿼터 자기 평가(돌아보기 · 정기 면담 전 칸)는 lib/quarterReflection.ts upsertSelfEval (오더 Q). 여기는 따로 면담 신청만
  if (raw.kind !== '면담 신청') return { error: '자기 평가는 쿼터 돌아보기로 보내 주세요' };
  const ask = cut(raw.ask, 1000);
  if (!ask) return { error: '면담하고 싶은 이야기를 적어 주세요' };
  const open = list.filter(r => r.studentId === sid && r.kind === '면담 신청' && r.status === '신청').length;
  if (open >= 3) return { error: `면담 신청이 3개 기다리고 있어요. ${hrText('담임 선생님', '선생님')}과 먼저 이야기해요` };
  return [...list, { id: newId, studentId: sid, kind: '면담 신청', period, good: '', hard: '', ask, createdAt: now, status: '신청' }];
}

/** 교사 화면: 아직 면담에 반영하지 않은 신청 (담임이면 내 담임만은 화면에서 거른다) */
/** 면담 일지 "학생이 보낸 …" 목록: 따로 면담 신청, 또는 그 쿼터 자기 평가 장이 정기 면담 전이고 묻고 싶은 것 · 추가 진단평가 신청 · 제출된 돌아보기 중 하나가 있을 때.
 *  쓰는 중(제출 전) 돌아보기만 있는 장은 아직 보낸 것이 아니라 뜨지 않는다 (오더 Q) */
export const openRequests = (list: InterviewRequest[] | undefined) => (list || [])
  .filter(r => r.status === '신청' && (r.kind === '면담 신청' || !!r.ask || !!r.wantDiagnosis || sentReflection(r)))
  .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
// lib/quarterReflection.ts reflectionSubmitted와 같은 식 (서로 부르지 않게 여기 한 줄)
const sentReflection = (r: InterviewRequest) => !!r.submittedAt || (!r.draft && !!(r.good || r.hard));

/** 면담 기록 data.fromRequest(JSON 글)를 읽는다. 없거나 깨졌으면 null */
export function readFromRequest(data: Record<string, unknown>): Record<string, string> | null {
  if (typeof data.fromRequest !== 'string') return null;
  try { const v = JSON.parse(data.fromRequest); return v && typeof v === 'object' ? v : null; } catch { return null; }
}

/** 면담을 저장할 때 학생이 보낸 글을 면담 기록에 남긴다(data.fromRequest, 기록 data는 한 단계 값만이라 JSON 글로). 쓰는 중 돌아보기는 넣지 않는다 */
export function fromRequestData(r: InterviewRequest): Record<string, string> {
  const refl = r.kind === '자기 평가' && sentReflection(r);
  const out: Record<string, string | undefined> = {
    kind: r.kind, period: r.period, ask: r.ask || undefined, wantDiagnosis: r.wantDiagnosis,
    good: refl ? r.good || undefined : undefined, hard: refl ? r.hard || undefined : undefined, next: refl ? r.next : undefined,
  };
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v)) as Record<string, string>;
}
