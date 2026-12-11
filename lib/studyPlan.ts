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

/** 서버에서 학생이 보낸 계획 줄을 거른다: 최대 12줄, 글자 수 제한, 빈 줄 버림.
 *  id는 잠근 뒤 처음 할 일을 알아보는 열쇠라 모양이 맞고 겹치지 않으면 그대로 두고, 아니면 서버가 새로 붙인다. added는 서버(mergeStudentPlan)만 정한다 */
export function cleanItems(raw: unknown): PlanItem[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  return raw.slice(0, MAX_ITEMS)
    .map((x, i) => {
      let id = cut(x?.id, 40);
      if (!/^[\w-]+$/.test(id) || seen.has(id)) { id = `pi${i + 1}`; while (seen.has(id)) id += 'x'; }
      seen.add(id);
      return { id, subject: cut(x?.subject, 40), book: cut(x?.book, 120), amount: cut(x?.amount, 80), done: x?.done === true };
    })
    .filter(x => x.subject || x.book || x.amount);
}

/** 날짜 더하기 (YYYY-MM-DD) */
export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00`);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
/** from 날짜부터(그날 포함) 첫 수업일. 3주 안에 없으면 from 그대로 */
export function nextClassDay(from: string, isNoClass: (d: string) => boolean): string {
  for (let i = 0; i < 21; i++) { const d = addDays(from, i); if (!isNoClass(d)) return d; }
  return from;
}

export interface PlanWindow {
  editable: boolean; // 할 일을 마음대로 고칠 수 있음 (작성 기간 또는 교사가 다시 연 동안)
  reflect: boolean; // 돌아보기를 쓸 수 있음
  opensAt: string; // 작성 시작: 전 주 금요일
  locksAt: string; // 작성 끝(그날 끝까지): 그 주 월요일, 월요일이 수업 없는 날이면 다음 수업일
  reopened: boolean; // 교사가 다시 연 동안
}
/** 주간 계획 작성 기간 (B-61, 개발자 12/9): 전 주 금요일 ~ 그 주 월요일 끝(월요일 수업 없으면 다음 수업일 끝).
 *  잠근 뒤에는 체크 · 할 일 추가만(mergeStudentPlan). 돌아보기는 그 주 금요일 ~ 다음 주 월요일. 교사 다시 열기(reopenUntil)는 그 날짜 끝까지 */
export function planWindow(week: string, today: string, isNoClass: (d: string) => boolean, plan?: Pick<StudyPlan, 'reopenUntil'>): PlanWindow {
  const opensAt = addDays(week, -3);
  const locksAt = nextClassDay(week, isNoClass);
  const reopened = !!plan?.reopenUntil && today <= plan.reopenUntil;
  return {
    editable: (today >= opensAt && today <= locksAt) || reopened,
    reflect: today >= addDays(week, 4) && today <= addDays(week, 7),
    opensAt, locksAt, reopened,
  };
}

/** 학생이 보낸 계획을 잠금 규칙에 맞춘다 (서버 저장 · 화면이 같은 함수).
 *  작성 기간이면 보낸 그대로(추가 표시 없음). 잠근 뒤에는 처음 할 일은 과목 · 교재 · 분량을 그대로 두고 끝냄만 받으며,
 *  지운 처음 할 일은 되살리고, 새 줄은 added로 붙인다. 읽을 책 · 메모는 그대로, 돌아보기는 돌아보기 기간에만 받는다 */
export function mergeStudentPlan(prev: StudyPlan | undefined, next: StudyPlan, today: string, isNoClass: (d: string) => boolean): StudyPlan {
  const w = planWindow(next.week, today, isNoClass, prev);
  const sent = next.items || [];
  if (w.editable) return { ...next, items: sent.map(({ added: _a, ...i }) => i), reopenUntil: prev?.reopenUntil };
  // 예전 데이터: 줄 id가 없으면 위치로 맞춘다(보낸 줄의 같은 자리 id를 빌림) — 처음 할 일이 사라지거나 둘로 늘지 않게
  const first = (prev?.items || []).filter(i => !i.added).map((i, n) => (i.id ? i : { ...i, id: sent[n]?.id || `pi${n + 1}` }));
  const firstIds = new Set(first.map(i => i.id));
  const kept = first.map(i => { const n = sent.find(x => x.id === i.id); return n ? { ...i, done: n.done === true } : i; });
  const added = sent.filter(i => !firstIds.has(i.id)).map(i => ({ ...i, added: true }));
  return {
    ...next,
    items: [...kept, ...added].slice(0, Math.max(MAX_ITEMS, kept.length)),
    goals: prev?.goals ?? '',
    reading: prev?.reading ?? '',
    reflection: w.reflect ? next.reflection : (prev?.reflection ?? ''),
    reopenUntil: prev?.reopenUntil,
  };
}

/** 담임이 볼 상태: 미제출 · 진행 · 돌아보기 완료 · 피드백 완료 */
export type PlanState = '미제출' | '진행' | '돌아보기' | '피드백 완료';
export function planState(p: StudyPlan | undefined): PlanState {
  if (!p || (!(p.items || []).length && !p.goals.trim())) return '미제출';
  if (p.feedback?.trim()) return '피드백 완료';
  return p.reflection.trim() ? '돌아보기' : '진행';
}

/** 주간 계획 미작성 (B-63, 교사 홈 할 일): 재학생 중 현재 주 계획이 「미제출」인 학생 id.
 *  그 주 작성 기간이 끝난 날(잠금 날, 보통 월요일)부터 센다. 다음 주 작성 기간(금요일~)이 열리면 다음 주 잠금 날까지 세지 않는다 */
export function planMissing(plans: StudyPlan[] | undefined, students: { id: string; status: string }[], today: string, isNoClass: (d: string) => boolean): string[] {
  const week = mondayOf(today);
  if (today >= planWindow(addDays(week, 7), today, isNoClass).opensAt) return [];
  if (today < planWindow(week, today, isNoClass).locksAt) return [];
  const list = plans || [];
  return students.filter(s => s.status === '재학' && planState(list.find(p => p.studentId === s.id && p.week === week)) === '미제출').map(s => s.id);
}
