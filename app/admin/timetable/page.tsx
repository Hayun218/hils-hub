'use client';
import { ask } from '@/components/ui';
import { askRemove, askOverwrite } from '@/lib/messages';
import Link from 'next/link';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useHub } from '@/lib/store';
import { DEFAULT_CONDITIONS, generateTimetable, type ClassPlan, type TimetableConditions } from '@/lib/generators';
import { CLASSES, blockOf } from '@/lib/curriculum';
import { quarterKind, subjectKey } from '@/lib/rules';
import { DAY_NAMES, checkRules, dur, fromGenerated, fromMin, groupPresets, layoutDay, newBlock, toMin, type Issue } from '@/lib/timetable';
import type { TimetableBlock } from '@/lib/types';
import { backdropClose, PageHead, ArtLink, Badge, CountStrip, Select } from '@/components/ui';
import PosterHeader from '@/components/PosterHeader';
import ArchiveBar from '@/components/ArchiveBar';
import { targetQuarters } from '@/lib/rules';
import { LandscapePage, usePrintFit } from '@/components/usePrintFit';
import { optionLabel, pickable } from '@/lib/staff';
import { today as todayKst } from '@/lib/rules';

const SCREEN_PPM = 1.1; // 화면: 1분당 px
const SNAP = 5;
const SUBJECT_CLS: Record<string, string> = { 영어: 'c-en', 수학: 'c-ma', '예배자 학교': 'c-wo', '사고력·독서': 'c-rd', 기초교과: 'c-ba', 프로젝트: 'c-pj', 점심: 'c-fx', '고정 일과': 'c-fx' };

interface Drag { id: string; mode: 'move' | 'resize'; x: number; y: number; day: number; start: number; end: number; moved: boolean }

export default function TimetablePage() {
  const hub = useHub();
  const blocks = hub.timetable;
  const [sel, setSel] = useState<string | null>(null);
  // 편집 패널을 띄울 쪽: 블록을 고른 순간 그 블록의 화면 위치로 정한다 (요일 칸 폭이 다르고 카드가 옆으로 밀리므로 요일 번호로는 알 수 없다).
  // 고른 뒤 카드를 밀어도 다시 계산하지 않는다 (휴대폰은 아래 시트라 상관없음)
  const [side, setSide] = useState<'' | ' at-left' | ' at-far-left'>('');
  useLayoutEffect(() => {
    if (!sel) return;
    const el = gridRef.current?.querySelector<HTMLElement>(`[data-block="${CSS.escape(sel)}"]`);
    if (!el) return;
    // 패널 자리 세 곳(system.css .tt-side, 폭 320): 오른쪽 끝 24px → 포스터 왼쪽 264px(≤1000은 24px) → 맨 왼쪽 24px(사이드 메뉴 위).
    // 고른 블록과 안 겹치는 첫 자리, 모두 겹치면 가장 덜 겹치는 자리
    const r = el.getBoundingClientRect(), W = window.innerWidth, PW = 320;
    const overlap = (left: number) => Math.max(0, Math.min(r.right, left + PW) - Math.max(r.left, left));
    const spots = [{ c: '' as const, x: W - 24 - PW }, { c: ' at-left' as const, x: W <= 1000 ? 24 : 264 }, { c: ' at-far-left' as const, x: 24 }];
    setSide(spots.find(p => overlap(p.x) === 0)?.c ?? spots.reduce((a, b) => (overlap(b.x) < overlap(a.x) ? b : a)).c);
  }, [sel]);
  const [view, setView] = useState('전체');
  const [days, setDays] = useState(5);
  const [evening, setEvening] = useState(false);
  const [gen, setGen] = useState(false);
  // 대상 쿼터: 이번 쿼터 · 다음 쿼터 (12월에 다음 해 1쿼터를 준비, 하윤 결정 2026-12-05). 화면 상태만, 저장하지 않는다
  const targets = useMemo(() => targetQuarters(), []);
  const [ti, setTi] = useState(0);
  const target = targets[ti];
  const [drag, setDrag] = useState<Drag | null>(null);
  const [ghost, setGhost] = useState<{ day: number; start: number; end: number } | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);

  const presets = useMemo(() => groupPresets(hub.students), [hub.students]);
  // 보기: 전체 / 반·레벨 / 학생(공통 또는 개인 시간표) / 교사
  const viewPreset = presets.find(p => p.name === view);
  const viewTeacher = view.startsWith('t:') ? view.slice(2) : null;
  const viewStudent = view.startsWith('s:') ? view.slice(2) : null;
  const student = viewStudent ? hub.students.find(s => s.id === viewStudent) : undefined;
  const personal = !!viewStudent && blocks.some(b => b.owner === viewStudent);
  const locked = personal && student?.personalTimetable === '고정';
  const scope = personal ? blocks.filter(b => b.owner === viewStudent) : blocks.filter(b => !b.owner);
  const issues = useMemo(() => checkRules(scope, hub.students, hub.teachers), [scope, hub.students, hub.teachers]);
  const issueOf = (id: string) => issues.filter(i => i.id === id);
  const visible = scope.filter(b => b.day < days && (view === '전체' || personal ? true
    : viewStudent ? b.students.includes(viewStudent)
    : viewTeacher ? b.teacher === viewTeacher
    : !!viewPreset && b.students.some(id => viewPreset.students.includes(id))));
  const [printing, setPrinting] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);
  // 인쇄할 때는 수업이 있는 시간만 잘라 그리고, 그 크기를 A4 가로 한 장에 맞춘다
  usePrintFit(sheetRef, { onBefore: () => flushSync(() => setPrinting(true)), onAfter: () => setPrinting(false) });
  const shown = visible;
  const fitStart = shown.length ? Math.floor(Math.min(...shown.map(b => toMin(b.start))) / 60) * 60 : toMin('08:00');
  const fitEnd = shown.length ? Math.ceil(Math.max(...shown.map(b => toMin(b.end))) / 60) * 60 : toMin('18:00');
  const startMin = printing ? fitStart : toMin('08:00');
  const endMin = printing ? fitEnd : toMin(evening ? '24:00' : '18:30');
  const PPM = SCREEN_PPM;
  const height = (endMin - startMin) * PPM;

  // 개인 시간표: 공통 시간표에서 이 학생 수업을 복사해 따로 고치고, 고정하면 잠근다
  const makePersonal = () => {
    if (!student) return;
    const mine = blocks.filter(b => !b.owner && b.students.includes(student.id)).map(b => ({ ...b, id: newBlock(0, '09:00', presets[0]).id, owner: student.id }));
    commit([...blocks, ...mine]);
    hub.updateStudent(student.id, { personalTimetable: '편집 중' });
  };
  const dropPersonal = async () => {
    if (!student || !await ask(askRemove(`${student.name} 개인 시간표`, { extra: '공통 시간표는 그대로입니다.' }))) return;
    commit(blocks.filter(b => b.owner !== student.id));
    hub.updateStudent(student.id, { personalTimetable: undefined });
  };
  // 되돌리기: 모든 변경을 commit으로 하고 이전 상태를 쌓는다
  const [past, setPast] = useState<TimetableBlock[][]>([]);
  const [future, setFuture] = useState<TimetableBlock[][]>([]);
  const commit = (next: TimetableBlock[]) => { setPast(p => [...p.slice(-49), blocks]); setFuture([]); hub.setTimetable(next); };
  const undo = () => { const prev = past[past.length - 1]; if (!prev) return; setPast(past.slice(0, -1)); setFuture(f => [blocks, ...f]); hub.setTimetable(prev); };
  const redo = () => { const next = future[0]; if (!next) return; setFuture(future.slice(1)); setPast(p => [...p, blocks]); hub.setTimetable(next); };
  const update = (id: string, patch: Partial<TimetableBlock>) => commit(blocks.map(b => (b.id === id ? { ...b, ...patch } : b)));
  const remove = (id: string) => { commit(blocks.filter(b => b.id !== id)); setSel(null); };
  const clip = useRef<TimetableBlock | null>(null);
  const [slot, setSlot] = useState<{ day: number; min: number } | null>(null); // 빈 곳을 누른 자리 (붙여넣을 곳)
  const [note, setNote] = useState('');
  const paste = () => {
    const c = clip.current;
    if (!c) return;
    const len = dur(c);
    const at = slot || { day: Math.min(days - 1, c.day + 1), min: toMin(c.start) };
    if (locked) return;
    const b = { ...c, id: newBlock(0, '09:00', presets[0]).id, day: at.day, start: fromMin(at.min), end: fromMin(at.min + len), owner: personal ? student!.id : undefined };
    commit([...blocks, b]);
    setSel(b.id); setSlot(null);
    setNote(`${DAY_NAMES[b.day]} ${b.start}에 붙여넣었습니다`);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, select, [contenteditable]')) return;
      const mod = e.metaKey || e.ctrlKey;
      const k = e.key.toLowerCase();
      if (mod && k === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      else if (mod && k === 'y') { e.preventDefault(); redo(); }
      else if (mod && k === 'c' && sel) { const b = blocks.find(x => x.id === sel); if (b) { clip.current = b; setNote(`${b.subject} 블록을 복사했습니다. 빈 곳을 누르고 ⌘V로 붙여넣습니다`); } }
      else if (mod && k === 'v') { e.preventDefault(); paste(); }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && sel && !locked) { e.preventDefault(); remove(sel); }
      else if (e.key === 'Escape') { setSel(null); setSlot(null); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  useEffect(() => { if (note) { const t = setTimeout(() => setNote(''), 2500); return () => clearTimeout(t); } }, [note]);
  const cur = blocks.find(b => b.id === sel);

  // 끌어서 옮기기·늘리기
  useEffect(() => {
    if (!drag) return;
    // 요일 칸 폭이 서로 다를 수 있어(나란한 블록이 많은 요일만 넓힘) 포인터가 놓인 요일 칸을 실제 위치로 찾는다
    const dayAt = (x: number) => {
      const cols = [...(gridRef.current?.querySelectorAll<HTMLElement>('.tt-col') || [])];
      if (!cols.length) return drag.day;
      const i = cols.findIndex(c => { const r = c.getBoundingClientRect(); return x >= r.left && x < r.right; });
      return i >= 0 ? i : x < cols[0].getBoundingClientRect().left ? 0 : cols.length - 1;
    };
    const snap = (m: number) => Math.round(m / SNAP) * SNAP;
    const move = (e: PointerEvent) => {
      const dy = (e.clientY - drag.y) / PPM, dx = e.clientX - drag.x;
      if (Math.abs(dx) + Math.abs(e.clientY - drag.y) > 3) drag.moved = true;
      if (drag.mode === 'move') {
        const dd = Math.abs(dx) < 4 ? 0 : Math.max(-drag.day, Math.min(days - 1 - drag.day, dayAt(e.clientX) - drag.day));
        const len = drag.end - drag.start;
        const s = Math.max(startMin, Math.min(endMin - len, snap(drag.start + dy)));
        setGhost({ day: drag.day + dd, start: s, end: s + len });
      } else {
        setGhost({ day: drag.day, start: drag.start, end: Math.max(drag.start + 15, Math.min(endMin, snap(drag.end + dy))) });
      }
    };
    const up = () => {
      if (drag.moved && ghost) update(drag.id, { day: ghost.day, start: fromMin(ghost.start), end: fromMin(ghost.end) });
      else setSel(drag.id);
      setDrag(null); setGhost(null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
  });

  const begin = (e: React.PointerEvent, b: TimetableBlock, mode: Drag['mode']) => {
    e.stopPropagation(); e.preventDefault();
    if (locked) { setSel(b.id); return; } // 고정한 개인 시간표는 보기만
    setDrag({ id: b.id, mode, x: e.clientX, y: e.clientY, day: b.day, start: toMin(b.start), end: toMin(b.end), moved: false });
    setGhost({ day: b.day, start: toMin(b.start), end: toMin(b.end) });
  };
  const addAt = (day: number, e: React.MouseEvent<HTMLDivElement>) => {
    const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
    const m = Math.round((startMin + y / PPM) / 15) * 15;
    if (locked) return;
    const g = student ? { name: student.name, students: [student.id] } : viewPreset || presets[0];
    const b = { ...newBlock(day, fromMin(m), g), ...(personal ? { owner: student!.id } : {}) };
    commit([...blocks, b]);
    setSel(b.id);
  };

  // "전체" 보기: 한 요일에 나란한 블록이 많으면 화면에서만 포스터 격자를 넓혀 옆으로 민다 (블록 한 칸 최소 110px, 인쇄는 그대로)
  // 화면에서만: 나란한 블록이 3개 이상인 요일이 있으면 요일마다 (그 요일의 나란한 수 × 110px)까지 넓히고 카드 안에서 옆으로 민다.
  // 보기 종류와 상관없이 나란한 수로 정한다 (manager 판단 2026-12-05). 인쇄는 인라인 grid-template-columns(같은 폭) 그대로
  const dayLanes = Array.from({ length: days }, (_, d) => Math.max(1, ...[...layoutDay(visible.filter(b => b.day === d)).values()].map(p => p.lanes)));
  const wide = dayLanes.some(n => n >= 3);
  const dayMin = dayLanes.map(n => n * 110); // 넓힐 때는 모든 요일이 나란한 수 × 110 (두 개 나란한 요일도 블록마다 110)
  const wideCols = `56px ${dayMin.map(m => `minmax(${m}px, ${m}fr)`).join(' ')}`;
  const wideMin = wide ? 56 + dayMin.reduce((a, b) => a + b, 0) : 0;

  const hours = Array.from({ length: Math.floor((endMin - startMin) / 60) + 1 }, (_, i) => startMin + i * 60);

  return (
    <div className="page wide print-solo flat">
      <LandscapePage />
      <PageHead
        title="시간표"
        refs={<><ArtLink no={26} /> <Link className="chip art-ref" href="/hakchik#bp5">별표 5</Link></>}
        right={<>
          {/* 시간표가 있을 때만 보관 · 인쇄 · 다시 만들기 (없을 때 주요 동작은 아래 빈 상태의 "자동 생성" 하나) */}
          {blocks.length > 0 && <>
            <ArchiveBar kind="timetable" size="md" year={target.year} label={`${target.year}학년도 ${target.q}쿼터 시간표`} current={blocks} onRestore={d => commit(d as TimetableBlock[])} />
            <button className="btn" onClick={() => window.print()}>인쇄</button>
            <button className="btn" onClick={() => setGen(true)}>다시 만들기</button>
          </>}
        </>}
      />
      {/* 기간(대상 쿼터)은 머리 아래 첫 줄 왼쪽 (D1 행정 R1 반드시 4) */}
      <div className="period-bar no-print">
        <Select value={ti} onChange={setTi} title="대상 쿼터" options={targets.map((t, i) => ({ value: i, label: `${t.year}학년도 ${t.q}쿼터` }))} />
      </div>

      {blocks.length > 0 && <div className="card tt-bar no-print">
        <label className="field" style={{ minWidth: 200 }}>보기
          <select value={view} onChange={e => { setView(e.target.value); setSel(null); }}>
            <option value="전체">전체</option>
            <optgroup label="반 · 레벨">{presets.filter(p => p.name !== '전체' && p.students.length > 1).map(p => <option key={p.name} value={p.name}>{p.name}</option>)}</optgroup>
            <optgroup label="학생 (개인 시간표)">{hub.students.filter(s => s.status === '재학').sort((a, b) => a.name.localeCompare(b.name)).map(s => <option key={s.id} value={`s:${s.id}`}>{s.name}{blocks.some(b => b.owner === s.id) ? ` · 개인${s.personalTimetable === '고정' ? '(고정)' : ''}` : ''}</option>)}</optgroup>
            <optgroup label="교사">{pickable(hub.teachers, todayKst(), view.startsWith('t:') ? view.slice(2) : undefined).map(t => <option key={t.id} value={`t:${t.id}`}>{optionLabel(t, todayKst())}</option>)}</optgroup>
          </select>
        </label>
        {student && (
          <div className="row personal-bar">
            {personal ? <>
              <Badge tone={locked ? 'deep' : 'gold'}>개인 시간표 · {locked ? '고정' : '편집 중'}</Badge>
              <button className="btn sm" onClick={() => hub.updateStudent(student.id, { personalTimetable: locked ? '편집 중' : '고정' })}>{locked ? '수정' : '고정'}</button>
              <button className="btn sm warn" onClick={dropPersonal}>삭제</button>
            </> : <button className="btn sm" onClick={makePersonal}>개인 시간표 만들기</button>}
          </div>
        )}
        <div className="seg">{[5, 6, 7].map(n => <button key={n} className={days === n ? 'on' : ''} onClick={() => setDays(n)}>월–{DAY_NAMES[n - 1]}</button>)}</div>
        <label className="check small"><input type="checkbox" checked={evening} onChange={e => setEvening(e.target.checked)} /> 저녁 시간까지 (야간 자율학습)</label>
        <span className="xl-tools" style={{ marginLeft: 'auto' }}>
          <button onClick={undo} disabled={!past.length} title="실행 취소 (⌘/Ctrl+Z)" aria-label="실행 취소">↶</button>
          <button onClick={redo} disabled={!future.length} title="다시 실행 (⌘/Ctrl+Shift+Z)" aria-label="다시 실행">↷</button>
        </span>
      </div>}

      {blocks.length === 0 ? (
        <div className="card empty-cta">
          <h3>아직 시간표가 없습니다</h3>
          <p className="small muted">학생 명단의 학교급·레벨과 교사 과목으로 학칙에 맞는 시간표를 먼저 만들고, 필요한 곳만 고치세요.</p>
          <div className="row" style={{ justifyContent: 'center' }}>
            <button className="btn primary" onClick={() => setGen(true)}>학칙 기준으로 자동 생성</button>
            <button className="btn" onClick={() => { const b = newBlock(0, '09:00', presets[0]); commit([b]); setSel(b.id); }}>빈 시간표에서 시작</button>
          </div>
        </div>
      ) : (
        <>
        {/* 학칙 검사: 포스터 옆 칸 대신 포스터 위 요약 한 줄, 다른 곳이 있을 때만 목록 */}
        <Checks issues={issues} blocks={blocks} onPick={setSel} />
        <p className="tt-help no-print">{note || '더블클릭: 새 블록 · 끌기: 옮기기 · 아래 끝: 시간 · ⌘C·⌘V 복사·붙여넣기 · Delete 삭제'}</p>
        <div className="tt-layout print-target">
          <div ref={sheetRef} className={`card tt-card poster print-sheet${printing ? ' printing' : ''}${wideMin ? ' tt-wide' : ''}`} style={wide ? { ['--tt-wide-min' as string]: `${wideMin}px`, ['--tt-wide-cols' as string]: wideCols } : undefined}>
            <PosterHeader name={`${view === '전체' ? '전체' : viewTeacher ? `${hub.teacherName(viewTeacher)} 선생님` : student ? student.name : view} 일과 스케줄표`} sub="HILS DAILY TIMETABLE" year={target.year} quarter={target.q} />
            <div className="tt-head" style={{ gridTemplateColumns: `56px repeat(${days}, minmax(0, 1fr))` }}>
              <div />{DAY_NAMES.slice(0, days).map(d => <div key={d}>{d}</div>)}
            </div>
            <div className="tt-grid" ref={gridRef} style={{ gridTemplateColumns: `56px repeat(${days}, minmax(0, 1fr))`, height }}>
              <div className="tt-axis">
                {hours.map(h => <div key={h} style={{ top: (h - startMin) * PPM }}>{fromMin(h)}</div>)}
              </div>
              {Array.from({ length: days }, (_, d) => {
                const dayBlocks = visible.filter(b => b.day === d && toMin(b.end) > startMin && toMin(b.start) < endMin);
                const pos = layoutDay(dayBlocks);
                return (
                  <div key={d} className="tt-col" onDoubleClick={e => addAt(d, e)}
                    onClick={e => { if (e.target !== e.currentTarget) return; const y = e.clientY - e.currentTarget.getBoundingClientRect().top; setSlot({ day: d, min: Math.round((startMin + y / PPM) / 15) * 15 }); setSel(null); }}>
                    {slot && slot.day === d && <div className="tt-slot" style={{ top: (slot.min - startMin) * PPM }} />}
                    {hours.map(h => <div key={h} className="tt-line" style={{ top: (h - startMin) * PPM }} />)}
                    {dayBlocks.map(b => {
                      const p = pos.get(b.id)!;
                      const g = drag?.id === b.id && ghost ? ghost : null;
                      if (g && g.day !== d) return null;
                      const s = g ? g.start : toMin(b.start), e = g ? g.end : toMin(b.end);
                      const bad = issueOf(b.id);
                      return (
                        <div key={b.id} data-block={b.id}
                          className={`tt-block ${SUBJECT_CLS[b.subject] || 'c-etc'}${sel === b.id ? ' sel' : ''}${bad.some(i => i.level === '겹침') ? ' conflict' : bad.length ? ' warn' : ''}${g ? ' dragging' : ''}`}
                          style={{ top: (s - startMin) * PPM, height: Math.max(18, (e - s) * PPM - 2), left: `calc(${(p.lane / p.lanes) * 100}% + 2px)`, width: `calc(${100 / p.lanes}% - 4px)` }}
                          onPointerDown={ev => begin(ev, b, 'move')}
                          onDoubleClick={ev => ev.stopPropagation()}
                          title={`${b.subject} · ${b.group}${bad.length ? `\n⚠ ${bad.map(i => i.text).join('\n⚠ ')}` : ''}`}>
                          <b>{b.subject}</b>
                          <span>{fromMin(s)}–{fromMin(e)}</span>
                          {(e - s) >= 45 && <span className="who">{b.group}{b.teacher ? ` · ${hub.teacherName(b.teacher)}` : ''}</span>}
                          <i className="tt-resize" onPointerDown={ev => begin(ev, b, 'resize')} />
                        </div>
                      );
                    })}
                    {drag && ghost && ghost.day === d && !dayBlocks.some(b => b.id === drag.id) && (
                      <div className="tt-block dragging c-etc" style={{ top: (ghost.start - startMin) * PPM, height: (ghost.end - ghost.start) * PPM - 2, left: 2, right: 2 }} />
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {cur && <aside className={`tt-side no-print${side}`}>
            {locked ? <div className="card stack"><h3 style={{ margin: 0 }}>{cur.subject}</h3><p className="small muted" style={{ margin: 0 }}>{DAY_NAMES[cur.day]} {cur.start}–{cur.end} · {cur.group}</p><p className="small" style={{ margin: 0 }}>고정한 개인 시간표입니다. 고치려면 위에서 '수정'을 누르세요.</p></div>
              : <BlockEditor b={cur} presets={presets} issues={issueOf(cur.id)} onChange={p => update(cur.id, p)} onRemove={() => remove(cur.id)}
              onCopy={() => { const c = { ...cur, id: newBlock(0, '09:00', presets[0]).id }; commit([...blocks, c]); setSel(c.id); }} onClose={() => setSel(null)} />}
          </aside>}
        </div>
        </>
      )}

      {gen && <Generate onClose={() => setGen(false)} hasBlocks={blocks.length > 0} onApply={commit} quarter={target.q} />}
    </div>
  );
}

function BlockEditor({ b, presets, issues, onChange, onRemove, onCopy, onClose }: {
  b: TimetableBlock; presets: { name: string; students: string[] }[]; issues: Issue[];
  onChange: (p: Partial<TimetableBlock>) => void; onRemove: () => void; onCopy: () => void; onClose: () => void;
}) {
  const hub = useHub();
  const m = dur(b);
  return (
    <div className="card stack">
      <div className="spread"><h3 style={{ margin: 0 }}>블록 편집</h3><button className="btn sm" onClick={onClose}>닫기</button></div>
      <label className="field">과목 · 활동<input value={b.subject} onChange={e => onChange({ subject: e.target.value })} list="subjects" /></label>
      <datalist id="subjects">{['영어', '수학', '사고력·독서', '기초교과', '예배자 학교', '프로젝트', '자습', '체력단련', '검정고시', '고정 일과', '점심'].map(x => <option key={x} value={x} />)}</datalist>
      <label className="field">대상
        <select value={presets.some(p => p.name === b.group) ? b.group : ''} onChange={e => { const p = presets.find(x => x.name === e.target.value); if (p) onChange({ group: p.name, students: p.students }); }}>
          {!presets.some(p => p.name === b.group) && <option value="">{b.group}</option>}
          {presets.map(p => <option key={p.name} value={p.name}>{p.name} ({p.students.length}명)</option>)}
        </select>
      </label>
      <label className="field">교사
        <select value={b.teacher || ''} onChange={e => onChange({ teacher: e.target.value || undefined })}>
          <option value="">없음</option>{pickable(hub.teachers, todayKst(), b.teacher).map(t => <option key={t.id} value={t.id}>{optionLabel(t, todayKst())}</option>)}
        </select>
      </label>
      <label className="field">요일<select value={b.day} onChange={e => onChange({ day: Number(e.target.value) })}>{DAY_NAMES.map((d, i) => <option key={d} value={i}>{d}</option>)}</select></label>
      <div className="grid g2">
        <label className="field">시작<input type="time" step={300} value={b.start} onChange={e => e.target.value && onChange({ start: e.target.value })} /></label>
        <label className="field">끝<input type="time" step={300} value={b.end} onChange={e => e.target.value && onChange({ end: e.target.value })} /></label>
      </div>
      <div className="row">
        <span className="small muted">{m}분</span>
        {m !== 75 && <button className="btn sm" onClick={() => onChange({ end: fromMin(toMin(b.start) + 75) })}>75분으로 맞추기</button>}
      </div>
      <label className="field">장소<input value={b.room || ''} onChange={e => onChange({ room: e.target.value })} placeholder="예: 2층 러닝센터" /></label>
      <label className="field">메모<input value={b.note || ''} onChange={e => onChange({ note: e.target.value })} /></label>
      <label className="check small"><input type="checkbox" checked={!!b.fixed} onChange={e => onChange({ fixed: e.target.checked })} /> 고정 일과 (학칙 검사에서 뺌)</label>
      {issues.map((i, k) => <div key={k} className={`callout small ${i.level === '겹침' ? 'red' : 'gold'}`}>{i.text}</div>)}
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <button className="btn sm" onClick={onCopy}>복제</button>
        <button className="btn sm warn" onClick={onRemove}>삭제</button>
      </div>
    </div>
  );
}

function Checks({ issues, blocks, onPick }: { issues: Issue[]; blocks: TimetableBlock[]; onPick: (id: string) => void }) {
  const conflicts = issues.filter(i => i.level === '겹침');
  const rules = issues.filter(i => i.level === '학칙');
  const lessons = blocks.filter(b => !b.fixed);
  return (
    <div className="tt-checks no-print">
      <div className="tt-checks-line">
        <b>학칙 검사</b>
        <CountStrip items={[{ label: '겹침', n: conflicts.length, tone: 'danger' }, { label: '학칙과 다름', n: rules.length, tone: 'caution' }, { label: '수업 블록', n: lessons.length, tone: 'neutral' }]} />
        {issues.length === 0 && <span className="small muted">학칙 기준에 맞습니다</span>}
      </div>
      {issues.length > 0 && (
        <details className="tt-checks-list">
          <summary>다른 곳 {issues.length}건 보기</summary>
          <ul className="issue-list">
            {[...conflicts, ...rules].slice(0, 40).map((i, k) => (
              <li key={k}><button className={i.level === '겹침' ? 'red' : ''} onClick={() => onPick(i.id)}>{i.text}</button></li>
            ))}
          </ul>
          <p className="tiny muted" style={{ margin: 0 }}>학칙: 블록 75분, 블록 사이 휴식 15분, 오전 09:00–12:00, 오후 13:30–18:00 (초등 15:00). 누르면 그 블록을 편집합니다.</p>
        </details>
      )}
    </div>
  );
}

function Generate({ onClose, hasBlocks, onApply, quarter }: { onClose: () => void; hasBlocks: boolean; onApply: (b: TimetableBlock[]) => void; quarter: number }) {
  const hub = useHub();
  const [c, setC] = useState<TimetableConditions>(DEFAULT_CONDITIONS);
  const [seed, setSeed] = useState(0);
  // 조건: 직접 입력 또는 교과 로드맵(현행·제안)의 쿼터 주당 블록 (제21조 제2항)
  const [src, setSrc] = useState<'직접' | '현행' | '제안'>('현행');
  const [q, setQ] = useState(quarter); // 기본값 = 화면의 대상 쿼터
  const rms = src === '제안' ? hub.roadmapProposal : src === '현행' ? hub.roadmaps : undefined;
  const plan = useMemo<ClassPlan | undefined>(() => {
    if (!rms) return undefined;
    const out: ClassPlan = {};
    for (const cl of CLASSES) { out[cl] = {}; for (const r of rms) { const v = blockOf(r, cl, q); if (v !== null) out[cl][subjectKey(r.subject)] = v; } }
    return out;
  }, [rms, q]);
  const planEmpty = !!plan && Object.values(plan).every(x => !Object.keys(x).length);
  const cond = { ...c, quarterType: src === '직접' ? c.quarterType : quarterKind(q) };
  const res = useMemo(() => generateTimetable(hub.students, hub.teachers, cond, seed, planEmpty ? undefined : plan), [hub.students, hub.teachers, c, seed, plan, planEmpty, q, src]); // eslint-disable-line react-hooks/exhaustive-deps
  const num = (k: keyof TimetableConditions, label: string) => (
    <label className="field">{label}<input type="number" min={0} max={8} value={c[k] as number} onChange={e => setC({ ...c, [k]: Number(e.target.value) })} /></label>
  );
  const apply = async () => {
    if (hasBlocks && !await ask(askOverwrite('현재 시간표', '새로 만든 시간표로 바뀝니다. ⌘Z로 실행 취소할 수 있습니다.'))) return;
    onApply(fromGenerated(res, hub.students));
    onClose();
  };
  return (
    <div className="modal-bg" onClick={backdropClose(onClose)}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <h2>학칙 기준으로 자동 생성</h2>
        <p className="small muted" style={{ marginTop: 0 }}>학교급·레벨(별표 7)과 교사 과목으로 75분 블록을 배치하고, 교사가 겹치지 않게 합니다.</p>
        <div className="stack">
          <div className="row">
            <span className="small">조건</span>
            <div className="seg">{(['현행', '제안', '직접'] as const).map(x => <button key={x} className={src === x ? 'on' : ''} disabled={x === '제안' && !hub.roadmapProposal} onClick={() => setSrc(x)}>{x === '직접' ? '직접 입력' : `교과 로드맵 ${x}`}</button>)}</div>
            {src !== '직접' && <Select value={q} onChange={setQ} title="쿼터" options={[1, 2, 3, 4].map(n => ({ value: n, label: `${n}쿼터` }))} />}
          </div>
          {src !== '직접' && plan && (planEmpty
            ? <div className="callout gold small">교과 로드맵 {src}에 {q}쿼터 주당 블록이 아직 미정입니다. 교과 로드맵에서 반별 블록을 정하거나 &ldquo;직접 입력&rdquo;을 고르세요. 우선 아래 숫자로 만듭니다.</div>
            : <table className="t small"><thead><tr><th>{q}쿼터 ({quarterKind(q)})</th><th>과목별 주당 블록 (교과 로드맵 {src})</th></tr></thead>
                <tbody>{CLASSES.map(cl => <tr key={cl}><td><b>{cl}</b></td><td className="small">{Object.entries(plan[cl]).map(([k, v]) => `${k} ${v}`).join(' · ') || '미정'}</td></tr>)}</tbody></table>)}
          {(src === '직접' || planEmpty) && <>
          <div className="seg">{(['집중학습', '프로젝트'] as const).map(q => <button key={q} className={c.quarterType === q ? 'on' : ''} onClick={() => setC({ ...c, quarterType: q })}>{q} 쿼터</button>)}</div>
          <div className="tiny muted">중고등 · 주당 블록</div>
          <div className="grid g4">{num('english', '영어 (레벨별)')}{num('math', '수학 (레벨별)')}{num('reading', '사고력·독서')}{num('basics', '기초교과')}</div>
          <div className="tiny muted">초등 · 주당 블록</div>
          <div className="grid g4">{num('elemEnglish', '영어')}{num('elemMath', '수학')}{num('elemReading', '사고력·독서')}{num('minGroup', '레벨 최소 인원')}</div>
          </>}
          {res.warnings.slice(0, 5).map(w => <div key={w} className="callout gold small">{w}</div>)}
          <div className="small muted">수업 {res.lessons.length}블록 · 레벨 그룹 {res.groups.filter(g => g.lane === '영어 레벨' || g.lane === '수학 레벨').length}개</div>
        </div>
        <div className="row" style={{ justifyContent: 'space-between', marginTop: 16 }}>
          <button className="btn" onClick={() => setSeed(seed + 1)}>다른 배치</button>
          <div className="row"><button className="btn" onClick={onClose}>취소</button><button className="btn primary" onClick={apply}>이대로 만들기</button></div>
        </div>
      </div>
    </div>
  );
}
