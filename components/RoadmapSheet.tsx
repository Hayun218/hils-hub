'use client';
// 교과 로드맵 "과목 한 장" (오더 R + 보강): 목표 한 줄 + 표 하나. 줄 = 수업 갈래(수업 | 대상 | 교재 | 수업 방식 | 평가 방법 | 통과 기준).
// 갈래를 "레벨별로 나누기" 하면 그 아래 단계 줄이 들여쓰기로 붙고 교재는 단계 줄에서 적는다(방식 · 평가 · 통과 기준은 갈래 줄이 공통, 단계 줄에 적으면 우선).
// 칸을 누르면 그 자리에서 적고 바로 저장. Tab은 내용 칸만 옆 → 다음 줄(이름 · 대상 · 메뉴 · × 는 Tab 순서에서 뺌, 눌러서만),
// Enter는 같은 열 아래 칸(Shift+Enter 줄바꿈), ⌘/Ctrl+D는 아래 빈 칸 채우기. 커리큘럼 내용 · 갈래 · 레벨 이름은 넣지 않는다(빈 틀).
import { useEffect, useRef, useState } from 'react';
import { bandSlice, type Band } from '@/lib/roadmaps';
import { BAND_CLASS, TARGETS, addLevel, addTrack, fillDown, inBand, levelsIn, memoOf, mergeLoses, mergeTrack, removeLevel, removeTrack, setLevel, setTrack, splitTrack, toggleTarget, tracksOf, type SheetKey } from '@/lib/roadmapSheet';
import type { RoadmapDef, RoadmapGuide, Track } from '@/lib/types';
import RoadmapView from './Roadmap';
import CellInput from './CellInput';

const COLS: { k: SheetKey; label: string; ph: string }[] = [
  { k: 'books', label: '교재', ph: '예) 교재 이름 · 권' },
  { k: 'method', label: '수업 방식', ph: '예) 읽기 → 질문 만들기 → 토론' },
  { k: 'evaluation', label: '평가 방법', ph: '예) 단원평가' },
  { k: 'pass', label: '통과 기준', ph: '예) 80점 이상이면 다음 단계' },
];
/** 단계 칸 예시에 갈래 줄 공통 값을 앞부분만 (긴 글이 빈 칸 높이를 키우지 않게, check R3-2) */
const short = (v: string) => { const one = v.trim().split('\n')[0]; return one.length > 14 ? `${one.slice(0, 14)}…` : one; };
const SHORT: Record<string, string> = { 전체: '전체', 어니스트반: '어니스트', 드림반: '드림', 콜링반: '콜링' };

export default function RoadmapSheet({ rm, band, editable, onChange, onEditGrid, newId }: {
  rm: RoadmapDef; band: Band; editable: boolean; onChange: (rm: RoadmapDef) => void; onEditGrid: () => void; newId: () => string;
}) {
  const g: RoadmapGuide = { goal: '', method: '', operation: '', evaluation: '', ...rm.guides?.[band] };
  const setGuide = (p: Partial<RoadmapGuide>) => onChange({ ...rm, guides: { ...rm.guides, [band]: { ...g, ...p } } });
  const tracks = tracksOf(rm).filter(t => inBand(t, band));
  const memo = memoOf(rm, band);
  const slice = bandSlice(rm, band);
  const tableRef = useRef<HTMLTableElement>(null);
  const [focus, setFocus] = useState<string | null>(null); // 지금 들어가 있는 단계 칸 (채우기 버튼)
  const [menu, setMenu] = useState<string | null>(null);
  // 메뉴(대상 ▾ · ⋯)는 표 상자(overflow)에 잘리지 않게 화면 기준(position: fixed)으로 띄우고, 아래 자리가 모자라면 위로 연다 (check R2-1)
  const [pos, setPos] = useState<React.CSSProperties>({});
  const openMenu = (key: string, e: React.MouseEvent<HTMLElement>, align: 'left' | 'right') => {
    if (menu === key) { setMenu(null); return; }
    const r = e.currentTarget.getBoundingClientRect();
    const up = window.innerHeight - r.bottom < 200 && r.top > 200;
    setPos({ position: 'fixed', ...(up ? { top: 'auto', bottom: window.innerHeight - r.top + 6 } : { top: r.bottom + 6, bottom: 'auto' }), ...(align === 'left' ? { left: r.left, right: 'auto' } : { right: window.innerWidth - r.right, left: 'auto' }) });
    setMenu(key);
  };
  useEffect(() => { if (!menu) return; const close = () => setMenu(null); window.addEventListener('scroll', close, true); window.addEventListener('resize', close); return () => { window.removeEventListener('scroll', close, true); window.removeEventListener('resize', close); }; }, [menu]);
  // 새 갈래 · 새 단계 줄을 만들면 그 이름 칸으로 (check R2-2)
  const [focusName, setFocusName] = useState<string | null>(null);
  useEffect(() => { if (!focusName) return; tableRef.current?.querySelector<HTMLTextAreaElement>(`textarea[data-name="${focusName}"]`)?.focus(); setFocusName(null); }, [focusName, rm]);

  /** Enter: 같은 열의 다음 칸으로 (표 안 순서) */
  const down = (el: HTMLTextAreaElement) => {
    const all = [...(tableRef.current?.querySelectorAll<HTMLTextAreaElement>(`textarea[data-k="${el.dataset.k}"]`) || [])];
    all[all.indexOf(el) + 1]?.focus();
  };
  const keys = (e: React.KeyboardEvent<HTMLTextAreaElement>, fill?: () => void) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); down(e.currentTarget); }
    if (fill && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd') { e.preventDefault(); fill(); }
  };
  const read = (v: string, ph = '-') => <div className="ghost-read">{v || <span className="undecided">{ph}</span>}</div>;
  // 이름 칸은 Tab 순서에서 빼되(눌러서 고침), 비어 있는 동안에는 넣는다 — 새 줄 이름을 키보드로 적을 수 있게
  const nameCell = (v: string, ph: string, set: (s: string) => void, cls: string, key: string) => (editable
    ? <CellInput className={`ghost ${cls}`} value={v} placeholder={ph} tabIndex={v.trim() ? -1 : 0} data-name={key} aria-label={ph} onChange={e => set(e.target.value)} />
    : <div className={`ghost-read ${cls}`}>{v || <span className="undecided">{ph}</span>}</div>);

  const trackRows = (t: Track, ti: number) => {
    const split = !!t.levels;
    const levels = levelsIn(t, band);
    const first = ti === 0;
    return [
      <tr key={t.id} className={`sheet-track${split ? ' split' : ''}`}>
        <td className="sheet-name">{nameCell(t.name, '수업 이름', v => onChange(setTrack(rm, t.id, { name: v })), 'track', t.id)}</td>
        <td className="sheet-target">
          {editable
            // 대상은 고른 것만 글자로, 누르면 네 가지 고르기 (전체 / 어니스트 · 드림 · 콜링, 여럿 가능)
            ? <div className="more sheet-targets">
                <button type="button" tabIndex={-1} className="linklike small" aria-expanded={menu === `${t.id}-target`} onClick={e => openMenu(`${t.id}-target`, e, 'left')}>{t.target.map(x => SHORT[x]).join(' · ')} ▾</button>
                {menu === `${t.id}-target` && <div className="more-menu left" style={pos} onMouseLeave={() => setMenu(null)}>
                  {TARGETS.map(x => <label key={x}><input type="checkbox" checked={t.target.includes(x)} onChange={() => onChange(toggleTarget(rm, t.id, x))} /> {x}</label>)}
                </div>}
              </div>
            : <span className="small">{t.target.map(x => SHORT[x]).join(' · ')}</span>}
        </td>
        {COLS.map(c => (
          <td key={c.k}>{split && c.k === 'books'
            ? <span className="sheet-hint">아래 단계마다</span>
            : editable
              ? <CellInput className="ghost" value={t[c.k]} data-k={c.k} aria-label={`${t.name || '수업'} ${c.label}${split ? ' (공통)' : ''}`}
                  placeholder={split ? '모든 단계 공통' : first ? c.ph : ''} onKeyDown={e => keys(e)} onChange={e => onChange(setTrack(rm, t.id, { [c.k]: e.target.value }))} />
              : read(t[c.k])}
          </td>
        ))}
        {editable && <td className="sheet-x">
          <div className="more">
            <button type="button" tabIndex={-1} className="rec-del" aria-label={`${t.name || '이 수업'} 메뉴`} aria-expanded={menu === t.id} onClick={e => openMenu(t.id, e, 'right')}>⋯</button>
            {menu === t.id && <div className="more-menu" style={pos} onMouseLeave={() => setMenu(null)} onClick={() => setMenu(null)}>
              {split
                ? <button onClick={() => { if (mergeLoses(t) && !confirm('한 줄로 합치면 단계 줄 이름과 둘째 줄부터 적은 글이 사라집니다(첫 줄 교재는 남김). 합칠까요?')) return; onChange(mergeTrack(rm, t.id)); }}>한 줄로 합치기</button>
                : <button onClick={() => { onChange(splitTrack(rm, t.id)); setFocusName(`${t.id}-0`); }}>레벨별로 나누기 <span className="tiny muted">· 단계마다 교재가 다를 때</span></button>}
              <button className="danger" onClick={() => { const has = t.name.trim() || ['books', 'method', 'evaluation', 'pass'].some(k => t[k as SheetKey].trim()) || (t.levels || []).length; if (has && !confirm(`${t.name || '이'} 수업을 뺄까요? 적어 둔 글도 사라집니다.`)) return; onChange(removeTrack(rm, t.id)); }}>이 수업 빼기</button>
            </div>}
          </div>
        </td>}
      </tr>,
      ...levels.map(({ l, i }) => (
        <tr key={`${t.id}-${i}`} className="sheet-level">
          <td className="sheet-name">{nameCell(l.name, '단계 이름', v => onChange(setLevel(rm, t.id, i, { name: v })), 'level', `${t.id}-${i}`)}</td>
          <td />
          {COLS.map(c => {
            const id = `${t.id}-${i}-${c.k}`;
            const below = (t.levels || []).some((x, j) => j > i && !x[c.k].trim());
            return (
              <td key={c.k}>{editable ? <>
                <CellInput className="ghost" value={l[c.k]} data-k={c.k} aria-label={`${l.name || `${i + 1}번째 단계`} ${c.label}`}
                  placeholder={c.k !== 'books' && t[c.k].trim() ? `공통: ${short(t[c.k])}` : ''}
                  onFocus={() => setFocus(id)} onBlur={() => setTimeout(() => setFocus(f => (f === id ? null : f)), 150)}
                  onKeyDown={e => keys(e, () => onChange(fillDown(rm, t.id, i, c.k)))}
                  onChange={e => onChange(setLevel(rm, t.id, i, { [c.k]: e.target.value }))} />
                {focus === id && l[c.k].trim() && below && (
                  <button type="button" tabIndex={-1} className="sheet-fill" title="⌘/Ctrl + D" onMouseDown={e => e.preventDefault()} onClick={() => onChange(fillDown(rm, t.id, i, c.k))}>↓ 아래 빈 칸 채우기</button>
                )}
              </> : read(c.k === 'books' || l[c.k].trim() ? l[c.k] : t[c.k])}</td>
            );
          })}
          {editable && <td className="sheet-x">
            <button type="button" tabIndex={-1} className="rec-del" title="이 단계 줄 빼기" aria-label={`${l.name || `${i + 1}번째`} 단계 줄 빼기`}
              onClick={() => { const has = ['books', 'method', 'evaluation', 'pass'].some(k => l[k as SheetKey].trim()); if (has && !confirm(`${l.name || '이'} 단계 줄을 뺄까요? 적어 둔 칸도 사라집니다.`)) return; onChange(removeLevel(rm, t.id, i)); }}>×</button>
          </td>}
        </tr>
      )),
      ...(split && editable ? [<tr key={`${t.id}-add`} className="sheet-level-add"><td colSpan={7}><button type="button" tabIndex={-1} className="linklike small" onClick={() => { onChange(addLevel(rm, t.id)); setFocusName(`${t.id}-${(t.levels || []).length}`); }}>+ 단계 줄</button></td></tr>] : []),
    ];
  };

  return (
    <div className="sheet">
      <div className="sheet-goal">
        <div className="sheet-label">{band} 과정 목표 <span className="lvl-sub">{BAND_CLASS[band]}</span></div>
        {editable
          ? <CellInput className="ghost goal" value={g.goal} onChange={e => setGuide({ goal: e.target.value })} placeholder="이 과정을 마치면 학생이 할 수 있는 것" />
          : read(g.goal, '이 과정을 마치면 학생이 할 수 있는 것')}
      </div>

      <div className="table-wrap sheet-wrap">
        <table className="t sheet-table" ref={tableRef}>
          <thead><tr><th className="sheet-name">수업</th><th className="sheet-target">대상</th>{COLS.map(c => <th key={c.k} className={`sheet-c-${c.k}`}>{c.label}</th>)}{editable && <th className="sheet-x" />}</tr></thead>
          <tbody>
            {tracks.flatMap(trackRows)}
            {tracks.length === 0 && <tr><td colSpan={editable ? 7 : 6} className="empty-cell">{band}에 아직 수업이 없습니다.{editable && ' 아래 “+ 수업 추가”로 더하세요.'}</td></tr>}
          </tbody>
        </table>
      </div>
      {editable && <div className="sheet-tools"><button type="button" className="linklike small" onClick={() => { const id = newId(); onChange(addTrack(rm, band, id)); setFocusName(id); }}>+ 수업 추가</button></div>}

      {/* 예전 과정 칸(학습 방법 · 수업 운영 · 평가)에 글이 있으면 잃지 않게 접어서 (비어 있으면 이 구역은 없다) */}
      {memo.length > 0 && (
        <details className="sheet-fold">
          <summary>과정 메모 <span className="muted">· {memo.map(m => m.label).join(' · ')}</span></summary>
          <dl className="lvl-dl">
            {memo.map(m => (
              <div key={m.k}>
                <dt>{m.label}</dt>
                <dd>{editable ? <CellInput className="ghost" value={g[m.k]} onChange={e => setGuide({ [m.k]: e.target.value })} /> : read(g[m.k])}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}

      {/* 학습 진도 보고서가 읽는 격자는 뒤로 (보고서에 넣지 않는 과목은 숨김) */}
      {rm.inReport !== false && (
        <details className="sheet-fold">
          <summary>학습 진도 보고서에 들어가는 표</summary>
          <div className="sheet-grid">
            {slice.cols.length ? <RoadmapView rm={{ ...slice, title: '' }} /> : <p className="muted small">이 표에는 {band} 열이 없습니다.</p>}
            <button type="button" className="btn sm" onClick={onEditGrid}>{editable ? '표 편집' : '전체 표 보기'}</button>
          </div>
        </details>
      )}
    </div>
  );
}
