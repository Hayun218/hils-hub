// 교직원 권한. 사용자는 세 종류 (사용자 결정 2026-12-02): 관리자(운영자) = 모든 권한 + 계정 · 권한 관리(admin),
// 교직원 = 역할(학교장 · 교사 · 파트 교사 · 보조 직원, 하윤 2026-12-09)의 기본 권한에서 시작해 관리자가 칸별로 바꾼다, 학생 = 본인 화면만.
import type { Account, Permission, StaffAccountRole, Teacher } from './types';
import { STAFF_ROLES } from './types.ts';
export { STAFF_ROLES };
export type { StaffAccountRole };
import { HOMEROOM_ON } from './homeroomSwitch.ts';

export const PERMISSIONS: { key: Permission; label: string; desc: string }[] = [
  { key: 'admin', label: '관리자', desc: '모든 권한 포함 + 관리자 계정 · 관리자 표시 · 완전 삭제(계정 · 교직원)' },
  { key: 'accounts', label: '계정 관리', desc: '계정 만들기 · 승인 · 역할 · 권한 (관리자 계정 · 관리자 표시 · 완전 삭제는 제외)' },
  { key: 'hakchik', label: '학칙 편집', desc: '학칙 원문 수정. 개정 승인은 제5조 절차를 따른다' },
  { key: 'students', label: '학생 관리', desc: HOMEROOM_ON ? '학생 추가, 상태·담임 변경' : '학생 추가, 상태 변경' },
  { key: 'private', label: '비공개 기록 열람', desc: '지도 사유·지도 면담 (제38조 제2항)' },
  { key: 'certificates', label: '학생 증명서 발급', desc: '학생 재학 · 졸업 · 수료 · 성적 증명서 승인 · 발급' },
  { key: 'accounting', label: '회계 승인', desc: '구입 신청 승인·반려, 수납 · 청구 · 장학' },
  { key: 'schedule', label: '시간표·당번표', desc: '시간표·당번표 생성과 확정' },
];

/** 역할별 기본 권한과 고를 때 보이는 설명 (관리자 admin은 어느 역할에도 넣지 않는다. 장학은 회계 승인에 포함) */
const ROLE_DEFAULTS: Record<StaffAccountRole, { permissions: Permission[]; desc: string }> = {
  관리자: { permissions: ['admin'], desc: '모든 권한 · 완전 삭제' },
  학교장: { permissions: ['private', 'accounting', 'students', 'schedule', 'hakchik', 'accounts', 'certificates'], desc: '비공개 기록 · 회계 · 학생 관리 · 시간표 · 학칙 편집 · 계정 관리 · 증명서' },
  교사: { permissions: ['private', 'accounting', 'students', 'schedule', 'certificates'], desc: '비공개 기록 · 회계 · 학생 관리 · 시간표 · 학생 증명서' },
  '파트 교사': { permissions: ['private', 'students', 'schedule'], desc: '비공개 기록 · 학생 관리 · 시간표, 회계 제외' },
  '보조 직원': { permissions: ['students'], desc: '학생 관리 · 성적 기입, 비공개 기록 · 회계 제외' },
};
export const permissionsForRole = (role: StaffAccountRole): Permission[] => [...ROLE_DEFAULTS[role].permissions];
export const roleDesc = (role: StaffAccountRole) => ROLE_DEFAULTS[role].desc;
export const isStaffRole = (v: unknown): v is StaffAccountRole => typeof v === 'string' && (STAFF_ROLES as readonly string[]).includes(v);

/** 승인 대기·거절 계정은 아무 권한도 없다. 관리자는 모든 권한을 가진다. */
export function can(a: Account | null | undefined, p: Permission): boolean {
  if (!a || a.status !== '승인') return false;
  return a.permissions.includes('admin') || a.permissions.includes(p);
}

/** 쿼터 공통 목표(B-63) 수정: 관리자 + 풀타임 교사만 (개발자 결정 12/10). 계정 역할 관리자 · 학교장 · 교사, 또는 관리자 표시(admin).
 *  파트 교사 · 보조 직원 · 역할 미정 · 학생 계정은 못 고친다. 화면 단추와 저장 함수(store.saveCommonGoals)가 같이 본다 (DB 권한은 B-58) */
export const COMMON_GOAL_ROLES: StaffAccountRole[] = ['관리자', '학교장', '교사'];
export function canEditCommonGoals(a: Pick<Account, 'status' | 'permissions' | 'staffRole' | 'role'> | null | undefined): boolean {
  if (!a || a.status !== '승인' || a.role === 'student') return false;
  return a.permissions.includes('admin') || (!!a.staffRole && COMMON_GOAL_ROLES.includes(a.staffRole));
}

/** 그 계정을 고칠 수 있는가: 관리자는 모두, 계정 관리 권한은 관리자 계정이 아닌 계정만 */
export function canEditAccount(me: Account | null | undefined, target: Account): boolean {
  if (can(me, 'admin')) return true;
  return can(me, 'accounts') && !target.permissions.includes('admin');
}
/** 그 권한 칸을 켜고 끌 수 있는가: 관리자 표시는 관리자만, 그 밖은 계정 관리 권한 */
export function canGrant(me: Account | null | undefined, p: Permission): boolean {
  return p === 'admin' ? can(me, 'admin') : can(me, 'accounts');
}
/** 그 역할을 줄 수 있는가: 관리자 역할은 관리자만, 그 밖 역할은 계정 관리 권한 */
export function canAssignRole(me: Account | null | undefined, role: StaffAccountRole | string): boolean {
  return role === '관리자' ? can(me, 'admin') : can(me, 'accounts');
}
/** 증명서 신청 승인 · 발급: 학생 증명서 = 학생 증명서 발급 권한(교사 · 학교장 기본), 교직원 증명서 = 계정 관리 권한(학교장 기본). 관리자는 모두 */
export function canApproveCert(me: Account | null | undefined, kind: 'student' | 'staff'): boolean {
  return kind === 'student' ? can(me, 'certificates') : can(me, 'accounts');
}
/** 교직원과 같은 이름(공백 무시)의 연결 안 된 교직원 계정이 정확히 하나면 그 계정 (연결은 사람이 「연결」을 눌러야 한다, 자동 연결 없음).
 *  teacherId가 들어 있는 계정은 그 교직원이 명단에 없어도 제안하지 않는다(인수 시험 계약) */
export function suggestLink(teacher: Pick<Teacher, 'id' | 'name'>, accounts: Account[], _teachers?: Pick<Teacher, 'id'>[]): Account | undefined {
  const key = (x: string) => x.replace(/\s+/g, '');
  if (!key(teacher.name || '')) return undefined;
  const hits = accounts.filter(a => a.role === 'staff' && !a.teacherId && key(a.name) === key(teacher.name));
  return hits.length === 1 ? hits[0] : undefined;
}
/** 계정의 교직원(읽기 전용, 저장값은 바꾸지 않음): 저장된 teacherId가 명단에 있으면 그것, 아니면 이름(공백 무시)이 같은 교직원이 정확히 한 명일 때 그 id.
 *  accounts를 주면 다른 계정이 이미 저장 연결한 교직원은 추정 후보에서 뺀다(suggestLink와 같은 규칙) */
export function resolveTeacherId(account: Pick<Account, 'name' | 'teacherId'> & { id?: string }, teachers: Pick<Teacher, 'id' | 'name'>[], accounts?: Pick<Account, 'id' | 'teacherId'>[]): string | undefined {
  if (account.teacherId && teachers.some(t => t.id === account.teacherId)) return account.teacherId;
  const key = (x: string) => (x || '').replace(/\s+/g, '');
  if (!key(account.name)) return undefined;
  const taken = new Set((accounts || []).filter(a => a.id !== account.id && a.teacherId).map(a => a.teacherId));
  const hits = teachers.filter(t => key(t.name) === key(account.name) && !taken.has(t.id));
  return hits.length === 1 ? hits[0].id : undefined;
}
