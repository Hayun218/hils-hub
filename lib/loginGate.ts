// 로그인 확인 (B-48): 고른 역할 · 계정 상태로 막을지 정하고, 확인 중에는 인증 이벤트를 화면에 반영하지 않는다.
// React 없는 순수 모듈 (node --test로 시험).
import type { AccountStatus } from './types.ts';

export type LoginRole = 'staff' | 'student';
export interface LoginRefusal { message: string; switchTo?: LoginRole }

/** 로그인을 막을 이유. 막지 않으면 null. as가 없으면 역할은 보지 않는다. role이 비어 있으면 교직원. */
export function loginRefusal(profile: { role?: LoginRole; status: AccountStatus } | null, as?: LoginRole): LoginRefusal | null {
  if (!profile) return { message: '계정 정보가 없습니다. 관리자에게 문의해 주세요' };
  const role: LoginRole = profile.role || 'staff';
  if (as && role !== as) {
    return role === 'student'
      ? { message: '학생 계정입니다. "학생"을 골라 로그인해 주세요', switchTo: 'student' }
      : { message: '교직원 계정입니다. "교직원"을 골라 로그인해 주세요', switchTo: 'staff' };
  }
  if (profile.status === '대기') return { message: '관리자 승인을 기다리는 중입니다' };
  if (profile.status === '거절') return { message: '가입이 승인되지 않았습니다. 관리자에게 문의해 주세요' };
  return null;
}

/** 로그인 확인 중 인증 이벤트 막기(begin/end, 중첩 가능) + 늦게 끝난 불러오기 버리기(ticket/current) */
export function createLoginGate() {
  let depth = 0;
  let last = 0;
  return {
    begin() { depth++; },
    end() { if (depth > 0) depth--; },
    blocked() { return depth > 0; },
    ticket() { return ++last; },
    current(n: number) { return n === last; },
  };
}
