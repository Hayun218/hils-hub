// 학교생활기록부 자동 채우기 (오더 M 2단계, check 목록 1 A-2 ④): 성적 입력 · 독서록 · 검정고시에서 그 학년도 것을 만든다.
// 편집 화면이 작성중이고 그 칸이 비어 있으면 열 때 채우고, "⋯ 다시 가져오기"도 같은 식을 쓴다. 저장 형식은 그대로.
import type { GedExam, GradeSheet, SchoolRecordSubject, SrBook, Submission } from './types';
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
