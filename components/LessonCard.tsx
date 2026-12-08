'use client';
import { eul } from '@/lib/messages';
import { ConfirmDialog } from './ui';
// 교육과정 지도의 카드 둘 (오더 R 방향 전환): 지도에서 고른 과목 줄 바로 아래에 펼쳐진다.
// - 수업 카드: 항목 – 내용 양식(왼쪽 라벨, 오른쪽 넓은 입력). 수업 이름 · 대상 · 시간 · 횟수(자유 글, 시간표와 잇지 않음) · 수업 방식 · 교재 · 평가 방법 · 통과 기준.
//   교재는 한 줄에서 시작해 "+ 교재 추가"로 더하는 목록, 줄이 둘 이상이면 줄마다 단계 이름(선택) — 한 줄로 퉁칠지 나눌지는 교사가 정한다(하윤 2026-12-07).
//   레벨마다 달라지는 것은 교재뿐이 기본. 예전 데이터에서 단계 줄에만 따로 적힌 방식 · 평가 · 통과 기준은 그 단계 아래 "이 단계만 다른 점"으로 보이고 고칠 수 있다(값이 없으면 칸 자체가 없다).
// - 과목 카드: 학교급별 목표 한 줄 · 과정 메모(예전 칸에 글이 있을 때만) · 학습 진도 보고서에 들어가는 표.
// 저장 규칙은 lib/roadmapSheet.ts 그대로. 내용 · 레벨 이름은 미리 넣지 않는다.
import { useEffect, useRef, useState } from 'react';
import { BAND_CLASS, TARGETS, addBookRow, hasOwn, joinBooks, joinedBooks, memoOf, removeBookRow, removeTrack, setLevel, setTrack, toggleTarget, tracksOf, type SheetKey } from '@/lib/roadmapSheet';
import { bandSlice, type Band } from '@/lib/roadmaps';
import type { RoadmapDef, RoadmapGuide, StageRow } from '@/lib/types';
import { subjectKey } from '@/lib/rules';
import CellInput from './CellInput';
import RoadmapView from './Roadmap';
import { hrText } from '@/lib/homeroom';

const BANDS: Band[] = ['초등', '중등', '고등'];
const OTHER: { k: Exclude<SheetKey, 'books'>; label: string }[] = [
  { k: 'method', label: '수업 방식' }, { k: 'evaluation', label: '평가 방법' }, { k: 'pass', label: '통과 기준' },
];

function Row({ label, help, children }: { label: string; help?: string; children: React.ReactNode }) {
  return <div className="lc-row"><div className="lc-l">{label}{help && <small>{help}</small>}</div><div className="lc-v">{children}</div></div>;
}
const Text = ({ value, onChange, editable, ph }: { value: string; onChange: (v: string) => void; editable: boolean; ph?: string }) => (editable
  ? <CellInput className="lc-in" value={value} placeholder={ph} onChange={e => onChange(e.target.value)} />
  : <div className="lc-read">{value || <span className="muted">–</span>}</div>);

export function LessonCard({ rm, tid, editable, onChange, onClose }: { rm: RoadmapDef; tid: string; editable: boolean; onChange: (rm: RoadmapDef) => void; onClose: () => void }) {
  const t = tracksOf(rm).find(x => x.id === tid);
  const box = useRef<HTMLElement>(null);
  const [focusRow, setFocusRow] = useState<number | null>(null); // 새 교재 줄을 만들면 그 줄로 (check R1-1)
  const [showAll, setShowAll] = useState(false);
  const [more, setMore] = useState(false);
  const [ask, setAsk] = useState<null | { title: string; body?: React.ReactNode; ok: string; danger?: boolean; run: () => void }>(null); // 화면 안 확인 창 (manager 후속 2)
  useEffect(() => { if (focusRow === null) return; box.current?.querySelector<HTMLElement>(`[data-row="${focusRow}"]`)?.focus(); setFocusRow(null); }, [focusRow, rm]);
  if (!t) return null;
  const set = (p: Partial<typeof t>) => onChange(setTrack(rm, t.id, p));
  const lv = (i: number, p: Partial<StageRow>) => onChange(setLevel(rm, t.id, i, p));
  const rows = t.levels || [];
  const multi = rows.length > 1;
  // 줄이 4개를 넘으면 처음 3줄 + "N줄 더 보기" (manager 보강: 예전 학년별 값이 길게 늘어지지 않게)
  const shown = multi && rows.length > 4 && !showAll ? rows.slice(0, 3) : rows;
  const title = t.name.trim() && t.name.trim() !== rm.subject.trim() ? t.name.trim() : '';
  return (
    <section className="lc" ref={box} aria-label={`${subjectKey(rm.subject)} · ${t.name || '수업'}`}>
      <header className="lc-head">
        <h3>{title ? <><span className="muted">{subjectKey(rm.subject)} ·</span> {title}</> : subjectKey(rm.subject)}</h3>
        <div className="row">
          {editable && multi && <div className="more">
            <button type="button" className="btn icon sm" aria-label="수업 더보기" aria-expanded={more} onClick={() => setMore(!more)}>⋯</button>
            {more && <div className="more-menu" onMouseLeave={() => setMore(false)} onClick={() => setMore(false)}>
              <button onClick={() => setAsk({
                title: '교재를 한 칸으로 합칠까요?', ok: '합치기', run: () => onChange(joinBooks(rm, t.id)),
                body: <>
                  <p className="small">이렇게 됩니다:</p><pre>{joinedBooks(t) || '(빈 칸)'}</pre>
                  <p className="small">학생 주간 계획의 교재 목록이 학년별이 아니라 이 한 칸 전부가 됩니다.</p>
                  {hasOwn(t) && <p className="small">단계 줄에만 따로 적힌 수업 방식 · 평가 · 통과 기준은 사라집니다.</p>}
                </>,
              })}>교재를 한 줄로 합치기</button>
            </div>}
          </div>}
          <button type="button" className="btn sm" onClick={onClose} title="Esc">닫기</button>
        </div>
      </header>
      <Row label="수업 이름">{editable ? <input className="lc-in one" value={t.name} placeholder="예: 레벨별 진도 수업" autoFocus={!t.name} onChange={e => set({ name: e.target.value })} /> : <div className="lc-read">{t.name}</div>}</Row>
      <Row label="대상" help="여럿 고를 수 있어요">
        <div className="lc-targets">{TARGETS.map(x => {
          const on = t.target.includes(x);
          return editable
            ? <label key={x} className={`chip${on ? ' on' : ''}`}><input type="checkbox" className="sr-only" checked={on} onChange={() => onChange(toggleTarget(rm, t.id, x))} />{x}</label>
            : on && <span key={x} className="chip on">{x}</span>;
        })}</div>
      </Row>
      <Row label="시간 · 횟수" help="선택"><Text value={t.time || ''} editable={editable} onChange={v => set({ time: v })} ph="예) 매일 50분" /></Row>
      <Row label="수업 방식" help="이 수업을 어떻게 하나요"><Text value={t.method} editable={editable} onChange={v => set({ method: v })} ph={`예: 계획 → 혼자 공부 → 스스로 채점 → ${hrText('담임', '교사')} 코칭`} /></Row>
      <Row label="교재" help={multi ? '줄마다 단계 이름은 적고 싶을 때만' : undefined}>
        {!multi
          ? <Text value={rows[0]?.books ?? t.books} editable={editable} onChange={v => (rows.length ? lv(0, { books: v }) : set({ books: v }))} ph="교재 이름 · 권" />
          : <ol className="lc-levels">{shown.map((l, i) => {
              const own = OTHER.filter(o => l[o.k].trim()); // 이 단계에만 따로 적힌 것 (예전 데이터)
              return (
                <li key={i}>
                  <div className="lc-level">
                    {editable ? <input className="lc-in one lv-name" data-row={i} value={l.name} placeholder="단계 (선택)" aria-label={`${i + 1}번째 줄 단계 이름`} onChange={e => lv(i, { name: e.target.value })} /> : <b>{l.name}</b>}
                    <Text value={l.books} editable={editable} onChange={v => lv(i, { books: v })} ph="교재" />
                    {editable && <button type="button" className="rec-del" aria-label={`${l.name || `${i + 1}번째`} 줄 빼기`} onClick={() => { const run = () => onChange(removeBookRow(rm, t.id, i)); if (l.books.trim() || own.length) setAsk({ title: `${eul(`${l.name.trim() || `${i + 1}번째`} 줄`)} 빼시겠습니까?`, body: <p className="small">작성한 교재 내용도 함께 삭제됩니다.</p>, ok: '삭제', danger: true, run }); else run(); }}>×</button>}
                  </div>
                  {own.length > 0 && <div className="lc-own"><span className="tiny muted">이 단계만 다른 점</span>{own.map(o => (
                    <div key={o.k} className="lc-own-row"><span className="tiny">{o.label}</span><Text value={l[o.k]} editable={editable} onChange={v => lv(i, { [o.k]: v })} /></div>
                  ))}</div>}
                </li>
              );
            })}</ol>}
        {multi && rows.length > 4 && <button type="button" className="linklike small lc-moreline" onClick={() => setShowAll(!showAll)}>{showAll ? '접기' : `${rows.length - 3}줄 더 보기`}</button>}
        {editable && <div className="lc-tools">
          <button type="button" className="linklike small" onClick={() => { setShowAll(true); onChange(addBookRow(rm, t.id)); setFocusRow(Math.max(rows.length, 1)); }}>+ 교재 추가</button>
        </div>}
      </Row>
      <Row label="평가 방법"><Text value={t.evaluation} editable={editable} onChange={v => set({ evaluation: v })} ph="예: 단원평가" /></Row>
      <Row label="통과 기준"><Text value={t.pass} editable={editable} onChange={v => set({ pass: v })} ph="예: 80점 이상이면 다음 단계" /></Row>
      {editable && <footer className="lc-foot">
        {ask && <ConfirmDialog title={ask.title} ok={ask.ok} danger={ask.danger} onOk={ask.run} onClose={() => setAsk(null)}>{ask.body}</ConfirmDialog>}
        <button type="button" className="linklike small" onClick={() => setAsk({ title: `${eul(`${t.name.trim() || '이'} 수업`)} 빼시겠습니까?`, body: <p className="small">작성한 내용도 함께 삭제됩니다.</p>, ok: '삭제', danger: true, run: () => { onChange(removeTrack(rm, t.id)); onClose(); } })}>이 수업 빼기</button>
      </footer>}
    </section>
  );
}

export function SubjectCard({ rm, editable, onChange, onClose, onEditGrid, onRemove }: {
  rm: RoadmapDef; editable: boolean; onChange: (rm: RoadmapDef) => void; onClose: () => void; onEditGrid: () => void; onRemove?: () => void;
}) {
  const g = (b: Band): RoadmapGuide => ({ goal: '', method: '', operation: '', evaluation: '', ...rm.guides?.[b] });
  const setG = (b: Band, p: Partial<RoadmapGuide>) => onChange({ ...rm, guides: { ...rm.guides, [b]: { ...g(b), ...p } } });
  const memos = BANDS.map(b => ({ b, m: memoOf(rm, b) })).filter(x => x.m.length);
  return (
    <section className="lc" aria-label={`${subjectKey(rm.subject)} 과목`}>
      <header className="lc-head">
        <h3>{subjectKey(rm.subject)} <span className="muted small">과목</span></h3>
        <button type="button" className="btn sm" onClick={onClose} title="Esc">닫기</button>
      </header>
      {BANDS.map(b => (
        <Row key={b} label={`${BAND_CLASS[b]} 목표`} help={b}><Text value={g(b).goal} editable={editable} onChange={v => setG(b, { goal: v })} ph="이 과정을 마치면 학생이 할 수 있는 것" /></Row>
      ))}
      {memos.length > 0 && <details className="lc-fold">
        <summary>과정 메모 <span className="muted">· 예전에 적은 학습 방법 · 수업 운영 · 평가</span></summary>
        {memos.map(({ b, m }) => m.map(x => (
          <Row key={`${b}-${x.k}`} label={`${BAND_CLASS[b]} ${x.label}`}><Text value={g(b)[x.k]} editable={editable} onChange={v => setG(b, { [x.k]: v })} /></Row>
        )))}
      </details>}
      {rm.inReport !== false && <details className="lc-fold">
        <summary>학습 진도 보고서에 들어가는 표</summary>
        <div className="lc-grid">
          {BANDS.map(b => { const s = bandSlice(rm, b); return s.cols.length ? <RoadmapView key={b} rm={{ ...s, title: '' }} /> : null; })}
          <button type="button" className="btn sm" onClick={onEditGrid}>{editable ? '표 편집' : '전체 표 보기'}</button>
        </div>
      </details>}
      {editable && onRemove && <footer className="lc-foot"><button type="button" className="linklike small danger-link" onClick={onRemove}>이 과목 로드맵 삭제</button></footer>}
    </section>
  );
}
