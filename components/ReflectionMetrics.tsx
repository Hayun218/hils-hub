'use client';
// 쿼터 돌아보기의 자동 지표 (오더 Q, lib/quarterReflection.ts quarterMetrics). 학생 화면과 교사 점검 창이 같이 쓴다.
// 막대 없이 글자만. 할 일 개수는 줄 맨 끝, 굵게 하지 않는다(잘게 많이 적을수록 좋아 보이지 않게). 교사 창에는 주별 할 일을 나란히.
import type { QuarterMetrics } from '@/lib/quarterReflection';

const pct = (r: number) => `${Math.round(r * 100)}%`;
const md = (w: string) => `${Number(w.slice(5, 7))}/${Number(w.slice(8, 10))}`;

export default function ReflectionMetrics({ m, teacher }: { m: QuarterMetrics; teacher?: boolean }) {
  const N = m.weeks.length;
  const att = [m.attendance.absent && `결석 ${m.attendance.absent}`, m.attendance.late && `지각 ${m.attendance.late}`, m.attendance.early && `조퇴 ${m.attendance.early}`].filter(Boolean).join(' · ') || '결석 · 지각 없음';
  return (
    <div className="rf-metrics">
      {m.kpis.length > 0 && <ul className="rf-kpis">{m.kpis.map(k => (
        <li key={k.id}>
          <b>{k.name}</b>
          <span>출발 {k.start} → 목표 {k.target} {k.unit} · 지금 {k.now ?? '–'} ({pct(k.rate)})</span>
          {N > 0 && <span className="rf-weeks" title="주마다 적은 지금까지 값">주별 {k.byWeek.map(v => (v === null ? '–' : v)).join(' · ')}</span>}
        </li>
      ))}</ul>}
      <p className="rf-line">
        주간 계획 {m.planWeeks} / {N}주 · 돌아보기 {m.reflectWeeks} / {N}주 · 독서 {m.reading}권 · {att} · 상점 {m.merit} · 벌점 {m.demerit}
        <span className="rf-tasks"> · 할 일 {m.tasks.done} / {m.tasks.total}</span>
      </p>
      {teacher && N > 0 && <p className="rf-line rf-sub">할 일 주별 {m.tasksByWeek.map(w => `${md(w.week)} ${w.done}/${w.total}`).join(' · ')}</p>}
    </div>
  );
}
