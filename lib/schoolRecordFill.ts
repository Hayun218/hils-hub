// 학교생활기록부 자동 채우기 (오더 M 2단계, check 목록 1 A-2 ④): 성적 입력 · 독서록 · 검정고시에서 그 학년도 것을 만든다.
// 편집 화면이 작성중이고 그 칸이 비어 있으면 열 때 채우고, "⋯ 다시 가져오기"도 같은 식을 쓴다. 저장 형식은 그대로.
import type { ArchiveEntry, GedExam, GradeSheet, SchoolRecordDoc, SchoolRecordSubject, SrAttendance, SrBook, Submission, TimetableBlock } from './types';
import { blankSubject } from './schoolRecordModel.ts';

const semOf = (date: string) => (Number(date.slice(5, 7)) <= 6 ? '1' : '2');

/** 성적 입력 → 학기 · 과목별 평균(100점 환산) 줄. 이미 있는 학기 · 과목은 뺀다. 진단평가는 넣지 않는다 */
export function gradeRows(grades: GradeSheet[], sid: string, year: number, existing: SchoolRecordSubject[]): SchoolRecordSubject[] {
  const y = String(year);
  const bySub = new Map<string, { sem: string; xs: number[] }>();
  grades.filter(g => g.date.startsWith(y) && g.scores[sid] && g.kind !== '검정고시 진단평가').forEach(g => {
    const v = Number(g.scores[sid][g.columns[0]]);
    if (g.scores[sid][g.columns[0]] === '' || Number.isNaN(v)) return;
    const sem = semOf(g.date);
    const k = `${sem}|${g.subject}`;
    const cur = bySub.get(k) || { sem, xs: [] };
    cur.xs.push(g.max ? (v / g.max) * 100 : v);
    bySub.set(k, cur);
  });
  return [...bySub.entries()].filter(([k]) => !existing.some(x => `${x.semester}|${x.subject}` === k))
    .map(([k, v]) => ({ ...blankSubject('일반', v.sem), area: k.split('|')[1], subject: k.split('|')[1], score: (v.xs.reduce((a, b) => a + b, 0) / v.xs.length).toFixed(0) }));
}

/** 독서록 → 영역 · 학기별 "제목(지은이), …" 줄 */
export function readingRows(subs: Submission[], sid: string, year: number): SrBook[] {
  const groups = new Map<string, string[]>();
  subs.filter(x => x.studentId === sid && x.kind === '독서록' && x.date.startsWith(String(year))).forEach(x => {
    const k = `${x.content?.category || '공통'}|${semOf(x.date)}`;
    groups.set(k, [...(groups.get(k) || []), `${x.title}${x.author ? `(${x.author})` : ''}`]);
  });
  return [...groups.entries()].map(([k, books]) => ({ area: k.split('|')[0], semester: k.split('|')[1], books: books.join(', ') }));
}

/** 그 학년도 검정고시 합격 줄 (특기사항) */
export function gedLine(exams: GedExam[], sid: string, year: number): string {
  return exams.filter(g => g.studentId === sid && g.status === '합격' && g.date.startsWith(String(year)))
    .map(g => `${g.date.replace(/-/g, '.')}. ${g.level === '초졸' ? '초등학교' : g.level === '중졸' ? '중학교' : '고등학교'} 졸업학력 검정고시 합격`).join('\n');
}

// ───────── 기록 반영 (오더 AD 나 5, 하윤 12/8): 단추 하나로 다른 화면의 기록을 다시 가져온다 ─────────
// 바뀌는 것을 먼저 요약해 보이고(확인 창), 교사가 손으로 고친 칸(점수 · 독서 줄)을 덮게 되면 그 칸만 따로 골라 덮는다.
// 줄을 지우지 않고, 없는 줄만 더한다. 출결은 누른 때의 값을 저장한다(화면 · Word가 같은 숫자).

/** 그 학생이 듣는 수업(시간표 블록, 고정 일과 제외): 지금 시간표는 오늘의 학기, 그 학년도 보관 시간표는 이름의 쿼터로 학기. 레벨 이름에는 기대지 않는다 */
export function takenSubjects(blocks: TimetableBlock[], archives: ArchiveEntry[], sid: string, year: number, today: string): { semester: string; subject: string }[] {
  const out: { semester: string; subject: string }[] = [];
  const add = (sem: string, list: TimetableBlock[]) => list.forEach(b => {
    if (b.fixed || !b.subject?.trim() || !(b.students || []).includes(sid)) return;
    if (!out.some(x => x.semester === sem && x.subject === b.subject.trim())) out.push({ semester: sem, subject: b.subject.trim() });
  });
  if (today.startsWith(String(year))) add(semOf(today), blocks);
  archives.filter(a => a.kind === 'timetable' && a.year === year).forEach(a => {
    const q = Number(/(\d)\s*쿼터/.exec(a.label)?.[1] || 0);
    add(q ? (q <= 2 ? '1' : '2') : semOf(a.savedAt), (a.data as TimetableBlock[]) || []);
  });
  return out;
}

export interface SyncFresh { attendance: SrAttendance; subjects: SchoolRecordSubject[]; reading: SrBook[]; special: string; taken: { semester: string; subject: string }[] }
export interface SyncConflict { key: string; label: string; from: string; to: string }

const books = (rows: SrBook[]) => rows.reduce((n, r) => n + r.books.split(',').map(x => x.trim()).filter(Boolean).length, 0);
const ATT_KEYS = ['결석', '지각', '조퇴', '결과'] as const;
const attTotal = (a: SrAttendance, k: typeof ATT_KEYS[number]) => a.grid[k].질병 + a.grid[k].미인정 + a.grid[k].기타;
const subKey = (x: { semester: string; subject: string }) => `${x.semester}|${x.subject}`;

/** 반영하면 무엇이 바뀌는지: 요약 줄(확인 창) + 덮게 되는 칸(고르기) */
export function syncPlan(d: SchoolRecordDoc, f: SyncFresh): { summary: string[]; conflicts: SyncConflict[] } {
  const summary: string[] = [];
  const conflicts: SyncConflict[] = [];
  // 출결
  const a0 = d.attendance;
  if (!a0) summary.push(`출결 저장 · 수업일 ${f.attendance.days}일`);
  else {
    const parts = [a0.days !== f.attendance.days ? `수업일 ${a0.days}일 → ${f.attendance.days}일` : '',
      ...ATT_KEYS.map(k => (attTotal(a0, k) !== attTotal(f.attendance, k) ? `${k} ${attTotal(a0, k)} → ${attTotal(f.attendance, k)}` : ''))].filter(Boolean);
    if (parts.length) summary.push(`출결 ${parts.join(' · ')}`);
  }
  // 성적: 없는 과목은 더하고, 빈 점수는 채우고, 다른 점수는 고르게
  let added = 0, filled = 0;
  for (const r of f.subjects) {
    const cur = d.subjects.find(x => subKey(x) === subKey(r));
    if (!cur) added++;
    else if (!cur.score.trim() && r.score) filled++;
    else if (r.score && cur.score.trim() !== r.score) conflicts.push({ key: `score|${subKey(r)}`, label: `${r.subject} (${r.semester}학기) 점수`, from: cur.score, to: r.score });
  }
  if (added) summary.push(`성적 ${added}과목 추가`);
  if (filled) summary.push(`성적 ${filled}과목 점수 채움`);
  // 독서: 영역 · 학기 줄 — 없으면 더하고, 다르면 고르게
  const rAfter = d.reading.map(x => ({ ...x }));
  for (const r of f.reading) {
    const cur = d.reading.find(x => x.area === r.area && x.semester === r.semester);
    if (!cur) rAfter.push(r);
    else if (cur.books.trim() !== r.books) { conflicts.push({ key: `reading|${r.area}|${r.semester}`, label: `독서 ${r.area} (${r.semester}학기)`, from: cur.books, to: r.books }); Object.assign(rAfter.find(x => x.area === r.area && x.semester === r.semester)!, { books: r.books }); }
  }
  if (books(rAfter) !== books(d.reading)) summary.push(`독서 ${books(d.reading)}권 → ${books(rAfter)}권`);
  // 검정고시: 없는 줄만 더한다
  const gNew = f.special.split('\n').filter(l => l.trim() && !d.special.includes(l.trim()));
  if (gNew.length) summary.push(`검정고시 ${gNew.length}줄 추가`);
  // 듣는 수업: 같은 학기 · 과목 줄이 없을 때만(성적에서 더해지는 줄 포함)
  const have = new Set([...d.subjects, ...f.subjects].map(subKey));
  const tNew = f.taken.filter(t => !have.has(subKey(t)));
  if (tNew.length) summary.push(`듣는 수업 ${tNew.length}과목 추가`);
  return { summary, conflicts };
}

/** 반영: chosen = 덮기로 고른 칸(syncPlan conflicts의 key) */
export function applySync(d: SchoolRecordDoc, f: SyncFresh, chosen: Set<string>, now: string): SchoolRecordDoc {
  const subjects = d.subjects.map(x => {
    const r = f.subjects.find(y => subKey(y) === subKey(x));
    if (!r || !r.score) return x;
    if (!x.score.trim() || chosen.has(`score|${subKey(x)}`)) return { ...x, score: r.score };
    return x;
  });
  for (const r of f.subjects) if (!subjects.some(x => subKey(x) === subKey(r))) subjects.push(r);
  for (const t of f.taken) if (!subjects.some(x => subKey(x) === subKey(t))) subjects.push({ ...blankSubject('일반', t.semester), area: t.subject, subject: t.subject });
  const reading = d.reading.map(x => {
    const r = f.reading.find(y => y.area === x.area && y.semester === x.semester);
    return r && chosen.has(`reading|${x.area}|${x.semester}`) ? { ...x, books: r.books } : x;
  });
  for (const r of f.reading) if (!reading.some(x => x.area === r.area && x.semester === r.semester)) reading.push(r);
  const gNew = f.special.split('\n').filter(l => l.trim() && !d.special.includes(l.trim()));
  const special = gNew.length ? [d.special.trim(), ...gNew].filter(Boolean).join('\n') : d.special;
  return { ...d, subjects, reading, special, attendance: f.attendance, syncedAt: now };
}
