'use client';
// 학생 화면 "계획" 탭 맨 위의 쿼터 KPI 띠 (묶음 K4). 평소엔 접힌 띠(KPI당 한 줄), 써야 할 때만 펼친 채 나온다.
// 저장은 /api/me { action: 'kpi', req } — 규칙 · 상태는 서버의 studentKpi가 정한다. 막대 없이 글자만, 상태 색은 tone 네 가지.
import { useEffect, useRef, useState } from 'react';
import { today } from '@/lib/rules';
import { periodLabel } from '@/lib/reports';
import { mondayOf } from '@/lib/studyPlan';
import { achievement, canAcceptDraft, currentOf, editedSinceReturn, KPI_KINDS, quarterRate, type StudentKpiOp } from '@/lib/quarterKpi';
import type React from 'react';
import type { CareerPlan, KpiItem, KpiKind, QuarterKpi, ShownStatus } from '@/lib/types';
import { ConfirmDialog, Select } from './ui';
import { hrText } from '@/lib/homeroom';

export type MeKpi = {
  period: string; calling: boolean; young: boolean;
  window: { start: string; end: string; firstWeek: boolean; lastWeek: boolean; finalOpen: boolean; ended: boolean };
  current: QuarterKpi | null; shown: ShownStatus; past: QuarterKpi[];
};

const EX = '예시 · ';
const GUIDE: Record<KpiKind, string> = {
  '학업 결과': '쿼터 끝에 숫자로 확인할 결과 — 예: 지금까지 통과한 단원 수',
  '학업 과정': '매주 하는 공부 습관 — 예: 지금까지 영어 낭독한 날 수',
  '성장·진로': '진로 목표를 이번 쿼터에 셀 수 있게 자른 것',
};
const md = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`;
const qName = (p: string) => `${Number(p.slice(-1))}쿼터 성장 목표`;
/** 진행 글자: 막대 대신 한 마디 */
export const rateWord = (r: number | null) => (r === null ? '아직 기록 없음' : r >= 1 ? (r > 1 ? '목표 넘음' : '목표 도달') : `${Math.round(r * 100)}% 왔어요`);
const now = (x: KpiItem) => { const c = currentOf(x); return c === null ? '–' : String(c); };
const nameOk = (x: KpiItem) => !x.name.trim().startsWith(EX.trim());

export default function StudentKpi({ kpi, career, post, goPlan, children, pastNote, friday }: {
  kpi: MeKpi; career: CareerPlan | null;
  post: (req: StudentKpiOp) => Promise<boolean>; goPlan: () => void;
  friday?: boolean; // 그 주 마지막 수업일부터: 이번 주 값 칸을 펼쳐 둔다
  children?: React.ReactNode; // 쿼터 돌아보기 (오더 Q) — 띠 안, 지난 쿼터 위
  pastNote?: (period: string) => React.ReactNode; // 지난 쿼터의 돌아보기 · 선생님 피드백
}) {
  const k = kpi.current;
  const st = kpi.shown;
  const week = mondayOf(today());
  const final = st === '승인' && kpi.window.finalOpen;
  const needsWork = st === '미작성' || st === '작성 중' || st === '돌려받음' || final;
  const [open, setOpen] = useState(needsWork || (st === '승인' && !!friday));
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
  const canToggle = !!k && k.items.length > 0 && !(st === '미작성' || st === '작성 중' || st === '돌려받음');

  return (
    <section className="stu-block stu-kpi">
      <div className="stu-kpi-head">
        <h2>{qName(kpi.period)}</h2>
        <span className={`stu-kpi-state t-${head.tone}`}>{head.text}</span>
        {avg !== null && st !== '확정' && <span className="stu-meta">평균 {rateWord(avg) === '목표 넘음' || rateWord(avg) === '목표 도달' ? rateWord(avg) : `${Math.round(avg * 100)}%`}</span>}
        {canToggle && <button type="button" className="stu-kpi-toggle" onClick={() => setOpen(o => !o)} aria-expanded={open}>{open ? '접기 ▴' : '펼치기 ▾'}</button>}
      </div>

      {!open && k && k.items.length > 0 && <Lines k={k} week={week} st={st} />}
      {!open && st === '확정' && k && <p className="stu-kpi-fin">쿼터 달성 {avg === null ? '–' : `${Math.round(avg * 100)}%`}{k.presentation?.note ? ` · 선생님 한마디 "${k.presentation.note}"` : ''}</p>}
      {!open && st === '검토 대기' && <div className="stu-kpi-acts"><span className="stu-sub">{k?.history.filter(h => h.text === '선생님께 보냄').slice(-1).map(h => `${md(h.at.slice(0, 10))} 보냄`)}</span><button className="stu-ghost" onClick={() => post({ op: 'recall' })}>다시 고치기</button></div>}

      {open && (st === '미작성' || st === '작성 중' || st === '돌려받음') && <Write kpi={kpi} career={career} post={post} goPlan={goPlan} />}
      {open && st === '승인' && k && <Progress k={k} kpi={kpi} week={week} final={final} post={post} goPlan={goPlan} />}
      {open && (st === '검토 대기' || st === '마감 제출' || st === '확정') && k && <Read k={k} />}

      {children}

      {kpi.past.length > 0 && <div className="stu-kpi-past">
        <Select label="지난 쿼터" value={pastId} onChange={setPastId} options={[{ value: '', label: '고르기' }, ...kpi.past.map(x => ({ value: x.id, label: periodLabel(x.period) }))]} />
        {past && <Read k={past} />}
        {past && pastNote?.(past.period)}
      </div>}
    </section>
  );
}

/** 접힌 띠: KPI당 한 줄 "지금 4 / 목표 6 단원", 이번 주에 안 적었으면 뒤에 caution 글자 */
function Lines({ k, week, st }: { k: QuarterKpi; week: string; st: ShownStatus }) {
  const running = st === '승인';
  return (
    <ul className="stu-kpi-lines">{k.items.map(x => (
      <li key={x.id}>
        <span className="nm">{x.name}</span>
        <span className="val">
          {st === '검토 대기' ? `출발 ${x.start} → 목표 ${x.target} ${x.unit}` : st === '확정' || st === '마감 제출' ? `${now(x)} / ${x.target} ${x.unit}` : `지금 ${now(x)} / 목표 ${x.target} ${x.unit}`}
          {running && !(week in (x.log || {})) && <em className="t-caution"> · 이번 주 안 적음</em>}
        </span>
      </li>
    ))}</ul>
  );
}

/** 읽기만: 보낸 뒤 · 마감 뒤 · 끝 · 지난 쿼터 */
function Read({ k }: { k: QuarterKpi }) {
  const rate = quarterRate(k);
  return (
    <div className="stu-kpi-open">
      {k.items.map(x => (
        <div key={x.id} className="stu-kpi-item">
          <span className="kind">{x.kind}</span>
          <div><b className="iname">{x.name}</b><div className="stu-sub">{x.measure}</div>
            <div className="stu-kpi-nums"><span>출발 {x.start} → 목표 {x.target} {x.unit}</span>{currentOf(x) !== null && <span>지금까지 {now(x)} {x.unit} · {rateWord(achievement(x))}</span>}</div></div>
        </div>
      ))}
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

/** 쓰기: 아직 안 씀 · 쓰는 중 · 돌려받음. 반 전체 예시 틀은 "내 목표로 고치기"만, 담임 개별 초안은 "고치기" · "이대로 할게요" */
function Write({ kpi, career, post, goPlan }: { kpi: MeKpi; career: CareerPlan | null; post: (r: StudentKpiOp) => Promise<boolean>; goPlan: () => void }) {
  const k = kpi.current;
  const saved = k?.items || [];
  const example = saved.length > 0 && saved.some(x => !nameOk(x));
  const accept = !!k && canAcceptDraft(k);
  const [editing, setEditing] = useState(!example && !accept);
  const [items, setItems] = useState<KpiItem[]>(() => saved.map(x => ({ ...x })));
  const changed = JSON.stringify(items) !== JSON.stringify(saved);
  // 적은 값이 조용히 사라지지 않게(오더 Q R4): 여러 칸 양식이라 버튼 대신 쓰는 중 자동 저장 — 손을 멈추면(1.2초) · 이 묶음을 벗어나면 · 화면을 떠나면
  const [autoMsg, setAutoMsg] = useState('');
  const latest = useRef({ items, changed });
  latest.current = { items, changed };
  const autosave = async () => {
    const cur = latest.current;
    if (!cur.changed) return;
    if (await post({ op: 'save', items: cur.items })) setAutoMsg('저장됨');
  };
  useEffect(() => { if (!changed) return; const t = setTimeout(() => void autosave(), 1200); return () => clearTimeout(t); }, [items]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (latest.current.changed) void post({ op: 'save', items: latest.current.items }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const touch = (f: (xs: KpiItem[]) => KpiItem[]) => { setItems(f); setAutoMsg(''); };
  const edited = changed || editedSinceReturn(k); // 돌려받은 뒤 고쳤는가: 지금 고치는 중이거나, 저장된 장이 돌려받은 뒤에 저장됨
  const set = (id: string, p: Partial<KpiItem>) => touch(xs => xs.map(x => (x.id === id ? { ...x, ...p } : x)));
  const add = (kind: KpiKind) => touch(xs => [...xs, { id: `k${Date.now().toString(36)}`, kind, name: '', measure: '', unit: '', start: 0, target: 0, log: {} }]);
  const goals = (career?.goals || []).filter(g => g.term === '올해' && !g.done);
  const returned = kpi.shown === '돌려받음';

  if (!editing && (example || accept)) return (
    <div className="stu-kpi-open">
      {saved.map(x => (
        <div key={x.id} className="stu-kpi-item">
          <span className="kind">{x.kind}</span>
          <div><b className="iname">{!nameOk(x) ? <><span className="stu-kpi-ex">예시</span>{x.name.slice(EX.length)}</> : x.name}</b><div className="stu-sub">{x.measure}</div>
            {accept && <div className="stu-kpi-nums"><span>출발 {x.start} → 목표 {x.target} {x.unit}</span></div>}</div>
        </div>
      ))}
      <p className="stu-sub">{accept ? '선생님이 넣은 초안이에요. 고쳐도 되고, 그대로 해도 돼요.' : '선생님이 넣은 예시예요. 내 목표와 숫자로 고쳐서 보내요.'}</p>
      <div className="stu-kpi-acts">
        {accept ? <><button className="stu-ghost" onClick={() => setEditing(true)}>고치기</button><button className="stu-cta" onClick={() => post({ op: 'send' })}>이대로 할게요</button></>
          : <button className="stu-cta" onClick={() => setEditing(true)}>내 목표로 고치기</button>}
      </div>
    </div>
  );

  return (
    <div className="stu-kpi-open">
      {returned && k?.returnNote && <p className="stu-kpi-note">선생님: “{k.returnNote}”</p>}
      <div onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) void autosave(); }}>
      {KPI_KINDS.map((kind, n) => {
        const x = items.find(i => i.kind === kind);
        return (
          <div key={kind} className="stu-kpi-item">
            <span className="kind">{['①', '②', '③'][n]} {kind}</span>
            {!x ? <div><p className="stu-sub">{GUIDE[kind]}{kpi.calling && kind === '성장·진로' ? ' (콜링반은 꼭 적어요)' : ''}</p><button type="button" className="stu-chip" onClick={() => add(kind)}>+ 적기</button></div> : (
              <div className="stu-kpi-form">
                <span className="stu-kpi-lab">이름</span>
                <input value={x.name} onChange={e => set(x.id, { name: e.target.value })} placeholder="예: 수학 개념서 단원 끝내기" aria-label={`${kind} 이름`} />
                {kind === '성장·진로' && goals.length > 0 && <select value="" onChange={e => e.target.value && set(x.id, { name: e.target.value, fromCareerGoal: goals.find(g => g.text === e.target.value)?.id })} aria-label="진로 목표에서 가져오기"><option value="">진로 목표에서 가져오기</option>{goals.map(g => <option key={g.id} value={g.text}>{g.text}</option>)}</select>}
                <span className="stu-kpi-lab">어떻게 세나요</span>
                <input value={x.measure} onChange={e => set(x.id, { measure: e.target.value })} placeholder="예: 지금까지 통과한 단원 수" aria-label={`${kind} 측정 방법`} />
                <div className="stu-kpi-nums">
                  <label>출발<input type="number" inputMode="numeric" value={x.start} onChange={e => set(x.id, { start: Number(e.target.value) })} /></label>
                  <label>목표<input type="number" inputMode="numeric" value={x.target} onChange={e => set(x.id, { target: Number(e.target.value) })} /></label>
                  <input className="unit" value={x.unit} onChange={e => set(x.id, { unit: e.target.value })} placeholder="단위" aria-label={`${kind} 단위`} />
                  <button type="button" className="stu-kpi-x" onClick={() => touch(xs => xs.filter(i => i.id !== x.id))}>빼기</button>
                </div>
              </div>
            )}
          </div>
        );
      })}
      </div>
      <div className="stu-kpi-acts">
        <span className="stu-sub">1~3개, 종류마다 하나. 적는 대로 저장돼요. 다 쓰면 {hrText('담임', '선생님')}에게 보냅니다</span>
        {autoMsg && !changed && <span className="stu-saved" role="status">{autoMsg}</span>}
        <button className="stu-cta" disabled={!items.length || (returned && !edited)} title={returned && !edited ? '고친 뒤에 다시 보낼 수 있어요' : undefined} onClick={() => post({ op: 'send', items })}>{returned ? '다시 보내기' : `${hrText('담임', '선생님')}에게 보내기`}</button>
      </div>
      <button type="button" className="stu-kpi-plan" onClick={goPlan}>이번 주 계획으로 가기</button>
    </div>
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
      if (had && await post({ op: 'log', itemId: x.id, week, value: null })) setSaved({ id: x.id, text: final ? '최종 값을 지웠어요' : '이번 주 값을 지웠어요' });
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
    const next = String(Math.max(0, (vals[x.id] !== '' ? Number(vals[x.id]) : currentOf(x) ?? x.start) + d));
    setVals(v => ({ ...v, [x.id]: next })); setSaved(null);
    void saveOne(x, next);
  };
  return (
    <div className="stu-kpi-open">
      {k.items.map(x => (
        <div key={x.id} className="stu-kpi-item">
          <span className="kind">{x.kind}</span>
          <div><b className="iname">{x.name}</b><div className="stu-sub">{x.measure}</div>
            <div className="stu-kpi-nums">
              <span>출발 {x.start} → 목표 {x.target} {x.unit} · {rateWord(achievement(x))}</span>
              {kpi.young ? (
                <span className="stu-kpi-step">{final ? '최종' : '지금까지'} <b>{vals[x.id] !== '' ? vals[x.id] : now(x)}</b> {x.unit}
                  <button type="button" className="stu-chip" onClick={() => bump(x, -1)} aria-label="하나 빼기">−1</button>
                  <button type="button" className="stu-chip" onClick={() => bump(x, 1)} aria-label="하나 더하기">+1</button></span>
              ) : (
                <label>{final ? '최종' : '이번 주 지금까지'}<input type="number" inputMode="numeric" value={vals[x.id]} placeholder={now(x)}
                  min={0} aria-invalid={bad === x.id || undefined}
                  onChange={e => { setVals(v => ({ ...v, [x.id]: e.target.value })); setSaved(null); }}
                  onBlur={() => saveOne(x)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void saveOne(x); } }} /> {x.unit}</label>
              )}
              {saved?.id === x.id && <span className="stu-saved" role="status">{saved.text}</span>}
              {bad === x.id && <span className="stu-err" role="alert">0 이상인 숫자로 적어 주세요 (칸을 비우면 {final ? '최종' : '이번 주'} 값을 지워요)</span>}
            </div></div>
        </div>
      ))}
      <History k={k} />
      <div className="stu-kpi-acts">
        {final ? <>
          <span className="stu-sub">제출하면 고칠 수 없어요. 선생님이 발표 평가를 해요</span>
          <button className="stu-cta" onClick={() => setAskClose(true)}>마감 제출</button>
        </> : null}
      </div>
      <button type="button" className="stu-kpi-plan" onClick={goPlan}>이번 주 계획으로 가기</button>
      {/* 돌이킬 수 없는 일이라 화면 안 창으로 묻는다 (manager · check Q 권장 7). 최종 값이 빈 KPI는 0%로 계산된다고 함께 알린다 */}
      {askClose && <ConfirmDialog title="마감 제출할까요?" ok="마감 제출" onClose={() => setAskClose(false)}
        onOk={async () => { if (await saveAll()) await post({ op: 'close' }); }}>
        <p>{empty.length ? `최종 값을 안 적은 목표가 ${empty.length}개 있어요(${empty.map(x => x.name).join(', ')}). 0%로 계산돼요. ` : ''}제출하면 고칠 수 없어요. 선생님이 발표를 듣고 평가해요.</p>
      </ConfirmDialog>}
    </div>
  );
}
