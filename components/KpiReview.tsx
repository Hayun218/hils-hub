'use client';
// 쿼터 성장 목표 검토 화면 (오더 AE 다, 하윤 A안 12/8): 창(모달)이 아니라 /students/kpi/[학생]?period= 전용 화면.
// 머리(학생 · 쿼터 · 상태 · 이전 / 다음 학생) → 변경 요청(대기면 맨 위) → 목표 → 교사 의견 · 승인 / 반려 (평가 대기면 발표 평가 · 돌아보기) → 접힌 "참고".
// 승인 · 반려 뒤에는 그 자리에서 상태만 바뀌고 "다음 학생" 단추가 보인다(자동으로 넘기지 않음). 적어 둔 글이 있는데 떠나면 묻는다.
// (예전 설명) 쿼터 KPI 검토 창 (담임): 검토 대기 → 승인 · 고쳐서 승인 · 돌려보내기, 진행 중 → 목표 고치기 · 대신 마감,
// 마감 제출 → 발표 평가(우수 · 충족 · 보완) · 확정, 확정 → 확정 풀기, 미작성 · 작성 중 → 초안 넣기(예시).
// 동작은 늘 그 순간 store에 저장된 장을 다시 읽어 staffKpi에 넘긴다(옛 화면으로 덮지 않음).
// 쿼터 돌아보기 점검 (오더 Q 5-3): 지표(할 일은 주별) → 이번 쿼터 돌아보기 → 지난 쿼터(접힌 줄) → 피드백(저장 ≠ 확정) → 발표 평가 · 확정.
// "확인 · 확정"은 KPI 평가와 돌아보기 확정을 함께, "확정 풀기"는 둘 다 푼다. KPI 장이 없는데 돌아보기를 냈으면 "돌아보기만 확인"(예외).
import { useEffect, useRef, useState } from 'react';
import { askDiscard, ConfirmDialog, rebaseOpenValues } from './ui';
import { useAuth } from '@/lib/auth';
import { gradeLabel as gl, today } from '@/lib/rules';
import { confirmReflection, endedKpiNote, metricsFor, reflectionCloseHint, reflectionOnlyConfirm, pastQuarters, reflectionSubmitted, saveFeedback, unconfirmReflection, writeFor } from '@/lib/quarterReflection';
import ReflectionMetrics from './ReflectionMetrics';
import type { HubState, InterviewRequest } from '@/lib/types';
import Link from 'next/link';
import { useHub } from '@/lib/store';
import { gradeLabel } from '@/lib/rules';
import { periodLabel, periodOf } from '@/lib/reports';
import { trackOf } from '@/lib/graduation';
import { achievement, currentOf, exampleItems, missingFinal, kpiId, KPI_KINDS, PRESENT_GRADES, quarterRate, sameStartTarget, staffKpi, type PresentGrade, type StaffKpiOp } from '@/lib/quarterKpi';
import KpiChangeDecide from './KpiChangeDecide';
import type { KpiItem, KpiKind } from '@/lib/types';
import { toast } from '@/lib/toast';
import type { KpiCtxFor } from '@/app/students/kpi/page';

const pct = (r: number | null) => (r === null ? '–' : `${Math.round(r * 100)}%`);

const STATUS_WORD: Record<string, string> = { '작성 중': '작성 중', '검토 대기': '승인 대기', 돌려받음: '반려', 승인: '진행 중', '마감 제출': '평가 대기', 확정: '확정' };

export default function KpiReview({ sid, period, queue, ctxFor, onGo, onBack }: {
  sid: string; period: string; queue: string[]; ctxFor: KpiCtxFor; onGo: (id: string) => void; onBack: () => void;
}) {
  const hub = useHub();
  const s = hub.students.find(x => x.id === sid)!;
  const k = (hub.quarterKpis || []).find(x => x.id === kpiId(sid, period));
  const st = k?.status;
  const [items, setItems] = useState<KpiItem[]>(() => (k && k.items.length ? k.items : exampleItems(trackOf(s))).map(x => ({ ...x })));
  const [note, setNote] = useState('');
  const [returning, setReturning] = useState(false);
  const [grade, setGrade] = useState<PresentGrade | ''>('');
  const [edit, setEdit] = useState<{ itemId: string; target: string; reason: string } | null>(null);
  const pos = queue.indexOf(sid);
  const [seen] = useState(k?.updatedAt); // 창을 열 때 본 장 (그 사이 학생이 고쳐 보냈으면 승인이 막힌다)
  const finalOpen = ctxFor(sid).finalOpen;
  const [rfDone, setRfDone] = useState(false); // 이 창에서 돌아보기만 확인을 눌렀다(그 자리에 한 줄을 남긴다)
  const editable = st === '검토 대기' || !k || st === '작성 중' || st === '돌려받음';
  const changed = !!k && JSON.stringify(items) !== JSON.stringify(k.items);
  const auth = useAuth();
  const by = auth.me?.teacherId || auth.me?.id || '교사';
  const selfEval = (hub.interviewRequests || []).find(r => r.studentId === sid && r.kind === '자기 평가' && r.period === period);
  const sent = !!selfEval && reflectionSubmitted(selfEval);
  const young = ['초1', '초2'].includes(gl(s.birthYear));
  // 끝난 쿼터(지난 쿼터를 고름): 제목은 그 쿼터 이름, KPI가 없거나 못 낸 장에 초안 안내 · "KPI 초안 넣기"는 내지 않는다 (manager 13:00 권장 ①)
  const ended = period < periodOf(today());
  // 끝난 쿼터에 승인 전으로 남은 장(없음 · 쓰는 중 · 돌려받음 · 검토 대기)은 한 묶음: 안내 한 줄, KPI 칸 · 초안 · 승인 · 돌려보내기 없음 (manager 13:30)
  const endedNote = endedKpiNote(k ? st : undefined, ended);
  const noDraft = !!endedNote;
  // 돌아보기 닫는 길 (lib/quarterReflection.ts): 끝난 쿼터는 KPI 상태와 무관하게 "돌아보기만 확인", 진행 중이면 할 일 안내 한 줄
  const closeIn = { sent, confirmed: !!selfEval?.confirmedAt, status: k ? st : undefined, ended };
  const onlyConfirm = !!selfEval && reflectionOnlyConfirm(closeIn);
  const closeHint = reflectionCloseHint(closeIn);
  const metrics = metricsFor(hub as unknown as HubState, sid, period, today());
  const past = pastQuarters(hub.quarterKpis || [], hub.interviewRequests || [], sid, period);
  const [pastOpen, setPastOpen] = useState('');
  const [fb, setFb] = useState(selfEval?.feedback || '');
  const [writeIn, setWriteIn] = useState<{ good: string; hard: string } | null>(null);
  // KPI 장 없이(또는 쓰는 중 · 돌려받음) 돌아보기만 낸 학생: 돌아보기가 위, "돌아보기만 확인"이 주요, KPI 초안 양식은 접는다 (check Q 반드시 3)
  const rfOnly = sent && !!selfEval && !selfEval.confirmedAt && (!k || st === '작성 중' || st === '돌려받음' || (ended && st === '검토 대기'));
  const [draftOpen, setDraftOpen] = useState(!rfOnly);
  const [askClose, setAskClose] = useState(false);
  // 바깥 누르기 · Esc · 닫기는 공통 검사(lib/discard.ts, components/DiscardAsk.tsx)가 묻는다 (manager 12:50: 창마다 따로 만들지 않는다).
  // 저장 뒤 다음 학생으로 넘어갈 때만 여기서: 피드백을 함께 저장하지 않는 일(승인 · 돌려보내기 · 대신 마감 …)이면 같은 묻는 창을 띄운다
  const fbDirty = sent && !!selfEval && !selfEval.confirmedAt && fb.trim() !== (selfEval.feedback || '');
  const boxRef = useRef<HTMLDivElement>(null);
  useEffect(() => { setRfDone(false); setDone(''); }, [sid]);
  const [done, setDone] = useState(''); // 방금 한 일 (승인 · 반려 · 확정 …): 그 자리에 한 줄 + 다음 학생 단추
  const prevId = pos > 0 ? queue[pos - 1] : undefined;
  const nextId = pos >= 0 ? queue[pos + 1] : undefined;
  // 떠날 때 묻기: 적어 둔 피드백 · 반려 사유 · 발표 평가 한마디 · 고친 목표 · 받아 적기 (이전 / 다음 학생 · 목록으로 · 새로 고침)
  const dirty = fbDirty || (returning && !!note.trim()) || (st === '마감 제출' && (!!grade || !!note.trim())) || (editable && changed) || !!edit || !!(writeIn && (writeIn.good.trim() || writeIn.hard.trim()));
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);
  const leave = (go: () => void) => (dirty ? askDiscard(go, '이 화면을 떠나면 적어 둔 글이 저장되지 않습니다.') : go());
  const nowIso = () => new Date().toISOString();
  /** 그 순간 저장된 자기 평가로 고친다 (학생이 그 사이 고쳤을 수 있다) */
  const saveRefl = (fn: (r: InterviewRequest) => InterviewRequest) => {
    const cur = (hub.interviewRequests || []).find(r => r.studentId === sid && r.kind === '자기 평가' && r.period === period);
    if (cur) hub.saveInterviewRequest(fn(cur));
  };
  const saveFb = () => {
    if (!fb.trim()) { toast('피드백을 적어 주세요', 'error'); return false; }
    saveRefl(r => saveFeedback(r, fb, by, nowIso())); toast('피드백을 저장했습니다 (확정은 아직)');
    rebaseOpenValues(boxRef.current); // 창을 닫지 않고 저장: 이 값이 기준 → 닫을 때 묻지 않는다
    return true;
  };
  const nameOf = (itemId: string) => k?.items.find(x => x.id === itemId)?.name || '목표';

  /** 지금 저장된 장으로 다시 검사하고 저장. 다음 학생이 있으면 넘어간다 */
  const run = (op: StaffKpiOp, msg: string, next = true, also?: () => void, stay = false) => {
    const cur = (hub.quarterKpis || []).find(x => x.id === kpiId(sid, period));
    const r = staffKpi(cur, op, ctxFor(sid));
    if ('error' in r) { toast(r.error, 'error'); return; }
    hub.saveQuarterKpi(r);
    also?.(); // KPI가 저장된 뒤에만 (돌아보기 확정 · 풀기가 KPI와 어긋나지 않게)
    toast(msg, 'ok');
    // 자동으로 넘기지 않는다 (manager AE 다): 그 자리에서 상태만 바뀌고, 다음 학생 단추가 보인다
    setReturning(false); setNote(''); setGrade(''); setEdit(null);
    if (next) setDone(msg);
    // 끝난 쿼터 대신 마감: 발표 평가 칸으로 포커스 (manager 13:30)
    if (stay) window.setTimeout(() => boxRef.current?.querySelector<HTMLElement>('[aria-label="발표 평가"] button')?.focus(), 50);
  };
  const set = (i: number, p: Partial<KpiItem>) => setItems(xs => xs.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const same = sameStartTarget(items);

  const kpiArea = (
    <>
        {editable ? (
          <div className="kpi-edit">
            {items.map((x, i) => (
              <div key={x.id} className="kpi-edit-item">
                {/* 칸마다 작은 이름 (manager AE: "목표"는 항목 이름, 값은 "목표 값") */}
                <div className="kpi-edit-row">
                  <label className="kpi-field"><span>구분</span><select className="input compact" value={x.kind} onChange={e => set(i, { kind: e.target.value as KpiKind })}>{KPI_KINDS.map(t => <option key={t}>{t}</option>)}</select></label>
                  <label className="kpi-field grow"><span>목표</span><input className="input compact" value={x.name} onChange={e => set(i, { name: e.target.value })} /></label>
                  <button className="btn sm kpi-del" onClick={() => setItems(xs => xs.filter((_, j) => j !== i))} aria-label="이 목표 빼기">빼기</button>
                </div>
                <div className="kpi-edit-row">
                  <label className="kpi-field grow"><span>측정 방법</span><input className="input compact" value={x.measure} onChange={e => set(i, { measure: e.target.value })} /></label>
                  <label className="kpi-field kpi-n"><span>출발</span><input className="input compact" type="number" value={x.start} onChange={e => set(i, { start: Number(e.target.value) })} /></label>
                  <label className="kpi-field kpi-n"><span>목표 값</span><input className="input compact" type="number" value={x.target} onChange={e => set(i, { target: Number(e.target.value) })} /></label>
                  <label className="kpi-field kpi-n"><span>단위</span><input className="input compact" value={x.unit} onChange={e => set(i, { unit: e.target.value })} /></label>
                </div>
              </div>
            ))}
            {items.length < 3 && <button className="linklike small" onClick={() => setItems(xs => [...xs, { id: `k${Date.now()}`, kind: KPI_KINDS.find(t => !xs.some(x => x.kind === t)) || '학업 결과', name: '', measure: '', unit: '', start: 0, target: 0, log: {} }])}>+ 목표 더하기</button>}
            {st === '검토 대기' && same.length > 0 && <p className="tiny caution-text">출발과 목표가 같습니다(유지형): {same.join(', ')}</p>}
          </div>
        ) : k && (
          <table className="t small kpi-table">
            <thead><tr><th>목표</th><th className="num">출발</th><th className="num">현재</th><th className="num">목표 값</th><th className="num">달성</th>{st === '승인' && <th />}</tr></thead>
            <tbody>{k.items.map(x => (
              <tr key={x.id}>
                <td><b>{x.name}</b><div className="tiny muted">{x.kind} · {x.measure}</div>
                  {/* 주마다 적은 값 (최근 4주): 코칭할 때 */}
                  {Object.keys(x.log || {}).length > 0 && <div className="tiny muted kpi-weeks">{Object.keys(x.log).sort().slice(-4).map(w => `${Number(w.slice(5, 7))}/${Number(w.slice(8, 10))} 주 ${x.log[w]}`).join(' → ')}</div>}</td>
                <td className="num" data-label="출발">{x.start}</td><td className="num" data-label="현재">{currentOf(x) ?? ((st === '마감 제출' || st === '확정') ? <span className="kpi-nofinal">최종 값 없음</span> : '–')}</td><td className="num nowrap" data-label="목표 값">{x.target} {x.unit}</td><td className="num" data-label="달성">{(st === '마감 제출' || st === '확정') && currentOf(x) === null ? '0%' : pct(achievement(x))}</td>
                {st === '승인' && <td className="nowrap"><button className="linklike tiny" onClick={() => setEdit({ itemId: x.id, target: String(x.target), reason: '' })}>고치기</button></td>}
              </tr>
            ))}</tbody>
          </table>
        )}

        {edit && (
          <div className="kpi-sub">
            <b className="small">{k?.items.find(i => i.id === edit.itemId)?.name}</b>
            <label className="kpi-num">새 목표 값<input className="input compact" type="number" value={edit.target} onChange={e => setEdit({ ...edit, target: e.target.value })} /></label>
            <input className="input compact grow" value={edit.reason} onChange={e => setEdit({ ...edit, reason: e.target.value })} placeholder="고친 까닭 (학생에게 보입니다)" aria-label="고친 까닭" />
            <button className="btn sm" onClick={() => setEdit(null)}>취소</button>
            <button className="btn sm" onClick={() => run({ op: 'editTarget', itemId: edit.itemId, target: Number(edit.target), reason: edit.reason }, '목표를 고쳤습니다', false)}>고치기</button>
          </div>
        )}

    </>
  );
  const reflArea = (
    <>
        {/* 지표: 학생 화면과 같은 값, 교사 창은 할 일을 주별로 */}
        {(k || sent) && <div className="kpi-self"><ReflectionMetrics m={metrics} teacher /></div>}

        {/* 이번 쿼터 돌아보기: 제출된 것만 글을 보인다(쓰는 중은 아직 보낸 것이 아니다) */}
        <div className="kpi-self">
          <h3 className="small">{periodLabel(period)} 돌아보기 <span className="tiny muted">{!selfEval || (!sent && !selfEval.draft) ? '아직 안 씀' : !sent ? '아직 제출 전 (쓰는 중)' : selfEval.confirmedAt ? '확정됨' : selfEval.writtenBy ? '제출됨 · 선생님이 받아 적음' : '제출됨'}</span></h3>
          {sent && selfEval && <>
            {Object.entries(selfEval.kpiNotes || {}).map(([id, t]) => <p key={id} className="small"><b>{nameOf(id)}</b> {t}</p>)}
            {selfEval.good && <p className="small"><b>잘한 것</b> {selfEval.good}</p>}
            {selfEval.hard && <p className="small"><b>어려웠던 것</b> {selfEval.hard}</p>}
            {selfEval.next && <p className="small"><b>다음 쿼터에 바꿀 것</b> {selfEval.next}</p>}
          </>}
          {/* 초1 · 2: 담임이 받아 적는다 */}
          {young && !sent && !writeIn && <button className="linklike small" onClick={() => setWriteIn({ good: '', hard: '' })}>대신 적기 (말로 듣고 받아 적기)</button>}
          {writeIn && <div className="kpi-writein">
            <textarea className="input" rows={2} value={writeIn.good} onChange={e => setWriteIn({ ...writeIn, good: e.target.value })} placeholder="잘한 것" aria-label="잘한 것" />
            <textarea className="input" rows={2} value={writeIn.hard} onChange={e => setWriteIn({ ...writeIn, hard: e.target.value })} placeholder="어려웠던 것" aria-label="어려웠던 것" />
            <div className="row"><button className="btn sm" onClick={() => setWriteIn(null)}>취소</button>
              <button className="btn sm" onClick={() => {
                if (!writeIn.good.trim() && !writeIn.hard.trim()) { toast('잘한 것이나 어려웠던 것을 적어 주세요', 'error'); return; }
                const next = writeFor(hub.interviewRequests || [], writeIn, { sid, period, by, now: nowIso(), newId: `ir${Date.now().toString(36)}` });
                const r = next.find(x => x.studentId === sid && x.kind === '자기 평가' && x.period === period);
                if (r) hub.saveInterviewRequest(r);
                setWriteIn(null); toast('받아 적었습니다');
              }}>받아 적기 저장</button></div>
          </div>}
        </div>

        {/* 피드백: 저장 ≠ 확정. 학생에게 보인다 */}
        {/* 이 창에서 방금 확인했으면 칸을 그 자리에 읽기 전용으로 둔다 — 창 높이가 줄어 아래 단추가 커서 밑으로 오지 않게 (패턴 2-2) */}
        {sent && selfEval && (selfEval.confirmedAt && !rfDone
          ? selfEval.feedback && <p className="small kpi-fb-read"><b>피드백</b> {selfEval.feedback}</p> /* 확정 뒤에는 읽기만 (check Q 권장 10) */
          : <div className="kpi-sub kpi-fb">
            <textarea className="input grow" rows={2} value={fb} readOnly={rfDone} onChange={e => setFb(e.target.value)} placeholder="돌아보기 피드백 (학생에게 보입니다)" aria-label="돌아보기 피드백" />
            {/* 늘 눌린다: 빈 채로 누르면 알려 준다 (manager 12:40, 오더 U 규칙). 확인 뒤에는 같은 너비의 자리만 */}
            <button className="btn sm" onClick={saveFb} disabled={rfDone} style={rfDone ? { visibility: 'hidden' } : undefined}>피드백 저장</button>
          </div>)}
        {/* 돌아보기만 확인은 돌아보기 구역 안 (오더 U 묶음 5, 패턴 2-1): 아래 줄 단추를 줄이고, 누른 뒤에도 그 자리에 한 줄이 남아
            다른 단추가 커서 밑으로 밀려오지 않는다(패턴 2-2) */}
        {(onlyConfirm || rfDone) && <div className="row kpi-refl-acts">
          {onlyConfirm && !rfDone
            ? <button className={`btn sm${rfOnly ? ' primary' : ''}`} onClick={() => { saveRefl(r => confirmReflection(r, by, nowIso(), fb)); setRfDone(true); toast('돌아보기만 확인했습니다');
              // 누른 단추가 글로 바뀌므로 포커스는 닫기로 (check U3 권장 3)
              window.setTimeout(() => boxRef.current?.querySelector<HTMLElement>('.kpi-actions .btn')?.focus(), 0); }}>돌아보기만 확인</button>
            : <span className="small muted">돌아보기를 확인했습니다</span>}
        </div>}
        {/* KPI 진행 중: 교사가 지금 할 것은 피드백까지, 확정은 마감 제출 뒤 (manager 12:40) */}
        {closeHint && <p className="tiny muted kpi-hint">{closeHint}</p>}

    </>
  );

  const stText = !k ? '미작성' : STATUS_WORD[st || ''] || st;
  const showRefl = rfOnly || st === '마감 제출' || st === '확정' || (sent && !!selfEval && !selfEval.confirmedAt && ended);
  const history = (k?.history || []).filter(h => /변경 요청|목표를 고침|고쳐서/.test(h.text || ''));
  return (
    <div className="page flat kpi-page" ref={boxRef}>
      <div className="kpi-page-top">
        <button type="button" className="linklike small" onClick={() => leave(onBack)}>← 쿼터 성장 목표</button>
        {queue.length > 1 && pos >= 0 && <span className="kpi-page-nav">
          <button type="button" className="btn sm" disabled={!prevId} onClick={() => prevId && leave(() => onGo(prevId))}>← 이전 학생</button>
          <span className="small muted">{pos + 1} / {queue.length}</span>
          <button type="button" className="btn sm" disabled={!nextId} onClick={() => nextId && leave(() => onGo(nextId))}>다음 학생 →</button>
        </span>}
      </div>
      <div className="page-head kpi-page-head">
        <div>
          <h1>{s.name}</h1>
          <p>{gradeLabel(s.birthYear)}{s.classGroup ? ` · ${s.classGroup}` : ''} · {periodLabel(period)} · <b className="kpi-page-st">{stText}</b></p>
        </div>
        {/* 코칭할 때 그 학생의 주간 계획(학생이 쓰는 계획, 점검용)으로 */}
        <Link className="small kpi-plan-link" href={`/students/plans?student=${encodeURIComponent(s.id)}`}>주간 계획 보기</Link>
      </div>
      {done && <div className="kpi-done" role="status"><span className="small">{done}</span>
        {nextId ? <button type="button" className="btn sm primary" onClick={() => onGo(nextId)}>다음 학생 →</button> : <button type="button" className="btn sm" onClick={onBack}>목록으로</button>}
      </div>}
      {/* 변경 요청 대기면 맨 위 한 덩어리 */}
      {k && <KpiChangeDecide k={k} onDecide={op => run(op, op.op === 'approveChange' ? `${s.name} 변경 요청을 승인했습니다` : `${s.name} 변경 요청을 반려했습니다`, false)} />}
        <p className="small muted kpi-page-line">
          {endedNote ? endedNote
            : !k ? '미작성입니다. 예시 초안을 넣으면 학생이 고쳐서 제출합니다.'
            : st === '작성 중' ? '학생이 작성 중입니다.' : st === '돌려받음' ? `반려: ${k.returnNote || ''}`
            : st === '검토 대기' ? '학생이 보냈습니다. 칸을 고쳐서 승인할 수 있습니다.'
            : st === '승인' ? `진행 중 · 쿼터 달성률 ${pct(quarterRate(k))}`
            : st === '마감 제출' ? `마감 제출 · 쿼터 달성률 ${pct(quarterRate(k))}. 발표를 듣고 평가해 확정합니다.`
            : `확정 · 발표 ${k.presentation?.grade || ''}${k.presentation?.note ? ` · ${k.presentation.note}` : ''}`}
        </p>

        {!rfOnly && !noDraft && kpiArea}
        {showRefl && reflArea}
        {rfOnly && !noDraft && <div className="kpi-self">
          <button className="linklike small" aria-expanded={draftOpen} onClick={() => setDraftOpen(!draftOpen)}>목표 초안 넣기 {draftOpen ? '▴' : '▾'}</button>
          {draftOpen && <>{kpiArea}
            <div className="row kpi-refl-acts"><button className="btn sm" onClick={() => run({ op: 'draft', items }, '초안을 넣었습니다. 학생이 고쳐서 보냅니다', false)}>초안 넣기</button></div>
          </>}
        </div>}
        {st === '마감 제출' && (
          <div className="kpi-sub">
            <span className="small kpi-lab">발표 평가</span>
            <div className="seg" role="radiogroup" aria-label="발표 평가">{PRESENT_GRADES.map(g => <button key={g} className={grade === g ? 'on' : ''} onClick={() => setGrade(g)}>{g}</button>)}</div>
            <input className="input compact grow" value={note} onChange={e => setNote(e.target.value)} placeholder="한마디 (선택)" aria-label="한마디" />
          </div>
        )}
        {returning && <textarea className="input kpi-note-input" rows={2} value={note} onChange={e => setNote(e.target.value)} placeholder={st === '확정' ? '확정을 푸는 사유' : '무엇을 고치면 좋을지 한마디 (학생에게 보입니다)'} aria-label={st === '확정' ? '확정을 푸는 사유' : '돌려보내는 한마디'} autoFocus />}

        {st === '마감 제출' && !grade && <p className="tiny muted kpi-hint">발표 평가(우수 · 충족 · 보완)를 고르면 확정할 수 있어요</p>}
        {st === '검토 대기' && !returning && !noDraft && <p className="tiny muted kpi-hint">승인 전에 볼 것: 셀 수 있나 · 내 힘으로 · 출발점 · 주 단위</p>}
        {/* 아래 줄: 오른쪽 정렬, 간격 8, 닫기(또는 취소) → 보조 → 주요 순 */}
        <div className="row kpi-actions">
          {returning && <button className="btn" onClick={() => { setReturning(false); setNote(''); }}>취소</button>}
          {st === '검토 대기' && !returning && !noDraft && <>
            <button className="btn" onClick={() => setReturning(true)}>반려</button>
            <button className="btn primary" onClick={() => run({ op: 'approve', seen, ...(changed ? { items } : {}) }, changed ? '고쳐서 승인했습니다' : '승인했습니다')}>{changed ? '고쳐서 승인' : '승인'}</button>
          </>}
          {st === '검토 대기' && returning && !noDraft && <button className="btn primary" onClick={() => run({ op: 'return', note }, '반려했습니다')}>반려</button>}
          {!rfOnly && !noDraft && (!k || st === '작성 중' || st === '돌려받음') && draftOpen && <button className="btn primary" onClick={() => run({ op: 'draft', items }, '초안을 넣었습니다. 학생이 고쳐서 보냅니다', false)}>초안 넣기</button>}
          {/* 대신 마감: 쿼터 끝 14일 전부터만, 한 번 묻는다(학생은 더 적을 수 없음) */}
          {st === '승인' && finalOpen && <button className="btn" onClick={() => setAskClose(true)}>대신 마감</button>}
          {st === '마감 제출' && <button className="btn primary" disabled={!grade} onClick={() => { if (!grade) return; run({ op: 'evaluate', grade, note }, sent ? '확정했습니다 (돌아보기 함께)' : '확정했습니다', true, sent ? () => saveRefl(r => confirmReflection(r, by, nowIso(), fb)) : undefined); }}>확인 · 확정</button>}
          {/* 돌아보기만 확인은 위 돌아보기 구역 안으로 옮겼다 (묶음 5) */}
          {st === '확정' && !returning && <button className="btn" onClick={() => setReturning(true)}>확정 풀기</button>}
          {st === '확정' && returning && <button className="btn primary" onClick={() => run({ op: 'reopen', reason: note }, selfEval?.confirmedAt ? '확정을 풀었습니다 (돌아보기도)' : '확정을 풀었습니다', false, selfEval?.confirmedAt ? () => saveRefl(unconfirmReflection) : undefined)}>사유 적고 확정 풀기</button>}
        </div>
        {/* 참고 (접힘): 지난 쿼터 결과 · 자기 평가 · 변경 요청 이력 */}
        <details className="kpi-ref">
          <summary className="small">참고 <span className="muted">지난 쿼터 · 자기 평가 · 변경 요청 이력</span></summary>
          {!showRefl && reflArea}
        {past.length > 0 && <div className="kpi-self">
          <h3 className="small">지난 쿼터 결과</h3>
          {past.map(p => (
            <div key={p.period} className="kpi-past-row">
              <button className="linklike small" aria-expanded={pastOpen === p.period} onClick={() => setPastOpen(pastOpen === p.period ? '' : p.period)}>
                {periodLabel(p.period)} · 달성 {pct(p.rate)}{p.grade ? ` · 발표 ${p.grade}` : ''}{p.reflection ? '' : ' · 돌아보기 없음'} {pastOpen === p.period ? '▴' : '▾'}
              </button>
              {pastOpen === p.period && p.reflection && <div className="kpi-past-body">
                {p.reflection.good && <p className="small"><b>잘한 것</b> {p.reflection.good}</p>}
                {p.reflection.hard && <p className="small"><b>어려웠던 것</b> {p.reflection.hard}</p>}
                {p.reflection.next && <p className="small"><b>다음 쿼터에 바꿀 것</b> {p.reflection.next}</p>}
                {p.reflection.feedback && <p className="small muted">그때 피드백 · {p.reflection.feedback}</p>}
              </div>}
            </div>
          ))}
        </div>}

          <div className="kpi-self">
            <h3 className="small">변경 요청 이력</h3>
            {history.length ? history.map((h, n) => <p key={n} className="small"><span className="muted">{(h.at || '').slice(5, 10).replace('-', '/')}</span> {h.text}</p>) : <p className="small muted">없습니다.</p>}
          </div>
        </details>
        {askClose && <ConfirmDialog title={`${s.name} 학생의 목표를 대신 마감할까요?`} ok="대신 마감" onClose={() => setAskClose(false)} onOk={() => run({ op: 'closeFor' }, ended ? '대신 마감했습니다. 발표 평가를 고르세요' : '대신 마감했습니다', false, undefined, ended)}>
          <p>학생은 더 적을 수 없습니다.{k && missingFinal(k).length ? ` 최종 값을 안 적은 목표 ${missingFinal(k).length}개는 0%로 계산됩니다.` : ''}</p>
        </ConfirmDialog>}
    </div>
  );
}
