'use client';
// 졸업 요건 > 학생 기록: 학생 한 명의 자료(독서록, 발표, 과제·보고서)를 한곳에 모아 보관한다.
// 기록은 간결하게: 제목 · 날짜 · 파일 또는 링크 한 줄. 여기 쌓인 자료가 졸업 요건 현황(지표)에 자동 반영된다 (lib/graduation.ts).
// 봉사·영어·수학·검정고시는 다른 화면의 기록을 읽기만 한다.
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { useHub } from '@/lib/store';
import { today, gradeLabel } from '@/lib/rules';
import { TRACK_LABEL, gradStatus, gradSummary, itemsOf, readingCount, trackOf, volunteerHours, type GradStatus } from '@/lib/graduation';
import { deleteFile, openFile, putFile } from '@/lib/fileStore';
import type { GradTrack, PresentType, Student, Submission, SubmissionKind } from '@/lib/types';
import { Badge } from './ui';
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
  const s = students.find(x => x.id === sid) || students[0];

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
              <span className="rec-meta">{gradeLabel(x.birthYear)} · 독서 {readingCount(hub, x.id)} · 충족 {m.met}/{m.total}</span>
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

        {/* 지표 반영: 아래 자료에서 자동으로 계산한 결과 */}
        <div className="rec-indicators" aria-label="졸업 지표">
          {itemsOf(t).map(i => (
            <div key={i.key} className={`rec-ind g-${st[i.key].status}`} title={`${i.target[t]} · ${i.source}`}>
              <span className="rec-ind-mark">{MARK[st[i.key].status]}</span>
              <span className="rec-ind-label">{i.label}</span>
              <span className="rec-ind-detail">{st[i.key].detail}</span>
            </div>
          ))}
        </div>

        <RecSection title="교사 기입" sub="자료 없이 담임이 확인하는 지표">
          <TeacherChecks key={`c-${s.id}`} student={s} />
        </RecSection>

        <RecSection title="독서" sub={`${n}권${target != null ? ` / ${target}권` : ' (기준 미정)'}`}
          actions={<button className="btn sm" onClick={() => setWriting('new')}>웹에서 독서록 쓰기</button>}>
          <AddRow key={`r-${s.id}`} studentId={s.id} kinds={['독서록']} titleHolder="책 제목" />
          <RecList items={reads} onOpen={x => setWriting(x)} />
          {n > reads.length && <p className="rec-note">학생 기록(생활)의 독서 {n - reads.length}건도 함께 셉니다.</p>}
        </RecSection>

        <RecSection title="발표" sub={`${talks.length}회`}>
          <AddRow key={`p-${s.id}`} studentId={s.id} kinds={['발표']} present titleHolder="발표 제목" />
          <RecList items={talks} />
        </RecSection>

        <RecSection title="과제 · 보고서" sub={`${tasks.length}건`}>
          <AddRow key={`t-${s.id}`} studentId={s.id} kinds={TASK_KINDS} titleHolder="제목" />
          <RecList items={tasks} />
        </RecSection>

        <RecSection title="다른 기록에서 가져옴" sub="읽기 전용">
          <dl className="rec-auto">
            <div><dt>영어 레벨</dt><dd>{s.enLevel || '-'}</dd></div>
            <div><dt>수학 레벨</dt><dd>{s.mathLevel || '-'}</dd></div>
            {t !== '초등' && <div><dt>봉사</dt><dd>{volunteerHours(hub, s.id)}시간 <Link className="small" href="/records/schoolrecord">학교생활기록부</Link></dd></div>}
            <div><dt>검정고시</dt><dd>{st.ged.detail} <Link className="small" href={`/students/${s.id}`}>학생 상세</Link></dd></div>
          </dl>
        </RecSection>
      </section>
    </div>
  );
}

function RecSection({ title, sub, actions, children }: { title: string; sub?: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <div className="rec-sec">
      <div className="rec-sec-head"><h3>{title}{sub && <span className="rec-sec-sub">{sub}</span>}</h3>{actions && <div className="row">{actions}</div>}</div>
      {children}
    </div>
  );
}

/** 자료 목록: 날짜 · (종류) 제목 · 파일/링크 · 삭제 */
function RecList({ items, onOpen }: { items: Submission[]; onOpen?: (x: Submission) => void }) {
  const hub = useHub();
  if (!items.length) return null;
  const remove = async (x: Submission) => {
    if (!confirm(`'${x.title}'을(를) 지울까요?`)) return;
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
          <button className="rec-del" onClick={() => remove(x)} aria-label={`${x.title} 삭제`} title="삭제">×</button>
        </li>
      ))}
    </ul>
  );
}

/** 한 줄로 남기기: (종류) 제목 · 날짜 · 파일 또는 링크 → 추가. 포트폴리오는 PDF만 */
function AddRow({ studentId, kinds, present, titleHolder }: { studentId: string; kinds: SubmissionKind[]; present?: boolean; titleHolder: string }) {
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
    </div>
  );
}

/** 교사 기입 지표: 성경 읽기·암송·말씀 적용·공동체 역할·(초·중) 수료 확인. 자료를 올리지 않고 담임이 확인과 짧은 메모만 남긴다.
 *  고등 졸업 확인은 졸업 심사(별지 5)라 여기서 다루지 않는다. 졸업 요건 현황 표의 같은 칸과 같은 값이다 (hub.gradChecks) */
export const TEACHER_KEYS = ['bible', 'memorize', 'word', 'community', 'final'];
function TeacherChecks({ student }: { student: Student }) {
  const hub = useHub();
  const t: GradTrack = trackOf(student);
  const items = itemsOf(t).filter(i => TEACHER_KEYS.includes(i.key) && !(i.key === 'final' && t === '고등'));
  const checks = hub.gradChecks[student.id] || {};
  const st = gradStatus(hub, student);
  return (
    <ul className="gr-list rec-checks">
      {items.map(i => {
        const c = checks[i.key];
        return (
          <li key={i.key}>
            <span className="rec-check-label">{i.label}</span>
            <span className="rec-check-target">{i.target[t]}{!c?.done && st[i.key].status === '진행' && <span className="rec-check-hint"> · {st[i.key].detail}</span>}</span>
            <input className="input compact rec-check-note" defaultValue={c?.note || ''} placeholder="메모 (선택)" aria-label={`${i.label} 메모`}
              onBlur={e => { const note = e.target.value.trim(); if (note !== (c?.note || '')) hub.setGradCheck(student.id, i.key, { done: !!c?.done, date: c?.date, note: note || undefined }); }} />
            {c?.done
              ? <button className="btn sm rec-check-on" onClick={() => hub.setGradCheck(student.id, i.key, c.note ? { done: false, note: c.note } : null)} title="눌러서 취소">✓ 확인 {c.date?.slice(5).replace('-', '/')}</button>
              : <button className="btn sm" onClick={() => hub.setGradCheck(student.id, i.key, { done: true, date: today(), note: c?.note })}>확인</button>}
          </li>
        );
      })}
    </ul>
  );
}
