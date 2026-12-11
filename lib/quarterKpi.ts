// 쿼터 KPI 규칙 (묶음 K, spec docs/superpowers/specs/2026-12-05-quarter-kpi-design.md).
// 서버(/api/me 학생 쓰기)와 담임 화면이 같은 순수 함수를 쓴다. 화면에서 상태를 직접 바꾸지 않는다.
// 진도 보고서 · 월간 일지 · AI는 이 모음을 읽지 않는다 (테스트).
import type { CalendarEvent, GradTrack, KpiChangeField, KpiItem, KpiKind, QuarterKpi, ShownStatus } from './types';
import { quarterRange, isNoClassDay } from './weeks.ts';
import { quarterEnd } from './rules.ts';
import { hrText } from './homeroom.ts';

export const KPI_KINDS: KpiKind[] = ['학업 결과', '학업 과정', '성장·진로'];
/** 목표 개수: 기본 3줄, 5개까지(1개 이상). 구분은 겹쳐도 된다 (오더 AE 추가, 하윤 12/8 — 숫자는 여기 한 곳) */
export const KPI_MAX = 5;
export const KPI_DEFAULT_ROWS = 3;
/** 본인 지표 상한 안내 (B-63: 공통 목표는 개수에 들지 않는다). 학생 말투 · 교직원 말투 */
const TOO_MANY = `본인 지표는 ${KPI_MAX}개까지 쓸 수 있어요.`;
export const TOO_MANY_STAFF = `본인 지표는 ${KPI_MAX}개까지 작성합니다.`;
/** 나의 목표 한 문장 없이 보내기 막음 (B-63) */
export const NEED_SENTENCE = '나의 목표를 먼저 적어 주세요.';
const isNum = (v: number | null | undefined): v is number => typeof v === 'number' && Number.isFinite(v);
export const PRESENT_GRADES = ['우수', '충족', '보완'] as const;
export type PresentGrade = typeof PRESENT_GRADES[number];
export const kpiId = (sid: string, period: string) => `kpi-${sid}-${period}`;

const EXAMPLE = '예시 · ';
const NO = '지금은 고칠 수 없어요';
/** 성장 목표 변경 요청서에서 바꿀 수 있는 것 (오더 AD 나 4) */
export const CHANGE_FIELDS: KpiChangeField[] = ['target', 'measure', 'name'];
export const CHANGE_LABEL: Record<KpiChangeField, string> = { target: '목표 값', measure: '측정 방법', name: '이름' };
const d2s = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (s: string, n: number) => { const d = new Date(`${s}T00:00:00`); d.setDate(d.getDate() + n); return d2s(d); };
/** 받침에 맞는 "(으)로" */
const ro = (w: string) => {
  const c = w.trim().slice(-1).charCodeAt(0) - 0xac00;
  if (c < 0 || c > 11171) return '로';
  const jong = c % 28;
  return jong === 0 || jong === 8 ? '로' : '으로';
};

/** 지금 실적 = log의 가장 늦은 주 값 */
export function currentOf(item: KpiItem): number | null {
  const weeks = Object.keys(item.log || {}).sort();
  return weeks.length ? item.log[weeks[weeks.length - 1]] : null;
}

/** (지금 − 출발) ÷ (목표 − 출발). 초과는 자르지 않고 뒤로 가면 0, 기록 없으면 null */
export function achievement(item: KpiItem): number | null {
  const now = currentOf(item);
  if (now === null || !isNum(item.start) || !isNum(item.target)) return null;
  const span = item.target - item.start;
  if (span === 0) return now === item.target ? 1 : 0;
  return Math.max(0, (now - item.start) / span);
}

/** 쿼터 달성률: 항목마다 100%에서 자른 평균 (기록 없는 항목은 빼고, 모두 없으면 null) */
/** 쿼터 달성률 = 모든 KPI의 평균(항목마다 100%에서 자름). 기록 없는 KPI는 0%로 센다(빼면 오히려 올라간다, manager 결정).
 *  모든 KPI가 기록 없음이면 null */
export function quarterRate(s: Pick<QuarterKpi, 'items'>): number | null {
  const rs = s.items.map(achievement);
  if (!rs.length || rs.every(r => r === null)) return null;
  return rs.reduce<number>((a, r) => a + Math.min(1, r ?? 0), 0) / rs.length;
}

/** 최종 값(마지막으로 적은 값)이 없는 KPI: 마감 때 0%로 계산된다고 알린다 */
export function missingFinal(s: Pick<QuarterKpi, 'items'>): KpiItem[] {
  return s.items.filter(x => currentOf(x) === null);
}

export function validateItems(items: KpiItem[], calling: boolean): string | null {
  if (!items.length) return '목표를 하나 이상 적어 주세요';
  if (items.length > KPI_MAX) return TOO_MANY;
  if (items.some(x => !KPI_KINDS.includes(x.kind))) return '종류를 골라 주세요';
  if (items.some(x => !x.name?.trim() || !x.measure?.trim() || !x.unit?.trim())) return '이름 · 측정 방법 · 단위를 적어 주세요';
  if (items.some(x => x.name.trim().startsWith(EXAMPLE.trim()))) return '예시를 내 목표로 고쳐 주세요';
  if (items.some(x => !isNum(x.start) || !isNum(x.target))) return '시작 · 목표는 숫자로 적어요';
  if (calling && !items.some(x => x.kind === '성장·진로')) return '콜링반은 성장·진로 목표가 꼭 있어야 해요';
  return null;
}

/** 출발 = 목표인 항목 이름 (학생 보내기는 막고, 담임 승인은 경고만: 유지형 KPI) */
export const sameStartTarget = (items: KpiItem[]) => items.filter(x => isNum(x.start) && x.start === x.target).map(x => x.name);

/** 칸 아래 한 줄 (교사 화면 · 학생 화면 같은 규칙): 숫자 지표는 출발 · 목표 값 · 단위가 모두 있어야 제출 · 승인 */
export type NumErrors = Partial<Record<'start' | 'target' | 'unit', string>>;
export function numErrors(x: Pick<KpiItem, 'start' | 'target' | 'unit'>): NumErrors {
  const e: NumErrors = {};
  if (!isNum(x.start)) e.start = '시작을 숫자로 적어 주세요.';
  if (!isNum(x.target)) e.target = '목표 값을 숫자로 적어 주세요.';
  else if (isNum(x.start) && x.start === x.target) e.target = '시작과 목표 값이 같습니다.';
  if (!x.unit?.trim()) e.unit = '단위를 적어 주세요.';
  return e;
}

/** 담임이 숫자까지 넣은 개별 초안이면 학생 화면에 "적용" */
export const canAcceptDraft = (s: QuarterKpi) =>
  !!s.draftedBy && s.status === '작성 중' && validateItems(s.items, false) === null && sameStartTarget(s.items).length === 0;

/** 그 주(월~일)가 쿼터 기간과 하루라도 겹치면 그 쿼터의 주 */
export const weekInQuarter = (week: string, range: { start: string; end: string }) => week <= range.end && addDays(week, 6) >= range.start;

export interface KpiWindow { start: string; end: string; firstWeek: boolean; lastWeek: boolean; finalOpen: boolean; ended: boolean }

/** 쿼터 범위(학사일정 개학 ~ 방학 전날, 없으면 월 기준)와 시기 */
export function kpiWindow(cal: CalendarEvent[], period: string, today: string): KpiWindow {
  const year = Number(period.slice(0, 4));
  const q = Number(period.slice(-1));
  const r = quarterRange(cal, q, year) || { start: `${year}-${String((q - 1) * 3 + 1).padStart(2, '0')}-01`, end: quarterEnd(year, q) };
  const nthClassDay = (from: string, step: 1 | -1) => {
    let d = from, n = 0;
    for (let i = 0; i < 40; i++) {
      if (!isNoClassDay(cal, d)) n++;
      if (n === 5) return d;
      d = addDays(d, step);
    }
    return d;
  };
  const firstEnd = nthClassDay(r.start, 1);
  const lastStart = nthClassDay(r.end, -1);
  return {
    start: r.start, end: r.end,
    firstWeek: today >= r.start && today <= firstEnd,
    lastWeek: today >= lastStart && today <= r.end,
    finalOpen: today >= addDays(r.end, -14),
    ended: today > r.end,
  };
}

/** 화면용 상태 (저장하지 않는다): 장 없음 → 미작성, 쿼터가 끝났는데 승인 전이면 작성 안 함 */
export function shownStatus(s: QuarterKpi | undefined, ended: boolean): ShownStatus {
  if (!s) return ended ? '작성 안 함' : '미작성';
  if (ended && ['작성 중', '돌려받음', '검토 대기'].includes(s.status)) return '작성 안 함';
  return s.status;
}

const numOrNull = (v: unknown): number | null => (v === null || v === undefined || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null);
/** 들어온 항목에서 허용한 칸만 남긴다. log는 들어온 것을 버리고 같은 id의 저장된 값을 쓴다 */
function cleanItems(raw: unknown, existing: KpiItem[] = []): KpiItem[] {
  const list = Array.isArray(raw) ? raw.slice(0, KPI_MAX + 1) : []; // 하나 넘게 받아 두어 '5개까지' 검사가 잡는다
  const used = new Set<string>();
  return list.map((r: Record<string, unknown>, i) => {
    let id = typeof r?.id === 'string' && r.id && r.id.length <= 40 ? r.id : `k${i + 1}`;
    while (used.has(id)) id = `${id}x`;
    used.add(id);
    const old = existing.find(x => x.id === id);
    const item: KpiItem = {
      id, kind: String(r?.kind ?? '') as KpiKind,
      name: String(r?.name ?? '').trim().slice(0, 80), measure: String(r?.measure ?? '').trim().slice(0, 120), unit: String(r?.unit ?? '').trim().slice(0, 12),
      start: numOrNull(r?.start), target: numOrNull(r?.target), // 빈 칸은 0이 아니라 null
      log: { ...(old?.log || {}) },
    };
    if (typeof r?.fromCareerGoal === 'string' && r.fromCareerGoal) item.fromCareerGoal = r.fromCareerGoal.slice(0, 40);
    return item;
  });
}

const blank = (sid: string, period: string, now: string): QuarterKpi => ({ id: kpiId(sid, period), studentId: sid, period, status: '작성 중', items: [], history: [], updatedAt: now });

/** 나의 목표 한 문장 길이 */
export const SENTENCE_MAX = 40;

export type StudentKpiOp =
  | { op: 'save'; items: KpiItem[] }
  | { op: 'send'; items?: KpiItem[] }
  | { op: 'recall' }
  | { op: 'log'; itemId: string; week: string; value: number | null } // null = 그 주 값 지움 (없는 것과 0은 다르다)
  | { op: 'close' }
  | { op: 'requestChange'; itemId: string; field: KpiChangeField; to: string; why: string }
  | { op: 'cancelChange' }
  | { op: 'sentence'; sentence: string }; // 나의 목표 한 문장 (B-61)
export interface StudentCtx { sid: string; period: string; calling: boolean; now: string; week: string; finalOpen: boolean; range: { start: string; end: string } }

/** 학생 쓰기: 학생 자신의 이번 쿼터 장 하나만 바꾼 전체 목록 */
/** 돌려받은 뒤 학생이 고쳐 저장했는가: 저장된 장으로 판단한다(화면 상태가 아니라). 쓰는 중 저장은 상태를 돌려받음으로 둔 채 updatedAt만 바꾼다 (check Q 반드시 2) */
export function editedSinceReturn(k: QuarterKpi | null | undefined): boolean {
  if (!k || k.status !== '돌려받음') return false;
  const back = [...k.history].reverse().find(h => h.text.startsWith('돌려보냄'));
  return !!back && k.updatedAt > back.at;
}

export function studentKpi(list: QuarterKpi[], req: StudentKpiOp, ctx: StudentCtx): QuarterKpi[] | { error: string } {
  const id = kpiId(ctx.sid, ctx.period);
  const cur = list.find(x => x.id === id);
  const log = (text: string) => ({ at: ctx.now, by: '학생', text });
  const put = (s: QuarterKpi) => (cur ? list.map(x => (x.id === id ? s : x)) : [...list, s]);
  const editable = !cur || cur.status === '작성 중' || cur.status === '돌려받음';
  const base = cur || blank(ctx.sid, ctx.period, ctx.now);

  // 나의 목표 한 문장: 서버가 정한 그 쿼터 장만(지난 쿼터는 이 길로 못 고침). 지표와 함께 교사가 승인하므로 고칠 수 있는 때도 지표와 같다(작성 중 · 돌려받음)
  if (req.op === 'sentence') {
    if (!editable) return { error: NO };
    const sentence = String(req.sentence ?? '').replace(/\s+/g, ' ').trim();
    if (sentence.length > SENTENCE_MAX) return { error: `나의 목표는 ${SENTENCE_MAX}자까지 적어요` };
    return put({ ...base, sentence: sentence || undefined, updatedAt: ctx.now });
  }
  if (req.op === 'save') {
    if (!editable) return { error: NO };
    const items = cleanItems(req.items, base.items);
    if (items.length > KPI_MAX) return { error: TOO_MANY };
    return put({ ...base, items, updatedAt: ctx.now });
  }
  if (req.op === 'send') {
    if (!editable) return { error: NO };
    if (!base.sentence?.trim()) return { error: NEED_SENTENCE };
    const items = req.items ? cleanItems(req.items, base.items) : base.items;
    const bad = validateItems(items, ctx.calling);
    if (bad) return { error: bad };
    if (sameStartTarget(items).length) return { error: '시작과 목표 값이 같은 목표가 있어요' };
    return put({ ...base, items, status: '검토 대기', returnNote: undefined, history: [...base.history, log('선생님께 보냄')], updatedAt: ctx.now });
  }
  if (!cur) return { error: NO };
  if (req.op === 'recall') {
    if (cur.status !== '검토 대기') return { error: NO };
    return put({ ...cur, status: '작성 중', history: [...cur.history, log('다시 고치려고 가져옴')], updatedAt: ctx.now });
  }
  if (req.op === 'log') {
    if (cur.status !== '승인') return { error: NO };
    const item = cur.items.find(x => x.id === req.itemId);
    if (!item) return { error: '목표를 찾을 수 없어요' };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(req.week))) return { error: '주를 알 수 없어요' };
    if (req.week > ctx.week) return { error: '아직 오지 않은 주예요' };
    if (!weekInQuarter(req.week, ctx.range)) return { error: '이번 쿼터의 주가 아니에요' };
    if (req.value === null) { // 칸을 비우면 그 주에 적은 값을 지운다 (오더 Q R4)
      const { [req.week]: _gone, ...rest } = item.log || {};
      return put({ ...cur, items: cur.items.map(x => (x.id === item.id ? { ...x, log: rest } : x)), updatedAt: ctx.now });
    }
    const value = Number(req.value);
    if (typeof req.value !== 'number' || !Number.isFinite(value)) return { error: '숫자로 적어 주세요' };
    // "지금까지" 값(센 수 · 비율)은 줄이는 목표여도 0 아래로 내려가지 않는다
    if (value < 0) return { error: '0 이상인 숫자로 적어 주세요' };
    return put({ ...cur, items: cur.items.map(x => (x.id === item.id ? { ...x, log: { ...x.log, [req.week]: value } } : x)), updatedAt: ctx.now });
  }
  if (req.op === 'requestChange') {
    if (cur.status !== '승인') return { error: NO };
    if (cur.changeRequest?.status === '대기') return { error: '기다리는 변경 요청이 있어요' };
    const item = cur.items.find(x => x.id === req.itemId);
    if (!item) return { error: '목표를 찾을 수 없어요' };
    if (!CHANGE_FIELDS.includes(req.field)) return { error: '바꿀 것을 골라 주세요' };
    const to = String(req.to ?? '').trim().slice(0, 200);
    const why = String(req.why ?? '').trim().slice(0, 500);
    if (!to) return { error: '바꿀 값을 적어 주세요' };
    if (req.field === 'target' && !Number.isFinite(Number(to))) return { error: '목표 값은 숫자로 적어 주세요' };
    if (!why) return { error: '바꾸려는 까닭을 적어 주세요' };
    const from = String(item[req.field]);
    if (from === to) return { error: '지금과 같은 값이에요' };
    return put({ ...cur, changeRequest: { itemId: item.id, field: req.field, from, to, why, at: ctx.now, status: '대기' }, history: [...cur.history, log(`변경 요청: ${item.name} ${CHANGE_LABEL[req.field]} ${from} → ${to}`)], updatedAt: ctx.now });
  }
  if (req.op === 'cancelChange') {
    if (cur.changeRequest?.status !== '대기') return { error: NO };
    const { changeRequest: _gone, ...rest } = cur;
    return put({ ...rest, history: [...cur.history, log('변경 요청 거둠')], updatedAt: ctx.now });
  }
  if (req.op === 'close') {
    if (cur.status !== '승인') return { error: NO };
    if (!ctx.finalOpen) return { error: '마감 제출은 쿼터 끝 2주 전부터예요' };
    return put({ ...cur, status: '마감 제출', history: [...cur.history, log('마감 제출')], updatedAt: ctx.now });
  }
  return { error: NO };
}

export type StaffKpiOp =
  | { op: 'draft'; items: KpiItem[] }
  | { op: 'approve'; items?: KpiItem[]; seen?: string } // seen = 창을 열 때 본 updatedAt (그 사이 학생이 고쳤으면 막는다)
  | { op: 'return'; note: string }
  | { op: 'editTarget'; itemId: string; target: number; reason: string }
  | { op: 'closeFor' }
  | { op: 'evaluate'; grade: PresentGrade; note?: string }
  | { op: 'reopen'; reason: string }
  | { op: 'approveChange' }
  | { op: 'rejectChange'; note: string };
export interface StaffCtx { sid: string; period: string; by: string; byName: string; now: string; calling: boolean; finalOpen?: boolean } // finalOpen: 쿼터 끝 14일 전부터(대신 마감)

/** 담임(교직원) 동작. 늘 그 순간 저장된 장을 넘긴다 */
export function staffKpi(s: QuarterKpi | undefined, op: StaffKpiOp, ctx: StaffCtx): QuarterKpi | { error: string } {
  const h = (text: string, toStudent?: boolean) => ({ at: ctx.now, by: ctx.byName, text, ...(toStudent ? { toStudent: true } : {}) });
  const st = s?.status;
  if (st === '확정' && op.op !== 'reopen') return { error: NO };

  if (op.op === 'draft') {
    if (s && st !== '작성 중' && st !== '돌려받음') return { error: NO };
    const base = s || blank(ctx.sid, ctx.period, ctx.now);
    // 이름 · 측정 방법 · 단위 · 숫자가 모두 빈 줄은 빼고 넣는다 (check AE 2라운드 권장 1)
    const items = cleanItems(op.items, base.items).filter(x => x.name || x.measure || x.unit || x.start !== null || x.target !== null);
    if (items.length > KPI_MAX) return { error: TOO_MANY_STAFF };
    return { ...base, items, status: '작성 중', draftedBy: ctx.by, history: [...base.history, h(`${hrText('담임이', '교사가')} 초안을 넣음`)], updatedAt: ctx.now };
  }
  if (!s) return { error: NO };
  if (op.op === 'approve') {
    if (st !== '검토 대기') return { error: NO };
    if (op.seen && op.seen !== s.updatedAt) return { error: '학생이 그 사이 고쳐 보냈어요. 다시 열어 보세요' };
    const items = op.items ? cleanItems(op.items, s.items) : s.items;
    const bad = validateItems(items, ctx.calling);
    if (bad) return { error: bad };
    // 숫자 지표 필수: 출발 = 목표 값이면 승인도 막는다 (오더 AE 추가 4, 예전에는 경고만)
    if (sameStartTarget(items).length) return { error: '시작과 목표 값이 같은 목표가 있습니다' };
    const changes = items.flatMap(x => {
      const o = s.items.find(y => y.id === x.id);
      return o && o.target !== x.target ? [`${x.name} 목표 ${o.target} → ${x.target} ${x.unit}`] : [];
    });
    const other = op.items && JSON.stringify(items.map(x => ({ ...x, target: 0 }))) !== JSON.stringify(s.items.map(x => ({ ...x, target: 0 })));
    const text = changes.length ? `${hrText('담임이', '교사가')} ${changes.join(', ')}${ro(changes[changes.length - 1])} 고쳐 승인` : other ? `${hrText('담임이', '교사가')} 고쳐 승인` : '승인';
    return { ...s, items, status: '승인', approvedBy: ctx.by, approvedAt: ctx.now, history: [...s.history, h(text, changes.length > 0 || other)], updatedAt: ctx.now };
  }
  if (op.op === 'return') {
    if (st !== '검토 대기') return { error: NO };
    const note = String(op.note || '').trim();
    if (!note) return { error: '돌려보낼 때는 한마디를 적어 주세요' };
    return { ...s, status: '돌려받음', returnNote: note, history: [...s.history, h(`돌려보냄: ${note}`, true)], updatedAt: ctx.now };
  }
  if (op.op === 'editTarget') {
    if (st !== '승인') return { error: NO };
    const item = s.items.find(x => x.id === op.itemId);
    if (!item) return { error: '목표를 찾을 수 없어요' };
    if (!Number.isFinite(op.target)) return { error: '목표는 숫자로 적어요' };
    const reason = String(op.reason || '').trim();
    if (!reason) return { error: '목표를 고친 까닭을 적어 주세요' };
    const unitPart = `${op.target} ${item.unit}`;
    return { ...s, items: s.items.map(x => (x.id === item.id ? { ...x, target: op.target } : x)), history: [...s.history, h(`${hrText('담임이', '교사가')} ${item.name} 목표 ${item.target} → ${unitPart}${ro(unitPart)} 고침 (${reason})`, true)], updatedAt: ctx.now };
  }
  if (op.op === 'approveChange' || op.op === 'rejectChange') {
    const r = s.changeRequest;
    if (st !== '승인' || r?.status !== '대기') return { error: NO };
    const item = s.items.find(x => x.id === r.itemId);
    if (!item) return { error: '목표를 찾을 수 없어요' };
    const what = `${item.name} ${CHANGE_LABEL[r.field]} ${r.from} → ${r.to}`;
    if (op.op === 'rejectChange') {
      const note = String(op.note || '').trim();
      if (!note) return { error: '반려 사유를 적어 주세요' };
      return { ...s, changeRequest: { ...r, status: '반려', note, by: ctx.by, decidedAt: ctx.now }, history: [...s.history, h(`변경 요청 반려: ${what} (${note})`, true)], updatedAt: ctx.now };
    }
    const value = r.field === 'target' ? Number(r.to) : r.to;
    return { ...s, items: s.items.map(x => (x.id === item.id ? { ...x, [r.field]: value } : x)), changeRequest: { ...r, status: '승인', by: ctx.by, decidedAt: ctx.now }, history: [...s.history, h(`변경 요청 승인: ${what} (${r.why})`, true)], updatedAt: ctx.now };
  }
  if (op.op === 'closeFor') {
    if (st !== '승인') return { error: NO };
    if (!ctx.finalOpen) return { error: '대신 마감은 쿼터 끝 2주 전부터예요' };
    return { ...s, status: '마감 제출', closedBy: ctx.by, history: [...s.history, h(`${hrText('담임이', '교사가')} 대신 마감`, true)], updatedAt: ctx.now };
  }
  if (op.op === 'evaluate') {
    if (st !== '마감 제출') return { error: NO };
    if (!PRESENT_GRADES.includes(op.grade)) return { error: '발표 평가를 골라 주세요' };
    const note = op.note?.trim();
    return { ...s, status: '확정', presentation: { grade: op.grade, ...(note ? { note } : {}), by: ctx.by, at: ctx.now }, history: [...s.history, h(`발표 평가 ${op.grade} · 확정`, true)], updatedAt: ctx.now };
  }
  if (op.op === 'reopen') {
    if (st !== '확정') return { error: NO };
    const reason = String(op.reason || '').trim();
    if (!reason) return { error: '확정을 풀 때는 사유를 적어 주세요' };
    return { ...s, status: '마감 제출', presentation: undefined, history: [...s.history, h(`확정 풀기: ${reason}`)], updatedAt: ctx.now };
  }
  return { error: NO };
}

type Example = Omit<KpiItem, 'id' | 'log' | 'start' | 'target'>;
/** "반 전체에 기본 틀 넣기"용 예시 (학생이 고쳐서 보낸다). 출발 · 목표는 0으로 넣는다 */
export const KPI_EXAMPLES: Record<GradTrack, Example[]> = {
  초등: [
    { kind: '학업 결과', name: `${EXAMPLE}수학 단원 끝내기`, measure: '누적 단원평가를 통과한 단원 수', unit: '단원' },
    { kind: '학업 과정', name: `${EXAMPLE}영어 소리 내어 읽기`, measure: '누적 낭독한 날 수', unit: '일' },
    { kind: '성장·진로', name: `${EXAMPLE}독서 권수`, measure: '누적 독서록을 쓴 책 수', unit: '권' },
  ],
  중등: [
    { kind: '학업 결과', name: `${EXAMPLE}수학 개념서 단원 끝내기`, measure: '누적 단원평가 80점 이상 통과한 단원 수', unit: '단원' },
    { kind: '학업 과정', name: `${EXAMPLE}영단어 정답률`, measure: '최근 단어 시험 정답률', unit: '%' },
    { kind: '성장·진로', name: `${EXAMPLE}진로 독서`, measure: '누적 읽고 정리한 진로 책 수', unit: '권' },
  ],
  고등: [
    { kind: '학업 결과', name: `${EXAMPLE}수학 단원 끝내기`, measure: '누적 단원평가 80점 이상 통과한 단원 수', unit: '단원' },
    { kind: '학업 과정', name: `${EXAMPLE}영단어 정답률`, measure: '최근 단어 시험 정답률', unit: '%' },
    { kind: '성장·진로', name: `${EXAMPLE}진로 독서 · 정리`, measure: '누적 읽고 정리한 진로 책 수', unit: '권' },
  ],
};

/** 예시 틀 → 편집 칸에 넣을 항목 (출발 · 목표 0) */
export const exampleItems = (t: GradTrack): KpiItem[] => KPI_EXAMPLES[t].map((x, i) => ({ ...x, id: `k${i + 1}`, start: null, target: null, log: {} }));

/** 명단에서 지운 학생(자퇴 등)의 KPI 장은 다른 기록과 같이 뺀다 (lib/store.tsx mergeRoster) */
export const dropStudents = (list: QuarterKpi[] | undefined, gone: Set<string>) => list?.filter(x => !gone.has(x.studentId));
