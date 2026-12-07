'use client';
// 쿼터 돌아보기의 지표 (오더 Q, lib/quarterReflection.ts quarterMetrics). 학생 화면과 교사 점검 창이 같이 쓴다.
// 두 묶음으로 나눈다 (manager · check R1): "내가 적은 KPI 값"(학생이 주마다 적음) / "기록에서 센 값"(독서록 · 출결 · 상점 · 벌점 · 계획).
// 값이 없으면 0%가 아니라 "아직 적은 값이 없어요"(없는 것과 0은 다르다). 막대 없이 글자만, 할 일 개수는 맨 끝 · 굵게 하지 않는다.
import type { QuarterMetrics } from '@/lib/quarterReflection';

const pct = (r: number) => `${Math.round(r * 100)}%`;
const md = (w: string) => `${Number(w.slice(5, 7))}/${Number(w.slice(8, 10))}`;
const isReading = (k: { name: string; unit: string }) => k.unit === '권' || /독서|책/.test(k.name);

export default function ReflectionMetrics({ m, teacher }: { m: QuarterMetrics; teacher?: boolean }) {
  const N = m.weeks.length;
  const att = [m.attendance.absent && `결석 ${m.attendance.absent}`, m.attendance.late && `지각 ${m.attendance.late}`, m.attendance.early && `조퇴 ${m.attendance.early}`].filter(Boolean).join(' · ') || '결석 · 지각 없음';
  return (
    <div className="rf-metrics">
      {/* 교사 점검 창은 KPI 숫자를 위 표에서 한 번만 보인다 (check Q 반드시 4) */}
      {!teacher && m.kpis.length > 0 && <div className="rf-group">
        <p className="rf-group-h">내가 적은 KPI 값</p>
        <ul className="rf-kpis">{m.kpis.map(k => {
          const logged = k.byWeek.some(v => v !== null);
          return (
            <li key={k.id}>
              <b>{k.name}</b>
              <span>출발 {k.start} → 목표 {k.target} {k.unit} · {k.now === null ? '아직 적은 값이 없어요' : `지금 ${k.now} (${pct(k.rate)})`}</span>
              {/* 값 있는 주만 "3/22 주 3 → 3/29 주 5" (교사 창 표와 같은 모양, check Q 권장 3) */}
              {logged && <span className="rf-weeks">{k.byWeek.map((v, i) => ({ v, w: m.weeks[i] })).filter(x => x.v !== null).map(x => `${md(x.w)} 주 ${x.v}`).join(' → ')}</span>}
              {isReading(k) && m.reading !== (k.now ?? 0) && <span className="rf-note">독서록은 이번 쿼터에 {m.reading}권 올렸어요</span>}
            </li>
          );
        })}</ul>
      </div>}
      <div className="rf-group">
        <p className="rf-group-h">기록에서 센 값</p>
        <p className="rf-line">
          주간 계획 {m.planWeeks} / {N}주 · 돌아보기 {m.reflectWeeks} / {N}주 · 독서록 {m.reading}권 · {att} · 상점 {m.merit} · 벌점 {m.demerit}
          <span className="rf-tasks"> · 할 일 {m.tasks.done} / {m.tasks.total}</span>
        </p>
        {teacher && N > 0 && m.tasks.total > 0 && <p className="rf-line rf-sub">할 일 주별 (계획 있는 주) {m.tasksByWeek.filter(w => w.total > 0).map(w => `${md(w.week)} ${w.done}/${w.total}`).join(' · ')}</p>}
      </div>
    </div>
  );
}
