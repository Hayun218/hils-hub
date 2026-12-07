'use client';
// 토스트 표시: lib/toast의 toast()가 보낸 알림을 아래 가운데에 쌓아 보여 준다 (오류는 5초, 나머지 3초).
import { useEffect, useState } from 'react';
import type { ToastItem } from '@/lib/toast';

export default function Toaster() {
  const [items, setItems] = useState<ToastItem[]>([]);
  useEffect(() => {
    const on = (e: Event) => {
      const t = (e as CustomEvent<ToastItem>).detail;
      setItems(xs => [...xs.slice(-2), t]);
      setTimeout(() => setItems(xs => xs.filter(x => x.id !== t.id)), t.action ? 6000 : t.tone === 'error' ? 5000 : 3000); // 되돌리기가 있으면 6초
    };
    window.addEventListener('hils-toast', on);
    return () => window.removeEventListener('hils-toast', on);
  }, []);
  if (!items.length) return null;
  return (
    <div className="toaster no-print" role="status" aria-live="polite">
      {items.map(t => (
        <div key={t.id} className={`toast ${t.tone}`} onClick={() => setItems(xs => xs.filter(x => x.id !== t.id))}>
          <span className="toast-icon" aria-hidden>{t.tone === 'error' ? '!' : t.tone === 'ok' ? '✓' : 'i'}</span>
          <span>{t.text}</span>
          {t.action && <button type="button" className="toast-action" onClick={e => { e.stopPropagation(); t.action!.run(); setItems(xs => xs.filter(x => x.id !== t.id)); }}>{t.action.label}</button>}
        </div>
      ))}
    </div>
  );
}
