'use client';
// 주간 계획 주차별 표 (B-61): 줄 = 주, 칸 = 할 일 · 끝냄 · 추가 · 돌아보기 · 교사 피드백. 줄을 누르면 그 줄 바로 아래 펼침(공통 useExpand · ExpandItem).
// 학생 화면(StudentHome 주간 계획)과 교사 화면(/students/plans)이 같은 부품을 쓴다. 펼친 내용은 부르는 쪽이 정한다(학생 = 읽기만, 교사 = 피드백 · 다시 열기).
import { useEffect, useState, type ReactNode } from 'react';
import type { StudyPlan } from '@/lib/types';
import { addDays, planProgress } from '@/lib/studyPlan';
import { periodOf } from '@/lib/reports';
import { md } from '@/lib/weeks';
import { Badge, ExpandItem, Select, useExpand } from './ui';

/** 표에 보일 주: 현재 주 + 계획이 있는 그 이전 주, 현재 주가 맨 위 */
export function planWeeks(plans: StudyPlan[], current: string): string[] {
  return [...new Set([current, ...plans.map(p => p.week).filter(w => w <= current)])].sort((a, b) => b.localeCompare(a));
}

/** 그 주가 속한 쿼터 'YYYY-Qn': 그 주 금요일 기준(학사일정 개학 날짜, lib/rules quarterOf) — 주 중간에 개학하면 새 쿼터, 방학 주는 앞 쿼터 */
export const weekPeriod = (week: string) => periodOf(addDays(week, 4));
const periodLabel = (p: string) => `${p.slice(0, 4)}년 ${p.slice(6)}쿼터`;

/** 위: 쿼터 고르기(계획이 있는 쿼터만, 기본 현재 쿼터) + (summary면) 그 쿼터 요약 한 줄. 아래: 그 쿼터의 주만 */
export function PlanWeekTable({ plans, current, initialOpen, summary, periodOfWeek = weekPeriod, children }: {
  plans: StudyPlan[]; current: string; initialOpen?: string; summary?: boolean; periodOfWeek?: (week: string) => string;
  children: (week: string, plan?: StudyPlan) => ReactNode;
}) {
  const { open, setOpen, toggle } = useExpand();
  useEffect(() => { if (initialOpen) setOpen(initialOpen); }, [initialOpen]); // eslint-disable-line react-hooks/exhaustive-deps
  const all = planWeeks(plans, current);
  const periods = [...new Set(all.map(periodOfWeek))].sort((a, b) => b.localeCompare(a));
  const [period, setPeriod] = useState(periodOfWeek(initialOpen || current));
  const weeks = all.filter(w => periodOfWeek(w) === period);
  const inQ = plans.filter(p => weeks.includes(p.week));
  const total = inQ.reduce((n, p) => n + planProgress(p).total, 0);
  const done = inQ.reduce((n, p) => n + planProgress(p).done, 0);
  return (
    <>
    <div className="report-bar">
      <Select title="쿼터" value={period} onChange={setPeriod} options={periods.map(p => ({ value: p, label: periodLabel(p) }))} />
      {summary && <p className="summary-line">
        <span>주 <b>{inQ.length}</b></span>
        <span>끝냄 <b>{total ? Math.round((done / total) * 100) : 0}%</b></span>
        <span>교사 피드백 <b>{inQ.filter(p => p.feedback?.trim()).length}</b></span>
      </p>}
    </div>
    <div className="pw-head" aria-hidden><span>주</span><span className="pw-cells"><span>할 일</span><span>끝냄</span><span>추가</span><span>돌아보기</span><span>교사 피드백</span></span><span className="pw-chev" /></div>
    <ul className="x-list pw-list">
      {weeks.map(w => {
        const p = plans.find(x => x.week === w);
        const pr = planProgress(p);
        const added = (p?.items || []).filter(i => i.added).length;
        return (
          <ExpandItem key={w} id={w} open={open === w} onToggle={toggle}
            title={<><b>{md(w)} 주</b>{w === current && <span className="muted pw-now"> · 현재</span>}</>}
            meta={<span className="pw-cells">
              <span aria-label={`할 일 ${pr.total}`} data-k="할 일">{pr.total}</span><span aria-label={`끝냄 ${pr.done}`} data-k="끝냄">{pr.done}</span><span aria-label={`추가 ${added}`} data-k="추가">{added}</span>
              <span aria-label="돌아보기" data-k="돌아보기">{p?.reflection.trim() ? '있음' : '–'}</span><span aria-label="교사 피드백" data-k="교사 피드백">{p?.feedback?.trim() ? '있음' : '–'}</span>
            </span>}>
            {children(w, p)}
          </ExpandItem>
        );
      })}
    </ul>
    </>
  );
}

/** 그 주 계획 읽기 전용: 할 일(처음 할 일 / 「추가」 배지) · 읽을 책 · 메모 · 돌아보기 · 피드백 */
export function PlanView({ plan, feedbackLabel = '교사 피드백', showFeedback = true }: { plan?: StudyPlan; feedbackLabel?: string; showFeedback?: boolean }) {
  if (!plan || (!(plan.items || []).length && !plan.goals.trim() && !plan.reading.trim() && !plan.reflection.trim())) return <p className="muted pw-empty">이 주 계획이 없습니다.</p>;
  const items = plan.items || [];
  return (
    <div className="pw-view">
      {items.length > 0 && <ul className="plan-view">{items.map(i => (
        <li key={i.id} className={i.done ? 'done' : ''}><span aria-hidden>{i.done ? '✓' : '·'}</span>
          <div><b>{i.subject}</b> {i.amount}{i.added && <> <Badge tone="line">추가</Badge></>}{i.book && <div className="tiny muted">{i.book}</div>}</div></li>
      ))}</ul>}
      {plan.reading && <p><span className="pw-k">읽을 책</span>{plan.reading}</p>}
      {plan.goals && <p><span className="pw-k">메모</span>{plan.goals}</p>}
      <p><span className="pw-k">돌아보기</span>{plan.reflection || <span className="muted">없음</span>}</p>
      {showFeedback && plan.feedback && <p><span className="pw-k">{feedbackLabel}</span>{plan.feedback}</p>}
    </div>
  );
}
