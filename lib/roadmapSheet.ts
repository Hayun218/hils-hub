// 교과 로드맵 "과목 한 장" (오더 R, 2026-12-07): 학교급마다 단계 줄 × 교재 · 수업 방식 · 평가 방법 · 통과 기준.
// 단계 줄은 기본으로 그 학교급의 보고서 열(cols: 초1 … 고3)이고 값은 stages[열]에 그대로 쓴다(학생 주간 계획 교재 목록 · 비교 보기 · 교재안이 그대로 읽음).
// 단계 이름을 바꾸거나 줄을 더하고 빼는 순간에만 그 학교급의 줄을 stageRows[학교급]로 옮겨 따로 갖는다(materialize).
// 이때 보고서 격자(cols · items) · 학생 진도(progress) · stages는 한 글자도 바꾸지 않는다.
import type { RoadmapDef, StageInfo, StageRow } from './types';
import { bandOf, type Band } from './roadmaps.ts';

export type SheetKey = keyof Required<StageInfo>;
export const SHEET_KEYS: SheetKey[] = ['books', 'method', 'evaluation', 'pass'];

const blank = (): Required<StageInfo> => ({ books: '', method: '', evaluation: '', pass: '' });
const full = (s?: Partial<StageInfo>): Required<StageInfo> => ({ ...blank(), ...s, pass: s?.pass ?? '' });

/** 이 학교급의 단계 줄 (따로 가진 줄이 있으면 그것, 없으면 그 학교급 열 + stages) */
export function sheetRows(rm: RoadmapDef, band: Band): (Required<StageInfo> & { name: string })[] {
  const own = rm.stageRows?.[band];
  if (own) return own.map(r => ({ ...full(r), name: r.name }));
  return rm.cols.filter(c => bandOf(c) === band).map(c => ({ ...full(rm.stages?.[c]), name: c }));
}

/** 단계 줄을 따로 갖게 한다 (이미 있으면 그대로). stages · cols는 건드리지 않는다 */
export function materialize(rm: RoadmapDef, band: Band): RoadmapDef {
  if (rm.stageRows?.[band]) return rm;
  return { ...rm, stageRows: { ...rm.stageRows, [band]: sheetRows(rm, band).map(r => ({ ...r })) } };
}

const withRows = (rm: RoadmapDef, band: Band, f: (rows: StageRow[]) => StageRow[]): RoadmapDef => {
  const m = materialize(rm, band);
  return { ...m, stageRows: { ...m.stageRows, [band]: f([...(m.stageRows![band] as StageRow[])]) } };
};

/** 칸 하나 고치기: 따로 가진 줄이 없으면 stages[열]에 쓴다 (기존 저장 자리 그대로) */
export function setCell(rm: RoadmapDef, band: Band, i: number, key: SheetKey, value: string): RoadmapDef {
  if (rm.stageRows?.[band]) return withRows(rm, band, rows => rows.map((r, j) => (j === i ? { ...r, [key]: value } : r)));
  const col = sheetRows(rm, band)[i]?.name;
  if (!col) return rm;
  return { ...rm, stages: { ...rm.stages, [col]: { ...full(rm.stages?.[col]), [key]: value } } };
}

/** 아래 빈 칸 채우기: i번 줄의 값을 그 아래 줄들 중 비어 있는 칸에만 (적어 둔 칸은 그대로) */
export function fillDown(rm: RoadmapDef, band: Band, i: number, key: SheetKey): RoadmapDef {
  const rows = sheetRows(rm, band);
  const v = rows[i]?.[key];
  if (!v?.trim()) return rm;
  let next = rm;
  rows.forEach((r, j) => { if (j > i && !r[key].trim()) next = setCell(next, band, j, key, v); });
  return next;
}

export function renameRow(rm: RoadmapDef, band: Band, i: number, name: string): RoadmapDef {
  return withRows(rm, band, rows => rows.map((r, j) => (j === i ? { ...r, name } : r)));
}
export function addRow(rm: RoadmapDef, band: Band, at: number, name = ''): RoadmapDef {
  return withRows(rm, band, rows => { rows.splice(at, 0, { name, ...blank() }); return rows; });
}
export function removeRow(rm: RoadmapDef, band: Band, i: number): RoadmapDef {
  return withRows(rm, band, rows => rows.filter((_, j) => j !== i));
}
/** 단계 줄을 처음(학년 열)으로: 따로 가진 줄을 버린다. stages에 남은 학년 값이 다시 보인다 */
export function resetRows(rm: RoadmapDef, band: Band): RoadmapDef {
  if (!rm.stageRows?.[band]) return rm;
  const { [band]: _drop, ...rest } = rm.stageRows;
  return { ...rm, stageRows: Object.keys(rest).length ? rest : undefined };
}

/** 학생 학년 열(예: 중2)의 단계 정보: 따로 가진 줄 중 같은 이름이 있으면 그것, 없으면 stages[열] (주간 계획 교재 목록) */
export function stageInfoFor(rm: RoadmapDef, col: string): Required<StageInfo> {
  const row = rm.stageRows?.[bandOf(col)]?.find(r => r.name === col);
  return row ? full(row) : full(rm.stages?.[col]);
}

/** 이 학교급에 적힌 것이 하나도 없는가 (목표 · 단계 칸 · 과정 메모) — 과목 목록에서 흐리게 */
export function isBlank(rm: RoadmapDef, band: Band): boolean {
  const g = rm.guides?.[band];
  if (g && [g.goal, g.method, g.operation, g.evaluation].some(v => v?.trim())) return false;
  return sheetRows(rm, band).every(r => SHEET_KEYS.every(k => !r[k].trim()));
}

/** 예전 과정 칸(학습 방법 · 수업 운영 · 평가) 중 글이 있는 것 — 표 아래 "과정 메모"로 접어 보인다 */
export const MEMO_FIELDS = [['method', '학습 방법'], ['operation', '수업 운영'], ['evaluation', '평가']] as const;
export function memoOf(rm: RoadmapDef, band: Band): { k: (typeof MEMO_FIELDS)[number][0]; label: string; v: string }[] {
  const g = rm.guides?.[band];
  return MEMO_FIELDS.map(([k, label]) => ({ k, label, v: g?.[k] || '' })).filter(x => x.v.trim());
}
