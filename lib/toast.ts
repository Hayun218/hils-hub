import { UNDO } from './messages.ts';
// 잠깐 알리는 결과 (토스트): 화면 아래 가운데에 3초. 브라우저 alert 대신 쓴다.
// 지우기 · 여러 줄 한꺼번에 바꾸기는 알림에 "되돌리기"를 단다(action, 6초). 되돌리기를 만들 수 없을 때만 화면 안 확인 창(ConfirmDialog) — 브라우저 confirm은 쓰지 않는다 (오더 U 패턴 5)
export type ToastTone = 'info' | 'ok' | 'error';
export interface ToastAction { label: string; run: () => void }
export interface ToastItem { id: number; text: string; tone: ToastTone; action?: ToastAction }

let seq = 0;
export function toast(text: string, tone: ToastTone = 'info', action?: ToastAction) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<ToastItem>('hils-toast', { detail: { id: ++seq, text, tone, action } }));
}
/** 지운 뒤 되돌리기 알림: "○○을 지웠습니다 [되돌리기]" → 되돌리면 "되돌렸습니다" */
export function undoToast(text: string, undo: () => void) {
  toast(text, 'ok', { label: UNDO, run: () => { undo(); toast('실행을 취소했습니다', 'ok'); } });
}
