'use client';
// 창(.modal-bg)을 닫을 때 적어 둔 글이 사라지면 화면 안 창으로 묻는다 (규칙: lib/discard.ts).
// 세 길이 같은 검사 하나를 탄다: 바깥 누르기(components/ui.tsx backdropClose) · Esc(Shell이 맨 위 창에 바깥 누르기를 보냄) · 창 안 "닫기 · 취소"(또는 aria-label 닫기 · data-close) 단추(여기서 가로챔).
// 저장하고 닫는 길(저장 단추)은 묻지 않는다. "계속 쓰기"면 글 그대로, 포커스는 마지막 칸으로.
import { useEffect, useState } from 'react';
import { ConfirmDialog, DISCARD_EVENT, typedSinceOpen, type DiscardAsk } from './ui';
import { isCloseButton } from '@/lib/discard';

let lastField: HTMLElement | null = null;

export default function DiscardAskHost() {
  const [ask, setAsk] = useState<DiscardAsk | null>(null);
  useEffect(() => {
    // 창 안 칸에 처음 포커스가 갈 때의 값을 적어 둔다
    const focus = (e: FocusEvent) => {
      const el = e.target;
      if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) || !el.closest('.modal-bg')) return;
      if (el.dataset.openValue === undefined) el.dataset.openValue = el.value;
      lastField = el;
    };
    // 창 안 "닫기 · 취소"(또는 aria-label 닫기 · data-close): 고친 글이 있으면 멈추고 묻는다 (묻는 창 자체의 단추 · 이미 물은 단추는 그대로)
    const click = (e: MouseEvent) => {
      const btn = (e.target as HTMLElement | null)?.closest?.('button');
      if (!btn || btn.dataset.discardOk || btn.closest('.confirm-dialog')) return;
      const bg = btn.closest<HTMLElement>('.modal-bg');
      if (!bg || !isCloseButton(btn.innerText, btn.getAttribute('aria-label'), btn.hasAttribute('data-close')) || !typedSinceOpen(bg)) return;
      e.preventDefault(); e.stopPropagation();
      setAsk({ go: () => { btn.dataset.discardOk = '1'; btn.click(); delete btn.dataset.discardOk; } });
    };
    const on = (e: Event) => { e.preventDefault(); setAsk((e as CustomEvent<DiscardAsk>).detail); };
    document.addEventListener('focusin', focus, true);
    document.addEventListener('click', click, true);
    window.addEventListener(DISCARD_EVENT, on);
    return () => { document.removeEventListener('focusin', focus, true); document.removeEventListener('click', click, true); window.removeEventListener(DISCARD_EVENT, on); };
  }, []);
  if (!ask) return null;
  const stay = () => { setAsk(null); const f = lastField; if (f?.isConnected) setTimeout(() => f.focus(), 0); };
  return (
    // 화면 가운데 (아래 창과 위쪽이 겹쳐 보이지 않게, check 권장 1)
    <div className="discard-ask">
      <ConfirmDialog title="적어 둔 내용이 사라집니다" ok={ask.ok || '버리고 닫기'} cancel="계속 쓰기" danger onClose={stay} onOk={() => { setAsk(null); ask.go(); }}>
        <p>{ask.body || '닫으면 방금 적은 글이 저장되지 않습니다.'}</p>
      </ConfirmDialog>
    </div>
  );
}
