'use client';
// 학생 화면의 쿼터 돌아보기 (오더 Q, 설계 docs/superpowers/specs/2026-12-07-quarter-reflection-design.md).
// 계획 탭은 "이번 주" 한 가지 일만 한다(manager 11:30): 쿼터 돌아보기는 KPI 띠 안 접힌 한 줄(ReflectionLine) →
// 누르면 그 일만 하는 화면(QuarterReflection, 주소 #q-reflection이라 뒤로 가기로 닫힌다). 주간 마무리는 따로 덩어리가 아니라 계획 화면의 금요일 상태.
import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { ConfirmDialog } from './ui';
import { toast } from '@/lib/toast';
import type { InterviewRequest, StudyPlan } from '@/lib/types';
import type { QuarterMetrics, SelfEvalReq } from '@/lib/quarterReflection';
import ReflectionMetrics from './ReflectionMetrics';

export type MeSelfEval = Omit<InterviewRequest, 'interviewId' | 'feedbackBy' | 'confirmedBy' | 'writtenBy'> & { writtenByTeacher?: boolean };
const submitted = (r?: MeSelfEval) => !!r && (!!r.submittedAt || (!r.draft && !!(r.good || r.hard)));
const md = (w: string) => `${Number(w.slice(5, 7))}/${Number(w.slice(8, 10))}`;
const qName = (period: string) => `${Number(period.slice(-1))}쿼터 돌아보기`;
export const reflectionState = (r?: MeSelfEval) => (r?.confirmedAt ? '확정됨' : submitted(r) ? '제출함' : r?.draft ? '쓰는 중' : '아직 안 씀');

/** KPI 띠 안 접힌 한 줄: 쿼터 끝 2주 전부터(또는 이미 쓴 것이 있으면) */
export function ReflectionLine({ period, mine, open, go }: { period: string; mine?: MeSelfEval; open: boolean; go: () => void }) {
  if (!open && !mine?.good && !mine?.hard) return null;
  const st = reflectionState(mine);
  return (
    <button type="button" className="rf-line-btn" onClick={go}>
      <span>{open && !submitted(mine) ? `${qName(period)} 쓰기` : qName(period)}</span>
      <span className={`stu-kpi-state t-${st === '아직 안 씀' ? 'caution' : st === '쓰는 중' ? 'neutral' : 'ok'}`}>{st}</span>
      <span aria-hidden>›</span>
    </button>
  );
}

/** 적은 글이 조용히 사라지지 않게 (check · manager Q R2): 아직 제출 전이면 칸을 벗어날 때 · 나갈 때 쓰는 중(draft)으로 자동 저장,
 *  제출한 글을 고쳤으면 나갈 때 화면 안 창으로 묻는다(제출한 글을 묻지 않고 바꾸지 않는다). guard는 부모(뒤로 가기 · "← 이번 주 계획")가 부른다:
 *  true = 나가도 됨, false = 창을 띄웠으니 머문다 */
export function QuarterReflection({ period, young, open, mine, metrics, kpiItems, plans, post, back, guard }: {
  period: string; young: boolean; open: boolean; mine?: MeSelfEval; metrics: QuarterMetrics;
  kpiItems: { id: string; name: string }[]; plans: StudyPlan[]; post: (req: SelfEvalReq, quiet?: boolean) => Promise<boolean>; back: () => void;
  guard: MutableRefObject<(() => boolean) | null>;
}) {
  const init = () => ({ good: mine?.good || '', hard: mine?.hard || '', next: mine?.next || '', notes: { ...(mine?.kpiNotes || {}) } as Record<string, string> });
  const [v, setV] = useState(init);
  const base = useRef(JSON.stringify(init()));
  const [ask, setAsk] = useState(false);
  const goodRef = useRef<HTMLTextAreaElement>(null);
  const [err, setErr] = useState('');
  const [weeksOpen, setWeeksOpen] = useState(false);
  const locked = !!mine?.confirmedAt;
  const q = qName(period);
  const state = locked ? '선생님이 확정했어요' : submitted(mine) ? '제출했어요 · 확정 전까지 고칠 수 있어요' : mine?.draft ? '쓰는 중 · 저장됨' : '아직 안 썼어요';
  const send = async (submit: boolean, quiet = false) => {
    if (submit && !v.good.trim() && !v.hard.trim()) { setErr('잘한 것이나 어려웠던 것을 적어 주세요'); return false; }
    setErr('');
    const ok = await post({ part: 'reflection', good: v.good, hard: v.hard, next: v.next, kpiNotes: v.notes, submit: submit || submitted(mine) }, quiet);
    if (ok) base.current = JSON.stringify(v);
    return ok;
  };
  const dirty = JSON.stringify(v) !== base.current;
  // 제출 전 글: 칸을 벗어나면 쓰는 중으로 조용히 저장
  const autoDraft = () => { if (open && !locked && dirty && !submitted(mine)) void send(false, true); };
  const leaving = useRef(false); // 저장 · 버리기를 마치고 나갈 때는 다시 묻지 않는다
  guard.current = () => {
    if (leaving.current || !dirty || locked || !open) return true;
    if (!submitted(mine)) { leaving.current = true; void send(false, true).then(ok => { if (ok) toast('쓰는 중으로 저장했어요', 'ok'); }); return true; }
    setAsk(true); return false;
  };
  const leave = () => { leaving.current = true; back(); };
  useEffect(() => { if (open && !locked && !submitted(mine)) goodRef.current?.focus(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty && !locked) { if (!submitted(mine)) void send(false, true); e.preventDefault(); } };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  });
  const weekly = plans.filter(p => metrics.weeks.includes(p.week) && p.reflection.trim()).sort((a, b) => a.week.localeCompare(b.week));
  const ro = locked || !open;
  return (
    <section className="stu-block rf">
      <button type="button" className="stu-link rf-back" onClick={back}>← 이번 주 계획</button>
      <div className="stu-row-head"><h1 className="stu-title">{q}</h1><span className="stu-meta">{state}{mine?.writtenByTeacher ? ' · 선생님이 받아 적음' : ''}</span></div>
      <p className="stu-sub">이번 쿼터 기록을 보고 써요. 저장하면 쓰는 중으로 남고, 제출하면 선생님이 봐요. 선생님이 확정하기 전까지 고칠 수 있어요.</p>
      <ReflectionMetrics m={metrics} />
      {!young && kpiItems.length > 0 && <div className="rf-sec">
        <p className="rf-sec-h">KPI마다 — 이렇게 된 까닭 · 내가 한 것</p>
        {kpiItems.map(k => (
          <label key={k.id} className="stu-field"><span>{k.name}</span>
            <textarea rows={2} value={v.notes[k.id] || ''} disabled={ro} onBlur={autoDraft} onChange={e => setV({ ...v, notes: { ...v.notes, [k.id]: e.target.value } })} /></label>
        ))}
      </div>}
      <div className="rf-sec">
        <p className="rf-sec-h">전체</p>
        <label className="stu-field"><span>잘한 것</span><textarea ref={goodRef} rows={3} value={v.good} disabled={ro} onBlur={autoDraft} onChange={e => { setV({ ...v, good: e.target.value }); setErr(''); }} /></label>
        <label className="stu-field"><span>어려웠던 것</span><textarea rows={3} value={v.hard} disabled={ro} onBlur={autoDraft} onChange={e => { setV({ ...v, hard: e.target.value }); setErr(''); }} /></label>
        {!young && <label className="stu-field"><span>다음 쿼터에 바꿀 것</span><textarea rows={2} value={v.next} disabled={ro} onBlur={autoDraft} onChange={e => setV({ ...v, next: e.target.value })} /></label>}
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
      {ask && <ConfirmDialog title="고친 글을 다시 제출할까요?" ok="고쳐서 제출" onClose={() => setAsk(false)}
        onOk={async () => { setAsk(false); if (await send(true)) leave(); }}>
        <p>제출한 돌아보기를 고쳤어요. 다시 제출해야 선생님께 고친 글이 보여요.</p>
        <button type="button" className="stu-link" onClick={() => { setAsk(false); setV(JSON.parse(base.current)); leave(); }}>고친 것 버리고 나가기</button>
      </ConfirmDialog>}
    </section>
  );
}
