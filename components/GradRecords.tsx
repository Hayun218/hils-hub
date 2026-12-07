'use client';
// 졸업 요건 > 학생 기록: 학생 한 명의 자료(독서록, 발표, 과제·보고서)를 한곳에 모아 보관한다.
// 기록은 간결하게: 제목 · 날짜 · 파일 또는 링크 한 줄. 여기 쌓인 자료가 졸업 요건 현황(지표)에 자동 반영된다 (lib/graduation.ts).
// 봉사·영어·수학·검정고시는 다른 화면의 기록을 읽기만 한다.
import Link from 'next/link';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useHub } from '@/lib/store';
import { today, gradeLabel } from '@/lib/rules';
import { TRACK_LABEL, gradStatus, gradSummary, itemsOf, readingCount, trackOf, volunteerHours, type GradStatus } from '@/lib/graduation';
import { deleteFile, openFile, putFile } from '@/lib/fileStore';
import type { GradTrack, PresentType, Student, Submission, SubmissionKind } from '@/lib/types';
import { Badge, ConfirmDialog } from './ui';
import ReadingLogPaper from './ReadingLogPaper';
import { quarterRate } from '@/lib/quarterKpi';
import type { QuarterKpi } from '@/lib/types';
import { schoolYear } from '@/lib/rules';

export const PRESENT_TYPES: PresentType[] = ['포트폴리오 발표', '3분 발표', '영어 발표', '프로젝트 발표', '진로 발표', '기타 발표'];
const TASK_KINDS: SubmissionKind[] = ['포트폴리오', '독서 보고서', '진로 탐색 보고서', '진로 계획서', '말씀·기도 노트', '프로젝트 결과물', '실적', '기타'];
const MARK: Record<GradStatus, string> = { 충족: '●', 진행: '◐', 미충족: '○', '해당 없음': '–' };
const isPdf = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);

/** 확정된 쿼터 KPI 장을 한 줄로 (올해 것, 쿼터 순). 없으면 — */
function kpiLine(list: QuarterKpi[], sid: string) {
  const year = String(schoolYear());
  const done = list.filter(x => x.studentId === sid && x.status === '확정' && x.period.startsWith(year)).sort((a, b) => a.period.localeCompare(b.period));
  if (!done.length) return '—';
  return done.map(x => { const r = quarterRate(x); return `${Number(x.period.slice(-1))}쿼터 달성 ${r === null ? '–' : `${Math.round(r * 100)}%`}${x.presentation ? ` · 발표 ${x.presentation.grade}` : ''}`; }).join(' / ');
}

export default function GradRecords({ students }: { students: Student[] }) {
  const hub = useHub();
  const [sid, setSid] = useState('');
  const [writing, setWriting] = useState<Submission | 'new' | null>(null);
  const [check, setCheck] = useState<string | null>(null); // 지표 칸에서 연 교사 기입 지표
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
      <nav className="rec-nav" aria-label="학생">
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
            {/* 쿼터 KPI (묶음 K5): 확정된 장만, 쿼터마다 "1쿼터 달성 78% · 발표 충족". 없으면 — */}
            <p className="rec-kpi">쿼터 KPI · {kpiLine(hub.quarterKpis || [], s.id)}</p>
          </div>
        </header>

        {/* 지표: 아래 자료에서 자동. 교사 기입 지표(성경 · 암송 · 말씀 적용 · 공동체 · 수료)는 칸을 누르면 확인 · 메모 (check B-2 ②) */}
        <div className="rec-indicators" aria-label="졸업 지표">
          {itemsOf(t).map(i => {
            const teacher = isTeacherKey(i.key, t);
            const need = teacher && !hub.gradChecks[s.id]?.[i.key]?.done;
            const body = <>
              <span className="rec-ind-mark">{MARK[st[i.key].status]}</span>
              <span className="rec-ind-label">{i.label}</span>
              {/* 누르는 칸(교사 기입)만 "확인 필요", 자동 칸은 기록이 없으면 "기록 없음" (manager 권장: 같은 말이 두 색으로) */}
              <span className="rec-ind-detail">{need ? '확인 필요' : st[i.key].detail === '확인 필요' ? '기록 없음' : st[i.key].detail}</span>
            </>;
            return teacher
              ? <button key={i.key} type="button" className={`rec-ind teach g-${st[i.key].status}${need ? ' need' : ''}${check === i.key ? ' on' : ''}`} aria-expanded={check === i.key} title={`${i.target[t]} · 눌러서 확인`} onClick={() => setCheck(check === i.key ? null : i.key)}>{body}</button>
              : <div key={i.key} className={`rec-ind g-${st[i.key].status}`} title={`${i.target[t]} · ${i.source}`}>{body}</div>;
          })}
        </div>
        {check && <TeacherCheck key={`${s.id}-${check}`} student={s} k={check} onClose={() => setCheck(null)} />}

        <RecSection title="독서" sub={`${n}권${target != null ? ` / ${target}권` : ' (기준 미정)'}`}
          add={<AddRow key={`r-${s.id}`} studentId={s.id} kinds={['독서록']} titleHolder="책 제목" extra={<button className="linklike small" onClick={() => setWriting('new')}>웹에서 독서록 쓰기</button>} />}>
          <RecList items={reads} onOpen={x => setWriting(x)} />
          {n > reads.length && <p className="rec-note">학생 기록(생활)의 독서 {n - reads.length}건도 함께 셉니다.</p>}
        </RecSection>

        <RecSection title="발표" sub={`${talks.length}회`} add={<AddRow key={`p-${s.id}`} studentId={s.id} kinds={['발표']} present titleHolder="발표 제목" />}>
          <RecList items={talks} />
        </RecSection>

        <RecSection title="과제 · 보고서" sub={`${tasks.length}건`} add={<AddRow key={`t-${s.id}`} studentId={s.id} kinds={TASK_KINDS} titleHolder="제목" />}>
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

/** 구역: 제목 줄 오른쪽 "+ 추가"를 누를 때만 넣는 줄이 열린다 (평소에는 목록만, check B-2 ①) */
function RecSection({ title, sub, add, children }: { title: string; sub?: string; add?: ReactNode; children: ReactNode }) {
  const [adding, setAdding] = useState(false);
  return (
    <div className="rec-sec">
      <div className="rec-sec-head"><h3>{title}{sub && <span className="rec-sec-sub">{sub}</span>}</h3>{add && <button className="btn sm" aria-expanded={adding} onClick={() => setAdding(!adding)}>{adding ? '닫기' : '+ 추가'}</button>}</div>
      {adding && add}
      {children}
    </div>
  );
}

/** 자료 목록: 날짜 · (종류) 제목 · 파일/링크 · 삭제 */
function RecList({ items, onOpen }: { items: Submission[]; onOpen?: (x: Submission) => void }) {
  const hub = useHub();
  if (!items.length) return null;
  // 파일도 지워져 되돌릴 수 없다 → 화면 안 확인 창 (오더 U 패턴 5, 브라우저 confirm 대신)
  const [ask, setAsk] = useState<Submission | null>(null);
  const remove = async (x: Submission) => {
    if (x.fileId) await deleteFile(x.fileId);
    hub.removeSubmission(x.id);
  };
  return (
    <ul className="gr-list">
      {items.map(x => (
        <li key={x.id}>
          <span className="rec-date">{x.date}</span>
          <span className="rec-title">
            {x.kind === '발표' ? <Badge tone={x.presentType === '포트폴리오 발표' ? 'deep' : 'line'}>{x.presentType || '발표'}</Badge>
              : x.kind !== '독서록' ? <Badge tone="line">{x.kind}</Badge> : null}
            {x.kind === '독서록' ? `「${x.title}」` : x.title}
          </span>
          <span className="rec-files">
            {x.content && onOpen && <button className="linklike small" onClick={() => onOpen(x)}>독서록 열기</button>}
            {x.fileId && <button className="linklike small" onClick={() => openFile(x.fileId!, x.fileName || x.title)}>{x.fileName || '파일'}</button>}
            {x.url && <a className="small" href={x.url} target="_blank" rel="noreferrer">링크</a>}
          </span>
          <button className="rec-del" onClick={() => setAsk(x)} aria-label={`${x.title} 삭제`} title="삭제">×</button>
        </li>
      ))}
      {ask && <ConfirmDialog title={`'${ask.title}' 삭제`} ok="삭제" cancel="닫기" danger onClose={() => setAsk(null)} onOk={() => { const x = ask; setAsk(null); void remove(x); }}>
        <p>{ask.fileId ? '올린 파일도 함께 지워져 되돌릴 수 없습니다.' : '되돌릴 수 없습니다.'}</p>
      </ConfirmDialog>}
    </ul>
  );
}

/** 한 줄로 남기기: (종류) 제목 · 날짜 · 파일 또는 링크 → 추가. 포트폴리오는 PDF만 */
function AddRow({ studentId, kinds, present, titleHolder, extra }: { studentId: string; kinds: SubmissionKind[]; present?: boolean; titleHolder: string; extra?: ReactNode }) {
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
  const add = async () => {
    if (!name || bad) return;
    setBusy(true);
    const fileId = file ? await putFile(file) : undefined;
    hub.saveSubmission({ id: hub.newId('sub'), studentId, kind, title: name, date, fileId, fileName: file?.name, url: url.trim() || undefined, ...(present ? { presentType: ptype } : {}) });
    setTitle(''); setFile(null); setUrl(''); setFileKey(k => k + 1); setBusy(false);
  };
  return (
    <div className="rec-add">
      {present && <select className="input compact" value={ptype} onChange={e => setPtype(e.target.value as PresentType)} aria-label="발표 종류">{PRESENT_TYPES.map(p => <option key={p}>{p}</option>)}</select>}
      {kinds.length > 1 && <select className="input compact" value={kind} onChange={e => setKind(e.target.value as SubmissionKind)} aria-label="종류">{kinds.map(k => <option key={k}>{k}</option>)}</select>}
      <input className="input compact rec-add-title" value={title} onChange={e => setTitle(e.target.value)} placeholder={`${titleHolder} (비우면 파일 이름)`} aria-label={titleHolder} onKeyDown={e => { if (e.key === 'Enter') add(); }} />
      <input className="input compact" type="date" value={date} onChange={e => setDate(e.target.value)} aria-label="날짜" />
      <label className={`btn sm${file ? ' has-file' : ''}`} title={kind === '포트폴리오' ? 'PDF만' : 'PDF·사진·PPT·문서'}>
        {file ? file.name : '파일'}
        <input key={fileKey} type="file" hidden accept={kind === '포트폴리오' ? 'application/pdf,.pdf' : undefined} onChange={e => setFile(e.target.files?.[0] || null)} />
      </label>
      <input className="input compact rec-add-url" value={url} onChange={e => setUrl(e.target.value)} placeholder="또는 링크" aria-label="링크" />
      <button className="btn sm" onClick={add} disabled={busy || !name || bad}>{busy ? '저장 중' : '추가'}</button>
      {bad && <span className="tiny" style={{ color: 'var(--danger)' }}>포트폴리오는 PDF만</span>}
      {extra}
    </div>
  );
}

/** 교사 기입 지표: 성경 읽기·암송·말씀 적용·공동체 역할·(초·중) 수료 확인. 자료를 올리지 않고 담임이 확인과 짧은 메모만 남긴다.
 *  고등 졸업 확인은 졸업 심사(별지 5)라 여기서 다루지 않는다. 졸업 요건 현황 표의 같은 칸과 같은 값이다 (hub.gradChecks) */
export const TEACHER_KEYS = ['bible', 'memorize', 'word', 'community', 'final'];
/** 교사 기입 지표인가: 고등 졸업 확인은 졸업 심사(별지 5)라 아니다 */
const isTeacherKey = (key: string, t: GradTrack) => TEACHER_KEYS.includes(key) && !(key === 'final' && t === '고등');

/** 교사 기입 지표 하나: 지표 칸을 누르면 그 아래 한 줄로 확인 · 메모(선택). 졸업 요건 현황 표의 같은 칸과 같은 값 (hub.gradChecks) */
function TeacherCheck({ student, k, onClose }: { student: Student; k: string; onClose: () => void }) {
  const hub = useHub();
  const t: GradTrack = trackOf(student);
  const i = itemsOf(t).find(x => x.key === k);
  if (!i) return null;
  const c = hub.gradChecks[student.id]?.[k];
  const st = gradStatus(hub, student)[k];
  return (
    <div className="rec-check-pop">
      <span className="rec-check-label">{i.label}</span>
      <span className="rec-check-target">{i.target[t]}{!c?.done && st.status === '진행' && <span className="rec-check-hint"> · {st.detail}</span>}</span>
      <input className="input compact rec-check-note" defaultValue={c?.note || ''} placeholder="메모 (선택)" aria-label={`${i.label} 메모`}
        onBlur={e => { const note = e.target.value.trim(); if (note !== (c?.note || '')) hub.setGradCheck(student.id, k, { done: !!c?.done, date: c?.date, note: note || undefined }); }} />
      {c?.done
        ? <button className="btn sm rec-check-on" onClick={() => hub.setGradCheck(student.id, k, c.note ? { done: false, note: c.note } : null)} title="눌러서 취소">✓ 확인 {c.date?.slice(5).replace('-', '/')}</button>
        : <button className="btn sm primary" onClick={() => { hub.setGradCheck(student.id, k, { done: true, date: today(), note: c?.note }); onClose(); }}>확인</button>}
      <button className="btn sm" onClick={onClose}>닫기</button>
    </div>
  );
}
