// 커리큘럼(교과 로드맵) 공통: 단계별 정보·주당 블록·미정 개수·검사·현행 채우기 (학칙 제17조, 제21조, 별표 3·4·5)
import type { ClassGroupName, RoadmapDef, StageInfo } from './types';
import { CORE_MIN, CORE_SUBJECTS, coreOf, quarterKind, subjectKey, subjectKind, weeklyBlocks } from './rules.ts';
import { bandOf, type Band } from './roadmaps.ts';
import { stageInfoFor } from './roadmapSheet.ts';

export const CLASSES: ClassGroupName[] = ['어니스트반', '드림반', '콜링반'];
export const CLASS_BAND: Record<ClassGroupName, Band> = { 어니스트반: '초등', 드림반: '중등', 콜링반: '고등' };
export const BAND_CLASS: Record<Band, ClassGroupName> = { 초등: '어니스트반', 중등: '드림반', 고등: '콜링반' };
export const QUARTERS = [1, 2, 3, 4];
const SCHOOL = ['초1', '초2', '초3', '초4', '초5', '초6', '중1', '중2', '중3', '고1', '고2', '고3'];

/** 별표 3의 과목 (로드맵을 만들 수 있는 과목). 코어 과목이 먼저 */
export const STANDARD_SUBJECTS = ['영성', '사고력·독서 (역사 포함)', '영어', '수학', '국어', '과학', '사회', '특강 (AI·코딩)'];

/** 학년 열의 단계 정보: 수업 갈래(tracks)가 있으면 그것에서(예전 stages 값은 쓰지 않는다), 없으면 stages (lib/roadmapSheet.ts) */
export const stageOf = (rm: RoadmapDef, col: string): Required<StageInfo> => stageInfoFor(rm, col);
export const classesOf = (rm: RoadmapDef): ClassGroupName[] => {
  const bands = new Set(rm.cols.map(bandOf));
  return CLASSES.filter(c => bands.has(CLASS_BAND[c]));
};
export const blockOf = (rm: RoadmapDef | undefined, c: ClassGroupName, q: number): number | null => {
  const v = rm?.blocks?.[c]?.[q - 1];
  return typeof v === 'number' && !Number.isNaN(v) ? v : null;
};

/** 과목 정렬: 코어(제17조 순서) → 기초교과 → 특강 */
export const sortSubjects = (list: RoadmapDef[]) => [...list].sort((a, b) => {
  const rank = (r: RoadmapDef) => { const k = subjectKind(r.subject); const ci = (CORE_SUBJECTS as readonly string[]).indexOf(subjectKey(r.subject)); return k === '코어' ? ci : k === '기초교과' ? 10 : 20; };
  return rank(a) - rank(b);
});

/** 새 과목 로드맵 (보고서에는 넣지 않음) */
export const newSubjectRoadmap = (id: string, subject: string): RoadmapDef => ({
  id, subject, title: `${subjectKey(subject)} ROAD MAP`, level: '전체', cols: [...SCHOOL],
  rowLabels: [{ label: '내용', r: [0, 0] }], rows: 1, items: [], inReport: false,
});

/** 미정 칸: 단계별 교재·방식·평가 + 반별 쿼터 블록 */
export function undecided(rm: RoadmapDef) {
  let fields = 0, blocks = 0;
  for (const col of rm.cols) { const s = stageOf(rm, col); fields += [s.books, s.method, s.evaluation].filter(x => !x.trim()).length; }
  for (const c of classesOf(rm)) for (const q of QUARTERS) if (blockOf(rm, c, q) === null) blocks++;
  // 주당 블록은 로드맵에서 정하지 않으므로 미정 칸(total)은 단계 칸만 센다
  return { fields, blocks, total: fields };
}

export interface Check { level: 'red' | 'gold'; text: string; subject?: string }
const minOf = (core: (typeof CORE_SUBJECTS)[number], q: number) => CORE_MIN[core][quarterKind(q)];

/** 검사: ① 코어 최소 블록 ② 반별 총 블록 ≤ 가용 블록(별표 5) ③ 영어가 코어 중 가장 많은 시간(별표 3) */
export function curriculumChecks(list: RoadmapDef[], days = 5): Check[] {
  const out: Check[] = [];
  const byCore = new Map(list.map(r => [coreOf(r.subject), r] as const).filter(([k]) => k));
  for (const core of CORE_SUBJECTS) if (!byCore.has(core)) out.push({ level: 'gold', text: `${core} 로드맵이 없습니다 (코어 과목, 제17조)`, subject: core });
  for (const c of CLASSES) {
    const cap = weeklyBlocks(c === '어니스트반' ? '초등' : '중고등', days);
    for (const q of QUARTERS) {
      // ① 코어 최소
      for (const core of CORE_SUBJECTS) {
        const v = blockOf(byCore.get(core), c, q);
        if (v !== null && v < minOf(core, q)) out.push({ level: 'red', text: `${c} ${q}쿼터 ${core} 주당 ${v}블록 — 최소 ${minOf(core, q)}블록 미만 (별표 3, ${quarterKind(q)})`, subject: core });
      }
      // ② 총 블록
      const total = list.reduce((s, r) => s + (blockOf(r, c, q) ?? 0), 0);
      if (total > cap) out.push({ level: 'red', text: `${c} ${q}쿼터 총 ${total}블록 — 주당 가용 ${cap}블록을 넘음 (별표 5)` });
      // ③ 영어가 코어 중 가장 많은 시간
      const en = blockOf(byCore.get('영어'), c, q);
      if (en !== null) {
        const over = CORE_SUBJECTS.filter(k => k !== '영어').filter(k => (blockOf(byCore.get(k), c, q) ?? -1) > en);
        if (over.length) out.push({ level: 'gold', text: `${c} ${q}쿼터 영어(${en})보다 ${over.join('·')} 시간이 많음 — 영어가 코어 중 가장 많아야 함 (별표 3)`, subject: '영어' });
      }
    }
  }
  return out;
}

/** 반·쿼터별 총 블록과 가용 블록 (검사 표용) */
export const totals = (list: RoadmapDef[], days = 5) => CLASSES.map(c => ({
  c, cap: weeklyBlocks(c === '어니스트반' ? '초등' : '중고등', days),
  q: QUARTERS.map(q => ({ total: list.reduce((s, r) => s + (blockOf(r, c, q) ?? 0), 0), undecided: list.filter(r => classesOf(r).includes(c) && blockOf(r, c, q) === null).length })),
}));

// ───────── "현행": 2025년 3월 학습 진도 보고서(reference/private, 원본)에 적힌 교재·수업 방식만 (학생 이름·개인 기록은 옮기지 않음) ─────────
// 보고서에 없는 것은 비워 두어 "미정"으로 보인다. 쿼터별 블록 수는 보고서에 없어서 모두 미정.
const fill = (cols: string[], v: Partial<StageInfo>) => Object.fromEntries(cols.map(c => [c, { books: '', method: '', evaluation: '', ...v }]));
const ELEM = ['초1', '초2', '초3', '초4', '초5', '초6'];
const KEY_READING = ['Preschool Starter (1)–(6)', 'Preschool (1)–(6)', 'Preschool Plus (1)–(4)', 'PreK (1)–(4)', 'K (1)–(4)', 'Easy (1)–(3)'];
export const CURRENT_STAGES: Record<string, Record<string, StageInfo>> = {
  kor: {
    예비초: { books: '기탄국어 (A~D 과정)', method: '기탄국어 책으로 쓰기 중심 수업', evaluation: '' },
    ...Object.fromEntries(ELEM.map((c, i) => [c, { books: `빠작 ${i + 1}단계 (문학·비문학·어휘)`, method: '', evaluation: '' }])),
    초6: { books: '빠작 6단계 (문학·비문학·어휘)', method: '문법기초: 짧은 동영상 강의와 마인드맵', evaluation: '' },
    중1: { books: '', method: '문학: 필독 (동영상 학습)', evaluation: '' },
    ...fill(['고1', '고2', '고3'], { method: '검정고시 준비 기간: EBS 강의', evaluation: '쪽지시험' }),
  },
  eng: {
    ...Object.fromEntries(ELEM.map((c, i) => [c, { books: `미국교과서 읽는 리딩 (Key Reading) ${KEY_READING[i]}`, method: 'Key Reading 그룹으로 함께 읽기 · S.O.T 스스로 분량을 정해 학습 · 단어 암기', evaluation: '' }])),
    ...fill(['중1', '중2', '중3'], { evaluation: '영단어 시험' }),
    ...fill(['고1', '고2', '고3'], { books: '올림포스 영어독해 (VIC 수업)', evaluation: '영단어 시험 · 올림포스 영어독해 단원평가' }),
  },
  math: fill(['초1', '초2', '초3', '초4', '초5', '초6', '중1', '중2', '중3', '고1', '수1', '수2', '선택과목'], {
    method: '개념 학습 (동영상 강의·워크북) → 오답 학습', evaluation: '단원평가 1·2회 → 인증평가(모의고사) 통과 후 다음 과정',
  }),
};
/** 저장된 현행 로드맵에 단계 정보가 없으면 보고서 기준 값을 넣는다 (사용자가 적은 칸은 그대로) */
export const withCurrentStages = (list: RoadmapDef[]) => list.map(r => (CURRENT_STAGES[r.id] && !r.stages ? { ...r, stages: CURRENT_STAGES[r.id] } : r));

// ───────── 비교 (현행 ↔ 제안) ─────────
export const sameSubject = (a: RoadmapDef, b: RoadmapDef) => subjectKey(a.subject) === subjectKey(b.subject);
export function pairSubjects(cur: RoadmapDef[], prop: RoadmapDef[]) {
  const names = [...new Set([...cur, ...prop].map(r => subjectKey(r.subject)))];
  const pick = (l: RoadmapDef[], n: string) => l.find(r => subjectKey(r.subject) === n);
  return sortSubjects(names.map(n => (pick(cur, n) || pick(prop, n))!)).map(r => ({ name: subjectKey(r.subject), cur: pick(cur, subjectKey(r.subject)), prop: pick(prop, subjectKey(r.subject)) }));
}
