// 교직원 재직 상태 (오더 S, 2026-12-05). 화면마다 따로 거르지 않고 이 함수들을 쓴다.
// - 이직 예정: 지금은 재직과 같게 동작(증명서 · 담임 · 시간표 · 로그인), 고르는 목록에 "(이직 예정)" 표시.
// - 예정일(leaveDate)이 있는 이직 예정은 그날까지 재직, 다음 날부터 퇴직 취급 — 저장 값은 바꾸지 않고 계산한다.
// - 퇴직: 새로 고르는 목록에서 빠진다. 저장된 기록의 이름은 그대로 보인다(teacherName은 퇴직자도 찾는다).
// - 예전 표시 Teacher.leaving(다음 학년도 이직 예정)도 이직 예정으로 읽는다.
import type { EmployStatus, HubState, StaffRole, Teacher } from './types';
import { HOMEROOM_ON } from './homeroomSwitch.ts';

const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
const addDays = (s: string, n: number) => {
  const d = new Date(`${s}T00:00:00`); d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export function effectiveStatus(t: Teacher, today: string): EmployStatus {
  const stored: EmployStatus = t.employStatus && t.employStatus !== '재직' ? t.employStatus : t.leaving ? '이직 예정' : t.employStatus || '재직';
  if (stored === '이직 예정' && t.leaveDate && today > t.leaveDate) return '퇴직';
  return stored;
}
export const isRetired = (t: Teacher, today: string) => effectiveStatus(t, today) === '퇴직';
export const isLeaving = (t: Teacher, today: string) => effectiveStatus(t, today) === '이직 예정';

/** 역할 표시 이름 (하윤 2026-12-08): 저장 값 '목사'는 그대로 두고 화면에는 "목사님"으로. 나머지는 그대로 */
export const roleLabel = (role?: StaffRole | string): string => role === '목사' ? '목사님' : role || '교사';

/** 새로 고르는 목록: 퇴직은 빼되, 지금 고른 값(keep)은 남겨 저장된 기록이 그대로 보이게 */
export function pickable(teachers: Teacher[], today: string, keep?: string | string[]): Teacher[] {
  const k = new Set(Array.isArray(keep) ? keep : keep ? [keep] : []);
  return teachers.filter(t => !isRetired(t, today) || k.has(t.id));
}

/** 새 기록의 기본 교사: 후보(내 연결 교사 → 담임 …)를 차례로 보고 퇴직이 아닌 첫 사람, 없으면 퇴직이 아닌 첫 교직원.
 *  pickable의 keep은 저장된 기록을 고칠 때만 쓰고, 새 기록 기본값은 이 함수로 (퇴직자가 말없이 들어가지 않게, check S R1) */
export function defaultTeacher(teachers: Teacher[], today: string, ...candidates: (string | undefined)[]): string {
  for (const id of candidates) {
    const t = id ? teachers.find(x => x.id === id) : undefined;
    if (t && !isRetired(t, today)) return t.id;
  }
  return teachers.find(t => !isRetired(t, today))?.id || '';
}

/** 고르는 목록의 이름: 이직 예정 · 퇴직이면 괄호로 */
export function optionLabel(t: Teacher, today: string): string {
  const s = effectiveStatus(t, today);
  return s === '이직 예정' || s === '퇴직' ? `${t.name} (${s})` : t.name;
}

/** 인사 표의 상태 글: "이직 예정 · 12/18까지", 지나면 "퇴직 (12/18)" */
export function statusLabel(t: Teacher, today: string): string {
  const s = effectiveStatus(t, today);
  if (s === '이직 예정') return t.leaveDate ? `이직 예정 · ${md(t.leaveDate)}까지` : '이직 예정';
  if (s === '퇴직') return t.leaveDate ? `퇴직 (${md(t.leaveDate)})` : '퇴직';
  return s;
}

/** 아직 남아 있는 배정 (자동으로 바꾸지 않고 알리기만) */
/** homeroomOn: 담임 스위치가 꺼져 있으면 학생에 남은 담임 값은 세지 않는다 (오더 Z) */
export function remaining(t: Teacher, hub: Pick<HubState, 'students' | 'timetable' | 'duties'>, homeroomOn = HOMEROOM_ON) {
  const homeroom = homeroomOn ? (hub.students || []).filter(s => s.homeroom === t.id && s.status === '재학').length : 0;
  const blocks = (hub.timetable || []).filter(b => b.teacher === t.id).length;
  const duties = (hub.duties || []).filter(d => d.owner === t.id).length;
  const parts = [homeroom && `담임 ${homeroom}명`, blocks && `시간표 블록 ${blocks}개`, duties && `정기 업무 ${duties}개`].filter(Boolean);
  const last = String(parts[parts.length - 1] || '');
  const c = last.charCodeAt(last.length - 1) - 0xac00;
  const ga = c >= 0 && c <= 11171 && c % 28 !== 0 ? '이' : '가'; // 받침이면 "이" (명이 · 개가)
  return { homeroom, blocks, duties, list: parts.join(' · '), ga, text: parts.length ? `${parts.join(' · ')}${ga} 남아 있음` : '' };
}

/** 인사 표 위 경고 한 줄 (역할 탭 담임 경고와 같은 말투). 퇴직 · 이직 예정이고 배정이 남아 있을 때만 */
export function remainingWarning(t: Teacher, hub: Pick<HubState, 'students' | 'timetable' | 'duties'>, today: string, homeroomOn = HOMEROOM_ON): string {
  const s = effectiveStatus(t, today);
  if (s !== '퇴직' && s !== '이직 예정') return '';
  const r = remaining(t, hub, homeroomOn);
  return r.list ? `${t.name} 선생님은 ${s === '퇴직' ? '퇴직했는데' : '이직 예정인데'} ${r.list}${r.ga} 남아 있습니다` : '';
}

/** 관리자 홈 할 일 "이직 예정 교직원의 담임 · 시간표 넘기기": 예정일 14일 전부터 · 퇴직(처음부터 퇴직으로 저장한 사람 포함), 배정이 남아 있을 때만 */
export function leaveTodos(teachers: Teacher[], hub: Pick<HubState, 'students' | 'timetable' | 'duties'>, today: string, homeroomOn = HOMEROOM_ON): Teacher[] {
  return teachers.filter(t => {
    const s = effectiveStatus(t, today);
    const soon = (s === '이직 예정' && !!t.leaveDate && today >= addDays(t.leaveDate, -14)) || s === '퇴직';
    return soon && remaining(t, hub, homeroomOn).text !== '';
  });
}

/** 완전 삭제할 수 있는가: 그 교직원이 학교 데이터 어디에도 쓰이지 않을 때만 (막 추가한 줄 등).
 *  기록 작성자 · 면담자 · 담당 교사 · 시간표 · 당번 · 정기 업무 · 증명서 · 신청 등 모음이 많아 칸을 하나씩 세지 않고,
 *  교직원 명단을 뺀 모든 모음에서 그 id(또는 이름 — 이름으로 적는 칸이 있다)가 보이면 지울 수 없다고 본다(보수적: 의심되면 삭제 불가).
 *  extra: 학교 데이터 밖에서 교사를 가리키는 것(계정의 연결 교사 등). 그 밖의 경우는 "퇴직 처리" */
export function canRemoveTeacher(id: string, hub: HubState, extra: unknown[] = []): boolean {
  const src = hub as unknown as Record<string, unknown>;
  const rest: Record<string, unknown> = {};
  for (const k of Object.keys(src)) {
    if (k === 'teachers') continue;
    const v = src[k];
    if (typeof v !== 'function') rest[k] = v;
  }
  let blob = '';
  try { blob = JSON.stringify([rest, extra]); } catch { return false; }
  if (blob.includes(JSON.stringify(id))) return false;
  const name = (hub.teachers || []).find(t => t.id === id)?.name.trim();
  return !(name && blob.includes(JSON.stringify(name)));
}
