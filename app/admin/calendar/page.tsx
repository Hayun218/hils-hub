'use client';
// 학사일정: 2027 학사일정 포스터(reference/calendar)와 같은 모양의 월별 목록. 줄을 눌러 바로 고친다.
import { ask } from '@/components/ui';
import { askDo } from '@/lib/messages';
import { useEffect, useRef, useState } from 'react';
import { LandscapePage, usePrintFit } from '@/components/usePrintFit';
import { useHub } from '@/lib/store';
import { fmtRange, type EventKind } from '@/lib/calendar';
import type { CalendarEvent } from '@/lib/types';
import { PageHead, YearSelect } from '@/components/ui';
import { today } from '@/lib/rules';

const KINDS: EventKind[] = ['학사', '방학', '휴일', '행사', '검정고시', '상담'];
const THEMES = [
  { id: 'green', name: '2027 기본 (초록)', desc: '현재 쓰는 2027학년도 학사일정 디자인' },
  { id: 'wave', name: '포스터판 (파랑)', desc: '왼쪽에 표어 영역이 있는 2027 포스터판' },
  { id: 'mono', name: '흑백 인쇄용', desc: '게시판·가정통신문에 붙이기 좋은 흑백 목록' },
];
const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);
const red = (k: EventKind) => k === '휴일' || k === '방학';

export default function CalendarPage() {
  const hub = useHub();
  const list = hub.calendar;
  const theme = hub.calendarTheme || 'green';
  const [editId, setEditId] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [more, setMore] = useState(false);
  // 새 일정은 저장 전 초안 (check R1): "완료"나 닫을 때 제목을 적었으면 저장, "새 일정" 그대로 · 비었으면 버린다
  const [draft, setDraft] = useState<CalendarEvent | null>(null);
  // 학년도: 데이터가 있는 해는 편집 목록, 원본 이미지만 있는 해는 이미지로 (자료가 없는 해는 뺀다)
  const dataYears = [...new Set(list.map(e => Number(e.start.slice(0, 4))))];
  const [images, setImages] = useState<{ year: number; image?: string; pdf?: string }[]>([]);
  useEffect(() => { fetch('/api/calendar-archive').then(r => r.json()).then(j => setImages(j.years || [])).catch(() => {}); }, []);
  const years = [...new Set([...dataYears, ...images.map(i => i.year)])].sort((a, b) => b - a);
  const [year, setYear] = useState(2027);
  const nextYear = Math.max(...dataYears, 2027) + 1;
  const img = !dataYears.includes(year) ? images.find(i => i.year === year) : undefined;
  const startNext = async () => {
    const prev = Math.max(...dataYears);
    if (!await ask(askDo(`${prev + 1}학년도 일정을 시작하시겠습니까?`, '시작', `${prev}학년도 일정을 복사합니다. 요일이 바뀌므로 날짜를 확인해 주세요.`))) return;
    const shift = (d?: string) => (d ? `${Number(d.slice(0, 4)) + 1}${d.slice(4)}` : undefined);
    const copy = list.filter(e => e.start.startsWith(String(prev))).map(e => ({ ...e, id: hub.newId('ev'), start: shift(e.start)!, end: shift(e.end) }));
    commit([...list, ...copy]);
    setYear(prev + 1);
  };
  const sheetRef = useRef<HTMLDivElement>(null);
  usePrintFit(sheetRef, { onBefore: () => closeEdit() });
  const [past, setPast] = useState<CalendarEvent[][]>([]);
  const [future, setFuture] = useState<CalendarEvent[][]>([]);
  const commit = (next: CalendarEvent[]) => { setPast(p => [...p.slice(-49), list]); setFuture([]); hub.setCalendar(next); };
  const undo = () => { const p = past[past.length - 1]; if (!p) return; setPast(past.slice(0, -1)); setFuture(f => [list, ...f]); hub.setCalendar(p); };
  const redo = () => { const n = future[0]; if (!n) return; setFuture(future.slice(1)); setPast(p => [...p, list]); hub.setCalendar(n); };
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      // 고치기 창 안 입력 칸에서도 Esc로 닫는다. 새 일정 초안은 Esc = 버리기(제목을 적었어도, manager 결정 · 다른 창과 같게)
      if (e.key === 'Escape') { if (draft) { setDraft(null); setEditId(null); } else closeEdit(); return; }
      if ((e.target as HTMLElement).closest('input, textarea, select')) return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  // 창 바깥(포스터 밖 · 다른 곳)을 누르면 닫는다 = 완료와 같다 (manager: 저장은 Enter · 완료 · 바깥 누르기)
  useEffect(() => {
    if (!editId) return;
    const down = (ev: MouseEvent) => { if (!(ev.target as HTMLElement).closest('.cal-pop, .cal-line, .page-head')) closeEdit(); };
    document.addEventListener('mousedown', down);
    return () => document.removeEventListener('mousedown', down);
  });
  const up = (id: string, p: Partial<CalendarEvent>) => {
    if (draft && draft.id === id) { setDraft({ ...draft, ...p }); return; }
    commit(list.map(e => (e.id === id ? { ...e, ...p } : e)));
  };
  /** 고치기 창 닫기: 초안이면 제목을 적었을 때만 저장 */
  const closeEdit = () => {
    if (draft) {
      const t = draft.title.trim();
      if (t && t !== '새 일정') commit([...list, { ...draft, title: t }]);
      setDraft(null);
    }
    setEditId(null);
  };
  const add = (m: number, day?: string) => {
    if (draft) closeEdit();
    const e: CalendarEvent = { id: hub.newId('ev'), start: day || `${year}-${String(m).padStart(2, '0')}-01`, title: '새 일정', kind: '행사' };
    setDraft(e); setEditId(e.id);
  };
  const events = draft ? [...list, draft] : list;
  // 머리 주요 "+ 일정" (check 목록 4 J-1): 보는 학년도가 올해면 오늘 날짜, 아니면 3월 1일에 만들고 바로 고치기. 달은 날짜로 정해진다
  const addMain = () => { const t = today(); if (t.startsWith(String(year))) add(Number(t.slice(5, 7)), t); else add(3); };
  const ofMonth = (m: number) => events.filter(e => Number(e.start.slice(5, 7)) === m && e.start.startsWith(String(year))).sort((a, b) => a.start.localeCompare(b.start));
  const half = (ms: number[]) => ms.map(m => (
    <div key={m} className="cal-row">
      <div className="cal-m">{m}월</div>
      <ul className="cal-ev">
        {ofMonth(m).map(e => (
          <li key={e.id} className={`cal-line${red(e.kind) ? ' holiday' : ''}${editId === e.id ? ' editing' : ''}`} onClick={() => { if (editId === e.id) closeEdit(); else { if (draft) closeEdit(); setEditId(e.id); } }} title="눌러서 고치기">
            <span className="d">{fmtRange(e)}</span>
            <span className="t">{e.title}{e.note && <em> ({e.note})</em>}</span>
            {editId === e.id && (
              <div className="cal-pop no-print" onClick={x => x.stopPropagation()}>
                <div className="cal-pop-row">
                  <label>날짜<input type="date" value={e.start} onChange={x => up(e.id, { start: x.target.value })} /></label>
                  <label>끝<input type="date" value={e.end || ''} onChange={x => up(e.id, { end: x.target.value || undefined })} /></label>
                  <label>구분<select value={e.kind} onChange={x => up(e.id, { kind: x.target.value as EventKind })}>{KINDS.map(k => <option key={k}>{k}</option>)}</select></label>
                </div>
                <label>일정<input value={e.title} onChange={x => up(e.id, { title: x.target.value })} onFocus={x => { if (draft?.id === e.id && e.title === '새 일정') x.target.select(); }} onKeyDown={x => { if (x.key === 'Enter' && !x.nativeEvent.isComposing) { x.preventDefault(); closeEdit(); } }} autoFocus /></label>
                <label>비고<input value={e.note || ''} onChange={x => up(e.id, { note: x.target.value || undefined })} placeholder="귀가, 해당 학생 등" /></label>
                <div className="cal-pop-actions">
                  <button className={`btn sm${draft?.id === e.id ? '' : ' warn'}`} onClick={() => { if (draft?.id === e.id) setDraft(null); else commit(list.filter(x => x.id !== e.id)); setEditId(null); }}>{draft?.id === e.id ? '취소' : '삭제'}</button>
                  <button className="btn sm primary" onClick={closeEdit}>완료</button>
                </div>
              </div>
            )}
          </li>
        ))}
        <li className="cal-add no-print"><button onClick={() => add(m)}>+ 일정</button></li>
      </ul>
    </div>
  ));

  return (
    <div className="page wide print-solo flat">
      <LandscapePage />
      <div className="no-print">
        <PageHead title="학사일정"
          right={<>
            {/* 주요는 "+ 일정" 하나, 인쇄 · 디자인 변경 · 새 학년도는 ⋯ (오더 M 2단계, check 목록 4 J-1) */}
            {!img && <button className="btn primary" onClick={addMain}>+ 일정</button>}
            <div className="more">
              <button className="btn icon" onClick={() => setMore(!more)} aria-label="더보기" aria-expanded={more}>⋯</button>
              {more && <div className="more-menu" onMouseLeave={() => setMore(false)} onClick={() => setMore(false)}>
                <button onClick={() => window.print()}>인쇄</button>
                {!img && <button onClick={() => setPicking(true)}>디자인 변경</button>}
                <button onClick={startNext}>+ {nextYear}학년도 시작 <span className="tiny muted">· 작년 일정 복사</span></button>
              </div>}
            </div>
          </>} />
      </div>
      {img && <p className="summary-line no-print"><span>지난 학년도 원본입니다 (보기만).</span></p>}
      <div className="spread no-print cal-year-bar">
          <YearSelect value={year} onChange={y => { closeEdit(); setYear(y); }} years={years} suffix={y => (!dataYears.includes(y) ? ' · 지난 원본' : '')} />
          {/* 되돌리기는 고친 것이 있을 때만 (J-3) */}
          {(past.length > 0 || future.length > 0) && <span className="xl-tools"><button onClick={undo} disabled={!past.length} title="실행 취소 (⌘Z)" aria-label="실행 취소">↶</button><button onClick={redo} disabled={!future.length} title="다시 실행 (⌘⇧Z)" aria-label="다시 실행">↷</button></span>}
      </div>

      {img ? (
        <div className="print-target"><div ref={sheetRef} className="cal-archive print-sheet">
          <img src={img.image} alt={`${year}학년도 학사일정`} />
          {img.pdf && <a className="small no-print" href={img.pdf} target="_blank" rel="noreferrer">원본 PDF 열기 ↗</a>}
        </div></div>
      ) : (
      <div className="print-target"><div ref={sheetRef} className={`cal-poster print-sheet theme-${theme}`}>
        {theme === 'wave' && <div className="cal-side"><img src="/hils-emblem.svg" alt="" /><p>하나님의 임재와 영광을<br />운반하게 하소서!</p></div>}
        <div className="cal-main">
          <div className="cal-title"><img src="/hils-emblem.svg" alt="" /><h1>HILS {year}학년도 학사일정</h1></div>
          <div className="cal-cols">
            <div>{half(MONTHS.slice(0, 6))}</div>
            <div>{half(MONTHS.slice(6))}</div>
          </div>
        </div>
      </div></div>
      )}

      {picking && (
        <div className="modal-bg no-print" onClick={() => setPicking(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <h2>디자인 제안</h2>
            <p className="small muted" style={{ marginTop: 0 }}>일정 내용은 그대로 두고 모양만 바꿉니다.</p>
            <div className="stack">
              {THEMES.map(t => (
                <label key={t.id} className={`choice-card${theme === t.id ? ' on' : ''}`} style={{ minWidth: 0 }}>
                  <input type="radio" checked={theme === t.id} onChange={() => hub.setCalendar(list, t.id)} />
                  <b>{t.name}</b><span className="tiny muted">{t.desc}</span>
                </label>
              ))}
            </div>
            <div className="row" style={{ justifyContent: 'flex-end', marginTop: 14 }}><button className="btn" onClick={() => setPicking(false)}>닫기</button></div>
          </div>
        </div>
      )}
    </div>
  );
}
