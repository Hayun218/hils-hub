// 운영 모드 저장: HubState를 모음(key)마다 hub_kv 한 줄로 Supabase에 둔다 (supabase/hub_phase1.sql, hub_phase1b.sql).
// 비공개 기록은 `private:<id>` 한 줄씩 (lib/kv.ts). 저장할 때는 서버 값을 다시 읽어 3-way로 합친 뒤
// updated_at이 그대로일 때만 쓴다 (두 교사가 같은 날 출석을 찍어도 한쪽이 사라지지 않게).
import type { HubState } from './types';
import { FILE_BUCKET, supabase } from './supabase';
import { isPrivateKey, json, merge3, PRIVATE_PREFIX, snapshot, toStored, type Stored } from './kv';
import { channelName } from './realtimeChannel';

/** Supabase의 모든 모음을 읽는다 (RLS가 권한 없는 비공개 줄은 빼고 준다). 하나도 없으면 null (아직 올리기 전) */
export async function loadCloud(): Promise<Stored | null> {
  const { data, error } = await supabase!.from('hub_kv').select('key, value');
  if (error) throw error;
  if (!data?.length) return null;
  const st: Stored = Object.fromEntries(data.map(r => [r.key, r.value]));
  // 비공개 기록 열람 권한이 없으면 내용 없이 건수·단계만 받는다 (지도 단계 계산용, 제33조)
  const { data: idx } = await supabase!.rpc('hub_private_index');
  for (const r of (idx || []) as { key: string; student_id: string; type: string; date: string; kind: string | null; step: number | null }[]) {
    if (st[r.key]) continue;
    st[r.key] = {
      id: r.key.slice(PRIVATE_PREFIX.length), studentId: r.student_id, type: r.type, date: r.date, private: true, title: '비공개 기록', author: '',
      data: { stub: true, ...(r.kind ? { kind: r.kind } : {}), ...(r.step ? { step: r.step } : {}) },
    };
  }
  return st;
}

export { snapshot };

/**
 * 바뀐 모음만 올린다. local: 지금 화면(toStored), prev: 마지막으로 서버와 맞춘 스냅샷.
 * 돌려주는 것: 새 스냅샷과, 서버 값과 합쳐져 내 화면과 달라진 모음 (화면에 다시 반영해야 함).
 */
export async function pushChanged(local: Stored, prev: Record<string, string>) {
  const now = snapshot(local);
  const snap = { ...prev };
  const merged: Record<string, { base: unknown; value: unknown }> = {};
  const keys = new Set([...Object.keys(now), ...Object.keys(prev).filter(isPrivateKey)]);
  for (const k of keys) {
    if (prev[k] === now[k]) continue;
    if (isPrivateKey(k)) {
      // 비공개 기록 한 건 = 한 줄: 합칠 것 없이 넣기·고치기·지우기
      if (!(k in now)) {
        const { error } = await supabase!.from('hub_kv').delete().eq('key', k);
        if (error) throw error;
        delete snap[k];
        continue;
      }
      const row = { key: k, value: local[k], updated_at: new Date().toISOString() };
      const ins = k in prev ? null : await supabase!.from('hub_kv').insert(row);
      if (!ins || ins.error?.code === '23505') {
        const { error } = await supabase!.from('hub_kv').update({ value: row.value, updated_at: row.updated_at }).eq('key', k);
        if (error) throw error;
      } else if (ins.error) throw ins.error;
      snap[k] = now[k];
      continue;
    }
    const base = k in prev ? JSON.parse(prev[k]) : undefined;
    let done = false;
    for (let i = 0; i < 5 && !done; i++) {
      const { data: cur, error } = await supabase!.from('hub_kv').select('value, updated_at').eq('key', k).maybeSingle();
      if (error) throw error;
      const value = cur ? merge3(base, local[k], cur.value) : local[k];
      const ts = new Date().toISOString();
      if (cur) {
        const { data: upd, error: e } = await supabase!.from('hub_kv').update({ value, updated_at: ts }).eq('key', k).eq('updated_at', cur.updated_at).select('key');
        if (e) throw e;
        done = !!upd?.length;
      } else {
        const { error: e } = await supabase!.from('hub_kv').insert({ key: k, value, updated_at: ts });
        if (e && e.code !== '23505') throw e;
        done = !e;
      }
      if (done) {
        snap[k] = json(value);
        if (snap[k] !== now[k]) merged[k] = { base: local[k], value };
      }
    }
    if (!done) throw new Error('다른 사람과 동시에 저장이 겹쳤습니다. 잠시 뒤 다시 저장됩니다');
  }
  return { snap, merged };
}

/** 다른 사람이 바꾼 모음 받기 (value가 undefined면 그 줄이 지워진 것).
 *  채널 이름은 구독마다 다르게: 같은 이름이면 realtime-js가 아직 안 지워진(이미 subscribe된) 채널을 돌려줘 .on이 던진다 (lib/realtimeChannel.ts) */
export function subscribe(onChange: (key: string, value: unknown) => void) {
  const ch = supabase!.channel(channelName('hub_kv')).on('postgres_changes', { event: '*', schema: 'public', table: 'hub_kv' }, p => {
    if (p.eventType === 'DELETE') {
      const key = (p.old as { key?: string })?.key;
      if (key) onChange(key, undefined);
      return;
    }
    const row = (p.new || {}) as { key?: string; value?: unknown };
    if (row.key) onChange(row.key, row.value);
  }).subscribe();
  return () => { supabase!.removeChannel(ch); };
}

/** 이 브라우저(localhost:3000)에 쌓인 기록과 파일을 Supabase로 한 번에 올린다 (Supabase가 비어 있을 때) */
export async function uploadLocal(state: HubState, files: { id: string; blob: Blob }[], onStep?: (msg: string) => void) {
  onStep?.('기록 올리는 중…');
  const { snap } = await pushChanged(toStored(state), {});
  let n = 0;
  for (const f of files) {
    onStep?.(`파일 올리는 중… ${++n}/${files.length}`);
    const { error } = await supabase!.storage.from(FILE_BUCKET).upload(f.id, f.blob, { upsert: true, contentType: f.blob.type || 'application/octet-stream' });
    if (error) throw new Error(`${f.id}: ${error.message}`);
  }
  return { files: files.length, snap };
}
