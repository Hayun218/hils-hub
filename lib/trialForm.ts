// 체험 입학 진단 (별지 2)을 학생 상세 안에서 쓴다 (오더 AA 2026-12-08).
// 저장 모양은 그대로: hub.forms의 FormRecord(formNo 2) 한 장. 학생마다 한 장(가장 최근 것)을 이어 쓴다.
// 별지 2 원문(content/forms/byeolji-2.md)의 칸 열쇠는 `${구역 제목}|표:…|${행}|${열}` 꼴(lib/formTemplate.ts)이라
// 구역 번호(1 ~ 6)와 관찰 표의 행(1주 · 2주 · 3주)으로 다섯 부분을 나눈다:
//   base  = 1. 기본 정보 · 2. 역량 진단
//   w1–w3 = 3. 체험 기간 관찰의 1주 · 2주 · 3주 줄
//   final = 4. 학부모 확인 · 5. 교사 의견 · 6. 최종 심사 (화면 이동은 4 ~ 6, "씀"은 6. 최종 심사 표 칸으로만 센다 — check AA 2라운드 반드시 1)
import type { FormRecord, FormValue, Student } from './types';
import type { Block } from './formTemplate';

export type TrialPart = 'base' | 'w1' | 'w2' | 'w3' | 'final';
export const TRIAL_PARTS: { id: TrialPart; label: string }[] = [
  { id: 'base', label: '기본 정보 · 역량 진단' },
  { id: 'w1', label: '1주 관찰' },
  { id: 'w2', label: '2주 관찰' },
  { id: 'w3', label: '3주 관찰' },
  { id: 'final', label: '최종 심사' },
];
export const isTrialPart = (x: string | null | undefined): x is TrialPart => TRIAL_PARTS.some(p => p.id === x);

/** 기본 정보에서 학생 정보로 미리 채우는 행 (이 행만 채워져 있으면 "안 씀") */
export const PREFILL_ROWS = ['학생 이름', '학교급', '기숙 여부', '체험 기간'];

const sectionNo = (key: string) => Number(key.split('|')[0].match(/^(\d+)\./)?.[1] || 0);
const rowOf = (key: string) => key.split('|')[2] || '';

/** 칸 열쇠가 어느 부분인가 */
export function trialPart(key: string): TrialPart | null {
  const n = sectionNo(key);
  if (n === 1 || n === 2) return 'base';
  if (n === 3) { const w = rowOf(key).match(/^([123])주$/)?.[1]; return w ? (`w${w}` as TrialPart) : null; }
  if (n >= 4 && n <= 6) return 'final';
  return null;
}

const filled = (v: FormValue | undefined) => v !== undefined && v !== null && v !== '' && v !== false && !(Array.isArray(v) && !v.length);
const text = (v: FormValue | undefined) => (typeof v === 'string' ? v.trim() : '');

export interface PartState { id: TrialPart; label: string; written: boolean; who?: string; date?: string }

/** 다섯 부분의 씀 / 안 씀 (+ 기록 교사 · 날짜가 칸에 있으면) */
export function trialStatus(values: Record<string, FormValue> = {}): PartState[] {
  const keys = Object.keys(values).filter(k => !k.endsWith('#rows'));
  return TRIAL_PARTS.map(p => {
    const mine = keys.filter(k => trialPart(k) === p.id && filled(values[k]) && !(p.id === 'base' && sectionNo(k) === 1 && PREFILL_ROWS.includes(rowOf(k))) && !(p.id === 'final' && sectionNo(k) !== 6));
    const pick = (re: RegExp) => text(values[mine.find(k => re.test(k)) || '']);
    const who = p.id === 'final' ? pick(/\|학교장$/) : p.id === 'base' ? pick(/\|진단 교사$/) : pick(/\|기록 교사$/);
    const date = p.id === 'final' ? pick(/\|심사일$/) : undefined;
    return { ...p, written: mine.length > 0, ...(who ? { who } : {}), ...(date ? { date } : {}) };
  });
}

/** 안 쓴 구역 이름 ("완료로 표시" 되묻기용, 최종 심사가 비었으면 맨 앞) */
export function unwrittenParts(values: Record<string, FormValue> = {}): string[] {
  const st = trialStatus(values).filter(p => !p.written);
  return [...st.filter(p => p.id === 'final'), ...st.filter(p => p.id !== 'final')].map(p => p.label);
}

/** 다음에 쓸 부분: 안 쓴 것 가운데 첫째 (다 썼으면 null) */
export const nextPart = (st: PartState[]): TrialPart | null => st.find(p => !p.written)?.id ?? null;

/** 이 학생의 별지 N 기록: 학생마다 한 장 = 가장 최근 것(날짜 → 고친 때)을 이어 쓴다, 나머지 수 */
export function studentForms(forms: FormRecord[], studentId: string, no: number): { cur: FormRecord | undefined; others: number } {
  const list = forms.filter(f => f.formNo === no && f.studentId === studentId)
    .sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt.localeCompare(a.updatedAt));
  return { cur: list[0], others: Math.max(0, list.length - 1) };
}
export const trialForms = (forms: FormRecord[], studentId: string) => studentForms(forms, studentId, 2);

/** 입학 서류(별지 9 · 10 · 11)의 학생 이름 칸: 첫 항목/내용 표의 "성명" · "이름" · "학생" 줄 하나 */
export function namePrefill(blocks: Block[], name: string): Record<string, string> {
  for (const b of blocks) {
    if (b.t !== 'table') continue;
    for (const r of b.rows) {
      const label = r[0]?.kind === 'static' ? r[0].text.trim() : '';
      const c = r[1];
      if (c && c.kind !== 'static' && ['성명', '이름', '학생'].includes(label)) return { [c.key]: name };
    }
  }
  return {};
}

/** 기본 정보 표에서 학생 정보로 채울 값 (비어 있는 칸만 부르는 쪽이 넣는다) */
export function prefillValues(blocks: Block[], s: Pick<Student, 'name' | 'schoolLevel' | 'boarding' | 'admission'>): Record<string, string> {
  const out: Record<string, string> = {};
  const from = s.admission?.trialFrom;
  const dot = (d: string) => d.replaceAll('-', '. ');
  const to = s.admission?.trialTo || (from ? new Date(Date.parse(`${from}T00:00:00Z`) + 20 * 864e5).toISOString().slice(0, 10) : undefined);
  for (const b of blocks) {
    if (b.t !== 'table' || sectionNo(b.key) !== 1) continue;
    for (const r of b.rows) {
      const label = r[0]?.kind === 'static' ? r[0].text : '';
      const c = r[1];
      if (!c || c.kind === 'static') continue;
      if (label === '학생 이름') out[c.key] = s.name;
      if (label === '학교급') out[c.key] = s.schoolLevel;
      if (label === '기숙 여부') out[c.key] = s.boarding ? '기숙' : '통학';
      if (label === '체험 기간' && from) out[c.key] = `${dot(from)} – ${dot(to!)}`; // 끝 = trialTo, 없으면 시작 + 3주 (check AE 권장 6)
    }
  }
  return out;
}

/** 주차별 진단을 몇 주 썼나 (별지 2의 주차 줄 + 예전 학생 기록 type diagnosis) */
export const weeksWritten = (st: PartState[], oldDiagnosisRecords = 0) =>
  Math.min(3, st.filter(p => /^w/.test(p.id) && p.written).length + oldDiagnosisRecords);

export const trialHref = (studentId: string, part?: TrialPart | null) => `/students/${studentId}?form=trial${part ? `&part=${part}` : ''}`;
