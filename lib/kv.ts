// hub_kv에 두는 모양 (브라우저·서버 공용, Supabase 호출 없음).
// - 비공개 기록(제38조 제2항: 지도 사유·지도 면담)은 records에 섞지 않고 한 건마다 `private:<id>` 한 줄로 둔다.
//   RLS가 이 줄을 '비공개 기록 열람' 권한자에게만 열어 준다 (supabase/hub_phase1b.sql).
// - 두 사람이 같은 모음을 고쳐도 한쪽이 사라지지 않도록 3-way 병합(merge3)을 쓴다.
import type { HubState, StudentRecord } from './types';

export const PRIVATE_PREFIX = 'private:';
export const isPrivateKey = (k: string) => k.startsWith(PRIVATE_PREFIX);
const SKIP = new Set(['source']); // 저장하지 않는 칸

export type Stored = Record<string, unknown>;

/** 화면 상태 → hub_kv 줄들 */
export function toStored(s: HubState): Stored {
  const out: Stored = {};
  for (const [k, v] of Object.entries(s)) {
    if (SKIP.has(k) || k === 'records') continue;
    out[k] = v ?? null;
  }
  const records = (s.records || []) as StudentRecord[];
  out.records = records.filter(r => !r.private);
  for (const r of records) if (r.private) out[PRIVATE_PREFIX + r.id] = r;
  return out;
}

/** hub_kv 줄들 → 화면 상태 (비공개 기록은 records에 다시 합친다) */
export function fromStored(st: Stored): Partial<HubState> {
  const out: Record<string, unknown> = {};
  const priv: StudentRecord[] = [];
  for (const [k, v] of Object.entries(st)) {
    if (isPrivateKey(k)) { if (v) priv.push(v as StudentRecord); } else out[k] = v;
  }
  out.records = [...((out.records as StudentRecord[] | undefined) || []), ...priv];
  return out as Partial<HubState>;
}

export const json = (v: unknown) => JSON.stringify(v ?? null);
export const snapshot = (st: Stored) => Object.fromEntries(Object.entries(st).map(([k, v]) => [k, json(v)]));

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const hasIds = (v: unknown): v is { id: string }[] => Array.isArray(v) && v.every(x => isObj(x) && typeof x.id === 'string');

export function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => deepEqual(x, b[i]));
  if (isObj(a) && isObj(b)) {
    const ka = Object.keys(a).filter(k => a[k] !== undefined);
    const kb = Object.keys(b).filter(k => b[k] !== undefined);
    return ka.length === kb.length && ka.every(k => deepEqual(a[k], b[k]));
  }
  return false;
}

/**
 * 3-way 병합: base(둘 다 마지막으로 본 값)에서 local(내 화면)과 remote(지금 서버)가 각각 바뀐 것을 합친다.
 * 객체는 칸마다, id가 있는 목록은 항목마다 합치고, 같은 칸을 둘 다 바꿨으면 내 것(local)을 둔다.
 */
export function merge3(base: unknown, local: unknown, remote: unknown): unknown {
  if (deepEqual(local, base)) return remote;
  if (deepEqual(remote, base) || deepEqual(local, remote)) return local;
  if (isObj(local) && isObj(remote) && (base === undefined || base === null || isObj(base))) {
    const b = (base || {}) as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const k of new Set([...Object.keys(local), ...Object.keys(remote)])) {
      const v = merge3(b[k], local[k], remote[k]);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  if (hasIds(local) && hasIds(remote) && (base === undefined || base === null || hasIds(base))) {
    const bm = new Map((base || []).map(x => [x.id, x]));
    const rm = new Map(remote.map(x => [x.id, x]));
    const lm = new Map(local.map(x => [x.id, x]));
    const out: unknown[] = [];
    for (const x of local) {
      const v = merge3(bm.get(x.id), x, rm.get(x.id));
      if (v !== undefined) out.push(v);
    }
    // 다른 사람이 새로 넣은 항목 (내가 지운 것은 다시 살리지 않는다)
    for (const x of remote) if (!lm.has(x.id) && !bm.has(x.id)) out.push(x);
    return out;
  }
  return local;
}

/** 지금 화면 상태에 서버에서 온 값을 합친다. changes: 모음마다 { base: 마지막으로 본 값, value: 서버 값 (undefined = 줄이 지워짐) } */
export function applyRemote(state: HubState, changes: Record<string, { base: unknown; value: unknown }>): HubState {
  const st = toStored(state);
  for (const [k, { base, value }] of Object.entries(changes)) {
    const v = merge3(base, st[k], value);
    if (v === undefined) delete st[k]; else st[k] = v;
  }
  return { ...state, ...fromStored(st) } as HubState;
}
