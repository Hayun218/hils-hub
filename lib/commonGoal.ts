// 쿼터 공통 목표 (B-63): 학교가 쿼터마다 정하는 필수 지표. 학생 본인 지표(최대 5개, lib/quarterKpi)와 따로 세고 개수에 들지 않는다.
// 교사는 한 번만 정한다: 쿼터마다 한 벌(CommonGoalSet)을 두고, 벌이 없는 쿼터는 그 앞 가장 최근 벌이 이어진다(뒤 쿼터 값은 앞으로 번지지 않음).
// 실적은 입력 없이 독서록 「읽기 완료」로 자동(교사 등록 독서록은 등록한 날). 언어는 저장된 값이 있으면 그것, 없으면 제목 글자로 판정.
// 화면(교사 쿼터 성장 목표 · 학생 쿼터 성장 목표)과 시험이 같은 함수를 쓴다.
import type { CalendarEvent, ClassGroupName, CommonGoal, CommonGoalSet, Submission } from './types';
import { quarterRange } from './weeks.ts';
import { quarterEnd } from './rules.ts';

export type BookLang = '국문' | '영문';
export const BOOK_LANGS: BookLang[] = ['국문', '영문'];

/** 기본 공통 목표 (개발자 12/10): 독서 국문 3 · 영문 2, 전체 반 (어니스트반도 같은 수, 레벨로 교재만 다름) */
export const DEFAULT_COMMON_GOALS: CommonGoal[] = [
  { id: 'cg-read-ko', name: '독서 국문', lang: '국문', target: 3 },
  { id: 'cg-read-en', name: '독서 영문', lang: '영문', target: 2 },
];

/** 그 쿼터에 쓰는 공통 목표: period 이하 가장 최근 벌, 없으면 기본값 */
export function commonGoalsFor(sets: CommonGoalSet[] | undefined, period: string): CommonGoal[] {
  const prev = (sets || []).filter(s => s.period <= period).sort((a, b) => b.period.localeCompare(a.period))[0];
  return (prev ? prev.items : DEFAULT_COMMON_GOALS).map(g => ({ ...g }));
}

/** 그 쿼터 · 그 반 학생의 공통 목표: 대상 반을 고르지 않았거나 그 반이 들어 있는 것 */
export function goalsForStudent(sets: CommonGoalSet[] | undefined, period: string, classGroup?: string): CommonGoal[] {
  return commonGoalsFor(sets, period).filter(g => !g.classes?.length || (!!classGroup && g.classes.includes(classGroup as ClassGroupName)));
}

/** 독서록 언어: 저장된 값이 있으면 그것, 없으면 제목에서 라틴 글자가 한글보다 많으면 영문 */
export function bookLang(sub: Pick<Submission, 'title'> & { lang?: BookLang }): BookLang {
  if (sub.lang === '국문' || sub.lang === '영문') return sub.lang;
  const t = sub.title || '';
  const latin = (t.match(/[A-Za-z]/g) || []).length;
  const hangul = (t.match(/[가-힣ㄱ-ㆎ]/g) || []).length;
  return latin > hangul ? '영문' : '국문';
}

/** 그 쿼터 수업 끝 날(방학 전날): 학사일정 「N쿼터 개학 · 방학」, 없으면 월 기준 (kpiWindow와 같은 대체) */
const classEnd = (cal: CalendarEvent[], year: number, q: number) => quarterRange(cal, q, year)?.end || quarterEnd(year, q);
const nextDay = (s: string) => { const d = new Date(`${s}T00:00:00`); d.setDate(d.getDate() + 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** 공통 목표 집계 기간 (개발자 결정 12/10: 방학 중 완료는 다음 쿼터): 앞 쿼터 수업 끝 다음 날 ~ 그 쿼터 수업 끝(방학 전날).
 *  곧 개학 전 방학 + 그 쿼터 수업 기간. 1쿼터는 지난해 4쿼터 수업 끝 다음 날부터. 교사 목록 · 검토 · 학생(서버 studentView)이 같이 쓴다 */
export function countRangeOf(period: string, cal: CalendarEvent[]): { start: string; end: string } {
  const year = Number(period.slice(0, 4)), q = Number(period.slice(-1));
  const prevEnd = q === 1 ? classEnd(cal, year - 1, 4) : classEnd(cal, year, q - 1);
  return { start: nextDay(prevEnd), end: classEnd(cal, year, q) };
}

/** 독서록이 끝난 날: 읽기 완료한 날. 교사가 올린 파일 · 링크 독서록(종이 독서록, 웹 본문 · 챕터 없음)은 완료 표시가 없으면 등록한 날.
 *  웹 서식 독서록(교사가 쓴 것 포함)은 읽기 완료 표시만. 끝나지 않았으면 없음 */
export function readDoneDate(sub: Pick<Submission, 'doneAt' | 'by' | 'date' | 'fileId' | 'url' | 'content' | 'chapters'>): string | undefined {
  if (sub.doneAt) return sub.doneAt;
  const paper = sub.by === 'teacher' && !!(sub.fileId || sub.url) && !sub.content && !sub.chapters?.length;
  return paper ? sub.date : undefined;
}

export interface GoalProgress { goal: CommonGoal; done: number; books: string[] }
type Sub = Pick<Submission, 'studentId' | 'kind' | 'title' | 'date' | 'doneAt' | 'by' | 'fileId' | 'url' | 'content' | 'chapters'> & { lang?: BookLang };

/** 공통 목표 실적: 그 학생의 독서록 중 끝난 날이 쿼터 기간 안인 것. 언어가 있는 목표는 같은 언어만 센다.
 *  언어가 없는 목표는 아직 자동 집계 규칙이 없어 0 */
export function commonProgress(subs: Sub[], studentId: string, range: { start: string; end: string }, goals: CommonGoal[]): GoalProgress[] {
  const done = subs.filter(x => x.studentId === studentId && x.kind === '독서록').filter(x => {
    const d = readDoneDate(x);
    return !!d && d >= range.start && d <= range.end;
  });
  return goals.map(goal => {
    const books = goal.lang ? done.filter(x => bookLang(x) === goal.lang).map(x => x.title) : [];
    return { goal, done: books.length, books };
  });
}

/** 다 채웠는가: 모든 목표가 목표 수 이상 (목표가 없으면 false) */
export const allMet = (p: GoalProgress[]) => p.length > 0 && p.every(x => x.done >= x.goal.target);

/** 한 줄 요약: 「독서 국문 3 · 영문 2」 — 앞 줄과 첫 낱말이 같으면 그 낱말을 빼고 적는다 */
export function goalSummary(goals: CommonGoal[]): string {
  return goals.map((g, i) => {
    const [first, ...rest] = g.name.trim().split(/\s+/);
    const prevFirst = i > 0 ? goals[i - 1].name.trim().split(/\s+/)[0] : '';
    const name = rest.length && first === prevFirst ? rest.join(' ') : g.name.trim();
    return `${name} ${g.target}`;
  }).join(' · ');
}

/** 목록 칸 짧은 글자: 「국 2/3 · 영 1/2」 (언어 없는 목표는 이름) */
export function progressShort(p: GoalProgress[]): string {
  return p.map(x => `${x.goal.lang ? x.goal.lang.slice(0, 1) : x.goal.name} ${x.done}/${x.goal.target}`).join(' · ');
}

/** 교사 저장 전 검사 (교직원 화면 문구): 이름 · 목표 수(1 이상 정수) */
export function goalProblem(items: CommonGoal[]): string | null {
  if (items.some(g => !g.name.trim())) return '항목 이름을 적어 주세요.';
  if (items.some(g => !Number.isInteger(g.target) || g.target < 1)) return '목표 수는 1 이상의 숫자로 적어 주세요.';
  return null;
}

/** 그 쿼터 벌을 넣거나 바꾼 목록 (다른 쿼터 벌은 그대로) */
export function upsertGoalSet(sets: CommonGoalSet[] | undefined, set: CommonGoalSet): CommonGoalSet[] {
  const list = sets || [];
  return list.some(s => s.period === set.period) ? list.map(s => (s.period === set.period ? set : s)) : [...list, set];
}
