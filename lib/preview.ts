// 로컬 모드 전용 미리보기 (운영 모드에서는 경로가 없다 = 404). 운영 DB · service role을 쓰지 않고 가상 시연 데이터(lib/seed.ts)만 쓴다.
import { isCloud } from './rules.ts';
import type { HubState } from './types';

export const PREVIEW_PREFIX = '/preview/';
/** 이 서버 · 빌드에서 미리보기를 열 수 있는가 (Supabase 키가 있으면 = 운영 모드 → 닫힘) */
export const previewAllowed = () => !isCloud();

/** 검수 저장소 (manager 12:12 · 12:16): 로컬 모드이고 저장소의 학생이 **모두** 가상(seed와 id · 이름이 같음)일 때만
 *  학생 미리보기가 저장소에 쓴다. 실제 명단이 하나라도 있으면 쓰지 않는다(창 안 가짜 저장). 운영 모드는 경로부터 404 */
export function reviewStoreOpen(students: { id: string; name: string }[], seed: { id: string; name: string }[]): boolean {
  if (!previewAllowed() || !students.length) return false;
  const known = new Map(seed.map(s => [s.id, s.name]));
  return students.every(s => known.get(s.id) === s.name);
}

/** 검수 서버에서 실제 명단(roster.csv · staff.csv)을 읽지 않는다: 서버 환경 변수로만 (NEXT_PUBLIC 아님) */
export const rosterOff = () => process.env.HILS_NO_ROSTER === '1' && !isCloud(); // 운영 모드에 실수로 들어가도 명단 채우기는 그대로 (check Q 권장 4)

type Fill = Partial<Pick<HubState, 'studyPlans' | 'submissions' | 'records' | 'grades' | 'interviewRequests' | 'quarterKpis' | 'attendance' | 'careerPlans'>>;
/** "가상 기록 채우기": 가상 기록(fx) 중 저장소(h)에 아직 없는 것만 더한 값 (id · 날짜×학생 · 학생 기준, 있는 것은 그대로) */
export function previewFill(h: Fill, fx: Fill): Fill {
  const add = <T extends { id: string }>(cur: T[] | undefined, more: T[] | undefined) => {
    const have = new Set((cur || []).map(x => x.id));
    return [...(cur || []), ...(more || []).filter(x => !have.has(x.id))];
  };
  const attendance = { ...(h.attendance || {}) };
  for (const [d, day] of Object.entries(fx.attendance || {})) attendance[d] = { ...day, ...(attendance[d] || {}) };
  return {
    studyPlans: add(h.studyPlans, fx.studyPlans), submissions: add(h.submissions, fx.submissions), records: add(h.records, fx.records),
    grades: add(h.grades, fx.grades), interviewRequests: add(h.interviewRequests, fx.interviewRequests), quarterKpis: add(h.quarterKpis, fx.quarterKpis),
    attendance, careerPlans: { ...(fx.careerPlans || {}), ...(h.careerPlans || {}) },
  };
}
