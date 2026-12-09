// 확인 창 · 결과 알림 문구 한 벌 (오더 AE 추가, 하윤 12/8). 화면은 문구를 직접 쓰지 않고 여기서 가져다 쓴다.
// 규칙: 제목은 잃는 것 · 하는 일을 묻는 문장 "~하시겠습니까?", 본문은 결과 한 줄 "~합니다 / ~됩니다".
// 단추는 두 벌뿐 (하윤 12/8): 무엇인가 사라지는 창 = 취소 / 삭제(빨강), 그 밖의 확인 = 취소 / 확인(deep). 왼쪽은 늘 취소.
//       "버리고 · 그만 · 닫을까요 · ~할까요 · 정말 · 예 / 아니오"는 쓰지 않는다. 빨강(danger)은 글자가 "삭제"인 단추에만 (manager 12/8 수정).
//       알림은 "○○을(를) 저장했습니다 / 삭제했습니다 / 승인했습니다 / 반려했습니다", 되돌리기는 "실행 취소".
// 지우기: 되돌릴 수 있으면 묻지 않고 지운 뒤 알림에 "실행 취소"(undoToast), 되돌릴 수 없으면 취소 / 삭제 창 (manager 12/8 결정).
// 학생 화면은 학생 말투(STUDENT_*)를 쓰되 단추 낱말 짝은 같다.

export interface AskSpec {
  title: string;
  body?: string;
  ok: string;
  cancel: string;
  danger?: boolean;
}

/** 받침이 있으면 a, 없으면 b (한글 끝 글자 기준, 한글이 아니면 b) */
function josa(word: string, a: string, b: string, rieulAsNone = false) {
  const ch = word.replace(/[\s'"’”」』)\]]+$/, '').slice(-1); // 따옴표 · 괄호 뒤는 그 앞 글자로
  if (rieulAsNone && (ch.charCodeAt(0) - 0xac00) % 28 === 8) return b; // ㄹ 받침 + (으)로 → 로
  const code = ch.charCodeAt(0) - 0xac00;
  if (code < 0 || code > 11171) return b;
  return code % 28 ? a : b;
}
/** "기록" → "기록을", "운영안" → "운영안을", "학교" → "학교를" */
export const eul = (w: string) => `${w}${josa(w, '을', '를')}`;
/** "발송" → "발송으로", "검토 완료" → "검토 완료로", "서울" → "서울로" */
export const ro = (w: string) => `${w}${josa(w, '으로', '로', true)}`;

// ── 확인 창 ──────────────────────────────────────────────
/** 적는 중 떠나기 (메뉴 · 탭 · 뒤로 · 이전 / 다음 · 창 닫기). 제목은 잃게 되는 것을 묻는다 (manager 12/8 수정, 하윤)
 *  - 새로 쓰던 것(저장된 적 없음): 삭제(빨강)
 *  - 저장된 기록을 고치던 중: 변경 사항 삭제 — 저장된 기록은 그대로 (단추는 둘 다 취소 / 삭제) */
export const ASK_DISCARD_NEW: AskSpec = { title: '작성 중인 내용을 삭제하시겠습니까?', body: '저장하지 않은 내용은 복구할 수 없습니다.', cancel: '취소', ok: '삭제', danger: true };
export const ASK_DISCARD_EDIT: AskSpec = { title: '변경 사항을 삭제하시겠습니까?', body: '저장된 기록은 그대로 유지됩니다.', cancel: '취소', ok: '삭제', danger: true };
export const STUDENT_ASK_DISCARD_NEW: AskSpec = { title: '쓰던 내용을 삭제해요.', body: '저장하지 않은 내용은 복구할 수 없어요.', cancel: '취소', ok: '삭제', danger: true };
export const STUDENT_ASK_DISCARD_EDIT: AskSpec = { title: '고친 내용을 삭제해요.', body: '저장된 내용은 그대로예요.', cancel: '취소', ok: '삭제', danger: true };
export const leaveSpec = (editing: boolean, student = false): AskSpec =>
  student ? (editing ? STUDENT_ASK_DISCARD_EDIT : STUDENT_ASK_DISCARD_NEW) : editing ? ASK_DISCARD_EDIT : ASK_DISCARD_NEW;

/** 지우기. undoable = 실행 취소가 있으면 본문 없음. extra = 함께 지워지는 것 한 줄 */
export const askRemove = (what: string, o: { undoable?: boolean; extra?: string } = {}): AskSpec => ({
  title: `${eul(what)} 삭제하시겠습니까?`,
  body: o.undoable ? o.extra : ['삭제한 뒤에는 복구할 수 없습니다.', o.extra].filter(Boolean).join(' '),
  cancel: '취소', ok: '삭제', danger: true,
});
export const studentAskRemove = (what: string, extra?: string): AskSpec => ({
  title: `${eul(what)} 삭제해요.`, body: ['삭제하면 복구할 수 없어요.', extra].filter(Boolean).join(' '), cancel: '취소', ok: '삭제', danger: true,
});

/** 덮어쓰기 · 다시 가져오기 · 처음 값으로 되돌리기 */
export const askOverwrite = (what: string, body = '기존 내용이 새 값으로 바뀝니다.'): AskSpec => ({ title: `${eul(what)} 덮어쓰시겠습니까?`, body, cancel: '취소', ok: '확인' });

/** 잠기는 일 (확정 · 승인 · 발급 · 마감). verb는 명사형 동작(확정 · 발급 · 마감 …), body는 풀 수 있는지 사실대로 */
export const askLock = (what: string, verb = '확정', body = `${verb} 후에는 수정할 수 없습니다.`): AskSpec => ({ title: `${eul(what)} ${verb}하시겠습니까?`, body, cancel: '취소', ok: '확인' });

/** 반려 */
export const askReject = (what: string, body = '반려 사유는 신청자에게 표시됩니다.'): AskSpec => ({ title: `${eul(what)} 반려하시겠습니까?`, body, cancel: '취소', ok: '확인' });

/** 새 줄: 표에 없는 일 (만들기 · 채택 · 올리기 · 바꾸기 · 빼기 등). action은 뜻 기록용 — 단추는 사라지는 일이면 삭제, 아니면 확인 */
export const askDo = (title: string, action: string, body?: string): AskSpec => (action === '삭제' ? { title, body, cancel: '취소', ok: '삭제', danger: true } : { title, body, cancel: '취소', ok: '확인' });

// ── 결과 알림 ────────────────────────────────────────────
export const done = {
  saved: (what: string) => `${eul(what)} 저장했습니다`,
  removed: (what: string) => `${eul(what)} 삭제했습니다`,
  approved: (what: string) => `${eul(what)} 승인했습니다`,
  rejected: (what: string) => `${eul(what)} 반려했습니다`,
  locked: (what: string, verb = '확정') => `${eul(what)} ${verb}했습니다`,
};
export const UNDO = '실행 취소';
/** 데이터가 오기 전 화면 자리 표시 (components/ui.tsx PageLoading) */
export const LOADING = '불러오는 중…';

// ── 휴대폰 학생 고르기 (components/ui.tsx StudentPicker) ──
export const PICKER = {
  title: '학생 고르기', findTitle: '학생 찾기',
  search: '이름 검색',
  prev: '이전 학생',
  next: '다음 학생',
  close: '닫기',
  empty: '조건에 맞는 학생이 없습니다. 반이나 이름을 바꿔 주세요.',
};

// ── 날짜 고르기 (components/ui.tsx DateNav) ──
export const DATE_NAV = {
  prev: '전날',
  next: '다음날',
  open: '날짜 고르기',
  prevMonth: '이전 달',
  nextMonth: '다음 달',
  today: '오늘',
  close: '닫기',
  clear: '지우기',
  year: '해',
  month: '달',
};

/** 통학 사유 (B-05: 드림 · 콜링 학생이 통학이면 학생 정보 수정에서 받는다, 학칙 제23조 기숙사제) */
export const COMMUTE = {
  label: '통학 사유',
  file: '근거 파일 (선택, PDF · 이미지)',
  need: '통학 사유를 적어 주세요.',
  fileErr: 'PDF나 이미지 파일만 올릴 수 있습니다.',
};
