'use client';
// 교과 로드맵 "교육과정 지도" (오더 R 방향 전환, 하윤 · manager 2026-12-07): 줄 = 과목(코어 → 일반 과목), 칸 = 어니스트 · 드림 · 콜링.
// 칸 안에는 그 반이 대상인 수업 이름만 한 줄씩. 여러 반이 대상인 수업은 그 칸들에 걸친 한 줄(띠)로 보인다.
// 수업을 누르면 그 과목 줄 바로 아래에 수업 카드(항목 – 내용 양식)가, 과목 이름을 누르면 과목 카드가 펼쳐진다 — 지도는 위에 그대로 보인다.
// 데이터는 lib/roadmapSheet.ts(tracks · 단계 줄 · 옮기기)를 그대로 쓴다. 화면만 바뀌었다.
import { Fragment, useEffect, useState } from 'react';
import { BAND_CLASS, addTrack, lessonLabel, visibleTracks } from '@/lib/roadmapSheet';
import type { Band } from '@/lib/roadmaps';
import type { RoadmapDef, Track } from '@/lib/types';
import { subjectKey, subjectKind } from '@/lib/rules';
import { SubjectKindBadge } from './ui';
import { LessonCard, SubjectCard } from './LessonCard';

export const BANDS: Band[] = ['초등', '중등', '고등'];
const CLASS_IDX: Record<string, number> = { 어니스트반: 0, 드림반: 1, 콜링반: 2 };

/** 수업이 차지하는 칸 범위들: 전체 = 세 칸, 이어진 반은 한 띠, 떨어진 반(어니스트 + 콜링)은 띠 둘 */
export function spansOf(t: Track): [number, number][] {
  if (t.target.includes('전체')) return [[0, 2]];
  const idx = [...new Set(t.target.map(x => CLASS_IDX[x]).filter(i => i !== undefined))].sort();
  const out: [number, number][] = [];
  for (const i of idx) { const last = out[out.length - 1]; if (last && last[1] === i - 1) last[1] = i; else out.push([i, i]); }
  return out;
}
/** 줄 채우기: 겹치지 않는 수업은 한 줄에 (예전 데이터의 학교급 갈래 셋은 한 줄로 나란히) */
export function packRows(tracks: Track[]): { t: Track; span: [number, number]; row: number }[] {
  const used: boolean[][] = [];
  const out: { t: Track; span: [number, number]; row: number }[] = [];
  for (const t of tracks) {
    const spans = spansOf(t);
    let row = 0;
    while (spans.some(([a, b]) => (used[row] || []).slice(a, b + 1).some(Boolean))) row++;
    used[row] ||= [false, false, false];
    for (const [a, b] of spans) { for (let i = a; i <= b; i++) used[row][i] = true; out.push({ t, span: [a, b], row }); }
  }
  return out;
}

export type Open = { rid: string; tid?: string } | null;
export type Entry = { rm?: RoadmapDef; name: string; std?: string };

export default function CurriculumMap({ groups, editable, open, setOpen, saveRm, addStandard, newId, onEditGrid, onRemove }: {
  groups: { k: string; items: Entry[] }[]; editable: boolean; open: Open; setOpen: (o: Open) => void;
  saveRm: (rm: RoadmapDef) => void; addStandard: (name: string, then: (rm: RoadmapDef) => RoadmapDef) => RoadmapDef; newId: () => string;
  onEditGrid: (rm: RoadmapDef) => void; onRemove?: (rm: RoadmapDef) => void;
}) {
  // Esc = 카드 닫기 (창이 떠 있으면 창이 먼저)
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.modal-bg')) setOpen(null); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, setOpen]);

  const add = (e: Entry, band: Band) => {
    const id = newId();
    // 로드맵이 없는 표준 과목은 만들면서 같은 저장에 수업을 붙인다 (따로 저장하면 앞의 것이 덮인다)
    const rm = e.rm ? (saveRm(addTrack(e.rm, band, id)), e.rm) : addStandard(e.std || e.name, r => addTrack(r, band, id));
    setOpen({ rid: rm.id, tid: id });
  };

  // 휴대폰(≤760)만: 반 탭으로 한 반 열씩 (웹 · 인쇄는 세 열 그대로, CSS .cm[data-band])
  const [band, setBand] = useState(0);
  const bandCls = (a: number, b: number) => [0, 1, 2].filter(i => a <= i && i <= b).map(i => `b${i}`).join(' ');

  return (
    <div className="cm-wrap">
      <div className="tabs sm cm-band-tabs no-print" role="tablist" aria-label="반">
        {BANDS.map((b, i) => <button key={b} type="button" role="tab" aria-selected={band === i} className={band === i ? 'on' : ''} onClick={() => setBand(i)}>{BAND_CLASS[b].replace('반', '')}</button>)}
      </div>
      <div className="cm" role="table" aria-label="교육과정 지도" data-band={band}>
      <div className="cm-row cm-head" role="row">
        <div role="columnheader">과목</div>
        {BANDS.map(b => <div key={b} role="columnheader">{BAND_CLASS[b].replace('반', '')}<span>{b}</span></div>)}
      </div>
      {groups.map(g => (
        <Fragment key={g.k}>
          <div className="cm-group" role="row"><div role="cell">{g.k}</div></div>
          {g.items.map(e => {
            const rm = e.rm;
            const placed = rm ? packRows(visibleTracks(rm)) : [];
            const rows = Math.max(1, ...placed.map(p => p.row + 1));
            const filled = [0, 1, 2].map(i => placed.some(p => p.span[0] <= i && i <= p.span[1]));
            const isOpen = !!rm && open?.rid === rm.id;
            const special = subjectKind(e.name) === '특강';
            return (
              <Fragment key={rm?.id || e.name}>
                <div className={`cm-row${isOpen ? ' open' : ''}${rm && placed.length ? '' : ' none'}`} role="row" style={{ gridTemplateRows: `repeat(${rows}, minmax(36px, auto))` }}>
                  <div className="cm-subj" role="rowheader" style={{ gridRow: `1 / span ${rows}` }}>
                    {rm
                      ? <button type="button" className={`linklike${isOpen && !open?.tid ? ' on' : ''}`} onClick={() => setOpen(isOpen && !open?.tid ? null : { rid: rm.id })} title="과목 목표 · 과정 메모 · 학습 진도 보고서 표">{subjectKey(e.name)}</button>
                      : <span className="muted">{subjectKey(e.name)}</span>}
                    {subjectKind(e.name) === '코어' && <SubjectKindBadge kind="코어" />}
                    {special && <span className="subj-tag">특강</span>}
                  </div>
                  {/* 칸 바탕: 비어 있는 칸은 마우스를 올리면 "+ 수업", 채워진 칸은 오른쪽 아래 "+" */}
                  {BANDS.map((b, i) => (
                    <div key={b} className={`cm-cell b${i}${filled[i] ? '' : ' empty'}`} role="cell" style={{ gridColumn: i + 2, gridRow: `1 / span ${rows}` }}>
                      {editable && <button type="button" className="cm-add" onClick={() => add(e, b)} title={`${BAND_CLASS[b]} 수업 더하기`}>+ 수업</button>}
                    </div>
                  ))}
                  {placed.map(({ t, span, row }) => {
                    const on = open?.rid === rm!.id && open?.tid === t.id;
                    const lb = lessonLabel(rm!, t); // 과목 이름 그대로인 학년 수업은 학년 범위로 (check R1-2), 시간 · 횟수는 옆에 흐리게
                    return (
                      <button key={`${t.id}-${span[0]}`} type="button" className={`cm-lesson ${bandCls(span[0], span[1])}${on ? ' on' : ''}${span[1] > span[0] ? ' wide' : ''}`}
                        style={{ gridColumn: `${span[0] + 2} / ${span[1] + 3}`, gridRow: row + 1 }}
                        onClick={() => setOpen(on ? null : { rid: rm!.id, tid: t.id })}>
                        <span className="nm">{lb.name}</span>
                        {lb.sub && <span className="lv">{lb.sub}</span>}
                      </button>
                    );
                  })}
                </div>
                {isOpen && rm && (open?.tid
                  ? <LessonCard rm={rm} tid={open.tid} editable={editable} onChange={saveRm} onClose={() => setOpen(null)} />
                  : <SubjectCard rm={rm} editable={editable} onChange={saveRm} onClose={() => setOpen(null)} onEditGrid={() => onEditGrid(rm)} onRemove={onRemove && (() => onRemove(rm))} />)}
              </Fragment>
            );
          })}
        </Fragment>
      ))}
    </div></div>
  );
}

/** 인쇄 (⋯ "인쇄", 목사님 확인용 A4 세로): 1쪽 지도(화면의 지도를 그대로), 이어서 과목별 수업 카드 목록(방식 · 교재 · 평가 · 기준). 화면에는 보이지 않는다.
 *  빈 칸은 찍지 않는다(빈 목표가 예시 글로 찍히지 않게, check R3-4). */
export function CurriculumPrint({ groups, ver }: { groups: { k: string; items: Entry[] }[]; ver: string }) {
  const subjects = groups.flatMap(g => g.items).filter(e => e.rm && (visibleTracks(e.rm).length || BANDS.some(b => e.rm!.guides?.[b]?.goal?.trim())));
  return (
    <div className="only-print cm-print">
      {subjects.map(({ rm }) => {
        const r = rm!;
        const goals = BANDS.map(b => ({ b, g: r.guides?.[b]?.goal?.trim() || '' })).filter(x => x.g);
        return (
          <section key={r.id} className="cm-print-subj">
            <h2>{subjectKey(r.subject)} <small>{ver === '제안' ? '제안' : '현행'}</small></h2>
            {goals.length > 0 && <dl className="cm-print-goals">{goals.map(x => <div key={x.b}><dt>{BAND_CLASS[x.b]} 목표</dt><dd>{x.g}</dd></div>)}</dl>}
            {visibleTracks(r).map(t => {
              const lb = lessonLabel(r, t);
              const rows: [string, string][] = [
                ['대상', t.target.join(' · ')], ['시간 · 횟수', t.time?.trim() || ''], ['수업 방식', t.method.trim()],
                ['교재', t.levels ? t.levels.filter(l => l.books.trim()).map(l => (l.name.trim() ? `${l.name.trim()}: ${l.books.trim()}` : l.books.trim())).join('\n') : t.books.trim()],
                ['평가 방법', t.evaluation.trim()], ['통과 기준', t.pass.trim()],
              ];
              return (
                <div key={t.id} className="cm-print-lesson">
                  <h3>{lb.name}</h3>
                  <table><tbody>{rows.filter(([, v]) => v).map(([k, v]) => <tr key={k}><th>{k}</th><td>{v}</td></tr>)}</tbody></table>
                </div>
              );
            })}
          </section>
        );
      })}
    </div>
  );
}
