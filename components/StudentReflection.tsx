'use client';
// 학생 화면의 쿼터 돌아보기 (오더 Q, 설계 docs/superpowers/specs/2026-12-07-quarter-reflection-design.md).
// 계획 탭은 "이번 주" 한 가지 일만 한다(manager 11:30): 쿼터 돌아보기는 KPI 띠 안 접힌 한 줄(ReflectionLine) →
// 누르면 그 일만 하는 화면(QuarterReflection, 주소 #q-reflection이라 뒤로 가기로 닫힌다). 주간 마무리는 따로 덩어리가 아니라 계획 화면의 금요일 상태.
import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { ConfirmDialog, PageHead } from './ui';
import { toast } from '@/lib/toast';
import { useLeaveGuard } from '@/lib/leaveGuard';
import { STUDENT_ASK_DISCARD_EDIT } from '@/lib/messages';
import type { InterviewRequest, StudyPlan } from '@/lib/types';
import type { QuarterMetrics, SelfEvalReq } from '@/lib/quarterReflection';
import ReflectionMetrics from './ReflectionMetrics';

export type MeSelfEval = Omit<InterviewRequest, 'interviewId' | 'feedbackBy' | 'confirmedBy' | 'writtenBy'> & { writtenByTeacher?: boolean };
const submitted = (r?: MeSelfEval) => !!r && (!!r.submittedAt || (!r.draft && !!(r.good || r.hard)));
const md = (w: string) => `${Number(w.slice(5, 7))}/${Number(w.slice(8, 10))}`;
const qName = (period: string) => `${Number(period.slice(-1))}쿼터 돌아보기`;
export const reflectionState = (r?: MeSelfEval) => (r?.confirmedAt ? '확정됨' : submitted(r) ? '제출함' : r?.draft ? '쓰는 중' : '아직 안 씀');

export const TALK_LABEL = '정기 면담 때 나눌 이야기';

/** 정기 면담 때 나눌 이야기 한 줄 (B-61): 쿼터 성장 목표 화면에 늘 보인다(기간과 상관없이). 값은 그 쿼터 자기 평가 ask — 돌아보기 양식 안 칸과 같은 값.
 *  보기 = 글자, 「수정」 → 상자 없는 제자리 입력 + 「취소 · 저장」(같은 자리). 정기 면담이 끝나면 읽기만 */
export function TalkLine({ mine, save }: { mine?: MeSelfEval; save: (ask: string) => Promise<boolean> }) {
  const value = mine?.ask || '';
  const locked = mine?.status === '면담 완료';
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(value);
  const dirty = editing && text !== value;
  const [ask, setAsk] = useState(false);
  useLeaveGuard(dirty, !!value);
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { const t = ref.current; if (t) { t.style.height = 'auto'; t.style.height = `${t.scrollHeight}px`; } }, [text, editing]);
  const cancel = () => { setText(value); setEditing(false); setAsk(false); };
  const onSave = async () => { if (await save(text.trim())) setEditing(false); };
  return (
    <div className="talk-line">
      <div className="talk-line-head">
        <span className="talk-line-k">{TALK_LABEL}</span>
        {!locked && (editing
          ? <span className="row"><button type="button" className="btn sm" onClick={() => (dirty ? setAsk(true) : cancel())}>취소</button><button type="button" className="btn sm primary" onClick={onSave}>저장</button></span>
          : <button type="button" className="btn sm" onClick={() => { setText(value); setEditing(true); }}>수정</button>)}
      </div>
      {editing
        ? <textarea ref={ref} className="ei-text talk-line-text" rows={1} value={text} autoFocus onChange={e => setText(e.target.value)} placeholder="예: 오답 노트 쓰는 방법을 알고 싶어요" aria-label={TALK_LABEL} />
        : <p className="talk-line-text">{value || <span className="stu-meta">없음</span>}{locked && value ? <span className="stu-meta"> · 정기 면담 완료</span> : null}</p>}
      {ask && <ConfirmDialog title={STUDENT_ASK_DISCARD_EDIT.title} ok={STUDENT_ASK_DISCARD_EDIT.ok} danger onClose={() => setAsk(false)} onOk={cancel}><p>{STUDENT_ASK_DISCARD_EDIT.body}</p></ConfirmDialog>}
    </div>
  );
}

/** KPI 띠 안 접힌 한 줄: 쿼터 끝 2주 전부터(또는 이미 쓴 것이 있으면) */
export function ReflectionLine({ period, mine, open, go }: { period: string; mine?: MeSelfEval; open: boolean; go: () => void }) {
  if (!open && !mine?.good && !mine?.hard) return null;
  const st = reflectionState(mine);
  return (
    <button type="button" className="rf-line-btn" onClick={go}>
      <span>{open && !submitted(mine) ? `${qName(period)} 작성` : qName(period)}</span>
      <span className={`stu-kpi-state t-${st === '아직 안 씀' ? 'caution' : st === '쓰는 중' ? 'neutral' : 'ok'}`}>{st}</span>
      <span aria-hidden>›</span>
    </button>
  );
}

/** 적은 글이 조용히 사라지지 않게 (check · manager Q R2 · R4): 아직 제출 전이면 칸을 벗어날 때 · 나갈 때 쓰는 중(draft)으로 자동 저장하고
 *  **저장이 끝난 뒤에** 나간다(실패하면 머문다). 제출한 글을 고쳤으면 나갈 때 화면 안 창으로 묻는다.
 *  guard(proceed)는 학생 화면의 나가는 길 **한 곳**(StudentHome leaveReflection: 메뉴 탭 · 홈 바로가기 · 로그아웃 · 뒤로 가기 · "← 이번 주 계획")이 부른다.
 *  나가도 되면 이 화면이 proceed()를 부르고, 아니면 부르지 않는다. 새로 고침 · 창 닫기는 브라우저 기본 경고. */
export function QuarterReflection({ period, young, open, mine, metrics, kpiItems, plans, post, back, guard }: {
  period: string; young: boolean; open: boolean; mine?: MeSelfEval; metrics: QuarterMetrics;
  kpiItems: { id: string; name: string }[]; plans: StudyPlan[]; post: (req: SelfEvalReq, quiet?: boolean) => Promise<boolean>; back: () => void;
  guard: MutableRefObject<((proceed: () => void) => void) | null>;
}) {
  const init = () => ({ good: mine?.good || '', hard: mine?.hard || '', next: mine?.next || '', notes: { ...(mine?.kpiNotes || {}) } as Record<string, string> });
  const [v, setV] = useState(init);
  const base = useRef(JSON.stringify(init()));
  const [ask, setAsk] = useState(false);
  const rootRef = useRef<HTMLElement>(null);
  const lastField = useRef<HTMLTextAreaElement | null>(null); // 창을 닫으면 고치던 칸으로 포커스를 돌린다
  const [err, setErr] = useState('');
  const [weeksOpen, setWeeksOpen] = useState(false);
  // 정기 면담 때 나눌 이야기 (선택, B-61): 요청이 아니라 이 양식 안 칸. 저장 위치는 전과 같은 자기 평가 ask, 정기 면담이 끝나면 읽기만
  const [talk, setTalk] = useState(mine?.ask || '');
  const talkLocked = mine?.status === '면담 완료';
  const talkDirty = !talkLocked && talk !== (mine?.ask || '');
  const saveTalk = () => { if (talkDirty) void post({ part: 'ask', ask: talk, wantDiagnosis: mine?.wantDiagnosis || undefined }, true); };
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
  const pending = useRef<(() => void) | null>(null); // 창에서 고르면 이어 갈 나가는 길
  const busy = useRef(false);
  guard.current = proceed => {
    if (talkDirty) saveTalk(); // 정기 면담 이야기는 칸을 벗어나면 저장 — 나갈 때도 같은 저장
    if (!dirty || locked || !open) { proceed(); return; }
    if (!submitted(mine)) {
      if (busy.current) return;
      busy.current = true;
      void send(false, true).then(ok => {
        busy.current = false;
        if (ok) { toast('쓰는 중으로 저장했어요', 'ok'); proceed(); }
        // 실패: post가 이유를 알렸다. 글이 사라지지 않게 이 화면에 머문다
      });
      return;
    }
    pending.current = proceed; setAsk(true);
  };
  const go = () => { const p = pending.current; pending.current = null; p?.(); };
  // 열 때는 맨 위(제목)에서 시작하고 자동 포커스를 주지 않는다: 지표를 먼저 보고 쓰는 화면이다 (manager Q R4 반려)
  // 칸은 글 길이만큼 자란다(긴 글이 세 줄 안에서 스크롤되지 않게)
  useEffect(() => {
    rootRef.current?.querySelectorAll<HTMLTextAreaElement>('textarea').forEach(t => { t.style.height = 'auto'; t.style.height = `${t.scrollHeight + 2}px`; });
  }, [v]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if ((dirty && !locked && open) || talkDirty) e.preventDefault(); }; // 새로 고침 · 창 닫기: 브라우저 기본 경고
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  });
  const weekly = plans.filter(p => metrics.weeks.includes(p.week) && p.reflection.trim()).sort((a, b) => a.week.localeCompare(b.week));
  const ro = locked || !open;
  return (
    <section className="stu-block rf" ref={rootRef} onFocus={e => { if (e.target instanceof HTMLTextAreaElement) lastField.current = e.target; }}>
      <button type="button" className="linklike rf-back" onClick={back}>← 쿼터 성장 목표</button>
      <PageHead title={q} badge={<span className="stu-meta">{state}{mine?.writtenByTeacher ? ' · 선생님이 받아 적음' : ''}</span>} />
      <p className="stu-sub">쿼터 기록을 보고 써요.</p>
      <ReflectionMetrics m={metrics} />
      {!young && kpiItems.length > 0 && <div className="rf-sec">
        <p className="rf-sec-h">목표마다 — 이렇게 된 까닭 · 내가 한 것</p>
        {kpiItems.map(k => (
          <label key={k.id} className="stu-field"><span>{k.name}</span>
            <textarea rows={2} value={v.notes[k.id] || ''} disabled={ro} onBlur={autoDraft} onChange={e => setV({ ...v, notes: { ...v.notes, [k.id]: e.target.value } })} /></label>
        ))}
      </div>}
      <div className="rf-sec">
        <p className="rf-sec-h">전체</p>
        <label className="stu-field"><span>잘한 것</span><textarea rows={3} value={v.good} disabled={ro} onBlur={autoDraft} onChange={e => { setV({ ...v, good: e.target.value }); setErr(''); }} /></label>
        <label className="stu-field"><span>어려웠던 것</span><textarea rows={3} value={v.hard} disabled={ro} onBlur={autoDraft} onChange={e => { setV({ ...v, hard: e.target.value }); setErr(''); }} /></label>
        <label className="stu-field"><span>{TALK_LABEL} (선택)</span><textarea rows={2} value={talk} disabled={talkLocked} onBlur={saveTalk} onChange={e => setTalk(e.target.value)} /></label>
        {!young && <label className="stu-field"><span>다음 쿼터에 바꿀 것</span><textarea rows={2} value={v.next} disabled={ro} onBlur={autoDraft} onChange={e => setV({ ...v, next: e.target.value })} /></label>}
      </div>
      {weekly.length > 0 && <div className="rf-sec">
        <button type="button" className="linklike" aria-expanded={weeksOpen} onClick={() => setWeeksOpen(!weeksOpen)}>{`내 주간 돌아보기 (${weekly.length}주) ${weeksOpen ? '▴' : '▾'}`}</button>
        {weeksOpen && <ul className="stu-rows rf-weekly">{weekly.map(p => <li key={p.id}><small>{md(p.week)} 주</small><p className="stu-body">{p.reflection}</p></li>)}</ul>}
      </div>}
      {mine?.feedback && <div className="rf-sec"><p className="rf-sec-h">교사 피드백</p><p className="stu-fb">{mine.feedback}</p></div>}
      {!ro && <div className="stu-kpi-acts">
        <button className="btn" onClick={() => send(false)}>저장</button>
        <button className="btn primary" onClick={() => send(true)}>{submitted(mine) ? '고쳐서 제출' : '제출'}</button>
      </div>}
      {err && <p className="stu-err stu-err-line" role="alert">{err}</p>}
      {ask && <ConfirmDialog title="고친 글을 다시 제출해요." ok="고쳐서 제출"
        onClose={() => { setAsk(false); pending.current = null; setTimeout(() => lastField.current?.focus({ preventScroll: true }), 0); }}
        onOk={async () => { const p = pending.current; setAsk(false); if (await send(true)) p?.(); }} /* ConfirmDialog는 onOk 뒤에 onClose도 부르므로 나가는 길을 먼저 잡아 둔다 */
        extra={<button type="button" className="linklike small" onClick={() => { setAsk(false); const b = JSON.parse(base.current); setV(b); base.current = JSON.stringify(b); go(); }}>저장 안 함</button>}>
        <p>제출한 돌아보기를 고쳤어요. 다시 제출해야 선생님께 고친 글이 보여요.</p>
      </ConfirmDialog>}
    </section>
  );
}
