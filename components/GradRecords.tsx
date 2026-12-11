'use client';
// 생활 · 기록 > 학생 자료 (/students/materials, 오더 AB에서 졸업 요건의 "학생 기록" 탭을 따로 꺼냄):
// 학생 한 명의 자료(독서록, 발표, 과제·보고서)를 한곳에 모아 보관한다.
// 위 지표 요약은 보기만 — 교사 기입(성경 읽기 · 암송 · 말씀 적용 · 공동체 · 수료)은 졸업 요건 현황 표에서 고친다(안 A), 칸을 누르면 그 학생 줄로.
// 기록은 간결하게: 제목 · 날짜 · 파일 또는 링크 한 줄. 여기 쌓인 자료가 졸업 요건 현황(지표)에 자동 반영된다 (lib/graduation.ts).
// 봉사·영어·수학·검정고시는 다른 화면의 기록을 읽기만 한다.
import { askRemove, eul } from '@/lib/messages';
import Link from 'next/link';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useHub } from '@/lib/store';
import { today, gradeLabel } from '@/lib/rules';
import { TRACK_LABEL, gradStatus, gradSummary, itemsOf, readingCount, trackOf, volunteerHours, type GradStatus } from '@/lib/graduation';
import { deleteFile, openFile, putFile } from '@/lib/fileStore';
import type { GradTrack, PresentType, Student, Submission, SubmissionKind } from '@/lib/types';
import { Badge, ConfirmDialog, StudentPicker, useExpand } from './ui';
import { undoToast } from '@/lib/toast';
import ReadingLogPaper, { ReadingFeedback } from './ReadingLogPaper';
import ReadingLogBook from './ReadingLogBook';
import { chapterCount } from '@/lib/readingLog';
import { BOOK_LANGS, bookLang, type BookLang } from '@/lib/commonGoal';
import GradMark from './GradMark';
import { toast } from '@/lib/toast';
import { quarterRate } from '@/lib/quarterKpi';
import type { QuarterKpi } from '@/lib/types';
import { schoolYear } from '@/lib/rules';

export const PRESENT_TYPES: PresentType[] = ['포트폴리오 발표', '3분 발표', '영어 발표', '프로젝트 발표', '진로 발표', '기타 발표'];
const TASK_KINDS: SubmissionKind[] = ['포트폴리오', '독서 보고서', '진로 탐색 보고서', '진로 계획서', '말씀·기도 노트', '프로젝트 결과물', '실적', '기타'];
const isPdf = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);

/** 확정된 쿼터 KPI 장을 한 줄로 (올해 것, 쿼터 순). 없으면 — */
function kpiLine(list: QuarterKpi[], sid: string) {
  const year = String(schoolYear());
  const done = list.filter(x => x.studentId === sid && x.status === '확정' && x.period.startsWith(year)).sort((a, b) => a.period.localeCompare(b.period));
  if (!done.length) return '—';
  return done.map(x => { const r = quarterRate(x); return `${Number(x.period.slice(-1))}쿼터 달성 ${r === null ? '–' : `${Math.round(r * 100)}%`}${x.presentation ? ` · 발표 ${x.presentation.grade}` : ''}`; }).join(' / ');
}

export default function GradRecords({ students, initial, onPick }: { students: Student[]; initial?: string; onPick?: (id: string) => void }) {
  const hub = useHub();
  const [sid, setSidRaw] = useState(initial || '');
  useEffect(() => { if (initial) setSidRaw(initial); }, [initial]);
  const setSid = (id: string) => { setSidRaw(id); onPick?.(id); };
  const [writing, setWriting] = useState<Submission | 'new' | null>(null);
  const [adding, setAdding] = useState<string | null>(null); // 입력 줄이 열린 구역
  const s = students.find(x => x.id === sid) || students[0];
  // 학생을 바꾸거나 독서록 쓰기를 열 때 그 내용의 맨 위가 보이게, 독서록에서 돌아오면 보던 자리로 (manager 2026-12-07)
  const view = writing ? 'write' : `s-${s?.id}`;
  const prev = useRef(view);
  const backY = useRef(0);
  useLayoutEffect(() => {
    if (prev.current === view) return;
    if (view === 'write') { backY.current = window.scrollY; window.scrollTo(0, 0); }
    else if (prev.current === 'write') window.scrollTo(0, backY.current);
    else { const top = document.querySelector('.rec-main')?.getBoundingClientRect().top ?? 0; if (top < 0) window.scrollBy(0, top - 80); }
    prev.current = view;
  }, [view]);

  if (!s) return <p className="muted">학생이 없습니다</p>;
  if (writing) return (
    <div className="paper-wrap">
      <div className="paper-top no-print"><button className="btn sm" onClick={() => setWriting(null)}>← {s.name} 기록</button></div>
      <ReadingLogPaper initial={writing === 'new' ? undefined : writing} studentId={s.id} onDone={() => setWriting(null)} />
    </div>
  );

  const t = trackOf(s);
  const st = gradStatus(hub, s);
  const sum = gradSummary(hub, s);
  const subs = hub.submissions.filter(x => x.studentId === s.id).sort((a, b) => b.date.localeCompare(a.date));
  const reads = subs.filter(x => x.kind === '독서록');
  const talks = subs.filter(x => x.kind === '발표');
  const tasks = subs.filter(x => x.kind !== '독서록' && x.kind !== '발표');
  const target = hub.gradSettings[t].readingCount;
  const n = readingCount(hub, s.id);

  return (
    <div className="rec-layout">
      {/* 휴대폰(≤760): 가로 이름 줄 대신 학생 고르기 (‹ 이름 ▾ ›), 웹은 왼쪽 목록 그대로 */}
      <StudentPicker students={students} value={s.id} onChange={setSid} sub={x => { const m = gradSummary(hub, x); return `${m.met}/${m.total}`; }} />
      <nav className="rec-nav w-only" aria-label="학생">
        {students.map(x => {
          const m = gradSummary(hub, x);
          return (
            <button key={x.id} className={`rec-student${x.id === s.id ? ' on' : ''}`} onClick={() => setSid(x.id)}>
              <span className="rec-name">{x.name}</span>
              <span className="rec-meta">{gradeLabel(x.birthYear)} · {m.met}/{m.total}</span>
            </button>
          );
        })}
      </nav>

      <section className="rec-main">
        <header className="rec-head">
          <div>
            <h2><Link href={`/students/${s.id}`}>{s.name}</Link></h2>
            <p>{s.classGroup || s.schoolLevel} · {TRACK_LABEL[t]} 목표 · 지표 충족 {sum.met}/{sum.total}</p>
            {/* 쿼터 KPI (묶음 K5): 확정된 장만, 쿼터마다 "1쿼터 달성 78% · 발표 충족". 없으면 줄을 뺀다 (check 학적 권장) */}
            {kpiLine(hub.quarterKpis || [], s.id) !== '—' && <p className="rec-kpi">쿼터 성장 목표 · {kpiLine(hub.quarterKpis || [], s.id)}</p>}
          </div>
        </header>

        {/* 지표: 아래 자료에서 자동. 교사 기입 지표는 보기만(메모 글 포함) — 누르면 졸업 요건 현황 표의 그 학생 줄 (오더 AB 안 A) */}
        <div className="rec-indicators" aria-label="졸업 지표">
          {itemsOf(t).map(i => {
            const teacher = isTeacherKey(i.key, t);
            const need = teacher && !hub.gradChecks[s.id]?.[i.key]?.done;
            const note = teacher ? hub.gradChecks[s.id]?.[i.key]?.note : undefined;
            const body = <>
              <span className="rec-ind-mark"><GradMark status={st[i.key].status} /></span>
              <span className="rec-ind-label">{i.label}</span>
              {/* 누르는 칸(교사 기입)만 "확인 필요", 자동 칸은 기록이 없으면 "기록 없음" (manager 권장: 같은 말이 두 색으로) */}
              <span className="rec-ind-detail">{need ? '확인 필요' : st[i.key].detail === '확인 필요' ? '기록 없음' : st[i.key].detail}{note ? ` · ${note}` : ''}</span>
            </>;
            return teacher
              ? <Link key={i.key} href={`/students/graduation?student=${s.id}&check=${i.key}`} className={`rec-ind teach g-${st[i.key].status}${need ? ' need' : ''}`} title={`${i.target[t]} · 졸업 요건 현황에서 고칩니다`}>{body}</Link>
              : <div key={i.key} className={`rec-ind g-${st[i.key].status}`} title={`${i.target[t]} · ${i.source}`}>{body}</div>;
          })}
        </div>

        <RecSection title="독서" sub={`${n}권${target != null ? ` / ${target}권` : ' (기준 미정)'}`} label="독서록" open={adding === 'r'} onOpen={() => setAdding('r')}
          add={<AddRow key={`r-${s.id}`} studentId={s.id} kinds={['독서록']} titleHolder="책 제목" onClose={() => setAdding(null)} extra={<button className="linklike small" onClick={() => setWriting('new')}>웹에서 독서록 쓰기</button>} />}>
          <RecList items={reads} onOpen={x => setWriting(x)} />
          {n > reads.length && <p className="rec-note">학생 기록(생활)의 독서 {n - reads.length}건도 함께 셉니다.</p>}
        </RecSection>

        <RecSection title="발표" sub={`${talks.length}회`} label="발표" open={adding === 'p'} onOpen={() => setAdding('p')} add={<AddRow key={`p-${s.id}`} studentId={s.id} kinds={['발표']} present titleHolder="발표 제목" onClose={() => setAdding(null)} />}>
          <RecList items={talks} />
        </RecSection>

        <RecSection title="과제 · 보고서" sub={`${tasks.length}건`} label="과제 · 보고서" open={adding === 't'} onOpen={() => setAdding('t')} add={<AddRow key={`t-${s.id}`} studentId={s.id} kinds={TASK_KINDS} titleHolder="제목" onClose={() => setAdding(null)} />}>
          <RecList items={tasks} />
        </RecSection>

        {/* 읽기 전용은 접어 둔다 (check B-2 ④) */}
        <details className="rec-sec rec-fold">
          <summary>다른 기록에서 가져옴 <span className="rec-sec-sub">영어 · 수학 레벨{t !== '초등' ? ' · 봉사' : ''} · 검정고시</span></summary>
          <dl className="rec-auto">
            <div><dt>영어 레벨</dt><dd>{s.enLevel || '-'}</dd></div>
            <div><dt>수학 레벨</dt><dd>{s.mathLevel || '-'}</dd></div>
            {t !== '초등' && <div><dt>봉사</dt><dd>{volunteerHours(hub, s.id)}시간 <Link className="small" href="/records/schoolrecord">학교생활기록부</Link></dd></div>}
            <div><dt>검정고시</dt><dd>{st.ged.detail} <Link className="small" href={`/students/${s.id}`}>학생 상세</Link></dd></div>
          </dl>
        </details>
      </section>
    </div>
  );
}

/** 구역: 목록 맨 위 줄이 늘 "+ 독서록 추가" 꼴, 누르면 그 자리가 입력 줄 (생활 기록 "+ 상점 · 벌점"과 같은 방식, check 학적 권장).
 *  닫으면 그 줄로 포커스. 열린 입력은 화면 전체에서 하나 (open은 GradRecords가 쥔다) */
function RecSection({ title, sub, add, label, open, onOpen, children }: { title: string; sub?: string; add?: ReactNode; label?: string; open?: boolean; onOpen?: () => void; children: ReactNode }) {
  const addRef = useRef<HTMLButtonElement>(null);
  const was = useRef(false);
  useLayoutEffect(() => { if (was.current && !open) addRef.current?.focus(); was.current = !!open; }, [open]);
  return (
    <div className="rec-sec">
      <div className="rec-sec-head"><h3>{title}{sub && <span className="rec-sec-sub">{sub}</span>}</h3></div>
      {add && (open ? add : <button ref={addRef} type="button" className="row-add rec-row-add" onClick={onOpen}>+ {label || title} 추가</button>)}
      {children}
    </div>
  );
}

/** 자료 목록: 날짜 · (종류) 제목 · 파일/링크 · 삭제 */
function RecList({ items, onOpen }: { items: Submission[]; onOpen?: (x: Submission) => void }) {
  const hub = useHub();
  // 파일도 지워져 되돌릴 수 없다 → 화면 안 확인 창 (오더 U 패턴 5, 브라우저 confirm 대신)
  const [ask, setAsk] = useState<Submission | null>(null);
  // 독서록 줄 펼침 (B-61): 제목을 누르면 그 줄 바로 아래에 읽기 모양 + 교사 피드백 (공통 useExpand, 하나만 열림)
  const { open, toggle } = useExpand();
  const remove = async (x: Submission) => {
    if (x.fileId) await deleteFile(x.fileId);
    hub.removeSubmission(x.id);
  };
  if (!items.length) return null; // 훅을 모두 부른 뒤에 (줄이 0 ↔ 1개로 바뀌어도 훅 순서가 같게)
  return (
    <ul className="gr-list">
      {items.map(x => (
        <li key={x.id}>
          <span className="rec-date">{x.date}</span>
          <span className="rec-title">
            {x.kind === '발표' ? <Badge tone={x.presentType === '포트폴리오 발표' ? 'deep' : 'line'}>{x.presentType || '발표'}</Badge>
              : x.kind !== '독서록' ? <Badge tone="line">{x.kind}</Badge> : null}
            {x.kind === '독서록'
              ? <button type="button" className="linklike rec-open" data-expand={x.id} aria-expanded={open === x.id} onClick={e => toggle(x.id, e.currentTarget)}>「{x.title}」{x.chapters?.length ? ` · ${chapterCount(x.chapters.length, x.totalChapters)}` : ''}{x.doneAt ? ' · 완료' : ''}{x.feedback ? ' · 피드백 있음' : ''}</button>
              : x.title}
          </span>
          <span className="rec-files">
            {x.fileId && <button className="linklike small" onClick={() => openFile(x.fileId!, x.fileName || x.title)}>{x.fileName || '파일'}</button>}
            {x.url && <a className="small" href={x.url} target="_blank" rel="noreferrer">링크</a>}
          </span>
          <button className="rec-del" onClick={() => setAsk(x)} aria-label={`${x.title} 삭제`} title="삭제">×</button>
          {open === x.id && <div className="gr-open">
            {/* 언어 (B-63 공통 목표 국문 · 영문): 기본은 제목으로 판정한 값, 고르면 저장 */}
            <label className="small">언어 <select className="input compact" value={bookLang(x)} onChange={e => hub.saveSubmission({ ...x, lang: e.target.value as BookLang })} aria-label="독서록 언어">{BOOK_LANGS.map(v => <option key={v}>{v}</option>)}</select></label>
            <ReadingLogBook x={{ ...x, feedbackName: x.feedbackBy ? hub.teachers.find(t => t.id === x.feedbackBy)?.name || x.feedbackBy : undefined }} file={<button type="button" className="linklike" onClick={() => openFile(x.fileId!, x.fileName || x.title)}>{x.fileName || '파일'}</button>} />
            <ReadingFeedback key={`${x.id}-${x.feedbackAt || ''}`} x={x} />
            {x.content && onOpen && <button className="linklike small" onClick={() => onOpen(x)}>A4 수정</button>}
          </div>}
        </li>
      ))}
      {ask && (() => { const A = askRemove(`'${ask.title}'`, { extra: ask.fileId ? '올린 파일도 함께 삭제됩니다.' : undefined }); return (
        <ConfirmDialog title={A.title} ok={A.ok} cancel={A.cancel} danger onClose={() => setAsk(null)} onOk={() => { const x = ask; setAsk(null); void remove(x); }}><p>{A.body}</p></ConfirmDialog>); })()}
    </ul>
  );
}

/** 한 줄로 남기기: (종류) 제목 · 날짜 · 파일 또는 링크 → 추가. 포트폴리오는 PDF만 */
function AddRow({ studentId, kinds, present, titleHolder, extra, onClose }: { studentId: string; kinds: SubmissionKind[]; present?: boolean; titleHolder: string; extra?: ReactNode; onClose: () => void }) {
  const hub = useHub();
  const [kind, setKind] = useState<SubmissionKind>(kinds[0]);
  const [ptype, setPtype] = useState<PresentType>('포트폴리오 발표');
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(today());
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [fileKey, setFileKey] = useState(0);
  const bad = !!file && kind === '포트폴리오' && !isPdf(file);
  const name = title.trim() || file?.name.replace(/\.[^.]+$/, '') || '';
  const [err, setErr] = useState('');
  const titleRef = useRef<HTMLInputElement>(null);
  useEffect(() => { titleRef.current?.focus(); }, []);
  const add = async () => {
    // 빠진 칸 = "추가"는 늘 눌리고 칸 아래 한 줄 + 포커스 (패턴 4-1, check 학적 권장)
    if (!name) { setErr(`${titleHolder}을 적거나 파일을 골라 주세요.`); titleRef.current?.focus(); return; }
    if (bad) { setErr('포트폴리오는 PDF만 올립니다'); return; }
    setErr('');
    setBusy(true);
    const fileId = file ? await putFile(file) : undefined;
    hub.saveSubmission({ id: hub.newId('sub'), studentId, kind, title: name, date, fileId, fileName: file?.name, url: url.trim() || undefined, by: 'teacher', ...(present ? { presentType: ptype } : {}) });
    setTitle(''); setFile(null); setUrl(''); setFileKey(k => k + 1); setBusy(false);
    toast(`${eul(name)} 저장했습니다`.replace('을(를)', /[가-힣]$/.test(name) && (name.charCodeAt(name.length - 1) - 0xac00) % 28 ? '을' : '를'), 'ok');
    titleRef.current?.focus();
  };
  return (
    <div className="rec-add" onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); onClose(); } }}>
      {present && <select className="input compact" value={ptype} onChange={e => setPtype(e.target.value as PresentType)} aria-label="발표 종류">{PRESENT_TYPES.map(p => <option key={p}>{p}</option>)}</select>}
      {kinds.length > 1 && <select className="input compact" value={kind} onChange={e => setKind(e.target.value as SubmissionKind)} aria-label="종류">{kinds.map(k => <option key={k}>{k}</option>)}</select>}
      <input ref={titleRef} className="input compact rec-add-title" value={title} onChange={e => { setTitle(e.target.value); setErr(''); }} placeholder={`${titleHolder} (비우면 파일 이름)`} aria-label={titleHolder} aria-invalid={!!err} onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) add(); }} />
      <input className="input compact" type="date" value={date} onChange={e => setDate(e.target.value)} aria-label="날짜" />
      <label className={`btn sm${file ? ' has-file' : ''}`} title={kind === '포트폴리오' ? 'PDF만' : 'PDF·사진·PPT·문서'}>
        {file ? file.name : '파일'}
        <input key={fileKey} type="file" hidden accept={kind === '포트폴리오' ? 'application/pdf,.pdf' : undefined} onChange={e => setFile(e.target.files?.[0] || null)} />
      </label>
      <input className="input compact rec-add-url" value={url} onChange={e => setUrl(e.target.value)} placeholder="또는 링크" aria-label="링크" />
      <button className="btn sm" onClick={onClose}>닫기</button>
      <button className="btn sm primary" onClick={add} disabled={busy}>{busy ? '저장 중' : '추가'}</button>
      {extra}
      {(err || bad) && <p className="field-err rec-add-err" role="alert">{err || '포트폴리오는 PDF만 올립니다'}</p>}
    </div>
  );
}

/** 교사 기입 지표: 성경 읽기·암송·말씀 적용·공동체 역할·(초·중) 수료 확인. 자료를 올리지 않고 교사가 확인과 짧은 메모만 남긴다.
 *  고등 졸업 확인은 졸업 심사(별지 5)라 여기서 다루지 않는다. 졸업 요건 현황 표의 같은 칸과 같은 값이다 (hub.gradChecks) */
export const TEACHER_KEYS = ['bible', 'memorize', 'word', 'community', 'final'];
/** 교사 기입 지표인가: 고등 졸업 확인은 졸업 심사(별지 5)라 아니다 */
export const isTeacherKey = (key: string, t: GradTrack) => TEACHER_KEYS.includes(key) && !(key === 'final' && t === '고등');

/** 교사 기입 지표 하나: 졸업 요건 현황 표의 칸을 누르면 그 학생 줄 아래 한 줄로 확인 · 메모(선택) (hub.gradChecks, 오더 AB 안 A) */
export function TeacherCheck({ student, k, onClose }: { student: Student; k: string; onClose: () => void }) {
  const hub = useHub();
  const t: GradTrack = trackOf(student);
  const i = itemsOf(t).find(x => x.key === k);
  const c = hub.gradChecks[student.id]?.[k];
  const st = gradStatus(hub, student)[k];
  const noteRef = useRef<HTMLInputElement>(null);
  useEffect(() => { const h = requestAnimationFrame(() => noteRef.current?.focus()); return () => cancelAnimationFrame(h); }, []); // 열면 메모 칸 (check 학적 권장)
  if (!i) return null;
  const saveNote = (v: string) => { const note = v.trim(); if (note !== (c?.note || '')) hub.setGradCheck(student.id, k, { done: !!c?.done, date: c?.date, note: note || undefined }); };
  // 확인 풀기: 바로 풀고 토스트로 되돌리기 (지우기 규칙, check AB 권장 2)
  const uncheck = () => {
    if (!c) return;
    const prev = { ...c };
    hub.setGradCheck(student.id, k, c.note ? { done: false, note: c.note } : null);
    undoToast(`${student.name} · ${i.label} 확인을 해제했습니다`, () => hub.setGradCheck(student.id, k, prev));
  };
  return (
    <div className="rec-check-pop">
      <span className="rec-check-label">{i.label}</span>
      <span className="rec-check-target">{i.target[t]}{!c?.done && st.status === '진행' && <span className="rec-check-hint"> · {st.detail}</span>}</span>
      <input ref={noteRef} className="input compact rec-check-note" defaultValue={c?.note || ''} placeholder="메모 (선택)" aria-label={`${i.label} 메모`}
        onBlur={e => saveNote(e.target.value)}
        onKeyDown={e => {
          // Enter = 확인(이미 확인된 칸이면 메모만 저장하고 닫기), Esc = 닫기 (check AB 권장 1)
          if (e.nativeEvent.isComposing) return;
          if (e.key === 'Enter') { e.preventDefault(); const note = e.currentTarget.value.trim() || undefined; hub.setGradCheck(student.id, k, c?.done ? { ...c, note } : { done: true, date: today(), note }); onClose(); }
          if (e.key === 'Escape') { e.preventDefault(); saveNote(e.currentTarget.value); onClose(); }
        }} />
      {c?.done
        ? <button className="btn sm rec-check-on" onClick={uncheck} title="눌러서 확인 해제 (실행 취소 가능)">✓ 확인 {c.date?.slice(5).replace('-', '/')}</button>
        : <button className="btn sm primary" onClick={() => { hub.setGradCheck(student.id, k, { done: true, date: today(), note: noteRef.current?.value.trim() || c?.note }); onClose(); }}>확인</button>}
      <button className="btn sm" onClick={onClose}>닫기</button>
    </div>
  );
}
