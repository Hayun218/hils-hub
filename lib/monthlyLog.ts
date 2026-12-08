// 학부모 월간 일지 초안 (기획 7장 4번 · 5장 자동화): 출결 · 상점 · 벌점 · 독서 · 성적 · 주간 계획 · 다음 달 일정 · 청구를 기록에서 모으고,
// 교사는 한마디만 보탠다. 비공개 기록(제38조: 지도 사유 · 지도 면담)과 면담 내용은 넣지 않는다 — 상점 · 벌점 합계만.
// 순수 함수라 화면 · 테스트 · (나중에) 알림톡 발송이 같은 글을 만든다.
import type { AttendanceEntry, CalendarEvent, GradeSheet, Invoice, StudentRecord, StudyPlan } from './types';
import { hrText } from './homeroom.ts';

export interface MonthlyInput {
  student: { id: string; name: string };
  month: string; // YYYY-MM
  attendance: Record<string, Record<string, AttendanceEntry>>;
  records: StudentRecord[];
  grades: GradeSheet[];
  studyPlans: StudyPlan[];
  calendar: CalendarEvent[];
  invoices?: Invoice[]; // 회계 권한이 있을 때만 (없으면 납부 안내를 넣지 않는다)
  homeroom?: string;
}

export interface MonthlyDraft {
  attendance: { 출석: number; 지각: number; 결석: number; 조퇴: number; 외출: number; days: number };
  merit: number; demerit: number;
  reading: string[]; // 읽은 책 제목
  grades: { subject: string; title: string; score: string }[];
  plans: { weeks: number; done: number; total: number; feedback?: string };
  next: { date: string; title: string }[]; // 다음 달 학사일정
  billing?: { items: { name: string; amount: number; paid: number; due: string }[]; unpaid: number };
}

const nextMonth = (m: string) => { const [y, mo] = m.split('-').map(Number); return mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, '0')}`; };

export function buildMonthly(x: MonthlyInput): MonthlyDraft {
  const sid = x.student.id, m = x.month;
  const att = { 출석: 0, 지각: 0, 결석: 0, 조퇴: 0, 외출: 0, days: 0 };
  for (const [d, day] of Object.entries(x.attendance || {})) {
    if (!d.startsWith(m) || !day[sid]) continue;
    att.days++; att[day[sid].status]++;
  }
  // 비공개 기록은 어떤 경우에도 빼고, 학부모에게 보내는 종류만 (지도 사유 · 면담 제외)
  const recs = x.records.filter(r => r.studentId === sid && r.date.startsWith(m) && !r.private && r.type !== 'incident' && r.type !== 'interview');
  const sum = (t: 'merit' | 'demerit') => recs.filter(r => r.type === t).reduce((a, r) => a + Number(r.data.points || 0), 0);
  const plans = x.studyPlans.filter(p => p.studentId === sid && p.week.startsWith(m)).sort((a, b) => a.week.localeCompare(b.week));
  const items = plans.flatMap(p => p.items || []);
  const lastFb = [...plans].reverse().find(p => p.feedback?.trim())?.feedback;
  const nm = nextMonth(m);
  const inv = x.invoices?.filter(i => i.studentId === sid && i.period === m && i.status !== '면제' && i.status !== '취소');
  return {
    attendance: att,
    merit: sum('merit'), demerit: sum('demerit'),
    reading: recs.filter(r => r.type === 'reading').map(r => r.title),
    grades: x.grades.filter(g => g.date.startsWith(m) && g.scores?.[sid]).map(g => ({ subject: g.subject, title: g.title, score: g.columns.map(c => g.scores[sid]?.[c]).filter(Boolean).join(' / ') })).filter(g => g.score),
    plans: { weeks: plans.length, done: items.filter(i => i.done).length, total: items.length, feedback: lastFb },
    next: x.calendar.filter(e => e.start.startsWith(nm) && e.kind !== '상담' && e.kind !== '검정고시').sort((a, b) => a.start.localeCompare(b.start)).map(e => ({ date: e.start, title: e.title })),
    billing: inv ? { items: inv.map(i => ({ name: i.feeName, amount: i.amount, paid: i.paid, due: i.due })), unpaid: inv.reduce((a, i) => a + Math.max(0, i.amount - i.paid), 0) } : undefined,
  };
}

const won = (n: number) => `${n.toLocaleString('ko-KR')}원`;
const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;

/** 학부모에게 보내는 글 (메일 · 문자 · 알림톡에 그대로 붙인다) */
export function monthlyText(name: string, month: string, d: MonthlyDraft, note: string, school = 'HILS'): string {
  const [y, mo] = month.split('-').map(Number);
  const a = d.attendance;
  const lines = [
    `[${school}] ${name} ${y}년 ${mo}월 학교생활`,
    '',
    `■ 출결: ${a.days ? [a.출석 && `출석 ${a.출석}일`, a.지각 && `지각 ${a.지각}`, a.조퇴 && `조퇴 ${a.조퇴}`, a.외출 && `외출 ${a.외출}`, a.결석 && `결석 ${a.결석}`].filter(Boolean).join(' · ') : '기록 없음'}`,
    `■ 생활: 상점 ${d.merit}점 · 벌점 ${d.demerit}점`,
  ];
  if (d.plans.weeks) lines.push(`■ 자기주도 학습: ${d.plans.weeks}주 계획${d.plans.total ? `, 할 일 ${d.plans.total}개 중 ${d.plans.done}개 완료` : ''}`);
  if (d.reading.length) lines.push(`■ 독서: ${d.reading.length}권 (${d.reading.slice(0, 5).join(', ')}${d.reading.length > 5 ? ' 외' : ''})`);
  if (d.grades.length) lines.push(`■ 평가: ${d.grades.map(g => `${g.subject} ${g.title} ${g.score}`).join(' / ')}`);
  if (note.trim()) lines.push('', `■ ${hrText('담임', '교사')} 한마디`, note.trim());
  if (d.next.length) lines.push('', `■ 다음 달 일정`, ...d.next.slice(0, 8).map(e => `- ${md(e.date)} ${e.title}`));
  if (d.billing?.items.length) {
    lines.push('', `■ ${Number(month.slice(5))}월 교육비`, ...d.billing.items.map(i => `- ${i.name} ${won(i.amount)}${i.paid >= i.amount ? ' (납부 완료)' : ` (납부 기한 ${md(i.due)})`}`));
    if (d.billing.unpaid) lines.push(`  남은 금액 ${won(d.billing.unpaid)} · 입금자명은 학생 이름으로 부탁드립니다.`);
  }
  return lines.join('\n');
}
