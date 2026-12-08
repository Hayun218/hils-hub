'use client';
// 토스트 표시: lib/toast의 toast()가 보낸 알림을 아래 가운데에 쌓아 보여 준다 (오류는 5초, 나머지 3초, 되돌리기가 있으면 6초).
// 되돌리기 알림 (오더 U 패턴 5, check U1 반드시 2): 떠 있는 동안 Ctrl/Cmd+Z로 가장 최근 것을 실행(글 칸에 포커스가 있으면 빼고),
// 알림에 마우스 · 포커스가 있으면 시간을 멈춘다 — 키보드로 지운 뒤에도 되돌릴 수 있게.
import { UNDO } from '@/lib/messages';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ToastItem } from '@/lib/toast';

const life = (t: ToastItem) => (t.action ? 6000 : t.tone === 'error' ? 5000 : 3000);
const isTyping = (el: Element | null) => !!el && (el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement || (el instanceof HTMLInputElement && !['button', 'checkbox', 'radio', 'submit'].includes(el.type)) || (el as HTMLElement).isContentEditable);

export default function Toaster() {
  const [items, setItems] = useState<ToastItem[]>([]);
  const timers = useRef(new Map<number, number>());
  const paused = useRef(false);
  const itemsRef = useRef<ToastItem[]>([]);
  itemsRef.current = items;
  const drop = useCallback((id: number) => {
    window.clearTimeout(timers.current.get(id)); timers.current.delete(id);
    setItems(xs => xs.filter(x => x.id !== id));
  }, []);
  const arm = useCallback((t: ToastItem) => {
    window.clearTimeout(timers.current.get(t.id));
    timers.current.set(t.id, window.setTimeout(() => drop(t.id), life(t)));
  }, [drop]);
  const pause = () => { paused.current = true; timers.current.forEach(h => window.clearTimeout(h)); timers.current.clear(); };
  const resume = () => { paused.current = false; itemsRef.current.forEach(arm); };
  const run = useCallback((t: ToastItem) => { t.action?.run(); drop(t.id); }, [drop]);

  useEffect(() => {
    const on = (e: Event) => {
      const t = (e as CustomEvent<ToastItem>).detail;
      setItems(xs => [...xs.slice(-2), t]);
      if (!paused.current) arm(t);
    };
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.key.toLowerCase() !== 'z' || !(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
      if (isTyping(document.activeElement)) return; // 글 칸의 실행 취소는 그 칸 몫
      const last = [...itemsRef.current].reverse().find(x => x.action?.label === UNDO); // 되돌리기만 ("입학 처리" 같은 다음 할 일 단추는 키로 실행하지 않는다)
      if (!last) return;
      e.preventDefault();
      run(last);
    };
    window.addEventListener('hils-toast', on);
    window.addEventListener('keydown', key);
    return () => { window.removeEventListener('hils-toast', on); window.removeEventListener('keydown', key); };
  }, [arm, run]);
  if (!items.length) return null;
  return (
    <div className="toaster no-print" role="status" aria-live="polite" onMouseEnter={pause} onMouseLeave={resume} onFocus={pause} onBlur={resume}>
      {items.map(t => (
        <div key={t.id} className={`toast ${t.tone}`} onClick={() => drop(t.id)}>
          <span className="toast-icon" aria-hidden>{t.tone === 'error' ? '!' : t.tone === 'ok' ? '✓' : 'i'}</span>
          <span>{t.text}</span>
          {t.action && <button type="button" className="toast-action" aria-keyshortcuts={t.action.label === UNDO ? 'Control+Z Meta+Z' : undefined} title={t.action.label === UNDO ? 'Ctrl/⌘+Z' : undefined} onClick={e => { e.stopPropagation(); run(t); }}>{t.action.label}</button>}
        </div>
      ))}
    </div>
  );
}
