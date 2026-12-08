// Supabase Realtime 구독을 안전하게 거는 작은 도구 (lib/cloudSync.ts · lib/store.tsx가 쓴다, 시험은 lib/realtimeChannel.test.ts).
// realtime-js는 같은 이름(topic)의 채널이 남아 있으면 새로 만들지 않고 그 채널을 돌려준다. 그 채널이 이미 subscribe된 뒤라면
// .on('postgres_changes', …)가 "cannot add postgres_changes callbacks … after subscribe()"를 던진다 (운영 휴대폰에서 연결 오류 표시).
// → ① 구독마다 고유한 채널 이름 ② 정리(cleanup) 뒤에 늦게 걸린 구독은 바로 푼다.

/** 구독마다 다른 채널 이름. postgres_changes는 이름과 상관없이 table 필터로 받는다 */
export function channelName(base: string, uuid: () => string | undefined = () => globalThis.crypto?.randomUUID?.()): string {
  const id = uuid() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${base}:${id}`;
}

/** 비동기로 구독을 거는 effect용: cancel() 뒤에 set()으로 들어온 구독 해제 함수는 곧바로 부른다 */
export function lateSubscription() {
  let cancelled = false;
  let stop: () => void = () => {};
  return {
    get cancelled() { return cancelled; },
    set(s: () => void) { if (cancelled) s(); else stop = s; },
    cancel() { cancelled = true; stop(); stop = () => {}; },
  };
}
