'use client';
// 입학 절차 (오더 AA 2026-12-08, 제28조 제1항): 문의 → 상담 → 체험 입학 → 합격 여부 → 입학. 규칙은 lib/admissionFlow.ts.
//  - AdmissionFlowSection: 학생 상세 안 한 구역. 다섯 단계가 한 줄씩, 지금 단계만 펼쳐 서류 줄(씀 / 안 씀)과 주요 단추 하나.
//    지난 단계는 접힌 한 줄(끝낸 날), 다음 단계는 흐리게. (예전 StudentFlow 여정 막대 · 입학 서류 카드를 합침)
//  - AdmissionDocsFold: 재학 이후 학적 칸의 "입학 서류" 한 줄(펼치면 보기 전용 서류 줄)
//  - AdmissionAction: 단계의 다음 할 일 단추 하나 (입학 화면 줄 · 학생 상세 공용) + 상담 일지 창 · 결과 정하기 창
//  - 단계를 바꾸는 단추는 묻지 않고 바꾸고 알림에 되돌리기(지우기 규칙). 학적 이력은 store.updateStudent(withHistory)가 남긴다.
import Link from 'next/link';
import { UNDO } from '@/lib/messages';
import { useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useHub } from '@/lib/store';
import { useAuth } from '@/lib/auth';
import { today } from '@/lib/rules';
import { pickable } from '@/lib/staff';
import { ro, stageOf } from '@/lib/admission';
import { STEPS, DOC_TITLE, WORD_TONE, canRedecide, decide, formHref, formOf, isClosed, nextAction, partWord, removeConsult, resume, saveConsult, startTrial, stepOf, wordOf, type Action, type Decision, type DocNo, type Step, type Word, trialPeriod, trialLastWeek, setTrialPeriod, trialEndDefault } from '@/lib/admissionFlow';
import { trialForms, trialHref, trialStatus } from '@/lib/trialForm';
import { toast } from '@/lib/toast';
import type { AdmissionConsult, Student } from '@/lib/types';
import { ArtLink, backdropClose } from './ui';

const md = (d?: string) => (d ? `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}` : '');

/** 학생마다 입학 절차를 바꾼 횟수: 알림의 "되돌리기"는 그 뒤로 더 바꾸지 않았을 때만 (먼저 알림이 최신 값을 옛 값으로 덮지 않게, check AA 권장 2) */
const changeSeq = new Map<string, number>();
function undoableChange(hub: ReturnType<typeof useHub>, s: Student, p: Partial<Student>, msg: string) {
  const prev: Partial<Student> = { status: s.status, admission: s.admission, history: s.history || [] };
  hub.updateStudent(s.id, p);
  const mine = (changeSeq.get(s.id) || 0) + 1;
  changeSeq.set(s.id, mine);
  toast(`${s.name}: ${msg}`, 'ok', {
    label: UNDO,
    run: () => {
      if (changeSeq.get(s.id) !== mine) { toast('그 뒤에 바꾼 내용이 있어 실행 취소하지 않았습니다', 'info'); return; }
      hub.updateStudent(s.id, prev);
      changeSeq.set(s.id, mine + 1);
      toast('실행을 취소했습니다', 'ok');
    },
  });
}

/** 서류 한 줄: 점(--tone-*) · 이름 · 상태 낱말(lib/admissionFlow wordOf · partWord 한 벌). "다음에 쓸 것" 하나만 바탕까지 caution */
function DocLine({ href, label, word, extra, optional }: { href: string; label: string; word: Word; extra?: string; optional?: boolean }) {
  return (
    <li>
      <Link href={href} className={`af-doc t-${WORD_TONE[word]}${word === '다음에 쓸 것' ? ' next' : ''}`}>
        <span className="af-dot" aria-hidden />
        <span className="af-doc-label">{label}{optional && <span className="af-opt"> 선택</span>}</span>
        <span className="af-doc-state">{[word, extra].filter(Boolean).join(' · ')}</span>
      </Link>
    </li>
  );
}

function docLine(s: Student, forms: ReturnType<typeof useHub>['forms'], no: DocNo, nextNo?: number, optional?: boolean) {
  return <DocLine key={no} href={formHref(s.id, no)} label={`${DOC_TITLE[no]} (별지 ${no})`} word={wordOf(formOf(forms, s.id, no), nextNo === no)} optional={optional} />;
}

/** 체험 입학: 체험 기간 한 줄 + 체험 입학 진단(별지 2) 한 줄 (오더 AE 가 — 진단은 마지막 주에 한 번 쓴다, 일찍 써도 막지 않음) */
function TrialLines({ s, live }: { s: Student; live: boolean }) {
  const hub = useHub();
  const f = trialForms(hub.forms, s.id).cur;
  const p = trialPeriod(s.admission);
  const fin = trialStatus(f?.values)[4];
  const early = live && !f && !trialLastWeek(s.admission, today());
  const [editing, setEditing] = useState(false);
  return <>
    {p && <li><div className="af-doc af-static"><span aria-hidden /><span className="af-doc-label">체험 기간</span><span className="af-doc-state">{md(p.from)} ~ {md(p.to)}{live && <> · <button type="button" className="linklike small" onClick={() => setEditing(true)}>고치기</button></>}</span></div></li>}
    {editing && p && <TrialPeriodDialog title="체험 기간" ok="저장" from={p.from} to={p.to} onClose={() => setEditing(false)}
      onSave={(f, t) => { const r = setTrialPeriod(s, f, t); if ('error' in r) return; hub.updateStudent(s.id, r); setEditing(false); toast('체험 기간을 고쳤습니다', 'ok'); }} />}
    <DocLine href={trialHref(s.id)} label="체험 입학 진단 (별지 2)" word={wordOf(f, live && !early)}
      extra={early ? '마지막 주에 작성합니다.' : fin.written ? [fin.who, fin.date].filter(Boolean).join(' · ') : undefined} />
  </>;
}

export function AdmissionFlowSection({ s, onAdmit }: { s: Student; onAdmit: () => void }) {
  const hub = useHub();
  const forms = hub.forms;
  const a = s.admission;
  const now = stepOf(s, forms);
  const closed = isClosed(s);
  const [editing, setEditing] = useState<AdmissionConsult | 'new' | null>(null);
  const consults = [...(a?.consults || [])].sort((x, y) => x.date.localeCompare(y.date) || (x.time || '').localeCompare(y.time || ''));
  const act = nextAction(s, forms);
  const nextDoc = act && act.kind === 'href' && /form=(\d+)/.exec(act.href)?.[1];
  // 닫힌(보류 · 불합격) 학생: 결과를 정한 줄(체험을 했으면 합격 여부, 아니면 상담 · 문의)에 결과와 날짜 + 다시 진행 (check AA 2라운드 반드시 2b · 3)
  const reached: Step = closed ? (a?.trialFrom ? '합격 여부' : consults.length ? '상담' : '문의') : now || '입학';
  const idx = STEPS.indexOf(reached);
  const doneLine = (step: Step): string => {
    switch (step) {
      case '문의': return md(a?.inquiredAt);
      case '상담': return consults.length ? `상담 ${consults.length}회 · ${md(consults[0].date)}` : md(a?.consultAt);
      case '체험 입학': { const p = trialPeriod(a); return p ? `${md(p.from)} ~ ${md(p.to)}` : ''; }
      case '합격 여부': return a?.stage === '합격' ? `합격 ${md(a.decidedAt)}` : '';
      default: return '';
    }
  };
  const later: Record<Step, string> = {
    문의: '', 상담: '상담 일지 · 입학원서 · 자기소개서', '체험 입학': '3주 · 마지막 주에 체험 입학 진단 (별지 2)',
    '합격 여부': '최종 심사를 마치면 고를 수 있습니다', 입학: '서약서 및 동의서 · 입학 처리',
  };
  const word9 = wordOf(formOf(forms, s.id, 9));
  const missing9 = word9 !== '씀';

  return (
    <section className="af">
      <div className="sd-head"><h2>입학 절차 <ArtLink no={28} /></h2></div>
      <ol className="af-steps">
        {STEPS.map((step, i) => {
          const state = i < idx ? 'done' : i === idx ? (closed ? 'closed' : 'now') : 'later';
          return (
            <li key={step} className={`af-step ${state}`} aria-current={state === 'now' || state === 'closed' ? 'step' : undefined}>
              <div className="af-step-head">
                <span className="af-mark" aria-hidden>{state === 'done' ? '✓' : state === 'now' ? '●' : state === 'closed' ? '–' : '○'}</span>
                <span className="af-step-name">{step}</span>
                <span className="af-step-note">
                  {state === 'closed' ? <b>{stageOf(s)} {md(a?.decidedAt)}</b>
                    : state === 'done' ? doneLine(step) : state === 'later' ? (closed ? '' : later[step]) : step === '문의' ? `${md(a?.inquiredAt)}${a?.source ? ` · ${a.source}` : ''}` : ''}
                  {state === 'done' && step === '상담' && missing9 && <span className="af-miss"> · 입학원서 {word9}</span>}
                </span>
              </div>
              {state === 'closed' && <div className="af-body"><div className="af-act"><AdmissionAction s={s} primary /></div></div>}
              {state === 'now' && (
                <div className="af-body">
                  {step === '문의' && (a?.note || s.note) && <p className="af-note">{a?.note || s.note}</p>}
                  {step === '상담' && <>
                    <ul className="af-docs">
                      {/* 상담 일지가 먼저 (manager 피드백 3). 없으면 "상담 일지" 줄 하나(다음에 쓸 것) + 주요 단추, 있으면 줄마다 날짜 · 상담자 + 작은 "+ 상담 일지" */}
                      {consults.length === 0 && <li><button type="button" className="af-doc t-caution next" onClick={() => setEditing('new')}>
                        <span className="af-dot" aria-hidden /><span className="af-doc-label">상담 일지</span><span className="af-doc-state">다음에 쓸 것</span>
                      </button></li>}
                      {consults.map(c => (
                        <li key={c.id}><button type="button" className="af-doc t-ok" onClick={() => setEditing(c)}>
                          <span className="af-dot" aria-hidden />
                          <span className="af-doc-label">상담 일지 {md(c.date)}{c.time ? ` ${c.time}` : ''}</span>
                          <span className="af-doc-state">{[hub.teacherName(c.by), c.attendees.join(' · ')].filter(Boolean).join(' · ')}</span>
                        </button></li>
                      ))}
                      {consults.length > 0 && <li><button type="button" className="linklike small af-add" onClick={() => setEditing('new')}>+ 상담 일지</button></li>}
                      {docLine(s, forms, 9)}
                      {docLine(s, forms, 10, undefined, true)}
                    </ul>
                  </>}
                  {step === '체험 입학' && <ul className="af-docs"><TrialLines s={s} live /></ul>}
                  {step === '합격 여부' && <ul className="af-docs"><TrialLines s={s} live={false} /></ul>}
                  {step === '입학' && <ul className="af-docs">
                    {missing9 && docLine(s, forms, 9, Number(nextDoc))}
                    {docLine(s, forms, 11, Number(nextDoc))}
                  </ul>}
                  <div className="af-act"><AdmissionAction s={s} primary onAdmit={onAdmit} /></div>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {editing && <ConsultModal s={s} consult={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </section>
  );
}

/** 재학 이후: 학적 칸의 "입학 서류" 한 줄, 펼치면 보기 전용 서류 줄 */
export function AdmissionDocsFold({ s }: { s: Student }) {
  const hub = useHub();
  const st = (no: DocNo) => wordOf(formOf(hub.forms, s.id, no));
  const trial = trialForms(hub.forms, s.id).cur;
  const n = ([9, 11] as DocNo[]).filter(no => st(no) === '씀').length;
  const consults = s.admission?.consults || [];
  return (
    <details className="af-fold">
      <summary>입학 서류 <b>{n} / 2</b>{st(10) === '씀' ? ' · 자기소개서' : ''}{trial ? ` · 체험 입학 진단${trial.status === '완료' ? '' : ' (쓰는 중)'}` : ''}{consults.length ? ` · 상담 ${consults.length}회` : ''}</summary>
      <ul className="af-docs">
        {consults.map(c => <li key={c.id} className="af-doc t-ok af-static"><span className="af-dot" aria-hidden /><span className="af-doc-label">상담 일지 {md(c.date)}</span>
          <span className="af-doc-state">{[c.traits, c.attitude, c.family].filter(Boolean).join(' / ') || '—'}</span></li>)}
        {docLine(s, hub.forms, 9)}
        {docLine(s, hub.forms, 10, undefined, true)}
        {docLine(s, hub.forms, 11)}
        {trial && <DocLine href={trialHref(s.id)} label="체험 입학 진단 (별지 2)" word={wordOf(trial)} />}
      </ul>
    </details>
  );
}

/** 체험 기간 두 칸 (오더 AE 추가 2): 끝 기본값 = 시작 + 3주(끝을 손대기 전까지 시작을 따라감), 끝 < 시작이면 막고 한 줄 */
function TrialPeriodDialog({ title, ok, from: f0, to: t0, onSave, onClose }: { title: string; ok: string; from: string; to?: string; onSave: (from: string, to: string) => void; onClose: () => void }) {
  const [from, setFrom] = useState(f0);
  const [to, setTo] = useState(t0 || trialEndDefault(f0));
  const [touched, setTouched] = useState(!!t0);
  const [err, setErr] = useState('');
  const save = () => {
    if (!from || !to) { setErr('시작과 끝 날짜를 모두 적어 주세요.'); return; }
    if (to < from) { setErr('끝 날짜가 시작보다 빠릅니다.'); return; }
    onSave(from, to);
  };
  return (
    <div className="modal-bg" onClick={e => { if (e.target === e.currentTarget) onClose(); }} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}>
      <div className="modal confirm-dialog" role="dialog" aria-modal="true" aria-label={title}>
        <h2>{title}</h2>
        <div className="confirm-body af-period">
          <label className="field">시작<input className="input" type="date" value={from} autoFocus onChange={e => { setFrom(e.target.value); setErr(''); if (!touched && e.target.value) setTo(trialEndDefault(e.target.value)); }} /></label>
          <label className="field">끝<input className="input" type="date" value={to} aria-invalid={!!err} onChange={e => { setTo(e.target.value); setTouched(true); setErr(''); }} /></label>
          {err ? <p className="field-err" role="alert">{err}</p> : <p className="tiny muted">기본은 3주입니다. 마지막 주(끝 6일 전부터)에 체험 입학 진단을 씁니다.</p>}
        </div>
        <div className="row confirm-acts">
          <button className="btn" onClick={onClose}>취소</button>
          <button className="btn primary" onClick={save}>{ok}</button>
        </div>
      </div>
    </div>
  );
}

/** 단계의 다음 할 일 단추 하나 (+ 그 단추가 여는 창). 보류는 문의 · 상담 · 체험 입학 줄에서 옆 흐린 단추로 */
export function AdmissionAction({ s, primary, onAdmit, admitHref, onChanged, withHold }: {
  s: Student; primary?: boolean; onAdmit?: () => void; admitHref?: string; onChanged?: () => void; withHold?: boolean;
}) {
  const hub = useHub();
  const [consult, setConsult] = useState(false);
  const [deciding, setDeciding] = useState(false);
  const [starting, setStarting] = useState(false);
  const act: Action | null = nextAction(s, hub.forms);
  const cls = `btn${primary ? ' primary' : ' sm'}`;
  const change = (p: Partial<Student>, msg: string) => { undoableChange(hub, s, p, msg); onChanged?.(); };
  const step = stepOf(s, hub.forms);
  const hold = withHold && (step === '문의' || step === '상담' || step === '체험 입학');
  if (!act) return null;
  return <>
    {hold && <button type="button" className="btn sm ghost" onClick={() => change(decide(s, '보류', today()), '보류로 바꿨습니다')}>보류</button>}
    {act.kind === 'href' && <Link className={cls} href={act.href}>{act.label}</Link>}
    {act.kind === 'consult' && <button type="button" className={cls} onClick={() => setConsult(true)}>{act.label}</button>}
    {act.kind === 'start-trial' && <button type="button" className={cls} onClick={() => setStarting(true)}>{act.label}</button>}
    {starting && <TrialPeriodDialog title="체험 입학 시작" ok="체험 입학 시작" from={today()} onClose={() => setStarting(false)}
      onSave={(f, t) => { setStarting(false); change(startTrial(s, today(), t, f), '체험 입학을 시작했습니다'); }} />}
    {act.kind === 'decide' && <button type="button" className={cls} onClick={() => setDeciding(true)}>{act.label}</button>}
    {act.kind === 'resume' && <button type="button" className={cls} onClick={() => change(resume(s), '입학 절차를 다시 진행합니다')}>{act.label}</button>}
    {act.kind === 'resume' && canRedecide(s) && <button type="button" className="btn sm ghost" onClick={() => setDeciding(true)}>결과 바꾸기</button>}
    {act.kind === 'admit' && (onAdmit ? <button type="button" className={cls} onClick={onAdmit}>{act.label}</button> : <Link className={cls} href={admitHref || `/students/${s.id}?admit=1`}>{act.label}</Link>)}
    {consult && <ConsultModal s={s} onClose={() => setConsult(false)} onSaved={onChanged} />}
    {deciding && <DecideModal s={s} onClose={() => setDeciding(false)} onPick={d => { setDeciding(false); change(decide(s, d, today()), d === '합격' ? '합격 — 다음은 서약서 및 동의서 · 입학 처리입니다' : `${ro(d)} 정했습니다`); }} />}
  </>;
}

const ATTENDEES = ['학생', '어머니', '아버지', '그 밖'];
/** 창은 body에 (입학 표의 오른쪽 정렬 칸 안에서 열려도 글이 오른쪽으로 쏠리지 않게) */
const Layer = ({ children }: { children: ReactNode }) => (typeof document === 'undefined' ? null : createPortal(children, document.body));

/** 입학 상담 일지 (양식 없이 간략히, 하윤 12/8): 날짜 · 시간 · 함께 온 사람 · 상담자(기본 학교장) · 짧은 글 세 칸. 비워도 저장 */
export function ConsultModal({ s, consult, onClose, onSaved }: { s: Student; consult?: AdmissionConsult; onClose: () => void; onSaved?: () => void }) {
  const hub = useHub();
  const auth = useAuth();
  const d = today();
  const principal = hub.teachers.find(t => t.role === '학교장')?.id;
  const [c, setC] = useState<AdmissionConsult>(consult || { id: hub.newId('ac'), date: d, time: '', by: principal || auth.me?.teacherId || '', attendees: [] });
  const set = (p: Partial<AdmissionConsult>) => setC({ ...c, ...p });
  const staff = pickable(hub.teachers, d, c.by);
  const save = () => {
    const clean: AdmissionConsult = { ...c, time: c.time || undefined, traits: c.traits?.trim() || undefined, attitude: c.attitude?.trim() || undefined, family: c.family?.trim() || undefined };
    hub.updateStudent(s.id, saveConsult(s, clean, d));
    changeSeq.set(s.id, (changeSeq.get(s.id) || 0) + 1);
    onSaved?.();
    onClose();
  };
  const remove = () => {
    if (!consult) return;
    undoableChange(hub, s, removeConsult(s, consult.id), `상담 일지(${consult.date})를 삭제했습니다`);
    onClose();
  };
  return (<Layer>
    <div className="modal-bg" onClick={backdropClose(onClose)}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <h2>{s.name} 입학 상담 일지</h2>
        <div className="stack">
          <div className="grid g3">
            <label className="field">날짜<input type="date" value={c.date} onChange={e => set({ date: e.target.value || d })} /></label>
            <label className="field">시간<input type="time" value={c.time || ''} onChange={e => set({ time: e.target.value })} /></label>
            <label className="field">상담자<select value={c.by} onChange={e => set({ by: e.target.value })}>
            {!c.by && <option value="">고르세요</option>}
            {staff.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select></label>
          </div>
          <div className="field">함께 온 사람
            <div className="filter-chips" role="group" aria-label="함께 온 사람">
              {ATTENDEES.map(x => { const on = c.attendees.includes(x); return <button key={x} type="button" aria-pressed={on} className={on ? 'on' : ''} onClick={() => set({ attendees: on ? c.attendees.filter(y => y !== x) : [...c.attendees, x] })}>{x}</button>; })}
            </div>
          </div>
          {/* 글 칸은 두 줄 높이에서 시작해 내용만큼 늘어난다 — 창 전체가 높이 720에 스크롤 없이 (manager 피드백 1) */}
          <label className="field">학생 특이 사항<textarea className="af-ta" rows={2} value={c.traits || ''} onChange={e => set({ traits: e.target.value })} /></label>
          <label className="field">태도<textarea className="af-ta" rows={2} value={c.attitude || ''} onChange={e => set({ attitude: e.target.value })} /></label>
          <label className="field">가정 · 학부모<textarea className="af-ta" rows={2} value={c.family || ''} placeholder="지원 동기 · 요청" onChange={e => set({ family: e.target.value })} /></label>
        </div>
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 18 }}>
          {consult && <button className="btn ghost" style={{ marginRight: 'auto' }} onClick={remove}>지우기</button>}
          <button className="btn" onClick={onClose}>취소</button>
          <button className="btn primary" onClick={save}>저장</button>
        </div>
      </div>
    </div>
  </Layer>);
}

/** 합격 여부: 별지 2 "완료로 표시"가 된 뒤에만 열린다. 합격 / 불합격 / 보류 */
function DecideModal({ s, onClose, onPick }: { s: Student; onClose: () => void; onPick: (d: Decision) => void }) {
  const [d, setD] = useState<Decision>('합격');
  return (<Layer>
    <div className="modal-bg" onClick={backdropClose(onClose)}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <h2>{s.name} 합격 여부</h2>
        <p className="small muted" style={{ marginTop: 0 }}>체험 입학 최종 심사(별지 2)를 마쳤습니다. 결과를 골라 주세요. <ArtLink no={28} /></p>
        <div className="seg" role="radiogroup" aria-label="결과">{(['합격', '불합격', '보류'] as Decision[]).map(x => <button key={x} type="button" role="radio" aria-checked={d === x} className={d === x ? 'on' : ''} onClick={() => setD(x)}>{x}</button>)}</div>
        <p className="small muted">{d === '합격' ? '다음은 학부모 서약서 및 동의서(별지 11)와 입학 처리입니다.' : '입학 목록 아래 "불합격 · 보류"로 옮겨집니다. 기록은 그대로 남습니다.'}</p>
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 18 }}>
          <button className="btn" onClick={onClose}>취소</button>
          <button className="btn primary" onClick={() => onPick(d)}>{ro(d)} 정하기</button>
        </div>
      </div>
    </div>
  </Layer>);
}
