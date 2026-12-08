import { test } from 'node:test';
import assert from 'node:assert/strict';
import { channelName, lateSubscription } from './realtimeChannel.ts';

test('채널 이름은 호출마다 다르다 (같은 topic 채널을 돌려받지 않게)', () => {
  const names = new Set(Array.from({ length: 50 }, () => channelName('hub_kv')));
  assert.equal(names.size, 50);
  for (const n of names) assert.match(n, /^hub_kv:.+/);
});

test('crypto.randomUUID가 없으면 시간 + 난수로', () => {
  const a = channelName('hub_kv', () => undefined), b = channelName('hub_kv', () => undefined);
  assert.notEqual(a, b);
  assert.match(a, /^hub_kv:[0-9a-z]+-[0-9a-z]+$/);
});

// 가짜 Supabase: 같은 이름이면 남아 있는 채널을 돌려주고, 이미 subscribe된 채널에 .on을 걸면 던진다 (realtime-js 2.x와 같은 동작)
function fakeClient() {
  const channels = new Map<string, { joined: boolean; removed: boolean }>();
  return {
    channels,
    channel(name: string) {
      const ch = channels.get(name) || { joined: false, removed: false };
      channels.set(name, ch);
      const api = {
        on() { if (ch.joined) throw new Error('cannot add `postgres_changes` callbacks for realtime:hub_kv after `subscribe()`.'); return api; },
        subscribe() { ch.joined = true; return api; },
        _ch: ch,
      };
      return api;
    },
    removeChannel(api: { _ch: { removed: boolean } }) { api._ch.removed = true; }, // 실제로는 비동기로 지워져 맵에 잠시 남는다
  };
}
const sub = (c: ReturnType<typeof fakeClient>, name: string) => { const ch = c.channel(name).on().subscribe(); return () => c.removeChannel(ch); };

test('고정 이름이면 정리 직후 다시 구독할 때 던진다 (재현) · 고유 이름이면 던지지 않는다', () => {
  const c = fakeClient();
  const stop = sub(c, 'hub_kv'); stop();
  assert.throws(() => sub(c, 'hub_kv'), /after `subscribe\(\)`/);
  const c2 = fakeClient();
  const stop2 = sub(c2, channelName('hub_kv')); stop2();
  assert.doesNotThrow(() => sub(c2, channelName('hub_kv')));
});

test('정리(cleanup) 뒤에 늦게 걸린 구독은 바로 풀린다', () => {
  const c = fakeClient();
  const late = lateSubscription();
  late.cancel(); // staffId가 바뀌어 effect 정리가 먼저 돈다
  assert.equal(late.cancelled, true);
  const name = channelName('hub_kv');
  late.set(sub(c, name)); // loadCloud가 끝난 뒤 늦게 구독
  assert.equal(c.channels.get(name)!.removed, true);
});

test('정리 전에 걸린 구독은 정리 때 풀린다', () => {
  const c = fakeClient();
  const late = lateSubscription();
  const name = channelName('hub_kv');
  late.set(sub(c, name));
  assert.equal(c.channels.get(name)!.removed, false);
  late.cancel();
  assert.equal(c.channels.get(name)!.removed, true);
});
