// 잠깐 알리는 결과 (토스트): 화면 아래 가운데에 3초. 브라우저 alert 대신 쓴다.
// 되돌릴 수 없는 일의 확인은 그대로 confirm을 쓴다.
export type ToastTone = 'info' | 'ok' | 'error';
export interface ToastItem { id: number; text: string; tone: ToastTone }

let seq = 0;
export function toast(text: string, tone: ToastTone = 'info') {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<ToastItem>('hils-toast', { detail: { id: ++seq, text, tone } }));
}
