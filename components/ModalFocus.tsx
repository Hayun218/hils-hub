'use client';
// 창(.modal-bg) 포커스 규칙 한 곳 (오더 U 패턴 3-1 · 3-2, check 1차 (11) 등):
// ① 창이 열렸는데 포커스가 창 밖이면 첫 입력 칸(없으면 닫기 · 취소, 그것도 없으면 창 자체)으로 ② 창이 닫히면(닫기 · 바깥 · Esc · 버리고 닫기 · 저장 뒤) 연 단추로.
// 확인 창(.confirm-dialog)은 제 포커스(안전한 쪽)를 그대로 두고 ②만 한다. 화면마다 따로 만들지 않는다.
import { useEffect } from 'react';

const FIELD = 'input:not([type=hidden]):not([type=file]):not([disabled]), select:not([disabled]), textarea:not([disabled])';
const outside = (el: Element | null) => !el || el === document.body || !el.isConnected;

export default function ModalFocus() {
  useEffect(() => {
    // 최근 포커스 몇 개: 창 안 autoFocus가 창이 붙기 전에 포커스를 옮겨도 연 단추를 찾게
    const recent: HTMLElement[] = [];
    const open: { bg: HTMLElement; opener: HTMLElement | null }[] = [];
    const onFocus = (e: FocusEvent) => { if (e.target instanceof HTMLElement && recent[0] !== e.target) { recent.unshift(e.target); recent.length = Math.min(recent.length, 5); } };
    const bgsIn = (n: Node): HTMLElement[] => {
      if (!(n instanceof HTMLElement)) return [];
      return [...(n.matches('.modal-bg') ? [n] : []), ...n.querySelectorAll<HTMLElement>('.modal-bg')];
    };
    const mo = new MutationObserver(muts => {
      for (const m of muts) {
        for (const n of m.addedNodes) for (const bg of bgsIn(n)) {
          if (open.some(o => o.bg === bg)) continue;
          const opener = recent.find(x => !bg.contains(x) && x !== document.body) || null;
          open.push({ bg, opener });
          requestAnimationFrame(() => {
            if (!bg.isConnected || bg.contains(document.activeElement) || bg.querySelector('.confirm-dialog')) return;
            const box = bg.querySelector<HTMLElement>('.modal') || bg;
            // 입력 칸이 없는 창은 주요 단추가 아니라 "닫기 · 취소"(없으면 창 자체)로 — Enter 한 번에 배정 · 불러오기가 실행되지 않게 (오더 Y #17)
            const field = box.querySelector<HTMLElement>(FIELD);
            if (field) { field.focus({ preventScroll: true }); return; }
            const safe = [...box.querySelectorAll<HTMLElement>('button:not([disabled])')].find(b => /^(닫기|취소)$/.test(b.textContent?.trim() || ''));
            if (safe) { safe.focus({ preventScroll: true }); return; }
            if (!box.hasAttribute('tabindex')) box.setAttribute('tabindex', '-1');
            box.focus({ preventScroll: true });
          });
        }
      }
      // 닫힌 창: 포커스가 갈 곳을 잃었으면 연 단추로
      for (let i = open.length - 1; i >= 0; i--) {
        const o = open[i];
        if (o.bg.isConnected) continue;
        open.splice(i, 1);
        const opener = o.opener;
        requestAnimationFrame(() => { if (outside(document.activeElement) && opener?.isConnected) opener.focus({ preventScroll: true }); });
      }
    });
    document.addEventListener('focusin', onFocus, true);
    mo.observe(document.body, { childList: true, subtree: true });
    return () => { document.removeEventListener('focusin', onFocus, true); mo.disconnect(); };
  }, []);
  return null;
}
