// 학생 기록 한 줄 글 (학생 상세 · 생활 기록 목록의 RecordItem).
// 값이 없는 조각은 가운뎃점과 함께 뺀다 — 예전 기록에 칸이 비어 "undefined"가 찍히던 것 (디자인 검수 묶음 1)
import type { StudentRecord } from './types';
import { stepLabel } from './rules.ts';

/** 기록 한 건 · 고르기 항목 하나의 점수 부호 (하윤 2026-12-08): 상점 "+2", 벌점 "−2"(U+2212). 저장 값(양수) · 합계 · 누적은 그대로 양수 */
export const pointLabel = (type: 'merit' | 'demerit' | string, n: unknown) => `${type === 'merit' ? '+' : '−'}${n}`;

const has = (v: unknown) => v !== undefined && v !== null && String(v).trim() !== '' && String(v) !== 'undefined';
const join = (parts: unknown[], sep = ' · ') => parts.filter(has).map(String).join(sep);

export function recordDetail(r: Pick<StudentRecord, 'type' | 'data'>): string {
  const d = (r.data || {}) as Record<string, unknown>;
  switch (r.type) {
    case 'merit':
    case 'demerit':
      return join([has(d.points) ? `${pointLabel(r.type, d.points)}점` : '', d.area, d.action]);
    case 'incident':
      return join([d.reason, stepLabel(d.step as number), d.fact]);
    case 'interview':
      return join([d.story, d.guidance, d.summary, has(d.promise) ? `합의: ${d.promise}` : ''], ' / ');
    case 'level':
      return has(d.to) ? join([d.subject, `${has(d.from) ? d.from : '-'} → ${d.to}`], ' ') : join([d.subject]);
    case 'reading':
      return join([d.category, d.report ? '보고서 제출' : '']);
    case 'diagnosis':
      return Object.entries(d).filter(([, v]) => has(v)).map(([k, v]) => `${k}: ${v}`).join(' / ');
    default:
      return '';
  }
}
