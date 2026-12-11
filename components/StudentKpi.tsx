'use client';
// 학생 화면 "계획" 탭 맨 위의 쿼터 KPI 띠 (묶음 K4). 평소엔 접힌 띠(KPI당 한 줄), 써야 할 때만 펼친 채 나온다.
// 저장은 /api/me { action: 'kpi', req } — 규칙 · 상태는 서버의 studentKpi가 정한다. 막대 없이 글자만, 상태 색은 tone 네 가지.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { today } from '@/lib/rules';
import { periodLabel } from '@/lib/reports';
import { mondayOf } from '@/lib/studyPlan';
import { NEED_SENTENCE, SENTENCE_MAX, achievement, canAcceptDraft, currentOf, editedSinceReturn, KPI_DEFAULT_ROWS, KPI_KINDS, KPI_MAX, numErrors, quarterRate, type StudentKpiOp } from '@/lib/quarterKpi';
import { blankKpiItem } from './KpiItemsEditor';
import { useLeaveGuard } from '@/lib/leaveGuard';
import { STUDENT_ASK_DISCARD_EDIT } from '@/lib/messages';
import type React from 'react';
import type { CareerPlan, CommonGoal, KpiItem, KpiKind, QuarterKpi, ShownStatus, Submission } from '@/lib/types';
import { commonProgress } from '@/lib/commonGoal';
import { Badge, Card, ConfirmDialog, Select, type CardTone } from './ui';

/** 카테고리 색 (B-61): 학업 결과 = deep, 학업 과정 = teal, 성장·진로 = gold (tokens --cat-1/2/3) */
const catOf = (k: KpiKind): CardTone => (k === '학업 결과' ? 1 : k === '학업 과정' ? 2 : 3);
import { toast } from '@/lib/toast';

export type MeKpi = {
  period: string; calling: boolean; young: boolean;
  window: { start: string; end: string; firstWeek: boolean; lastWeek: boolean; finalOpen: boolean; ended: boolean };
  current: QuarterKpi | null; shown: ShownStatus; past: QuarterKpi[];
  commonGoals?: CommonGoal[]; // 쿼터 공통 목표 (B-63, 내 반 것, lib/studentView)
  countRange?: { start: string; end: string }; // 공통 목표 집계 기간 (개학 전 방학 + 쿼터 수업 기간, lib/commonGoal countRangeOf)
};
type MySub = Pick<Submission, 'studentId' | 'kind' | 'title' | 'date' | 'doneAt' | 'by' | 'lang' | 'fileId' | 'url' | 'content' | 'chapters'>;

const EX = '예시 · ';
const GUIDE: Record<KpiKind, string> = {
  '학업 결과': '쿼터 끝에 숫자로 확인할 결과 — 예: 통과한 단원 수',
  '학업 과정': '매주 하는 공부 습관 — 예: 영어 낭독한 날 수',
  '성장·진로': '진로 목표를 이번 쿼터에 셀 수 있게 자른 것',
};
const md = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`;
const qName = (p: string) => `${Number(p.slice(-1))}쿼터 성장 목표`;
/** 진행 글자: 막대 대신 한 마디 */
export const rateWord = (r: number | null) => (r === null ? '아직 기록 없음' : r >= 1 ? (r > 1 ? '목표 넘음' : '목표 도달') : `${Math.round(r * 100)}% 왔어요`);
const now = (x: KpiItem) => { const c = currentOf(x); return c === null ? '–' : String(c); };
const nameOk = (x: KpiItem) => !x.name.trim().startsWith(EX.trim());

export default function StudentKpi({ kpi, career, post, goPlan, children, pastNote, friday, studentId, subs }: {
  kpi: MeKpi; career: CareerPlan | null;
  studentId: string; subs: MySub[]; // 공통 목표 실적: 내 독서록 (읽기 완료)
  post: (req: StudentKpiOp) => Promise<boolean>; goPlan: () => void;
  friday?: boolean; // 그 주 마지막 수업일부터: 이번 주 값 칸을 펼쳐 둔다
  children?: React.ReactNode; // 쿼터 돌아보기 (오더 Q) — 띠 안, 지난 쿼터 위
  pastNote?: (period: string) => React.ReactNode; // 지난 쿼터의 돌아보기 → 교사 피드백
}) {
  const k = kpi.current;
  const st = kpi.shown;
  const week = mondayOf(today());
  const final = st === '승인' && kpi.window.finalOpen;
  void friday; // 미션 카드는 늘 펼쳐 있다 (B-61): 주간 값 칸이 카드 안에 있다
  const [pastId, setPastId] = useState('');
  const past = kpi.past.find(x => x.id === pastId);

  const head = (() => {
    if (st === '미작성') return { text: '아직 안 씀', tone: 'neutral' };
    if (st === '작성 중') return { text: k?.draftedBy ? '선생님 초안' : '쓰는 중', tone: 'neutral' };
    if (st === '돌려받음') return { text: '다시 고쳐 주세요', tone: 'caution' };
    if (st === '검토 대기') return { text: '선생님이 보는 중', tone: 'neutral' };
    if (st === '승인') return final ? { text: `발표 준비 · ${md(kpi.window.end)}까지`, tone: 'caution' } : { text: '진행 중', tone: 'ok' };
    if (st === '마감 제출') return { text: '발표 평가를 기다려요', tone: 'neutral' };
    if (st === '확정') return { text: `끝 · 발표 ${k?.presentation?.grade || ''}`, tone: 'ok' };
    return { text: '이번 쿼터는 쓰지 않았어요', tone: 'neutral' };
  })();
  const avg = k && ['승인', '마감 제출', '확정'].includes(k.status) ? quarterRate(k) : null;

  // 구역 머리: 제목 왼쪽, 상태 글자 + (쓰기 상태면) 「수정」 또는 「취소 · 저장」 오른쪽 — 단추 자리는 보기 · 수정 모두 여기 하나 (B-61)
  const headRow = (actions?: React.ReactNode) => (
    <div className="stu-row-head stu-kpi-head">
      <h2>{qName(kpi.period)}</h2>
      <span className={`stu-kpi-state t-${head.tone}`}>{head.text}{avg !== null && st !== '확정' ? ` · 평균 ${Math.round(avg * 100)}%` : ''}</span>
      {actions && <span className="stu-kpi-head-acts">{actions}</span>}
    </div>
  );
  const board = st === '미작성' || st === '작성 중' || st === '돌려받음' || st === '검토 대기';
  const mySentence = <MySentence key={kpi.period} value={k?.sentence || ''} locked={!(st === '미작성' || st === '작성 중' || st === '돌려받음')} post={post} />;
  // 순서 (B-63): ① 나의 목표 → ② 공통 목표(필수, 학교가 정함) → ③ 본인 지표
  // 자동 집계가 되는 항목(언어가 있는 독서 목표)만 보인다: 다른 필수 지표는 아직 셀 규칙이 없다
  const autoGoals = (kpi.commonGoals || []).filter(g => g.lang);
  const common = autoGoals.length ? <CommonGoals goals={autoGoals} subs={subs} studentId={studentId} range={kpi.countRange || kpi.window} /> : null;
  const sentence = <>{mySentence}{common}</>;
  return (
    <section className="stu-block stu-kpi">
      {board
        ? <MissionBoard key={kpi.period} kpi={kpi} career={career} post={post} goPlan={goPlan} head={headRow} sentence={sentence} />
        : <>{headRow()}{sentence}</>}
      {st === '승인' && k && <Progress k={k} kpi={kpi} week={week} final={final} post={post} goPlan={goPlan} />}
      {(st === '마감 제출' || st === '확정') && k && <Read k={k} />}

      {children}

      {kpi.past.length > 0 && <div className="stu-kpi-past">
        <Select label="쿼터별 기록" value={pastId} onChange={setPastId} placeholder="선택" options={kpi.past.map(x => ({ value: x.id, label: periodLabel(x.period) }))} />
        {past && <Read k={past} />}
        {past && pastNote?.(past.period)}
      </div>}
    </section>
  );
}

/** 미션 카드 (B-61, 학생 화면만): 목표 하나 = 카드 하나. 이름 → 큰 「현재」 값 / 목표 → 시작~목표 막대 → 「시작 n · 달성률」 → (진행 중) 값 칸.
 *  재미 요소는 하나: 목표에 닿으면 「달성」 배지 + 위 노란 강조선. 값이 없는 상태(쓰기 · 검토 대기)는 같은 틀에 「현재 –」.
 *  학교 지정 필수 항목(공통 목표, B-63)은 나의 목표와 본인 지표 사이에 같은 Card + 「필수」 배지 (CommonGoals) */
function MissionCard({ x, empty, children }: { x: KpiItem; empty?: boolean; children?: React.ReactNode }) {
  const c = empty ? null : currentOf(x);
  const r = empty ? null : achievement(x);
  const done = r !== null && r >= 1;
  const fill = r === null ? 0 : Math.max(0, Math.min(1, r));
  return (
    <Card as="li" tone={catOf(x.kind)} cat={x.kind} actions={done ? <Badge tone="green">달성</Badge> : undefined} className="mission">
      <h3 className="mission-name">{nameOk(x) ? x.name : <><span className="stu-kpi-ex">예시</span>{x.name.slice(EX.length)}</>}</h3>
      <p className="mission-measure" title={x.measure}>{x.measure || '측정 방법 없음'}</p>
      <p className="mission-now"><span>현재</span> <b>{c ?? '–'}</b> <span>/ {x.target}{x.unit}</span></p>
      <div className="mission-bar" aria-hidden><span style={{ '--mission-fill': fill } as React.CSSProperties} /></div>
      <p className="mission-foot">시작 {x.start} · {r === null ? '기록 없음' : `${Math.round(r * 100)}%`}</p>
      {children}
    </Card>
  );
}

/** 공통 목표 (B-63): 학교가 쿼터마다 정한 필수 지표. 미션 카드와 같은 틀 + 「필수」 배지, 실적은 읽기 완료한 독서록으로 자동(입력 칸 없음).
 *  학생이 숫자를 믿도록 셈에 든 책 제목을 카드 아래에 적는다 */
function CommonGoals({ goals, subs, studentId, range }: { goals: CommonGoal[]; subs: MySub[]; studentId: string; range: { start: string; end: string } }) {
  const rows = commonProgress(subs, studentId, range, goals);
  return (
    <>
      <ul className="mission-grid">{rows.map(({ goal, done, books }) => {
        const unit = goal.lang ? '권' : '';
        const met = done >= goal.target;
        return (
          <Card key={goal.id} as="li" cat="공통 목표" actions={met ? <Badge tone="green">달성</Badge> : <Badge tone="deep">필수</Badge>} className="mission">
            <h3 className="mission-name">{goal.name}</h3>
            <p className="mission-now"><span>현재</span> <b>{done}</b> <span>/ {goal.target}{unit}</span></p>
            <div className="mission-bar" aria-hidden><span style={{ '--mission-fill': Math.min(1, done / Math.max(1, goal.target)) } as React.CSSProperties} /></div>
            <p className="mission-foot">{books.length ? books.map(b => `「${b}」`).join(' · ') : '아직 읽기 완료한 책이 없어요.'}</p>
          </Card>
        );
      })}</ul>
      <p className="stu-sub">읽기 완료한 독서록만 세요. 방학 중에 끝낸 책은 다음 쿼터에 들어가요.</p>
    </>
  );
}

/** 나의 목표 한 문장 (B-61): 쿼터 성장 목표 맨 위 큰 글자 한 줄, 상자 없는 제자리 입력. 칸을 벗어나면 저장(그 쿼터 장만, 확정 뒤 읽기만) */
function MySentence({ value, locked, post }: { value: string; locked: boolean; post: (r: StudentKpiOp) => Promise<boolean> }) {
  const [v, setV] = useState(value);
  const saved = useRef(value);
  const save = async () => {
    const t = v.replace(/\s+/g, ' ').trim();
    if (t === saved.current) return;
    if (await post({ op: 'sentence', sentence: t })) { saved.current = t; toast('나의 목표를 저장했어요', 'ok'); }
  };
  return (
    <div className="my-goal">
      <span className="my-goal-k" id="my-goal-k">나의 목표</span>
      {locked
        ? <span className="my-goal-text">{value || '–'}</span>
        : <input className="ei-text my-goal-text" value={v} maxLength={SENTENCE_MAX} onChange={e => setV(e.target.value)} onBlur={save} onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
          placeholder="예: 끝까지 묻는 연구자" title="형용사 + 명사로 적어요" aria-labelledby="my-goal-k" />} {/* 자리 글자는 375 폭 한 줄에 들게 짧게 (B-63 휴대폰 점검) */}
    </div>
  );
}

/** 읽기만: 보낸 뒤 · 마감 뒤 · 끝 · 지난 쿼터 */
function Read({ k }: { k: QuarterKpi }) {
  const rate = quarterRate(k);
  return (
    <div className="stu-kpi-open">
      {k.sentence && <p className="my-goal"><span className="my-goal-k">나의 목표</span><span className="my-goal-text">{k.sentence}</span></p>}
      <ul className="mission-grid">{k.items.map(x => <MissionCard key={x.id} x={x} empty={k.status === '검토 대기'} />)}</ul>
      {['마감 제출', '확정'].includes(k.status) && <p className="stu-kpi-fin">쿼터 달성 {rate === null ? '–' : `${Math.round(rate * 100)}%`}{k.presentation ? ` · 발표 ${k.presentation.grade}${k.presentation.note ? ` · "${k.presentation.note}"` : ''}` : ''}</p>}
      <History k={k} />
    </div>
  );
}

function History({ k }: { k: QuarterKpi }) {
  // 학생이 그 뒤에 고쳐 다시 보냈으면 지난 일: 흐리게 + "고쳐서 다시 보냄" (check Q 권장 2)
  const idx = k.history.map((h, i) => ({ h, i })).filter(x => x.h.toStudent);
  const answered = (i: number) => k.history.slice(i + 1).some(h => h.text === '선생님께 보냄');
  return idx.length ? <ul className="stu-kpi-hist">{idx.map(({ h, i }) => <li key={i} className={answered(i) ? 'done' : ''}>· {h.text} ({md(h.at.slice(0, 10)).replace('월 ', '/').replace('일', '')}){answered(i) ? ' · 고쳐서 다시 보냄' : ''}</li>)}</ul> : null;
}

/** 쓰기 · 돌려받음 · 검토 대기 (B-61 제자리 편집): 같은 미션 카드 틀 그대로. 「수정」을 누르면 모든 카드의 글자 자리만 입력 칸으로 바뀌고(카드 크기 · 순서 그대로),
 *  「수정」 자리에 「취소 · 저장」(단추 자리 고정). 지표 추가는 그리드 아래 글자 단추, 삭제는 카드 오른쪽 위 글자 단추(편집 중에만). 검토 대기에서 「수정」은 먼저 가져온다(recall).
 *  반 전체 예시 틀은 「수정」으로 고쳐 보내고, 담임 개별 초안은 「수정」 · 「적용」 */
function MissionBoard({ kpi, career, post, goPlan, head, sentence }: { kpi: MeKpi; career: CareerPlan | null; post: (r: StudentKpiOp) => Promise<boolean>; goPlan: () => void; head: (actions?: React.ReactNode) => React.ReactNode; sentence: React.ReactNode }) {
  const k = kpi.current;
  const st = kpi.shown;
  const saved = k?.items || [];
  const waiting = st === '검토 대기';
  const returned = st === '돌려받음';
  const accept = !!k && !waiting && canAcceptDraft(k);
  const example = saved.some(x => !nameOk(x));
  const fresh = () => KPI_KINDS.slice(0, KPI_DEFAULT_ROWS).map(kind => blankKpiItem(kind));
  const [editing, setEditing] = useState(saved.length === 0 && !waiting);
  const [items, setItems] = useState<KpiItem[]>(() => (saved.length ? saved.map(x => ({ ...x })) : fresh()));
  const base = useRef(JSON.stringify(saved.length ? saved : items));
  const changed = editing && JSON.stringify(items) !== base.current;
  const [showErr, setShowErr] = useState(false);
  const [askCancel, setAskCancel] = useState(false);
  const [askDel, setAskDel] = useState<string | null>(null);
  // 제자리 입력 textarea는 글 길이만큼(보기 글자와 같은 줄바꿈 → 보기 · 수정 높이 같음)
  const gridRef = useRef<HTMLUListElement>(null);
  useLayoutEffect(() => {
    gridRef.current?.querySelectorAll<HTMLTextAreaElement>('textarea.ei-text').forEach(t => { t.style.height = 'auto'; t.style.height = `${t.scrollHeight}px`; });
  }, [items, editing]);
  useLeaveGuard(changed, saved.length > 0);
  void career; // 진로 목표에서 가져오기는 제자리 편집에서 뺐다(칸 높이가 튀지 않게)
  const set = (id: string, p: Partial<KpiItem>) => setItems(xs => xs.map(x => (x.id === id ? { ...x, ...p } : x)));
  const start = async () => {
    if (waiting && !(await post({ op: 'recall' }))) return;
    setItems(saved.length ? saved.map(x => ({ ...x })) : fresh()); base.current = JSON.stringify(saved.length ? saved : items); setShowErr(false); setEditing(true);
  };
  const cancel = () => { const back = saved.length ? saved.map(x => ({ ...x })) : fresh(); setItems(back); base.current = JSON.stringify(back); setShowErr(false); setEditing(saved.length === 0); setAskCancel(false); };
  const save = async () => { if (noSentence) { toast(NEED_SENTENCE, 'error'); document.querySelector<HTMLInputElement>('.my-goal input')?.focus(); return; } if (await post({ op: 'save', items })) { base.current = JSON.stringify(items); setEditing(false); toast('저장했어요', 'ok'); } };
  const shown = editing ? items : saved;
  const numBlocked = shown.some(x => Object.keys(numErrors(x)).length > 0);
  const noSentence = !k?.sentence?.trim();
  const send = async () => {
    if (noSentence) { toast(NEED_SENTENCE, 'error'); document.querySelector<HTMLInputElement>('.my-goal input')?.focus(); return; }
    if (numBlocked || example) { setShowErr(true); if (!editing) { setItems(saved.map(x => ({ ...x }))); setEditing(true); } return; }
    if (await post({ op: 'send', items: shown })) toast(accept ? '적용했어요' : '검토를 요청했어요', 'ok');
  };
  const edited = editedSinceReturn(k);
  return (
    <>
      {head(editing ? <>
        <button type="button" className="btn" onClick={() => (changed ? setAskCancel(true) : cancel())}>취소</button>
        <button type="button" className="btn primary" onClick={save}>저장</button>
      </> : <button type="button" className="btn" onClick={start}>수정</button>)}
      {sentence}
      {returned && k?.returnNote && <p className="stu-kpi-note">선생님: “{k.returnNote}”</p>}
      <p className="stu-sub">{waiting ? k?.history.filter(h => h.text === '선생님께 보냄').slice(-1).map(h => `${md(h.at.slice(0, 10))} 검토 요청함`) : accept ? '선생님이 넣은 초안이에요. 수정해도 되고, 그대로 적용해도 돼요.' : example ? '선생님이 넣은 예시예요. 내 목표와 숫자로 수정해요.' : `본인 지표는 ${KPI_MAX}개까지 쓸 수 있어요. 구분은 겹쳐도 돼요.`}</p>
      <ul ref={gridRef} className={`mission-grid${editing ? ' editing' : ''}`}>
        {shown.map((x, i) => editing
          ? <MissionEditCard key={x.id} x={x} n={i + 1} set={p => set(x.id, p)} remove={items.length > 1 ? () => setAskDel(x.id) : undefined} showErr={showErr} />
          : <MissionCard key={x.id} x={x} empty />)}
      </ul>
      {/* 아래 줄은 늘 같은 높이 (B-61 흔들림 0): 수정 중엔 왼쪽 「+ 지표 추가」, 보기엔 안내 · 오른쪽 「검토 요청 · 적용」(수정 중엔 자리만 남기고 숨김) */}
      <div className="stu-kpi-acts stu-kpi-foot">
        {editing
          ? (items.length < KPI_MAX ? <button type="button" className="linklike" onClick={() => setItems(xs => [...xs, blankKpiItem(KPI_KINDS[xs.length % KPI_KINDS.length])])}>+ 지표 추가</button> : <span className="stu-sub">본인 지표는 {KPI_MAX}개까지 쓸 수 있어요.</span>)
          : <span />} {/* 설명은 구역에 한 줄(위 줄)만 (B-61 톤 정리) */}
        <button className={`btn primary${editing || waiting ? ' is-hidden' : ''}`} aria-hidden={editing || waiting || undefined} tabIndex={editing || waiting ? -1 : undefined} disabled={editing || waiting || !saved.length || (returned && !edited)} title={returned && !edited ? '수정한 뒤에 다시 요청할 수 있어요' : undefined} onClick={send}>{accept ? '적용' : returned ? '다시 검토 요청' : '검토 요청'}</button>
      </div>
      <button type="button" className="linklike" onClick={goPlan}>주간 계획</button>
      {askDel && <ConfirmDialog title="이 지표를 삭제해요." ok="삭제" cancel="취소" danger onClose={() => setAskDel(null)} onOk={() => { setItems(xs => xs.filter(y => y.id !== askDel)); setAskDel(null); }}><p>저장하기 전까지는 취소로 되돌릴 수 있어요.</p></ConfirmDialog>}
      {askCancel && <ConfirmDialog title={STUDENT_ASK_DISCARD_EDIT.title} ok={STUDENT_ASK_DISCARD_EDIT.ok} danger onClose={() => setAskCancel(false)} onOk={cancel}><p>{STUDENT_ASK_DISCARD_EDIT.body}</p></ConfirmDialog>}
    </>
  );
}

const numVal = (v: number | null) => (v === null || v === undefined || !Number.isFinite(v) ? '' : String(v));
const toNum = (s: string): number | null => (s.trim() === '' ? null : Number.isFinite(Number(s)) ? Number(s) : null);
/** 편집 중 카드 (B-61 상자 없는 제자리 입력): MissionCard와 같은 줄 · 같은 글꼴. 글자 자리만 .ei-text 입력(테두리 · 바탕 없음, 점선 밑줄)으로 바뀐다.
 *  구분 = 같은 작은 회색 글자 + ▾, 삭제 = 같은 줄 오른쪽 회색 작은 글자 단추, 숫자 = 「현재 – / [목표][단위]」 · 「시작 [ ]」 문장 안 칸(글자 수만큼 폭). 칸 아래 글자는 오류만 */
const chW = (v: string, min: number) => ({ '--ei-ch': `${Math.max(min, v.length) + 1}ch` } as React.CSSProperties);
function MissionEditCard({ x, n, set, remove, showErr }: { x: KpiItem; n: number; set: (p: Partial<KpiItem>) => void; remove?: () => void; showErr: boolean }) {
  const err = showErr ? numErrors(x) : {};
  const nameErr = showErr && (!x.name.trim() || !nameOk(x)) ? '목표 이름을 적어 주세요' : '';
  const t = numVal(x.target), st = numVal(x.start);
  return (
    <Card as="li" tone={catOf(x.kind)} editing className="mission"
      cat={<select className="ei-text ei-select" value={x.kind} onChange={e => set({ kind: e.target.value as KpiKind })} aria-label={`목표 ${n} 구분`}>{KPI_KINDS.map(k => <option key={k}>{k}</option>)}</select>}
      actions={remove && <button type="button" className="linklike small ei-del" onClick={remove} aria-label={`목표 ${n} 삭제`}>삭제</button>}>
      <h3 className="mission-name"><textarea className="ei-text" rows={1} value={nameOk(x) ? x.name : x.name.slice(EX.length)} onChange={e => set({ name: e.target.value })} placeholder="지표 이름" aria-label={`목표 ${n} 이름`} aria-invalid={!!nameErr} /></h3>
      {nameErr && <small className="ei-err" role="alert">{nameErr}</small>}
      <p className="mission-measure"><textarea className="ei-text" rows={1} value={x.measure} onChange={e => set({ measure: e.target.value })} placeholder="측정 방법: 무엇을, 언제, 어떻게 세는지" aria-label={`목표 ${n} 측정 방법`} /></p>
      <p className="mission-now"><span>현재</span> <b>–</b> <span>/ <input className="ei-text ei-fit" style={chW(t, 2)} type="number" inputMode="numeric" value={t} onChange={e => set({ target: toNum(e.target.value) })} placeholder="목표" aria-label={`목표 ${n} 목표 값`} aria-invalid={!!err.target} /><input className="ei-text ei-fit" style={chW(x.unit, 2)} value={x.unit} onChange={e => set({ unit: e.target.value })} placeholder="단위" aria-label={`목표 ${n} 단위`} aria-invalid={!!err.unit} /></span></p>
      {(err.target || err.unit) && <small className="ei-err" role="alert">{err.target || err.unit}</small>}
      <div className="mission-bar" aria-hidden><span /></div>
      <p className="mission-foot">시작 <input className="ei-text ei-fit" style={chW(st, 2)} type="number" inputMode="numeric" value={st} onChange={e => set({ start: toNum(e.target.value) })} placeholder="0" aria-label={`목표 ${n} 시작`} aria-invalid={!!err.start} /> · 기록 없음</p>
      {err.start && <small className="ei-err" role="alert">{err.start}</small>}
    </Card>
  );
}

/** 진행 중: 이번 주 "지금까지" 값 적기. 쿼터 끝 14일 전부터는 같은 칸이 "최종" 값 + 마감 제출.
 *  평소 · 발표 준비 모두 값은 그 자리 저장이다(manager Q R4 반려: 최종 값이 버튼을 기다리다 사라졌다). 잠그는 것은 마감 제출 하나뿐 */
function Progress({ k, kpi, week, final, post, goPlan }: {
  k: QuarterKpi; kpi: MeKpi; week: string; final: boolean;
  post: (r: StudentKpiOp) => Promise<boolean>; goPlan: () => void;
}) {
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(k.items.map(x => [x.id, x.log?.[week] !== undefined ? String(x.log[week]) : ''])));
  const dirty = k.items.filter(x => vals[x.id] !== '' && Number(vals[x.id]) !== x.log?.[week]);
  // 평소 주: 줄마다 값 하나라 그 자리에서 저장한다(칸을 벗어나거나 Enter, +1 · −1은 누르면 바로) — 할 일 체크와 같은 규칙 (check Q R2)
  // 칸을 비우면 그 주에 적은 값을 지운다(없는 것과 0은 다르다), 음수는 그 자리에서 이유를 보인다 (오더 Q R4)
  const [saved, setSaved] = useState<{ id: string; text: string } | null>(null);
  const [bad, setBad] = useState('');
  const [askClose, setAskClose] = useState(false);
  const empty = k.items.filter(x => vals[x.id] === '' && currentOf(x) === null); // 최종 값이 빈 KPI (이번 칸도 비었고 적은 적도 없음)
  const saveOne = async (x: KpiItem, raw?: string) => {
    const v = (raw ?? vals[x.id]).trim();
    const had = x.log?.[week] !== undefined;
    if (v === '') {
      setBad('');
      if (had && await post({ op: 'log', itemId: x.id, week, value: null })) setSaved({ id: x.id, text: final ? '최종 값을 삭제했어요' : '그 주 값을 삭제했어요' });
      return;
    }
    if (!Number.isFinite(Number(v))) { setBad(x.id); return; }
    if (Number(v) < 0) { setBad(x.id); return; }
    setBad('');
    if (Number(v) === x.log?.[week]) return;
    if (await post({ op: 'log', itemId: x.id, week, value: Number(v) })) setSaved({ id: x.id, text: '저장됨' });
  };
  const saveAll = async () => {
    for (const x of dirty) if (!(await post({ op: 'log', itemId: x.id, week, value: Number(vals[x.id]) }))) return false;
    return true;
  };
  const bump = (x: KpiItem, d: number) => {
    const next = String(Math.max(0, (vals[x.id] !== '' ? Number(vals[x.id]) : currentOf(x) ?? x.start ?? 0) + d));
    setVals(v => ({ ...v, [x.id]: next })); setSaved(null);
    void saveOne(x, next);
  };
  return (
    <div className="stu-kpi-open">
      <ul className="mission-grid">{k.items.map(x => (
        <MissionCard key={x.id} x={x}>
          <div className="mission-input">
            {kpi.young ? (
              <span className="stu-kpi-step">{final ? '최종' : '현재'} <b>{vals[x.id] !== '' ? vals[x.id] : now(x)}</b> {x.unit}
                <button type="button" className="btn sm" onClick={() => bump(x, -1)} aria-label="1 감소">−1</button>
                <button type="button" className="btn sm" onClick={() => bump(x, 1)} aria-label="1 증가">+1</button></span>
            ) : (
              <label>{final ? '최종' : '현재'}<input type="number" inputMode="numeric" value={vals[x.id]} placeholder={now(x)}
                min={0} aria-invalid={bad === x.id || undefined}
                onChange={e => { setVals(v => ({ ...v, [x.id]: e.target.value })); setSaved(null); }}
                onBlur={() => saveOne(x)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void saveOne(x); } }} /> {x.unit}</label>
            )}
            {saved?.id === x.id && <span className="stu-saved" role="status">{saved.text}</span>}
            {bad === x.id && <span className="stu-err" role="alert">0 이상인 숫자로 적어 주세요 (칸을 비우면 {final ? '최종' : '그 주'} 값을 삭제해요)</span>}
          </div>
        </MissionCard>
      ))}</ul>
      <History k={k} />
      <div className="stu-kpi-acts">
        {final ? <>
          <span className="stu-sub">제출하면 고칠 수 없어요. 선생님이 발표 평가를 해요</span>
          <button className="btn primary" onClick={() => setAskClose(true)}>마감 제출</button>
        </> : <button className="btn primary" onClick={async () => { if (await saveAll()) { setSaved(null); toast('저장했어요', 'ok'); } }}>저장</button>}
      </div>
      <button type="button" className="linklike" onClick={goPlan}>주간 계획</button>
      {/* 돌이킬 수 없는 일이라 화면 안 창으로 묻는다 (manager · check Q 권장 7). 최종 값이 빈 KPI는 0%로 계산된다고 함께 알린다 */}
      {askClose && <ConfirmDialog title="마감 제출해요." ok="마감 제출" onClose={() => setAskClose(false)}
        onOk={async () => { if (await saveAll()) await post({ op: 'close' }); }}>
        <p>{empty.length ? `최종 값을 안 적은 목표가 ${empty.length}개 있어요(${empty.map(x => x.name).join(', ')}). 0%로 계산돼요. ` : ''}제출하면 고칠 수 없어요. 선생님이 발표를 듣고 평가해요.</p>
      </ConfirmDialog>}
    </div>
  );
}
