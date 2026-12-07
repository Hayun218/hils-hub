'use client';
// 쿼터 KPI 검토 창 (담임): 검토 대기 → 승인 · 고쳐서 승인 · 돌려보내기, 진행 중 → 목표 고치기 · 대신 마감,
// 마감 제출 → 발표 평가(우수 · 충족 · 보완) · 확정, 확정 → 확정 풀기, 미작성 · 작성 중 → 초안 넣기(예시).
// 동작은 늘 그 순간 store에 저장된 장을 다시 읽어 staffKpi에 넘긴다(옛 화면으로 덮지 않음).
// 쿼터 돌아보기 점검 (오더 Q 5-3): 지표(할 일은 주별) → 이번 쿼터 돌아보기 → 지난 쿼터(접힌 줄) → 피드백(저장 ≠ 확정) → 발표 평가 · 확정.
// "확인 · 확정"은 KPI 평가와 돌아보기 확정을 함께, "확정 풀기"는 둘 다 푼다. KPI 장이 없는데 돌아보기를 냈으면 "돌아보기만 확인"(예외).
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/lib/auth';
import { gradeLabel as gl, today } from '@/lib/rules';
import { confirmReflection, metricsFor, pastQuarters, reflectionSubmitted, saveFeedback, unconfirmReflection, writeFor } from '@/lib/quarterReflection';
import ReflectionMetrics from './ReflectionMetrics';
import type { HubState, InterviewRequest } from '@/lib/types';
import Link from 'next/link';
import { useHub } from '@/lib/store';
import { gradeLabel } from '@/lib/rules';
import { periodLabel } from '@/lib/reports';
import { trackOf } from '@/lib/graduation';
import { achievement, currentOf, exampleItems, missingFinal, kpiId, KPI_KINDS, PRESENT_GRADES, quarterRate, sameStartTarget, staffKpi, type PresentGrade, type StaffKpiOp } from '@/lib/quarterKpi';
import type { KpiItem, KpiKind } from '@/lib/types';
import { ConfirmDialog } from './ui';
import { toast } from '@/lib/toast';
import type { KpiCtxFor } from '@/app/students/kpi/page';

const pct = (r: number | null) => (r === null ? '–' : `${Math.round(r * 100)}%`);

export default function KpiReview({ sid, period, queue, ctxFor, onNext, onClose }: {
  sid: string; period: string; queue: string[]; ctxFor: KpiCtxFor; onNext: (id: string) => void; onClose: () => void;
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
  const editable = st === '검토 대기' || !k || st === '작성 중' || st === '돌려받음';
  const changed = !!k && JSON.stringify(items) !== JSON.stringify(k.items);
  const auth = useAuth();
  const by = auth.me?.teacherId || auth.me?.id || '교사';
  const selfEval = (hub.interviewRequests || []).find(r => r.studentId === sid && r.kind === '자기 평가' && r.period === period);
  const sent = !!selfEval && reflectionSubmitted(selfEval);
  const young = ['초1', '초2'].includes(gl(s.birthYear));
  const metrics = metricsFor(hub as unknown as HubState, sid, period, today());
  const past = pastQuarters(hub.quarterKpis || [], hub.interviewRequests || [], sid, period);
  const [pastOpen, setPastOpen] = useState('');
  const [fb, setFb] = useState(selfEval?.feedback || '');
  const [writeIn, setWriteIn] = useState<{ good: string; hard: string } | null>(null);
  // KPI 장 없이(또는 쓰는 중 · 돌려받음) 돌아보기만 낸 학생: 돌아보기가 위, "돌아보기만 확인"이 주요, KPI 초안 양식은 접는다 (check Q 반드시 3)
  const rfOnly = sent && !!selfEval && !selfEval.confirmedAt && (!k || st === '작성 중' || st === '돌려받음');
  const [draftOpen, setDraftOpen] = useState(!rfOnly);
  const [askClose, setAskClose] = useState(false);
  // 적어 둔 것이 저장 안 된 채 창을 떠나지 않게 (check Q 반드시, 12:28): 바깥 누르기 · 닫기 · Esc · 다음 학생 모두 여기를 지난다
  const fbDirty = sent && !!selfEval && !selfEval.confirmedAt && fb.trim() !== (selfEval.feedback || '');
  const unsaved = [
    fbDirty && '돌아보기 피드백',
    !!writeIn && !!(writeIn.good.trim() || writeIn.hard.trim()) && '대신 적은 돌아보기',
    note.trim() && (returning ? (st === '확정' ? '확정을 푸는 사유' : '돌려보내는 한마디') : st === '마감 제출' ? '발표 평가 한마디' : ''),
    editable && changed && 'KPI 칸 고친 것',
  ].filter(Boolean) as string[];
  const [leave, setLeave] = useState<null | { go: () => void; fbOnly: boolean }>(null);
  /** 떠나기 전에: 저장 안 된 것이 있으면 화면 안 창으로 묻는다 */
  const guard = (go: () => void, left = unsaved) => { if (left.length) setLeave({ go, fbOnly: left.length === 1 && left[0] === '돌아보기 피드백' }); else go(); };
  const close = () => guard(onClose);
  const boxRef = useRef<HTMLDivElement>(null);
  useEffect(() => { boxRef.current?.focus({ preventScroll: true }); }, [sid]); // 열 때 창에 포커스 (키보드 · 화면 읽기)
  const nowIso = () => new Date().toISOString();
  /** 그 순간 저장된 자기 평가로 고친다 (학생이 그 사이 고쳤을 수 있다) */
  const saveRefl = (fn: (r: InterviewRequest) => InterviewRequest) => {
    const cur = (hub.interviewRequests || []).find(r => r.studentId === sid && r.kind === '자기 평가' && r.period === period);
    if (cur) hub.saveInterviewRequest(fn(cur));
  };
  const saveFb = () => {
    if (!fb.trim()) { toast('피드백을 적어 주세요', 'error'); return false; }
    saveRefl(r => saveFeedback(r, fb, by, nowIso())); toast('피드백을 저장했습니다 (확정은 아직)'); return true;
  };
  const nameOf = (itemId: string) => k?.items.find(x => x.id === itemId)?.name || 'KPI';

  /** 지금 저장된 장으로 다시 검사하고 저장. 다음 학생이 있으면 넘어간다 */
  const run = (op: StaffKpiOp, done: string, next = true, also?: () => void) => {
    const cur = (hub.quarterKpis || []).find(x => x.id === kpiId(sid, period));
    const r = staffKpi(cur, op, ctxFor(sid));
    if ('error' in r) { toast(r.error, 'error'); return; }
    hub.saveQuarterKpi(r);
    also?.(); // KPI가 저장된 뒤에만 (돌아보기 확정 · 풀기가 KPI와 어긋나지 않게)
    toast(done);
    const after = queue[pos + 1];
    // KPI는 저장됐다. 피드백을 함께 저장하지 않는 일(승인 · 돌려보내기 · 대신 마감 …)이면 적어 둔 피드백을 묻고 넘어간다
    guard(() => (next && after ? onNext(after) : onClose()), fbDirty && !also ? ['돌아보기 피드백'] : []);
  };
  const set = (i: number, p: Partial<KpiItem>) => setItems(xs => xs.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const same = sameStartTarget(items);

  const kpiArea = (
    <>
        {editable ? (
          <div className="kpi-edit">
            {items.map((x, i) => (
              <div key={x.id} className="kpi-edit-item">
                <div className="kpi-edit-row">
                  <select className="input compact" value={x.kind} onChange={e => set(i, { kind: e.target.value as KpiKind })} aria-label="종류">{KPI_KINDS.map(t => <option key={t}>{t}</option>)}</select>
                  <input className="input compact grow" value={x.name} onChange={e => set(i, { name: e.target.value })} placeholder="KPI 이름" aria-label="KPI 이름" />
                  <button className="btn sm" onClick={() => setItems(xs => xs.filter((_, j) => j !== i))} aria-label="이 KPI 빼기">빼기</button>
                </div>
                <div className="kpi-edit-row">
                  <input className="input compact grow" value={x.measure} onChange={e => set(i, { measure: e.target.value })} placeholder="어떻게 세나요" aria-label="측정 방법" />
                  <label className="kpi-num">출발<input className="input compact" type="number" value={x.start} onChange={e => set(i, { start: Number(e.target.value) })} /></label>
                  <label className="kpi-num">목표<input className="input compact" type="number" value={x.target} onChange={e => set(i, { target: Number(e.target.value) })} /></label>
                  <input className="input compact kpi-unit" value={x.unit} onChange={e => set(i, { unit: e.target.value })} placeholder="단위" aria-label="단위" />
                </div>
              </div>
            ))}
            {items.length < 3 && <button className="linklike small" onClick={() => setItems(xs => [...xs, { id: `k${Date.now()}`, kind: KPI_KINDS.find(t => !xs.some(x => x.kind === t)) || '학업 결과', name: '', measure: '', unit: '', start: 0, target: 0, log: {} }])}>+ KPI 더하기</button>}
            {st === '검토 대기' && same.length > 0 && <p className="tiny caution-text">출발과 목표가 같습니다(유지형): {same.join(', ')}</p>}
          </div>
        ) : k && (
          <table className="t small kpi-table">
            <thead><tr><th>KPI</th><th className="num">출발</th><th className="num">지금</th><th className="num">목표</th><th className="num">달성</th>{st === '승인' && <th />}</tr></thead>
            <tbody>{k.items.map(x => (
              <tr key={x.id}>
                <td><b>{x.name}</b><div className="tiny muted">{x.kind} · {x.measure}</div>
                  {/* 주마다 적은 값 (최근 4주): 코칭할 때 */}
                  {Object.keys(x.log || {}).length > 0 && <div className="tiny muted kpi-weeks">{Object.keys(x.log).sort().slice(-4).map(w => `${Number(w.slice(5, 7))}/${Number(w.slice(8, 10))} 주 ${x.log[w]}`).join(' → ')}</div>}</td>
                <td className="num">{x.start}</td><td className="num">{currentOf(x) ?? ((st === '마감 제출' || st === '확정') ? <span className="kpi-nofinal">최종 값 없음</span> : '–')}</td><td className="num nowrap">{x.target} {x.unit}</td><td className="num">{(st === '마감 제출' || st === '확정') && currentOf(x) === null ? '0%' : pct(achievement(x))}</td>
                {st === '승인' && <td className="nowrap"><button className="linklike tiny" onClick={() => setEdit({ itemId: x.id, target: String(x.target), reason: '' })}>고치기</button></td>}
              </tr>
            ))}</tbody>
          </table>
        )}

        {edit && (
          <div className="kpi-sub">
            <b className="small">{k?.items.find(i => i.id === edit.itemId)?.name}</b>
            <label className="kpi-num">새 목표<input className="input compact" type="number" value={edit.target} onChange={e => setEdit({ ...edit, target: e.target.value })} /></label>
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
          <h3 className="small">이번 쿼터 돌아보기 <span className="tiny muted">{!selfEval || (!sent && !selfEval.draft) ? '아직 안 씀' : !sent ? '아직 제출 전 (쓰는 중)' : selfEval.confirmedAt ? '확정됨' : selfEval.writtenBy ? '제출됨 · 선생님이 받아 적음' : '제출됨'}</span></h3>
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
        {sent && selfEval && (selfEval.confirmedAt
          ? selfEval.feedback && <p className="small kpi-fb-read"><b>피드백</b> {selfEval.feedback}</p> /* 확정 뒤에는 읽기만 (check Q 권장 10) */
          : <div className="kpi-sub kpi-fb">
            <textarea className="input grow" rows={2} value={fb} onChange={e => setFb(e.target.value)} placeholder="돌아보기 피드백 (학생에게 보입니다)" aria-label="돌아보기 피드백" />
            {/* 늘 눌린다: 빈 채로 누르면 알려 준다 (manager 12:40, 오더 U 규칙) */}
            <button className="btn sm" onClick={saveFb}>피드백 저장</button>
          </div>)}
        {/* KPI 진행 중: 교사가 지금 할 것은 피드백까지, 확정은 마감 제출 뒤 (manager 12:40) */}
        {sent && selfEval && !selfEval.confirmedAt && st === '승인' && <p className="tiny muted kpi-hint">확정은 학생이 마감 제출한 뒤 발표 평가와 함께 합니다.</p>}

    </>
  );

  return (
    <div className="modal-bg" onClick={e => { if (e.target === e.currentTarget) close(); }} onKeyDown={e => { if (e.key === 'Escape' && !leave && !askClose) { e.stopPropagation(); close(); } }}>
      <div className="modal kpi-modal" role="dialog" aria-label={`${s.name} 쿼터 KPI`} ref={boxRef} tabIndex={-1}>
        <div className="spread">
          <h2>{s.name} <span className="tiny muted">{gradeLabel(s.birthYear)} · {periodLabel(period)}</span></h2>
          <span className="tiny muted kpi-head-side">
            {/* 코칭할 때 그 학생의 주간 계획(학생이 쓰는 계획, 점검용)으로 */}
            <Link href={`/students/plans?student=${encodeURIComponent(s.id)}`}>주간 계획 보기</Link>
            {queue.length > 1 && pos >= 0 && <span>{pos + 1} / {queue.length}</span>}
          </span>
        </div>
        <p className="small muted" style={{ margin: '0 0 12px' }}>
          {!k ? '아직 쓰지 않았습니다. 예시로 초안을 넣어 줄 수 있어요(학생이 고쳐서 보냅니다).'
            : st === '작성 중' ? '학생이 쓰는 중입니다.' : st === '돌려받음' ? `돌려보냄: ${k.returnNote || ''}`
            : st === '검토 대기' ? '학생이 보냈습니다. 칸을 고쳐서 승인할 수 있습니다.'
            : st === '승인' ? `진행 중 · 쿼터 달성률 ${pct(quarterRate(k))}`
            : st === '마감 제출' ? `마감 제출 · 쿼터 달성률 ${pct(quarterRate(k))}. 발표를 듣고 평가해 확정합니다.`
            : `확정 · 발표 ${k.presentation?.grade || ''}${k.presentation?.note ? ` · ${k.presentation.note}` : ''}`}
        </p>

        {!rfOnly && kpiArea}
        {reflArea}
        {rfOnly && <div className="kpi-self">
          <button className="linklike small" aria-expanded={draftOpen} onClick={() => setDraftOpen(!draftOpen)}>KPI 초안 넣기 {draftOpen ? '▴' : '▾'}</button>
          {draftOpen && kpiArea}
        </div>}
        {past.length > 0 && <div className="kpi-self">
          <h3 className="small">지난 쿼터</h3>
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

        {st === '마감 제출' && (
          <div className="kpi-sub">
            <span className="small kpi-lab">발표 평가</span>
            <div className="seg" role="radiogroup" aria-label="발표 평가">{PRESENT_GRADES.map(g => <button key={g} className={grade === g ? 'on' : ''} onClick={() => setGrade(g)}>{g}</button>)}</div>
            <input className="input compact grow" value={note} onChange={e => setNote(e.target.value)} placeholder="한마디 (선택)" aria-label="한마디" />
          </div>
        )}
        {returning && <textarea className="input kpi-note-input" rows={2} value={note} onChange={e => setNote(e.target.value)} placeholder={st === '확정' ? '확정을 푸는 사유' : '무엇을 고치면 좋을지 한마디 (학생에게 보입니다)'} aria-label={st === '확정' ? '확정을 푸는 사유' : '돌려보내는 한마디'} autoFocus />}

        {st === '마감 제출' && !grade && <p className="tiny muted kpi-hint">발표 평가(우수 · 충족 · 보완)를 고르면 확정할 수 있어요</p>}
        {st === '검토 대기' && !returning && <p className="tiny muted kpi-hint">승인 전에 볼 것: 셀 수 있나 · 내 힘으로 · 출발점 · 주 단위</p>}
        {/* 아래 줄: 오른쪽 정렬, 간격 8, 닫기(또는 취소) → 보조 → 주요 순 */}
        <div className="row modal-actions kpi-actions">
          {returning
            ? <button className="btn" onClick={() => { setReturning(false); setNote(''); }}>취소</button>
            : <button className="btn" onClick={close}>닫기</button>}
          {st === '검토 대기' && !returning && <>
            <button className="btn" onClick={() => setReturning(true)}>돌려보내기</button>
            <button className="btn primary" onClick={() => run({ op: 'approve', seen, ...(changed ? { items } : {}) }, changed ? '고쳐서 승인했습니다' : '승인했습니다')}>{changed ? '고쳐서 승인' : '승인'}</button>
          </>}
          {st === '검토 대기' && returning && <button className="btn primary" onClick={() => run({ op: 'return', note }, '돌려보냈습니다')}>돌려보내기</button>}
          {(!k || st === '작성 중' || st === '돌려받음') && draftOpen && <button className={`btn${rfOnly ? '' : ' primary'}`} onClick={() => run({ op: 'draft', items }, '초안을 넣었습니다. 학생이 고쳐서 보냅니다', false)}>초안 넣기</button>}
          {/* 대신 마감: 쿼터 끝 14일 전부터만, 한 번 묻는다(학생은 더 적을 수 없음) */}
          {st === '승인' && finalOpen && <button className="btn" onClick={() => setAskClose(true)}>대신 마감</button>}
          {st === '마감 제출' && <button className="btn primary" disabled={!grade} onClick={() => { if (!grade) return; run({ op: 'evaluate', grade, note }, sent ? '확정했습니다 (돌아보기 함께)' : '확정했습니다', true, sent ? () => saveRefl(r => confirmReflection(r, by, nowIso(), fb)) : undefined); }}>확인 · 확정</button>}
          {/* KPI 장이 없는데(또는 마감 전) 돌아보기만 낸 학생: 예외로 돌아보기만 확정 */}
          {sent && selfEval && !selfEval.confirmedAt && (!k || st === '작성 중' || st === '돌려받음' || st === '검토 대기') && <button className={`btn${rfOnly ? ' primary' : ''}`} onClick={() => { saveRefl(r => confirmReflection(r, by, nowIso(), fb)); toast('돌아보기만 확인했습니다'); }}>돌아보기만 확인</button>}
          {st === '확정' && !returning && <button className="btn" onClick={() => setReturning(true)}>확정 풀기</button>}
          {st === '확정' && returning && <button className="btn primary" onClick={() => run({ op: 'reopen', reason: note }, selfEval?.confirmedAt ? '확정을 풀었습니다 (돌아보기도)' : '확정을 풀었습니다', false, selfEval?.confirmedAt ? () => saveRefl(unconfirmReflection) : undefined)}>사유 적고 확정 풀기</button>}
        </div>
        {leave && <ConfirmDialog title="저장하지 않은 내용이 있어요" ok={leave.fbOnly ? '피드백 저장하고 나가기' : '버리고 나가기'} danger={!leave.fbOnly}
          onClose={() => setLeave(null)}
          onOk={() => { const l = leave; if (l.fbOnly && !saveFb()) return; l.go(); }}
          extra={leave.fbOnly ? <button type="button" className="linklike small" onClick={() => { const l = leave; setLeave(null); l.go(); }}>저장하지 않고 나가기</button> : undefined}>
          <p>{unsaved.length ? unsaved.join(' · ') : '돌아보기 피드백'}{leave.fbOnly ? '을 아직 저장하지 않았습니다.' : '이(가) 저장되지 않았습니다. 나가면 사라집니다.'}</p>
        </ConfirmDialog>}
        {askClose && <ConfirmDialog title={`${s.name} 학생의 KPI를 대신 마감할까요?`} ok="대신 마감" onClose={() => setAskClose(false)} onOk={() => run({ op: 'closeFor' }, '대신 마감했습니다', false)}>
          <p>학생은 더 적을 수 없습니다.{k && missingFinal(k).length ? ` 최종 값을 안 적은 KPI ${missingFinal(k).length}개는 0%로 계산됩니다.` : ''}</p>
        </ConfirmDialog>}
      </div>
    </div>
  );
}
