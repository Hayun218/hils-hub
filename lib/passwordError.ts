// 비밀번호 바꾸기 오류를 화면 문구로 (하윤 12/9: 현재 비밀번호와 같으면 한국어로 알림).
// Supabase AuthError: code 'same_password' 또는 영어 문장 "...different from the old password."
export const SAME_PASSWORD_MESSAGE = '현재 비밀번호와 같습니다. 다른 비밀번호를 넣어 주세요';

export function passwordErrorMessage(error: { code?: string; message?: string }): string {
  if (error.code === 'same_password' || /different from the old password/i.test(error.message || '')) return SAME_PASSWORD_MESSAGE;
  return error.message || '';
}
