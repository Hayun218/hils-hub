// 창을 닫을 때 "적어 둔 내용이 사라집니다" 물을지 (components/DiscardAsk.tsx · components/ui.tsx backdropClose, 모든 .modal-bg).
// 예전 검사는 칸의 value와 defaultValue를 견줬는데, React가 값을 쥔 칸은 defaultValue도 같이 바뀌어 한 번도 묻지 않았다 (check 12:28).
// 지금: 창 안 칸에 처음 포커스가 갈 때의 값을 적어 두고(openValue) 지금 값과 견준다 → 창마다 손대지 않는다.
//  - 열 때부터 값이 차 있는 고치기 창을 그냥 닫으면: 같은 값이라 안 묻는다
//  - 고쳤다가 원래 값으로 되돌리면: 안 묻는다
//  - 글 칸만 본다(글 · 숫자 · 날짜 · 메일 · 전화 · 주소). 고르기(select) · 체크 · 라디오는 다시 고르기 쉬워 묻지 않는다 (dev 결정)
//  - 칸을 떠날 때 저장하는 창(교직원 상세, CellInput은 blur에 저장)은 창에 data-autosave를 둔다 → 묻지 않는다 (check 12:42).
//    바깥 · 닫기는 누르는 순간 칸이 포커스를 잃어 저장되고, Esc는 Shell이 먼저 blur한 뒤 닫는다 (check 12:49)
//  - 창을 닫지 않고 저장하는 단추가 있으면 저장 성공 때 rebase(창)로 기준 값을 지금 값으로 다시 잡는다(components/ui.tsx rebaseOpenValues)
//  - 창을 닫는 단추: 글자 "닫기 · 취소", aria-label "닫기", 또는 data-close 표시. ×는 이 앱에서 거의 "항목 빼기"라 글자로 받지 않는다 (check 12:49) —
//    창을 닫는 ×나 "돌아가기" 같은 글자는 aria-label="닫기" 또는 data-close를 단다

/** 묻는 대상 칸인가 */
export function isWritingField(tag: string, type: string | null | undefined): boolean {
  const t = tag.toLowerCase();
  if (t === 'textarea') return true;
  if (t !== 'input') return false;
  return ['', 'text', 'number', 'email', 'tel', 'url', 'date', 'datetime-local', 'time', 'month'].includes((type || '').toLowerCase());
}

/** 이 칸을 고쳤나: 창을 연 뒤 처음 포커스 때 값(openValue)이 없으면 손대지 않은 칸 */
export function fieldChanged(value: string, openValue: string | undefined): boolean {
  if (openValue === undefined) return false;
  if (!value.trim() && !openValue.trim()) return false;
  return value !== openValue;
}

/** 창을 닫는 단추인가 (닫기 · 취소 · aria-label 닫기 · data-close). 묻는 창 자체의 단추는 부르는 쪽이 뺀다 */
export function isCloseButton(text: string, ariaLabel?: string | null, dataClose?: boolean): boolean {
  const t = text.replace(/\s+/g, ' ').trim();
  return !!dataClose || ['닫기', '취소'].includes(t) || ariaLabel === '닫기';
}

/** 저장한 뒤: 창 안 글 칸의 기준 값을 지금 값으로 (다음 닫기에서 묻지 않게) */
export function rebase(fields: { value: string; dataset: { openValue?: string } }[]): void {
  for (const f of fields) f.dataset.openValue = f.value;
}
