// 자기주도 학습 주간 계획 (기획 7장 3번): 학생이 과목별 분량을 적고(items) 끝내면 체크 → 담임이 주 1회 확인 · 피드백.
// 화면(학생 StudentHome · 교사 /students/plans)과 서버(/api/me)가 같은 규칙을 쓰도록 여기 한 곳에 둔다.
import type { PlanItem, RoadmapDef, StudyPlan } from './types';
import { booksFor } from './roadmapSheet.ts';

/** 그 날짜가 든 주의 월요일 (YYYY-MM-DD) */
export function mondayOf(date: string): string {
  const d = new Date(`${date}T00:00:00`);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** 진도 체크: 끝낸 줄 / 전체 줄 */
export function planProgress(p: Pick<StudyPlan, 'items'> | undefined): { done: number; total: number } {
  const items = p?.items || [];
  return { done: items.filter(i => i.done).length, total: items.length };
}

/** 학생 학년 열(예: 초3)의 교과 로드맵 교재를 과목별로 (계획 줄을 고를 때 쓰는 목록). 교재가 빈 과목은 뺀다 */
export function bookOptions(roadmaps: RoadmapDef[] | undefined, col: string): { subject: string; book: string }[] {
  // 수업 갈래(오더 R 보강): 내 학년 이름 단계 줄 + 내 반이 대상인 공통 갈래 교재. 갈래가 없으면 예전처럼 stages[학년]
  return (roadmaps || []).flatMap(r => booksFor(r, col).map(book => ({ subject: r.subject, book })));
}

const MAX_ITEMS = 12;
const cut = (v: unknown, n: number) => String(v ?? '').trim().slice(0, n);

/** 서버에서 학생이 보낸 계획 줄을 거른다: 최대 12줄, 글자 수 제한, 빈 줄 버림, id는 서버가 다시 붙인다 */
export function cleanItems(raw: unknown): PlanItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, MAX_ITEMS)
    .map((x, i) => ({ id: `pi${i + 1}`, subject: cut(x?.subject, 40), book: cut(x?.book, 120), amount: cut(x?.amount, 80), done: x?.done === true }))
    .filter(x => x.subject || x.book || x.amount);
}

/** 담임이 볼 상태: 미제출 · 진행 · 돌아보기 완료 · 피드백 완료 */
export type PlanState = '미제출' | '진행' | '돌아보기' | '피드백 완료';
export function planState(p: StudyPlan | undefined): PlanState {
  if (!p || (!(p.items || []).length && !p.goals.trim())) return '미제출';
  if (p.feedback?.trim()) return '피드백 완료';
  return p.reflection.trim() ? '돌아보기' : '진행';
}
