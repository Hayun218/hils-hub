// 담임 배정 (제35조 제3항)
// 1. 초등은 별도 담임 (Teacher.homeroomFor = '초등')
// 2. 중고등은 혼합 연령 소그룹: 나이 많은 순으로 인원이 적은 담임에게, 같으면 성별·반이 덜 겹치는 담임에게
// 3. 인원 제한은 두지 않는다 (교사 2~3명 운영, 2026-12-03 학칙에서 뺐다). 담임끼리 고르게 나누기만 한다
// 4. 퇴직(예정일 지난 이직 예정 포함) 교사는 배정 · 고르는 목록에서 뺀다. 이직 예정은 지금은 재직처럼 배정되고 목록에 "(이직 예정)"으로 보인다 (오더 S, lib/staff.ts)
// 5. 같은 교사가 같은 학생을 2년 연속 맡지 않는다 — 담임 이력이 쌓이면 검사 (supabase homeroom_assignments)
import type { Student, Teacher } from './types';
import { isLeaving, isRetired } from './staff.ts';
import { today as kstToday } from './rules.ts';

export function assignHomerooms(students: Student[], teachers: Teacher[], today = kstToday()) {
  const out = (t: Teacher) => isRetired(t, today);
  const map: Record<string, string> = {};
  const warnings: string[] = [];
  const active = students.filter(s => s.status === '재학');
  const pools: [Student['schoolLevel'], Teacher[]][] = [
    ['초등', teachers.filter(t => t.homeroomFor === '초등' && !out(t))],
    ['중고등', teachers.filter(t => t.homeroomFor === '중고등' && !out(t))],
  ];
  for (const [level, ts] of pools) {
    const list = active.filter(s => s.schoolLevel === level).sort((a, b) => a.birthYear - b.birthYear || a.name.localeCompare(b.name));
    if (!list.length) continue;
    if (!ts.length) { warnings.push(`${level} 담임을 맡을 교사가 없습니다 (교직원 화면에서 '담임'을 정하세요)`); continue; }
    const groups = new Map<string, Student[]>(ts.map(t => [t.id, []]));
    for (const s of list) {
      let best = ts[0], score = Infinity;
      for (const t of ts) {
        const g = groups.get(t.id)!;
        const sc = g.length * 100 + (s.gender ? g.filter(x => x.gender === s.gender).length * 5 : 0) + g.filter(x => x.classGroup === s.classGroup).length;
        if (sc < score) { score = sc; best = t; }
      }
      groups.get(best.id)!.push(s);
      map[s.id] = best.id;
    }
  }
  return { map, warnings };
}

export function homeroomWarnings(students: Student[], teachers: Teacher[], today = kstToday()) {
  const w: string[] = [];
  for (const t of teachers) {
    const n = students.filter(s => s.status === '재학' && s.homeroom === t.id).length;
    if (n && isRetired(t, today)) w.push(`${t.name} 선생님은 퇴직했는데 담임 학생이 ${n}명 있습니다`);
    else if (n && isLeaving(t, today)) w.push(`${t.name} 선생님은 이직 예정인데 담임 학생이 ${n}명 있습니다`);
    if (n && !t.homeroomFor) w.push(`${t.name} 선생님은 담임을 맡지 않는 교직원인데 담임 학생이 ${n}명 있습니다`);
  }
  return w;
}

/** 담임 선택 목록: 담임을 맡는 교사만 (학교장·목사님·행정은 뺀다). 퇴직은 빼고 이직 예정은 남긴다(이름은 optionLabel로 표시). 지금 배정된 교사는 남겨 둔다 */
export const homeroomCandidates = (teachers: Teacher[], current?: string, today = kstToday()) =>
  teachers.filter(t => t.id === current || (!isRetired(t, today) && ((t.homeroomFor && t.role !== '학교장' && t.role !== '목사') || (!t.role && !t.homeroomFor && t.id.startsWith('t')))));
