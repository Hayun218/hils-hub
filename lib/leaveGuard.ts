'use client';
// 화면을 떠날 때 묻기 (오더 AE check 반드시 1): 작성 중이면 앱 안 이동도 같은 확인 창(askDiscard, 문구 lib/messages ASK_LEAVE)으로.
// - 새로 고침 · 창 닫기: 브라우저 기본 경고(beforeunload)
// - 왼쪽 메뉴 · 위쪽 탭 · 화면 안 링크(<a>): 누르는 순간 가로채 묻고, 버리면 그 주소로
// - 브라우저 뒤로: 같은 주소 줄을 하나 더 쌓아 두고(뒤로를 받으면 다시 쌓음) 묻고, 버리면 실제로 뒤로
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { askDiscard } from '@/components/ui';

const MARK = '__leaveGuard';

/** 같은 앱 안 주소로 가는 일반 클릭인지 (새 탭 · 내려받기 · 다른 사이트는 그대로) */
export function internalHref(a: HTMLAnchorElement | null, e: Pick<MouseEvent, 'button' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey'>, origin: string, here: string): string | null {
  if (!a || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return null;
  if (a.target && a.target !== '_self') return null;
  if (a.hasAttribute('download')) return null;
  const raw = a.getAttribute('href');
  if (!raw || raw.startsWith('#') || raw.startsWith('mailto:') || raw.startsWith('tel:')) return null;
  let url: URL;
  try { url = new URL(raw, origin + here); } catch { return null; }
  if (url.origin !== origin) return null;
  const next = url.pathname + url.search + url.hash;
  return next === here ? null : next;
}

/** editing = 저장된 기록을 고치던 중이면 true ("저장 안 함"), 새로 쓰던 것이면 false ("삭제") */
/** back: false = 브라우저 뒤로는 화면이 따로 받는다(양식 주소 lib/useFormRoute가 같은 확인 창으로 묻는다) */
export function useLeaveGuard(dirty: boolean, editing = false, { back = true }: { back?: boolean } = {}) {
  const router = useRouter();
  useEffect(() => {
    if (!dirty) return;
    const unload = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    const click = (e: MouseEvent) => {
      if (e.defaultPrevented) return;
      const a = (e.target as Element | null)?.closest?.('a') as HTMLAnchorElement | null;
      const here = location.pathname + location.search + location.hash;
      const href = internalHref(a, e, location.origin, here);
      if (!href) return;
      e.preventDefault();
      e.stopPropagation();
      askDiscard(() => { release(); router.push(href); }, editing);
    };
    // 뒤로: 같은 주소 줄 하나(표시 MARK)를 쌓아 두고, 그 줄이 빠지면(=뒤로) 다시 쌓고 묻는다
    let leaving = false;
    const arm = () => history.pushState({ ...(history.state || {}), [MARK]: true }, '', location.href);
    const pop = () => {
      if (leaving) return;
      if (history.state?.[MARK]) return; // 앞으로 가서 다시 표시 줄로 온 것
      arm();
      askDiscard(() => { leaving = true; release(); history.go(-2); }, editing);
    };
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      window.removeEventListener('beforeunload', unload);
      document.removeEventListener('click', click, true);
      window.removeEventListener('popstate', pop);
    };
    window.addEventListener('beforeunload', unload);
    document.addEventListener('click', click, true);
    if (back) { window.addEventListener('popstate', pop); if (!history.state?.[MARK]) arm(); }
    return () => {
      const wasArmed = !released && history.state?.[MARK];
      release();
      // 저장해서 글이 없어진 경우: 쌓아 둔 표시 줄을 걷는다(같은 주소라 화면은 그대로)
      if (wasArmed) { leaving = true; history.back(); }
    };
  }, [dirty, editing, back, router]);
}
