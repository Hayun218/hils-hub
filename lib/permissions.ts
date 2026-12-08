// 교직원 권한. 사용자는 세 종류 (사용자 결정 2026-12-02): 관리자(운영자) = 교사 권한 전부 + 계정 · 권한 관리(admin),
// 교사 = admin을 뺀 모든 권한(새 교사 계정의 기본값, 관리자가 사람마다 끌 수는 있다), 학생 = 본인 화면만.
import type { Account, Permission } from './types';
import { HOMEROOM_ON } from './homeroomSwitch.ts';

export const PERMISSIONS: { key: Permission; label: string; desc: string }[] = [
  { key: 'admin', label: '관리자', desc: '가입 승인, 권한 부여 (모든 권한 포함)' },
  { key: 'hakchik', label: '학칙 편집', desc: '학칙 원문 수정. 개정 승인은 제5조 절차를 따른다' },
  { key: 'students', label: '학생 관리', desc: HOMEROOM_ON ? '학생 추가, 상태·담임 변경' : '학생 추가, 상태 변경' },
  { key: 'private', label: '비공개 기록 열람', desc: '지도 사유·지도 면담 (제38조 제2항)' },
  { key: 'accounting', label: '회계 승인', desc: '구입 신청 승인·반려' },
  { key: 'schedule', label: '시간표·당번표', desc: '시간표·당번표 생성과 확정' },
];

/** 새 교사 계정의 기본 권한: 계정 · 권한 관리(admin)만 빼고 모두 */
export const TEACHER_PERMISSIONS: Permission[] = PERMISSIONS.filter(p => p.key !== 'admin').map(p => p.key);

/** 승인 대기·거절 계정은 아무 권한도 없다. 관리자는 모든 권한을 가진다. */
export function can(a: Account | null | undefined, p: Permission): boolean {
  if (!a || a.status !== '승인') return false;
  return a.permissions.includes('admin') || a.permissions.includes(p);
}
