// 학칙(HILS 교육 방향성)의 규칙을 코드로 옮긴 곳. 조문이 바뀌면 이 파일을 함께 고친다.
import type { CalendarEvent, StudentRecord, Student } from './types';
import { quarterRange } from './weeks.ts';

/** 운영 모드(Supabase): 두 값이 다 있을 때. lib/supabase.ts의 CLOUD도 이 함수를 쓴다.
 *  env는 글자 그대로 적는다 — 브라우저 번들은 process.env.NEXT_PUBLIC_X로 적힌 것만 값이 들어간다 */
export const isCloud = () => !!(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

const KST = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' });

/** 오늘 (한국 시간, YYYY-MM-DD). 운영 모드는 항상 실제 날짜.
 *  시안 모드만 NEXT_PUBLIC_DEMO_TODAY(Vercel 시안 배포용)를 쓰고, 없으면 실제 날짜 (하윤 결정 2026-12-05) */
export function today(now = new Date()): string {
  const demo = process.env.NEXT_PUBLIC_DEMO_TODAY;
  if (!isCloud() && demo && /^\d{4}-\d{2}-\d{2}$/.test(demo)) return demo;
  return KST.format(now);
}

/** 학년도 = 달력 해 (하윤 결정 2026-12-05: 방학 · 개학일로 바꾸지 않는다) */
export const schoolYear = (now?: Date) => Number(today(now).slice(0, 4));

/** 다음 쿼터 (준비 화면에서 다음 쿼터 · 다음 해를 고를 때) */
export const nextQuarter = (year: number, q: number) => (q < 4 ? { year, q: q + 1 } : { year: year + 1, q: 1 });

/** 준비 화면의 "대상 쿼터" 고르기: 이번 쿼터 · 다음 쿼터 (학년도 = 달력 해, 하윤 결정 2026-12-05) */
export function targetQuarters(now?: Date) {
  const cur = { year: schoolYear(now), q: quarterOf(today(now)) };
  return [cur, nextQuarter(cur.year, cur.q)];
}

// ── 결정 대기 (하윤 결정 전까지 기존 동작. 값이 정해지면 여기만 바꾼다, docs/decisions) ──
/** 학기 비용을 청구하는 달 (학기 청구 달 · 쿼터 고지 주기 결정 대기) */
export const SEMESTER_CHARGE_MONTHS = [3, 9];

/** 별표 5 수업 시간. 별표 5를 개정하면 여기만 고친다 (시간표 학칙 검사가 이 값을 쓴다) */
export const CLASS_HOURS = {
  amStart: '09:00', amEnd: '12:00',
  pmStart: '13:30', pmEndSecondary: '18:00', pmEndElementary: '15:00', // 0.9.6: 중고등 17:00 → 18:00
};

/** 출생 연도로 국내 학년 표기 (학부모 안내용 참고, 제20조 제5항) */
export function gradeLabel(birthYear: number, year = schoolYear()): string {
  const g = year - birthYear - 6;
  if (g < 1) return '취학 전';
  if (g <= 6) return `초${g}`;
  if (g <= 9) return `중${g - 6}`;
  if (g <= 12) return `고${g - 9}`;
  return `만 ${year - birthYear - 1}세`; // 고3을 지난 나이(고등 졸업 연령)는 만 나이 하나만 쓴다 (연 나이를 덧붙이지 않음)
}

/** 학교급: gradeLabel과 같은 학년 기준 — 학년 1 ~ 6(과 취학 전) = 초등, 7(중1) 이상 = 중고등.
 *  새로 만드는 학생(학생 추가 · 입학 문의 · 운영 스크립트)이 이 함수 하나를 쓴다. 저장된 학생의 값은 바꾸지 않는다 (2026-12-08 경계 버그) */
export function schoolLevelOf(birthYear: number, year = schoolYear()): '초등' | '중고등' {
  return year - birthYear - 6 <= 6 ? '초등' : '중고등';
}

export function age(birthYear: number, year = schoolYear()): number {
  return year - birthYear; // 연 나이 기준
}

/** 학사일정의 "N쿼터 개학" 날짜 (해마다). 쿼터는 개학부터 다음 쿼터 개학 전날까지 — 쿼터 방학도 그 쿼터에 든다 (제25조).
 *  HubProvider가 학사일정이 바뀔 때마다 setQuarterStarts로 넣어 준다. 일정이 없으면 월 기준(1~3월 1쿼터 …)으로 센다 */
const QUARTER_STARTS: Record<string, string[]> = {};
export function setQuarterStarts(cal: { start: string; title: string }[]) {
  for (const k of Object.keys(QUARTER_STARTS)) delete QUARTER_STARTS[k];
  for (const e of cal) {
    const m = e.title.match(/([1-4])쿼터 개학/);
    if (!m) continue;
    const y = e.start.slice(0, 4);
    (QUARTER_STARTS[y] ||= [])[Number(m[1]) - 1] = e.start;
  }
}

/** 그해 쿼터 청구 달 = 학사일정의 "N쿼터 개학" 달 (겹치면 한 번, 2027: 1 · 4 · 9월). 일정이 없는 해는 1 · 4 · 7 · 10월 */
export function quarterStartMonths(year: number): number[] {
  const starts = QUARTER_STARTS[String(year)]?.filter(Boolean) || [];
  if (!starts.length) return [1, 4, 7, 10];
  return [...new Set(starts.map(d => Number(d.slice(5, 7))))].sort((a, b) => a - b);
}

/** 쿼터의 마지막 날: 다음 쿼터 개학 전날 (일정이 없으면 그 쿼터 마지막 달 말일) */
export function quarterEnd(year: number, q: number): string {
  const next = q < 4 ? QUARTER_STARTS[String(year)]?.[q] : undefined;
  if (next) {
    const d = new Date(`${next}T00:00:00`); d.setDate(d.getDate() - 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  const m = q * 3;
  return `${year}-${String(m).padStart(2, '0')}-${String(new Date(year, m, 0).getDate()).padStart(2, '0')}`;
}

const prevDay = (s: string) => { const d = new Date(`${s}T00:00:00`); d.setDate(d.getDate() - 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const monthEnd = (year: number, m: number) => `${year}-${String(m).padStart(2, '0')}-${String(new Date(year, m, 0).getDate()).padStart(2, '0')}`;

/** 쿼터 기한 (하윤 결정 2026-12-05: 학사일정의 쿼터 기간 그대로). 정기 업무와 홈 "주기별 할 일"이 같이 쓴다.
 *  그해 학사일정에 "q쿼터 방학"이 있으면 그 시작 전날, 방학이 없으면 다음 쿼터 개학 전날, 그해 일정이 없으면 3 · 6 · 9 · 12월 말 */
export function quarterDeadline(year: number, q: number, cal: CalendarEvent[]): string {
  const r = quarterRange(cal, q, year);
  if (r) return r.end;
  const next = q < 4 ? cal.find(e => e.start.startsWith(String(year)) && new RegExp(`${q + 1}쿼터 개학`).test(e.title)) : undefined;
  if (next) return prevDay(next.start);
  return monthEnd(year, q * 3);
}

/** 그 날짜가 든 쿼터 (학사일정 cal 기준, quarterOf와 같은 규칙: 그해 개학 가운데 그날 이전 마지막, 없으면 월 기준) */
export function quarterIn(cal: CalendarEvent[], date: string): { year: number; q: number } {
  const year = Number(date.slice(0, 4));
  let q = 0;
  for (const e of cal) {
    const m = e.title.match(/([1-4])쿼터 개학/);
    if (m && e.start.startsWith(String(year)) && e.start <= date) q = Math.max(q, Number(m[1]));
  }
  return { year, q: q || Math.ceil(Number(date.slice(5, 7)) / 3) };
}

/** 쿼터 (제24조 · 제25조): 학사일정의 쿼터 개학 날짜로 나눈다. 일정이 없으면 1~3월 1쿼터, 4~6월 2쿼터 … */
export function quarterOf(date: string): number {
  const st = QUARTER_STARTS[date.slice(0, 4)];
  if (st) {
    let q = 0;
    for (let i = 0; i < 4; i++) if (st[i] && st[i] <= date) q = i + 1;
    if (q) return q;
  }
  return Math.ceil(Number(date.slice(5, 7)) / 3);
}

export const QUARTER_LABEL: Record<number, string> = {
  1: '1쿼터 · 집중학습',
  2: '2쿼터 · 집중학습',
  3: '3쿼터 · 프로젝트',
  4: '4쿼터 · 프로젝트',
};
/** 쿼터 성격 (별표 4): 1·2쿼터 집중학습, 3·4쿼터 프로젝트 */
export const quarterKind = (q: number): '집중학습' | '프로젝트' => (QUARTER_LABEL[q]?.includes('프로젝트') ? '프로젝트' : '집중학습');

// ───────── 과목 구분과 코어 최소 시간 (학칙 제17조, 제21조, 별표 3) ─────────

/** 코어 과목 (학칙 제17조 제1항). 조문을 고치면 함께 수정. 화면에서 켜고 끄지 않는다 */
export const CORE_SUBJECTS = ['영성', '사고력·독서', '영어', '수학'] as const;
export type CoreSubject = (typeof CORE_SUBJECTS)[number];
export type SubjectKind = '코어' | '기초교과' | '특강';

/** 별표 3 최소 블록: 코어 과목별 주당 최소 블록 (집중학습 / 프로젝트 쿼터). 학교장 확정 전 숫자라 화면에 "(안)"을 붙인다 */
export const CORE_MIN: Record<CoreSubject, { 집중학습: number; 프로젝트: number; note?: string }> = {
  영어: { 집중학습: 4, 프로젝트: 2 },
  수학: { 집중학습: 3, 프로젝트: 2 },
  '사고력·독서': { 집중학습: 2, 프로젝트: 1 },
  영성: { 집중학습: 1, 프로젝트: 1, note: '매일 고정 일과 + 예배자 학교' },
};
export const CORE_MIN_DRAFT = true; // 학교장이 확정하면 false로 ("(안)" 표시가 사라짐)

/** 과목 이름 맞추기: "사고력·독서(역사 포함)" → "사고력·독서", 공백 정리 */
export const subjectKey = (name: string) => name.replace(/\s*\(.*?\)\s*/g, '').replace(/\s+/g, ' ').trim();
/** 과목 구분 (별표 3): 코어 4과목, AI·코딩 등 특강, 그 밖(국어·과학·사회 등)은 기초교과 */
export function subjectKind(name: string): SubjectKind {
  const k = subjectKey(name);
  if ((CORE_SUBJECTS as readonly string[]).includes(k)) return '코어';
  if (/AI|코딩|특강/i.test(name)) return '특강';
  return '기초교과';
}
export const coreOf = (name: string): CoreSubject | null => (subjectKind(name) === '코어' ? (subjectKey(name) as CoreSubject) : null);

/** 별표 5로 계산한 주당 가용 블록 (75분 블록 + 15분 휴식, 오전·오후). 초등은 오후가 15:00까지 */
export function weeklyBlocks(level: '초등' | '중고등', days = 5) {
  const toM = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  const fit = (a: string, b: string) => Math.max(0, Math.floor((toM(b) - toM(a) + 15) / 90));
  const perDay = fit(CLASS_HOURS.amStart, CLASS_HOURS.amEnd) + fit(CLASS_HOURS.pmStart, level === '초등' ? CLASS_HOURS.pmEndElementary : CLASS_HOURS.pmEndSecondary);
  return perDay * days;
}

const inYear = (r: StudentRecord, year = schoolYear()) => r.date.startsWith(String(year));

export function demeritsInQuarter(records: StudentRecord[], studentId: string, q: number, year = schoolYear()) {
  return records
    .filter(r => r.studentId === studentId && r.type === 'demerit' && inYear(r, year) && quarterOf(r.date) === q)
    .reduce((s, r) => s + Number(r.data.points || 0), 0);
}

export function meritsInQuarter(records: StudentRecord[], studentId: string, q: number, year = schoolYear()) {
  return records
    .filter(r => r.studentId === studentId && r.type === 'merit' && inYear(r, year) && quarterOf(r.date) === q)
    .reduce((s, r) => s + Number(r.data.points || 0), 0);
}

/** 제33조 제2항: 같은 학년도 안의 지도 사유 누적 건수 */
export function guidanceCount(records: StudentRecord[], studentId: string, year = schoolYear()) {
  return records.filter(r => r.studentId === studentId && r.type === 'incident' && inYear(r, year)).length;
}

export interface Stage {
  step: number;
  label: string;
  who: string;
}

/** 제33조 제2항의 단계표 (3단계, 오더 Z 2026-12-08: 학교장이 목사님이라 목사 · 학교장 단계를 합침). 3건 이상은 3단계 */
export function stageFor(count: number): Stage | null {
  if (count <= 0) return null;
  if (count === 1) return { step: 1, label: '1단계 · 교사 면담', who: '교사' };
  if (count === 2) return { step: 2, label: '2단계 · 학교장 면담', who: '학교장' };
  return { step: 3, label: '3단계 · 학부모·학교장 면담', who: '학부모, 학교장' };
}

/** 저장된 단계 글자: 예전 4단계 기록은 고치지 않고 "4단계 (예전)"으로 보여 준다 */
export const stepLabel = (step: number | string | undefined) => (Number(step) >= 4 ? `${Number(step)}단계 (예전)` : `${Number(step) || 1}단계`);

/** 별지 8 제목 규칙 */
export function interviewTitle(kind: '정기' | '신청' | '지도', name: string, date: string, opts: { step?: number; reason?: string; topics?: string[] } = {}) {
  if (kind === '정기') return `[정기] ${name} · ${date}`;
  if (kind === '신청') return opts.topics?.length ? `[신청] ${name} · ${opts.topics.join(', ')} · ${date}` : `[신청] ${name} · ${date}`; // 별지 8: [신청] 학생 · 주제 · 날짜. 예전 [학습] 제목은 저장된 기록에 그대로 남는다
  return `[지도-${opts.step || 1}단계] ${name} · ${opts.reason || '사유'} · ${date}`;
}

/** 별표 8 상점·벌점 기준 */
export const MERIT_ITEMS = [
  { area: '생활', label: '3P 바인더를 한 주 동안 빠짐없이 작성', points: 1 },
  { area: '영성', label: '말씀 암송 단계 통과', points: 2 },
  { area: '사고력·독서', label: '독서 보고서 제출', points: 1 },
  { area: '사고력·독서', label: '하브루타·발표에서 뛰어난 참여', points: 2 },
  { area: '공동체·섬김', label: '맡지 않은 일을 자발적으로 섬김', points: 2 },
  { area: '공동체·섬김', label: '갈등 중재, 어린 학생 돌봄', points: 2 },
  { area: '학습', label: '쿼터 학습 목표 달성', points: 2 },
  { area: '학습', label: '레벨 상향', points: 3 },
  { area: '생활', label: '한 쿼터 동안 지각과 벌점 없음', points: 3 },
];

/** 별표 8 벌점 기준. action: 즉시 조치 (운영 원칙 ⑥) */
export const DEMERIT_ITEMS: { area: string; label: string; points: number; action?: string }[] = [
  { area: '생활', label: '지각', points: 1, action: '당일 저녁 설거지' },
  { area: '생활', label: '청소·당번 불이행', points: 1 },
  { area: '학습', label: '과제·준비물 미이행 (같은 주 2회 이상)', points: 1 },
  { area: '학습', label: '교사 지시 불응, 수업 방해', points: 2 },
  { area: '언어', label: '제31조 제1항 위반', points: 2 },
  { area: '전자기기', label: '제출하지 않은 기기 보유, 돌려받은 기기 미제출', points: 3, action: '기기 보관, 보호자 알림' },
  { area: '공동체', label: '제32조 제2항의 행동', points: 5, action: '제33조 지도 면담' },
];

/** 학생의 여정 단계 (제3장, 제6장) */
export const JOURNEY = ['문의', '체험입학', '재학', '졸업 심사', '졸업'] as const;
export function journeyIndex(s: Student) {
  if (s.status === '문의') return 0;
  if (s.status === '체험입학') return 1;
  if (s.status === '재학') return 2;
  if (s.status === '졸업') return 4;
  return 2;
}

export const won = (n: number) => n.toLocaleString('ko-KR') + '원';

/** 별표 8 제4호 누적 시 결과. 상점 칭찬 기준 점수는 교사회에서 정한다 (정하기 전에는 null) */
export const MERIT_PRAISE_POINTS: number | null = null;
export function accumulation(merit: number, demerit: number) {
  const nextGuidance = 5 - (demerit % 5);
  return {
    demerit: demerit ? `지도 사유 ${Math.floor(demerit / 5)}건 · 다음까지 ${nextGuidance}점` : '',
    merit: merit ? `메릿마켓 ${merit}점 사용 가능${MERIT_PRAISE_POINTS && merit >= MERIT_PRAISE_POINTS ? ' · 칭찬 기준 도달' : ''}` : '',
  };
}

/** 오늘 저녁 설거지: 지각 벌점의 즉시 조치 (별표 8) */
export const lateDishes = (records: StudentRecord[], date: string) =>
  records.filter(r => r.type === 'demerit' && r.date === date && r.title === '지각').map(r => r.studentId);
