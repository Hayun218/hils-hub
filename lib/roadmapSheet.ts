// 교과 로드맵 "과목 한 장" (오더 R + 보강, 하윤 2026-12-07): 한 과목 = 수업 갈래 여러 개.
// 표의 줄 = 갈래(수업 이름 · 대상 반 · 교재 · 수업 방식 · 평가 방법 · 통과 기준). 갈래를 "레벨별로 나누기" 하면 그 아래 단계 줄이 붙고
// 교재는 단계 줄에서, 수업 방식 · 평가 · 통과 기준은 갈래 줄 값이 공통(단계 줄에 적으면 그것이 우선)이다.
//
// 저장: RoadmapDef.tracks(선택). 아직 없으면 예전 stages를 학교급마다 갈래 하나(이름 = 과목, 대상 = 그 반, 학년 단계 줄)로 보여 주고(derive),
// 처음 고치는 순간 그 모양 그대로 tracks로 옮긴다(materialize). 그 뒤로 다른 화면(주간 계획 교재 목록 · 과목 운영안 · 비교)은 tracks를 읽는다
// (stageInfoFor) — 예전 stages 값이 새 값처럼 나가지 않게. 보고서 격자(cols · rowLabels · items) · 학생 진도는 건드리지 않는다.
import type { ClassGroupName, RoadmapDef, StageInfo, StageRow, Track, TrackTarget } from './types';
import { bandOf, type Band } from './roadmaps.ts';

export type SheetKey = keyof Required<StageInfo>;
export const SHEET_KEYS: SheetKey[] = ['books', 'method', 'evaluation', 'pass'];
export const BAND_CLASS: Record<Band, ClassGroupName> = { 초등: '어니스트반', 중등: '드림반', 고등: '콜링반' };
export const TARGETS: TrackTarget[] = ['전체', '어니스트반', '드림반', '콜링반'];

const blank = (): Required<StageInfo> => ({ books: '', method: '', evaluation: '', pass: '' });
const full = (s?: Partial<StageInfo>): Required<StageInfo> => ({ books: s?.books ?? '', method: s?.method ?? '', evaluation: s?.evaluation ?? '', pass: s?.pass ?? '' });
/** 학년 이름(초1 · 중2 · 고3 · 예비초)인가: 학년 단계 줄은 그 학교급 탭에서만 보인다 */
export const isGradeName = (n: string) => /^(예비초|[초중고]\d)$/.test(n.trim());

/** 예전 stages → 학교급마다 갈래 하나 (이름 = 과목, 대상 = 그 반, 단계 줄 = 그 학교급 열). 값 손실 없음.
 *  수업 방식 · 평가 · 통과 기준이 모든 단계 줄에서 글자까지 같으면 갈래 줄(공통)로 한 번만 올리고 단계 칸은 비운다 (check R3-2: 같은 글이 줄마다 반복되지 않게).
 *  단계 칸이 비면 갈래 줄 값을 쓰므로(levelValue) stageInfoFor · booksFor 결과는 같다 */
export function deriveTracks(rm: RoadmapDef): Track[] {
  const bands = [...new Set(rm.cols.map(bandOf))] as Band[];
  return bands.map(b => {
    let levels: StageRow[] = rm.cols.filter(c => bandOf(c) === b).map(c => ({ name: c, ...full(rm.stages?.[c]) }));
    const common = blank();
    if (levels.length > 1) for (const k of ['method', 'evaluation', 'pass'] as const) {
      const vals = new Set(levels.map(l => l[k]));
      if (vals.size === 1 && levels[0][k].trim()) { common[k] = levels[0][k]; levels = levels.map(l => ({ ...l, [k]: '' })); }
    }
    return { id: `t-${b}`, name: rm.subject, target: [BAND_CLASS[b]], ...common, levels };
  });
}
export const tracksOf = (rm: RoadmapDef): Track[] => rm.tracks ?? deriveTracks(rm);
/** 처음 고칠 때 한 번 tracks로 옮긴다 (이미 있으면 그대로) */
export const materialize = (rm: RoadmapDef): RoadmapDef => (rm.tracks ? rm : { ...rm, tracks: deriveTracks(rm) });

/** 이 학교급 탭에 보일 갈래: 대상이 전체이거나 그 반 */
export const inBand = (t: Track, band: Band) => t.target.includes('전체') || t.target.includes(BAND_CLASS[band]);
/** 갈래의 단계 줄 중 이 학교급 탭에 보일 것 (학년 이름 줄은 그 학교급만, 레벨 이름 줄은 늘) — 원래 순서 번호와 함께 */
export const levelsIn = (t: Track, band: Band) => (t.levels || []).map((l, i) => ({ l, i })).filter(({ l }) => !isGradeName(l.name) || bandOf(l.name) === band);

const edit = (rm: RoadmapDef, id: string, f: (t: Track) => Track | null): RoadmapDef => {
  const m = materialize(rm);
  return { ...m, tracks: m.tracks!.flatMap(t => (t.id === id ? (f(t) ? [f(t)!] : []) : [t])) };
};
export const setTrack = (rm: RoadmapDef, id: string, p: Partial<Track>) => edit(rm, id, t => ({ ...t, ...p }));
export const setLevel = (rm: RoadmapDef, id: string, i: number, p: Partial<StageRow>) =>
  edit(rm, id, t => ({ ...t, levels: (t.levels || []).map((l, j) => (j === i ? { ...l, ...p } : l)) }));
export const addTrack = (rm: RoadmapDef, band: Band, id: string) => {
  const m = materialize(rm);
  return { ...m, tracks: [...m.tracks!, { id, name: '', target: [BAND_CLASS[band]], ...blank() }] };
};
export const removeTrack = (rm: RoadmapDef, id: string) => edit(rm, id, () => null);
export const addLevel = (rm: RoadmapDef, id: string) => edit(rm, id, t => ({ ...t, levels: [...(t.levels || []), { name: '', ...blank() }] }));
export const removeLevel = (rm: RoadmapDef, id: string, i: number) => edit(rm, id, t => ({ ...t, levels: (t.levels || []).filter((_, j) => j !== i) }));
/** 레벨별로 나누기: 단계 줄 둘(이름은 비움)이 붙고 갈래 줄의 교재는 첫 단계 줄로 옮긴다 */
export const splitTrack = (rm: RoadmapDef, id: string) => edit(rm, id, t => (t.levels ? t : { ...t, books: '', levels: [{ name: '', ...blank(), books: t.books }, { name: '', ...blank() }] }));
/** 교재 줄 더하기 (manager 보강: "레벨별로 다름" 스위치 대신 한 줄에서 시작해 더하는 목록). 한 칸이면 그 교재가 첫 줄, 새 둘째 줄이 생긴다 */
export const addBookRow = (rm: RoadmapDef, id: string) => edit(rm, id, t => (t.levels
  ? { ...t, levels: [...t.levels, { name: '', ...blank() }] }
  : { ...t, books: '', levels: [{ name: '', ...blank(), books: t.books }, { name: '', ...blank() }] }));
/** 교재 줄 빼기: 하나만 남고 그 줄에 단계 이름 · 따로 적힌 방식 · 평가가 없으면 다시 교재 한 칸으로 */
export function removeBookRow(rm: RoadmapDef, id: string, i: number): RoadmapDef {
  return edit(rm, id, t => {
    const levels = (t.levels || []).filter((_, j) => j !== i);
    const only = levels[0];
    if (levels.length === 1 && !only.name.trim() && !(['method', 'evaluation', 'pass'] as const).some(k => only[k].trim())) { const { levels: _, ...rest } = t; return { ...rest, books: only.books }; }
    return { ...t, levels };
  });
}
/** 교재를 한 줄로 합칠 때 들어갈 글 (미리 보여 주고 묻는다): "단계 이름: 교재"를 줄바꿈으로 */
export const joinedBooks = (t: Track) => (t.levels || []).filter(l => l.books.trim()).map(l => (l.name.trim() ? `${l.name.trim()}: ${l.books.trim()}` : l.books.trim())).join('\n');
/** 교재를 한 줄로 합치기: 모든 줄의 교재를 한 칸으로. 단계 줄에만 따로 적힌 방식 · 평가는 사라진다(부르는 쪽이 묻는다) */
export const joinBooks = (rm: RoadmapDef, id: string) => edit(rm, id, t => { const { levels: _, ...rest } = t; return { ...rest, books: joinedBooks(t) }; });
/** 단계 줄에만 따로 적힌 방식 · 평가 · 통과 기준이 있는가 */
export const hasOwn = (t: Track) => (t.levels || []).some(l => (['method', 'evaluation', 'pass'] as const).some(k => l[k].trim()));
/** 지도에 보일 수업 이름: 이름이 과목 이름과 같고 단계 줄이 모두 학년 이름이면 이름 대신 학년 범위(예: 초1 – 초6), 레벨 이름 줄이면 "n단계"를 붙인다 (check R1-2) */
export function lessonLabel(rm: RoadmapDef, t: Track): { name: string; sub: string } {
  const lv = t.levels || [];
  const grades = lv.length > 0 && lv.every(l => isGradeName(l.name));
  const range = grades ? (lv.length > 1 ? `${lv[0].name} – ${lv[lv.length - 1].name}` : lv[0].name) : '';
  const named = lv.filter(l => l.name.trim()).length;
  const steps = grades ? range : named > 1 ? `${named}단계` : '';
  const time = t.time?.trim() || '';
  // 이름이 과목과 같으면 과목 이름을 되풀이하지 않는다: 학년 범위 · "n단계" · 없으면 "공통" (manager 후속 1: 한 규칙)
  if (t.name.trim() === rm.subject.trim()) return { name: steps || '공통', sub: time };
  return { name: t.name.trim() || '이름 없는 수업', sub: [steps, time].filter(Boolean).join(' · ') };
}

/** 한 줄로 합치기에서 사라지는 글이 있는가 (단계 줄 이름 · 칸) */
export const mergeLoses = (t: Track) => (t.levels || []).some((l, i) => (i > 0 && SHEET_KEYS.some(k => l[k].trim())) || l.name.trim() || (i === 0 && ['method', 'evaluation', 'pass'].some(k => l[k as SheetKey].trim())));
/** 한 줄로 합치기: 첫 단계 줄의 교재만 갈래 줄로, 나머지 단계 줄은 버린다 (부르는 쪽이 mergeLoses면 먼저 묻는다) */
export const mergeTrack = (rm: RoadmapDef, id: string) => edit(rm, id, t => { const { levels, ...rest } = t; return { ...rest, books: t.books || levels?.[0]?.books || '' }; });
export function toggleTarget(rm: RoadmapDef, id: string, x: TrackTarget): RoadmapDef {
  return edit(rm, id, t => {
    let next = t.target.includes(x) ? t.target.filter(v => v !== x) : [...t.target.filter(v => (x === '전체' ? false : v !== '전체')), x];
    if (!next.length) next = t.target; // 대상이 하나도 없게는 두지 않는다
    return { ...t, target: next };
  });
}

/** 단계 줄의 실제 값: 비어 있으면 갈래 줄의 공통 값 (교재는 단계 줄 것만) */
export const levelValue = (t: Track, l: Required<StageInfo>, k: SheetKey) => (l[k].trim() || k === 'books' ? l[k] : t[k]);

/** 아래 빈 칸 채우기: 같은 갈래의 i번 단계 줄 값을 그 아래 빈 칸에만 */
export function fillDown(rm: RoadmapDef, id: string, i: number, k: SheetKey): RoadmapDef {
  const t = tracksOf(rm).find(x => x.id === id);
  const v = t?.levels?.[i]?.[k];
  if (!t || !v?.trim()) return rm;
  return edit(rm, id, x => ({ ...x, levels: x.levels!.map((l, j) => (j > i && !l[k].trim() ? { ...l, [k]: v } : l)) }));
}

/** 학생 학년 열(예: 중2)의 정보 (주간 계획 교재 목록 · 과목 운영안 · 비교 · 미정 칸).
 *  tracks가 없으면 예전 stages[열]. 있으면 그 반이 대상인 갈래에서: 같은 이름 단계 줄 → 공통 갈래 줄 값을 모아 쓴다. 예전 stages는 쓰지 않는다 */
export function stageInfoFor(rm: RoadmapDef, col: string): Required<StageInfo> {
  if (!rm.tracks) return full(rm.stages?.[col]);
  const band = bandOf(col);
  const parts: Required<StageInfo>[] = [];
  for (const t of rm.tracks.filter(x => inBand(x, band))) {
    if (!t.levels) { parts.push(full(t)); continue; }
    const hit = t.levels.find(l => l.name.trim() === col);
    if (hit) parts.push({ books: hit.books, method: levelValue(t, full(hit), 'method'), evaluation: levelValue(t, full(hit), 'evaluation'), pass: levelValue(t, full(hit), 'pass') });
  }
  const join = (k: SheetKey) => [...new Set(parts.map(p => p[k].trim()).filter(Boolean))].join(' · ');
  return { books: join('books'), method: join('method'), evaluation: join('evaluation'), pass: join('pass') };
}

/** 주간 계획 교재 목록: 내 반이 대상인 수업마다 — 교재 한 칸이면 그것, 줄이 여럿이면 내 학년 이름 줄(없으면 그 수업의 줄 전부) */
export function booksFor(rm: RoadmapDef, col: string): string[] {
  if (!rm.tracks) { const b = (rm.stages?.[col]?.books || '').trim(); return b ? [b] : []; }
  const band = bandOf(col);
  const out: string[] = [];
  for (const t of rm.tracks.filter(x => inBand(x, band))) {
    if (!t.levels) { if (t.books.trim()) out.push(t.books.trim()); continue; }
    // 단계 이름이 내 학년과 같은 줄이 있으면 그 줄, 없으면(단계 이름이 없거나 레벨 이름 · 다른 학년) 그 수업의 줄 전부 (manager 2026-12-07)
    const hit = t.levels.find(l => l.name.trim() === col);
    const rows = hit ? [hit] : t.levels;
    for (const l of rows) if (l.books.trim()) out.push(l.books.trim());
  }
  return [...new Set(out)];
}

/** 예전 데이터에서 저절로 만든 빈 갈래인가 (이름 = 과목, 단계 줄이 모두 학년 이름, 적힌 글 없음) — 교육과정 지도에서는 보이지 않는다.
 *  손으로 만든 수업(이름이 비었거나 다른 이름)은 비어 있어도 보인다 */
export function isAutoBlank(rm: RoadmapDef, t: Track): boolean {
  return t.name === rm.subject && !!t.levels && t.levels.every(l => isGradeName(l.name))
    && SHEET_KEYS.every(k => !t[k].trim()) && t.levels.every(l => SHEET_KEYS.every(k => !l[k].trim()));
}
/** 교육과정 지도에 보일 수업 */
export const visibleTracks = (rm: RoadmapDef) => tracksOf(rm).filter(t => !isAutoBlank(rm, t));

/** 이 학교급에 적힌 것이 하나도 없는가 (목표 · 과정 메모 · 보이는 갈래의 칸) — 과목 목록에서 흐리게 */
export function isBlank(rm: RoadmapDef, band: Band): boolean {
  const g = rm.guides?.[band];
  if (g && [g.goal, g.method, g.operation, g.evaluation].some(v => v?.trim())) return false;
  return tracksOf(rm).filter(t => inBand(t, band)).every(t => SHEET_KEYS.every(k => !t[k].trim()) && levelsIn(t, band).every(({ l }) => SHEET_KEYS.every(k => !l[k].trim())));
}

/** 예전 과정 칸(학습 방법 · 수업 운영 · 평가) 중 글이 있는 것 — 표 아래 "과정 메모"로 접어 보인다 */
export const MEMO_FIELDS = [['method', '학습 방법'], ['operation', '수업 운영'], ['evaluation', '평가']] as const;
export function memoOf(rm: RoadmapDef, band: Band): { k: (typeof MEMO_FIELDS)[number][0]; label: string; v: string }[] {
  const g = rm.guides?.[band];
  return MEMO_FIELDS.map(([k, label]) => ({ k, label, v: g?.[k] || '' })).filter(x => x.v.trim());
}
