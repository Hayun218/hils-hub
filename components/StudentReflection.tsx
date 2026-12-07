'use client';
// 학생 화면의 쿼터 돌아보기 · 주간 마무리 (오더 Q, 설계 docs/superpowers/specs/2026-12-07-quarter-reflection-design.md).
// - QuarterReflection: 계획 탭 쿼터 KPI 띠 안. 쿼터 끝 2주 전부터. 위 자동 지표, 아래 KPI별 · 전체 서술. 저장(쓰는 중) → 제출 → 선생님 확정 전까지 고침.
// - WeekWrap: 그 주 계획 카드의 돌아보기 자리에서 펼치는 한 흐름(KPI 이번 주 값 → 할 일 확인 → 돌아보기). 칸을 늘리지 않는다.
import { useState } from 'react';
import type { InterviewRequest, KpiItem, PlanItem, StudyPlan } from '@/lib/types';
import type { QuarterMetrics, SelfEvalReq } from '@/lib/quarterReflection';
import { currentOf } from '@/lib/quarterKpi';
import ReflectionMetrics from './ReflectionMetrics';

export type MeSelfEval = Omit<InterviewRequest, 'interviewId' | 'feedbackBy' | 'confirmedBy' | 'writtenBy'> & { writtenByTeacher?: boolean };
const submitted = (r?: MeSelfEval) => !!r && (!!r.submittedAt || (!r.draft && !!(r.good || r.hard)));
const md = (w: string) => `${Number(w.slice(5, 7))}/${Number(w.slice(8, 10))}`;

export function QuarterReflection({ period, young, open, mine, metrics, kpiItems, plans, post }: {
  period: string; young: boolean; open: boolean; mine?: MeSelfEval; metrics: QuarterMetrics;
  kpiItems: { id: string; name: string }[]; plans: StudyPlan[]; post: (req: SelfEvalReq) => Promise<boolean>;
}) {
  const [v, setV] = useState({ good: mine?.good || '', hard: mine?.hard || '', next: mine?.next || '', notes: { ...(mine?.kpiNotes || {}) } as Record<string, string> });
  const [err, setErr] = useState('');
  const [weeksOpen, setWeeksOpen] = useState(false);
  const locked = !!mine?.confirmedAt;
  const q = `${Number(period.slice(-1))}쿼터 돌아보기`;
  if (!open && !mine?.good && !mine?.hard) return <p className="stu-sub rf-closed">{q}는 쿼터 끝 2주 전부터 써요.</p>;
  const state = locked ? '선생님이 확정했어요' : submitted(mine) ? '제출했어요 · 확정 전까지 고칠 수 있어요' : mine?.draft ? '쓰는 중 · 저장됨' : '아직 안 썼어요';
  const send = async (submit: boolean) => {
    if (submit && !v.good.trim() && !v.hard.trim()) { setErr('잘한 것이나 어려웠던 것을 적어 주세요'); return; }
    setErr('');
    await post({ part: 'reflection', good: v.good, hard: v.hard, next: v.next, kpiNotes: v.notes, submit: submit || submitted(mine) });
  };
  const weekly = plans.filter(p => metrics.weeks.includes(p.week) && p.reflection.trim()).sort((a, b) => a.week.localeCompare(b.week));
  const ro = locked || !open;
  return (
    <div className="rf">
      <div className="stu-row-head"><h3>{q}</h3><span className="stu-meta">{state}{mine?.writtenByTeacher ? ' · 선생님이 받아 적음' : ''}</span></div>
      <ReflectionMetrics m={metrics} />
      {!young && kpiItems.length > 0 && <div className="rf-sec">
        <p className="rf-sec-h">KPI마다 — 이렇게 된 까닭 · 내가 한 것</p>
        {kpiItems.map(k => (
          <label key={k.id} className="stu-field"><span>{k.name}</span>
            <textarea rows={2} value={v.notes[k.id] || ''} disabled={ro} onChange={e => setV({ ...v, notes: { ...v.notes, [k.id]: e.target.value } })} /></label>
        ))}
      </div>}
      <div className="rf-sec">
        <p className="rf-sec-h">전체</p>
        <label className="stu-field"><span>잘한 것</span><textarea rows={3} value={v.good} disabled={ro} onChange={e => { setV({ ...v, good: e.target.value }); setErr(''); }} /></label>
        <label className="stu-field"><span>어려웠던 것</span><textarea rows={3} value={v.hard} disabled={ro} onChange={e => { setV({ ...v, hard: e.target.value }); setErr(''); }} /></label>
        {!young && <label className="stu-field"><span>다음 쿼터에 바꿀 것</span><textarea rows={2} value={v.next} disabled={ro} onChange={e => setV({ ...v, next: e.target.value })} /></label>}
      </div>
      {weekly.length > 0 && <div className="rf-sec">
        <button type="button" className="stu-link" aria-expanded={weeksOpen} onClick={() => setWeeksOpen(!weeksOpen)}>{weeksOpen ? '내 주간 돌아보기 접기 ▴' : `내 주간 돌아보기 펼쳐 보기 (${weekly.length}주) ▾`}</button>
        {weeksOpen && <ul className="stu-rows rf-weekly">{weekly.map(p => <li key={p.id}><small>{md(p.week)} 주</small><p className="stu-body">{p.reflection}</p></li>)}</ul>}
      </div>}
      {mine?.feedback && <div className="rf-sec"><p className="rf-sec-h">선생님 피드백</p><p className="stu-fb">{mine.feedback}</p></div>}
      {!ro && <div className="stu-kpi-acts">
        <button className="stu-ghost" onClick={() => send(false)}>저장</button>
        <button className="stu-cta" onClick={() => send(true)}>{submitted(mine) ? '고쳐서 제출' : '제출'}</button>
      </div>}
      {err && <p className="stu-err stu-err-line" role="alert">{err}</p>}
    </div>
  );
}

/** 주간 마무리: 그 자리에서 펼친다(맨 위에 끼워 계획을 밀지 않는다). 금요일부터는 처음부터 펼쳐 둔다 */
export function WeekWrap({ plan, setPlan, kpiItems, young, week, friday, saveAll }: {
  plan: StudyPlan; setPlan: (p: StudyPlan) => void; kpiItems: KpiItem[]; young: boolean; week: string; friday: boolean;
  saveAll: (p: StudyPlan, logs: { itemId: string; value: number }[]) => Promise<void>;
}) {
  const [open, setOpen] = useState(friday);
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(kpiItems.map(x => [x.id, x.log?.[week] !== undefined ? String(x.log[week]) : ''])));
  const items = plan.items || [];
  const bump = (x: KpiItem, d: number) => setVals(s => ({ ...s, [x.id]: String(Math.max(0, (s[x.id] !== '' ? Number(s[x.id]) : currentOf(x) ?? x.start) + d)) }));
  const toggle = (i: PlanItem) => setPlan({ ...plan, items: items.map(x => (x.id === i.id ? { ...x, done: !x.done } : x)) });
  if (!open) return (
    <div className="ww-closed">
      {plan.reflection && <p className="stu-sub">돌아보기 · {plan.reflection}</p>}
      <button type="button" className="stu-link" onClick={() => setOpen(true)}>이번 주 마무리하기 ▾</button>
    </div>
  );
  const logs = kpiItems.filter(x => vals[x.id] !== '' && Number(vals[x.id]) !== x.log?.[week]).map(x => ({ itemId: x.id, value: Number(vals[x.id]) }));
  return (
    <div className="ww">
      <p className="rf-sec-h">이번 주 마무리</p>
      {kpiItems.length > 0 && <div className="ww-step"><span className="ww-no">①</span><div>
        <b>KPI 이번 주 값</b>
        {kpiItems.map(x => (
          <div key={x.id} className="ww-kpi"><span>{x.name}</span>
            {young
              ? <span className="stu-kpi-step">지금까지 <b>{vals[x.id] !== '' ? vals[x.id] : currentOf(x) ?? '–'}</b> {x.unit}
                  <button type="button" className="stu-chip" onClick={() => bump(x, -1)} aria-label="하나 빼기">−1</button>
                  <button type="button" className="stu-chip" onClick={() => bump(x, 1)} aria-label="하나 더하기">+1</button></span>
              : <label>지금까지 <input type="number" inputMode="numeric" value={vals[x.id]} placeholder={String(currentOf(x) ?? '')} onChange={e => setVals(s => ({ ...s, [x.id]: e.target.value }))} /> {x.unit}</label>}
          </div>
        ))}
      </div></div>}
      <div className="ww-step"><span className="ww-no">{kpiItems.length ? '②' : '①'}</span><div>
        <b>할 일 확인</b>
        {items.length ? <ul className="ww-items">{items.map(i => (
          <li key={i.id}><label><input type="checkbox" checked={i.done} onChange={() => toggle(i)} /> {[i.subject, i.book, i.amount].filter(Boolean).join(' · ') || '할 일'}</label></li>
        ))}</ul> : <p className="stu-sub">이번 주 할 일을 적지 않았어요.</p>}
      </div></div>
      <div className="ww-step"><span className="ww-no">{kpiItems.length ? '③' : '②'}</span><div>
        <b>돌아보기</b>
        <textarea rows={3} value={plan.reflection} onChange={e => setPlan({ ...plan, reflection: e.target.value })} placeholder="지킨 것, 못 지킨 것과 이유, 다음 주에 바꿀 것" aria-label="돌아보기" />
      </div></div>
      <div className="stu-kpi-acts"><button className="stu-cta" onClick={() => saveAll(plan, logs)}>마무리 저장</button></div>
    </div>
  );
}
