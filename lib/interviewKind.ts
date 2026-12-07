// 면담 종류 · 주제 (오더 I, 하윤 2026-12-07): 종류 하나(정기 · 신청 · 지도) + 주제 여러 개(교과 · 생활 · 진로).
// 예전 기록의 "학습"은 저장 값을 바꾸지 않고 **읽을 때** "신청 + 주제 교과(신청자 미상)"로 옮겨 읽는다. 고쳐 저장하면 새 값으로 남는다.
// 주제는 data.topics에 "교과,생활" 글로 둔다(StudentRecord.data는 글 · 숫자 · 참거짓만).
import type { InterviewKind, InterviewTopic, StudentRecord } from './types';

export const INTERVIEW_KINDS: InterviewKind[] = ['정기', '신청', '지도'];
export const TOPICS: InterviewTopic[] = ['교과', '생활', '진로'];
export type Requester = '학생' | '교사';

export interface InterviewMeta { kind: InterviewKind; topics: InterviewTopic[]; requester?: Requester; subject?: string; legacy?: boolean }

const isTopic = (x: string): x is InterviewTopic => (TOPICS as string[]).includes(x);

/** 저장된 data → 지금 규칙의 종류 · 주제. 정기인데 주제가 비어 있으면(예전 기록) 셋 다, 지도는 주제 없음 */
export function readInterview(data: StudentRecord['data']): InterviewMeta {
  const raw = String(data.kind || '정기');
  const subject = data.subject ? String(data.subject) : undefined;
  const requester = data.requester === '학생' || data.requester === '교사' ? data.requester : undefined;
  if (raw === '학습') return { kind: '신청', topics: ['교과'], subject, legacy: true };
  const kind: InterviewKind = raw === '신청' || raw === '지도' ? raw : '정기';
  if (kind === '지도') return { kind, topics: [] };
  const saved = String(data.topics ?? '').split(',').map(x => x.trim()).filter(isTopic);
  const topics = data.topics === undefined && kind === '정기' ? [...TOPICS] : TOPICS.filter(t => saved.includes(t));
  return { kind, topics, requester: kind === '신청' ? requester : undefined, subject };
}

/** 저장할 data 조각. 지도면 주제 · 신청자를 넣지 않는다 (벌점 이야기는 정기에 섞지 않는다) */
export function interviewData(m: { kind: InterviewKind; topics: InterviewTopic[]; requester?: Requester; subject?: string }) {
  if (m.kind === '지도') return { kind: m.kind };
  return {
    kind: m.kind,
    topics: TOPICS.filter(t => m.topics.includes(t)).join(','),
    ...(m.kind === '신청' && m.requester ? { requester: m.requester } : {}),
    ...(m.topics.includes('교과') && m.subject ? { subject: m.subject } : {}),
  };
}

/** 새 면담의 기본값: 정기는 주제 셋 다 */
export const defaultTopics = (kind: InterviewKind): InterviewTopic[] => (kind === '정기' ? [...TOPICS] : []);

/** 기록 고치기 전 마지막 문지기 (store.updateRecord): 지도였던 면담은 kind 지도 · private true를 지킨다,
 *  지도로 바꾸면 비공개가 된다, 지도 사유(incident)는 늘 비공개 (제38조 · CLAUDE.md "지도 면담은 항상 private") */
export function guardRecordPatch(old: StudentRecord, patch: Partial<StudentRecord>): Partial<StudentRecord> {
  if (old.type === 'incident') return { ...patch, private: true };
  if (old.type !== 'interview') return patch;
  const wasGuidance = readInterview(old.data).kind === '지도';
  const toGuidance = patch.data?.kind === '지도';
  if (wasGuidance) return { ...patch, private: true, data: { ...(patch.data || {}), kind: '지도' } };
  if (toGuidance) return { ...patch, private: true };
  return patch;
}

/** 목록 거르기 */
export const matchInterview = (data: StudentRecord['data'], kind: '전체' | InterviewKind, topic: '전체' | InterviewTopic) => {
  const m = readInterview(data);
  return (kind === '전체' || m.kind === kind) && (topic === '전체' || m.topics.includes(topic));
};

/** 화면 · 문서에 쓰는 한 줄: "신청 · 학생 · 교과 · 진로" */
export function interviewLabel(m: InterviewMeta) {
  return [m.kind, m.kind === '신청' ? (m.requester || '신청자 미상') : '', ...(m.kind === '지도' ? [] : m.topics)].filter(Boolean).join(' · ');
}
