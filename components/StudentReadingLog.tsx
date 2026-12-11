'use client';
// 학생 학습 기록 > 독서록 (B-61, B-62 독서록 서식 당김). 서식은 lib/readingLog.ts 한 벌(머리 · 챕터별 기록 · 마무리 · 완료)을 교직원 A4 · Word와 같이 쓴다.
// 목록(공통 표, 줄에 단추 없음) → 줄을 누르면 상세(주소 ?log=<id>, 「← 독서록」): 읽기 모양 + 머리 오른쪽 「수정 · 삭제」(본인이 쓴 것만, 교사가 올린 것은 「교사 등록」),
// 맨 아래 「교사 피드백」. 챕터는 덩어리(위 줄 챕터 · 읽은 날 + 아래 기록 한 칸, 통으로).
// 수정은 같은 자리 상자 없는 입력 + 자동 임시 저장(글을 멈추고 3초 · 칸을 벗어날 때, 완료 표시는 건드리지 않음) + 브라우저 임시 보관(서버에 못 닿은 때).
// 자동 저장과 부딪히므로 독서록 편집은 「취소」 없이 「완료」(편집 닫기)만 둔다. 책을 다 읽으면 「읽기 완료」(챕터 하나 이상 · 챕터마다 150자, 서버도 같은 completionProblem).
// 책 제목 없이 쓴 글이 있으면 서버에 저장할 수 없어 떠나지 않고 제목 칸으로 돌려보낸다(readingLeave). 새 독서록 보관본은 「new」 키 → 다음 「새 독서록」에서 복구.
// 저장은 lib/studentWrite.ts(action readingLog)만 거친다. 보조 길: 「양식 다운로드」(Word) · 「파일 업로드」(사진 · PDF).
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type React from 'react';
import { today } from '@/lib/rules';
import type { ReadingChapter, Submission } from '@/lib/types';
import {
  CHAPTER_FIELDS, CLOSE_FIELDS, HEAD_FIELDS, READING_FIELDS, READING_MIN_CHARS, blankChapter, chapterCount, chapterText, countChars, draftKey,
  NEED_TITLE, NEW_DRAFT, chapterHint, completionProblem, draftPrefix, offerLocalDraft, readingLogDocx, sameDraft, untitledWithText, type LocalDraft, type ReadingDraft,
} from '@/lib/readingLog';
import { downloadBlob } from '@/lib/formDocx';
import { studentAskRemove } from '@/lib/messages';
import { Badge, Card, ConfirmDialog, rowLink } from './ui';
import ReadingLogBook from './ReadingLogBook';
import { BOOK_LANGS, bookLang, type BookLang } from '@/lib/commonGoal';

export type MeSubmission = Omit<Submission, 'feedbackBy'> & { hasContent: boolean; feedbackName?: string };
type TeacherRead = { id: string; date: string; title: string };
export type SaveLog = (log: { id: string; content: Record<string, string>; chapters: ReadingChapter[]; totalChapters: number | null; done?: boolean; lang?: BookLang }, quiet?: boolean) => Promise<boolean>;

const rid = () => `ch${Math.random().toString(36).slice(2, 10)}`;
const newLogId = () => `sub${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const mdDate = (d?: string) => (d ? d.slice(5).replace('-', '/') : '–');
const AUTOSAVE_MS = 3000;
/** 상세 주소: ?log=<id>. 학생 화면 다른 탭으로 가면 StudentHome이 지운다 */
export const LOG_PARAM = 'log';
export const readParam = (k: string) => (typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get(k));
export const writeParam = (k: string, v: string | null) => {
  const u = new URL(window.location.href);
  if (v) u.searchParams.set(k, v); else u.searchParams.delete(k);
  window.history.replaceState(window.history.state, '', u.pathname + u.search + u.hash);
};
const readLocal = (key: string): LocalDraft | null => { try { const v = localStorage.getItem(key); return v ? (JSON.parse(v) as LocalDraft) : null; } catch { return null; } };
const writeLocal = (key: string, d: ReadingDraft) => { try { localStorage.setItem(key, JSON.stringify({ at: new Date().toISOString(), d })); } catch { /* 보관 못 해도 서버 저장은 그대로 */ } };
const dropLocal = (key: string) => { try { localStorage.removeItem(key); } catch { /* 없음 */ } };
/** 로그아웃 때 그 학생의 독서록 보관본을 모두 지운다 (공용 컴퓨터) */
export function clearReadingDrafts(sid?: string) {
  if (!sid) return;
  try { Object.keys(localStorage).filter(k => k.startsWith(draftPrefix(sid))).forEach(k => localStorage.removeItem(k)); } catch { /* 없음 */ }
}
/** 학생 화면의 나가는 길(탭 · 화면 안 탭 · 로그아웃)이 먼저 묻는다: false면 머문다 (책 제목 없이 쓴 글이 있을 때) */
export const readingLeave: { current: null | (() => boolean) } = { current: null };
/** 열린 독서록의 남은 글 저장 (로그아웃이 기다린다): 성공 또는 남은 글 없음 = true */
export const readingFlush: { current: null | (() => Promise<boolean>) } = { current: null };

const draftOf = (x?: MeSubmission): ReadingDraft => ({
  content: { ...(x?.content || {}) },
  chapters: x?.chapters?.length ? x.chapters.map(c => ({ id: c.id, name: c.name || '', date: c.date || '', text: chapterText(c) })) : [blankChapter(rid())],
  total: x?.totalChapters ? String(x.totalChapters) : '',
});

export default function StudentReadingLog({ studentId, studentName, list, teacherReads, save, remove, upload, open }: {
  studentId: string; studentName: string;
  list: MeSubmission[]; // 독서록만
  teacherReads: TeacherRead[]; // 교사가 적은 독서 기록 (지표 독서 수에 들어가서 목록에도 보인다)
  save: SaveLog;
  remove: (id: string) => Promise<boolean>;
  upload: (fd: FormData) => Promise<boolean>;
  open: (x: { fileId?: string; fileName?: string }) => void;
}) {
  const [sel, setSelRaw] = useState<string | null>(() => readParam(LOG_PARAM));
  const created = useRef(new Set<string>()); // 이 화면에서 새로 만든 독서록 id (첫 자동 저장 전에도 상세가 열려 있게)
  const setSel = (id: string | null) => { setSelRaw(id); writeParam(LOG_PARAM, id); window.scrollTo(0, 0); };
  const rows = [
    ...list.map(x => ({ id: x.id, title: x.title, author: x.author || x.content?.author || '', chapters: x.chapters?.length ? chapterCount(x.chapters.length, x.totalChapters) : x.totalChapters ? chapterCount(0, x.totalChapters) : '–', done: x.doneAt ? '완료' : x.by === 'student' && !x.fileId ? '읽는 중' : '–', fb: x.feedback ? '있음' : '–', who: x.by === 'student' ? '본인' : '교사', date: x.date })),
    ...teacherReads.map(r => ({ id: r.id, title: r.title, author: '', chapters: '–', done: '–', fb: '–', who: '교사', date: r.date })),
  ].sort((a, b) => b.date.localeCompare(a.date));

  if (sel) {
    const x = list.find(v => v.id === sel);
    const tr = teacherReads.find(v => v.id === sel);
    if (x || tr || created.current.has(sel)) {
      return <LogDetail key={sel} id={sel} studentId={studentId} x={x} teacherRead={tr} isNew={!x && !tr} back={() => setSel(null)} save={save}
        remove={async id => { const ok = await remove(id); if (ok) { dropLocal(draftKey(studentId, id)); setSel(null); } return ok; }} open={open} />;
    }
  }
  return <LogList rows={rows} studentName={studentName} pick={setSel} upload={upload} add={() => { const id = newLogId(); created.current.add(id); setSel(id); }} />;
}

function LogList({ rows, studentName, pick, add, upload }: {
  rows: { id: string; title: string; author: string; chapters: string; done: string; fb: string; who: string; date: string }[];
  studentName: string; pick: (id: string) => void; add: () => void; upload: (fd: FormData) => Promise<boolean>;
}) {
  const [up, setUp] = useState(false);
  const [t, setT] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [key, setKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const send = async () => {
    const fd = new FormData();
    fd.append('kind', '독서록'); fd.append('title', t); fd.append('url', ''); fd.append('date', today());
    if (file) fd.append('file', file);
    setBusy(true);
    if (await upload(fd)) { setT(''); setFile(null); setKey(k => k + 1); setUp(false); }
    setBusy(false);
  };
  return (
    <section className="stu-block">
      <div className="stu-row-head"><h2>읽은 책</h2><span className="row"><span className="stu-meta">{rows.length}권</span><button type="button" className="btn primary sm" onClick={add}>새 독서록</button></span></div>
      <p className="stu-sub rl-alt">
        <button type="button" className="linklike" onClick={async () => downloadBlob(await readingLogDocx({}, studentName), `독서록_양식_${studentName || '이름'}.docx`)}>양식 다운로드</button>
        <span aria-hidden> · </span>
        <button type="button" className="linklike" aria-expanded={up} onClick={() => setUp(o => !o)}>파일 업로드</button>
        <span> 손으로 쓴 독서록은 사진이나 PDF로 올려요.</span>
      </p>
      {up && <div className="rl-upload">
        <label className="stu-field"><span className="l">책 제목</span><input value={t} onChange={e => setT(e.target.value)} /></label>
        <label className={`stu-file${file ? ' has' : ''}`}>
          <span>{file ? file.name : '사진 · 파일 선택'}</span>
          <input key={key} type="file" hidden accept="image/*,application/pdf,.pdf" onChange={e => setFile(e.target.files?.[0] || null)} />
        </label>
        <span className="row"><button type="button" className="btn" onClick={() => setUp(false)}>취소</button><button type="button" className="btn" onClick={send} disabled={busy || (!t.trim() && !file)}>{busy ? '올리는 중…' : '업로드'}</button></span>
      </div>}
      {rows.length ? (
        <table className="t m-rows rl-list">{/* 휴대폰: 공통 두 줄 목록(m-rows) — 제목 · 날짜 한 줄, 나머지는 「칸 이름 값」 둘째 줄 */}
          <thead><tr><th>책 제목</th><th>지은이</th><th className="num">챕터</th><th>완료</th><th>교사 피드백</th><th>올린 사람</th><th className="num">날짜</th></tr></thead>
          <tbody>{rows.map(r => (
            <tr key={r.id} {...rowLink(() => pick(r.id))}>
              <td className="m-main"><b>{r.title}</b></td><td data-label="지은이">{r.author || '–'}</td><td className="num" data-label="챕터">{r.chapters}</td>
              <td data-label="완료">{r.done}</td><td data-label="교사 피드백">{r.fb}</td><td data-label="올린 사람">{r.who}</td><td className="num m-end">{mdDate(r.date)}</td>
            </tr>
          ))}</tbody>
        </table>
      ) : <p className="stu-empty">「새 독서록」에서 첫 독서록을 써요.</p>}
    </section>
  );
}

/** 챕터 기록 글자 수: 「87 / 150자」 + 가는 진행 막대(deep 채움), 다 차면 tone-ok 점 「150자」. 빨간색 없음 */
function CharMeter({ n }: { n: number }) {
  const full = n >= READING_MIN_CHARS;
  return (
    <div className={`rl-meter${full ? ' ok' : ''}`}>
      <span className="rl-meter-bar" aria-hidden><span style={{ '--rl-fill': Math.min(1, n / READING_MIN_CHARS) } as React.CSSProperties} /></span>
      <span className="rl-meter-n">{full ? `${n}자` : `${n} / ${READING_MIN_CHARS}자`}</span>
    </div>
  );
}

function LogDetail({ id, studentId, x, teacherRead, isNew, back, save, remove, open }: {
  id: string; studentId: string; x?: MeSubmission; teacherRead?: TeacherRead; isNew: boolean; back: () => void;
  save: SaveLog; remove: (id: string) => Promise<boolean>; open: (x: { fileId?: string; fileName?: string }) => void;
}) {
  const mine = isNew || x?.by === 'student';
  // 보관 키: 아직 서버에 없는 새 독서록은 「new」(다음에 새 독서록을 열 때 복구), 한 번 저장되면 그 독서록 id
  const keyRef = useRef(draftKey(studentId, isNew ? NEW_DRAFT : id));
  const titleRef = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState(isNew);
  const [d, setDRaw] = useState<ReadingDraft>(() => draftOf(x));
  const dRef = useRef(d); dRef.current = d;
  const saved = useRef<ReadingDraft>(draftOf(x)); // 서버에 있는 값 (자동 저장이 끝날 때마다)
  const [st, setSt] = useState<{ k: 'idle' | 'saving' | 'saved' | 'error'; at?: string }>({ k: 'idle' });
  const [err, setErr] = useState('');
  const [ask, setAsk] = useState<null | 'del' | 'done'>(null);
  const [local, setLocal] = useState<LocalDraft | null>(() => readLocal(keyRef.current));
  const [touched, setTouched] = useState(false); // 새 독서록: 쓰기 시작하면 복구 제안을 내린다
  const offer = mine && (isNew ? !touched && !!local && !sameDraft(local.d, draftOf(undefined)) : !editing && offerLocalDraft(local, saved.current));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 언어 (B-63 공통 목표 국문 · 영문): 고르지 않으면 제목으로 판정한 값을 보이고 저장하지 않는다
  const [lang, setLangRaw] = useState<BookLang | undefined>(x?.lang);
  const langRef = useRef(lang); langRef.current = lang;
  const savedLang = useRef<BookLang | undefined>(x?.lang);
  const pending = () => !sameDraft(dRef.current, saved.current) || langRef.current !== savedLang.current;

  /** 자동 임시 저장: 완료 표시(done)는 보내지 않는다 → 서버가 doneAt을 그대로 둔다. 책 제목이 없으면 브라우저 보관만 */
  const flush = async (): Promise<boolean> => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    const now = dRef.current;
    if (!pending()) return true;
    if (!now.content.title?.trim()) return false;
    setSt({ k: 'saving' });
    const total = Number(now.total);
    const nowLang = langRef.current;
    const ok = await save({ id, content: now.content, chapters: now.chapters, totalChapters: Number.isInteger(total) && total > 0 ? total : null, lang: nowLang }, true);
    if (!ok) { setSt({ k: 'error' }); return false; }
    saved.current = now;
    savedLang.current = nowLang;
    const k = draftKey(studentId, id);
    if (keyRef.current !== k) { dropLocal(keyRef.current); keyRef.current = k; } // 새 독서록이 처음 저장됨: 「new」 보관본은 그 id로
    if (sameDraft(dRef.current, now)) dropLocal(k); else writeLocal(k, dRef.current);
    const t = new Date();
    setSt({ k: 'saved', at: `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}` });
    return true;
  };
  const flushRef = useRef(flush); flushRef.current = flush;
  const setD = (next: ReadingDraft) => {
    setErr(''); setTouched(true);
    setDRaw(next); dRef.current = next;
    writeLocal(keyRef.current, next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { void flushRef.current(); }, AUTOSAVE_MS);
  };
  // 화면을 떠나면(다른 탭 · 목록) 남은 글을 한 번 저장, 새로 고침 · 창 닫기는 브라우저 기본 경고
  useEffect(() => {
    const unload = (e: BeforeUnloadEvent) => { if (pending()) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', unload);
    return () => { window.removeEventListener('beforeunload', unload); if (pending()) void flushRef.current(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // 나가는 길 (탭 · 화면 안 탭 · 「← 독서록」): 책 제목 없이 쓴 글이 있으면 머물고 제목 칸으로. 쓴 글이 없거나 제목이 있으면 나간다(남은 글은 위에서 저장)
  const mayLeave = () => {
    if (!untitledWithText(dRef.current)) return true;
    if (!editing) setEditing(true);
    setErr(NEED_TITLE);
    setTimeout(() => { titleRef.current?.focus(); titleRef.current?.scrollIntoView({ block: 'center' }); }, 0);
    return false;
  };
  const mayLeaveRef = useRef(mayLeave); mayLeaveRef.current = mayLeave;
  useEffect(() => { const g = () => mayLeaveRef.current(); readingLeave.current = g; return () => { if (readingLeave.current === g) readingLeave.current = null; }; }, []);
  useEffect(() => { const f = () => flushRef.current(); readingFlush.current = f; return () => { if (readingFlush.current === f) readingFlush.current = null; }; }, []);

  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { box.current?.querySelectorAll<HTMLTextAreaElement>('textarea.ei-text').forEach(t => { t.style.height = 'auto'; t.style.height = `${t.scrollHeight}px`; }); }, [d, editing]);

  const setField = (k: string, v: string) => setD({ ...d, content: { ...d.content, [k]: v } });
  const setLang = (v: BookLang) => { setLangRaw(v); langRef.current = v; setD({ ...d }); };
  const setCh = (cid: string, p: Partial<ReadingChapter>) => setD({ ...d, chapters: d.chapters.map(c => (c.id === cid ? { ...c, ...p } : c)) });
  /** 「완료」: 편집 닫기 (되돌리기 없음, 남은 글은 저장) */
  const closeEdit = async () => {
    if (!untitledWithText(dRef.current) && !dRef.current.content.title?.trim()) { back(); return; } // 쓴 글이 없는 새 독서록
    if (!mayLeave()) return;
    if (await flush()) setEditing(false);
  };
  const goBack = async () => { if (!mayLeave()) return; if (pending()) await flush(); back(); };
  const markDone = () => {
    const chs = saved.current.chapters;
    const why = completionProblem(chs, { file: !!x?.fileId });
    if (why) {
      setErr(why);
      const first = chs.find(c => (c.name.trim() || c.text.trim()) && countChars(c.text) < READING_MIN_CHARS);
      if (first) box.current?.querySelector(`[data-ch="${first.id}"]`)?.scrollIntoView({ block: 'center' });
      return;
    }
    setAsk('done');
  };
  const confirmDone = async () => {
    setAsk(null);
    const s = saved.current;
    const total = Number(s.total);
    await save({ id, content: s.content, chapters: s.chapters, totalChapters: Number.isInteger(total) && total > 0 ? total : null, done: true, lang: savedLang.current });
  };

  const stText = st.k === 'saving' ? '저장 중' : st.k === 'saved' ? `임시 저장 · ${st.at}` : '';
  // 책 밖 위 머리: 왼쪽 「← 독서록」, 오른쪽 상태 · 단추 (인쇄에서는 빠진다)
  const bar = (
    <div className="rl-bar no-print">
      <button type="button" className="linklike rf-back" onClick={() => void goBack()}>← 독서록</button>
      {!mine ? <span className="stu-meta">교사 등록</span> : editing
        ? <span className="row">
            {st.k === 'error' ? <button type="button" className="linklike small" onClick={() => void flush()}>저장 실패 · 다시 시도</button> : <span className="stu-meta rl-st" aria-live="polite">{stText}</span>}
            <button type="button" className="btn sm primary" onClick={() => void closeEdit()}>완료</button>
          </span>
        : <span className="row">
            {!x?.doneAt && !x?.fileId && <button type="button" className="btn sm" onClick={markDone}>읽기 완료</button>}
            <button type="button" className="btn sm" onClick={() => { const v = draftOf(x); saved.current = v; setDRaw(v); dRef.current = v; setLangRaw(x?.lang); langRef.current = x?.lang; savedLang.current = x?.lang; setSt({ k: 'idle' }); setEditing(true); }}>수정</button>
            <button type="button" className="btn sm" onClick={() => setAsk('del')}>삭제</button>
          </span>}
    </div>
  );
  // 쓰기 칸 하나 (독서록 편집만 「상자 없는 입력」 예외: 긴 글쓰기는 쓰는 자리가 보이게, DESIGN.md)
  const area = (f: (typeof READING_FIELDS)[number], rows = 3) => (
    <label key={f.key} className="rl-f">
      <span className="rl-lab">{f.label}</span>
      {f.long
        ? <textarea className="rl-input rl-area" rows={rows} value={d.content[f.key] || ''} onChange={e => setField(f.key, e.target.value)} placeholder={f.hint} />
        : <input ref={f.key === 'title' ? titleRef : undefined} className={`rl-input${f.key === 'title' ? ' rl-title-in' : ''}`} aria-invalid={f.key === 'title' && !!err && !d.content.title?.trim()} value={d.content[f.key] || ''} onChange={e => setField(f.key, e.target.value)} placeholder={f.hint} />}
    </label>
  );
  const head = (k: string) => HEAD_FIELDS.find(f => f.key === k)!;
  const [nameF, dateF, textF] = CHAPTER_FIELDS;
  const closingHints: Record<string, string> = { quote: '예: 「길은 걷는 사람에게만 열린다」 (52쪽)', thought: '예: 주인공이 포기하지 않는 장면에서 용기를 얻었다.', apply: '예: 숙제가 어려워도 끝까지 해 보기로 했다.', question: '예: 나라면 그 길을 끝까지 걸었을까?' };

  const form = (
    <div className="rl-form">
      <Card className="rl-info" actions={<Badge tone={x?.doneAt ? 'green' : 'line'}>{x?.doneAt ? '완료' : '읽는 중'}</Badge>}>
        <div className="rl-info-grid">
          {area({ ...head('title'), hint: '예: 어린 왕자' })}
          {area({ ...head('author'), hint: '예: 생텍쥐페리' })}
          {area({ ...head('publisher'), hint: '예: 열린책들' })}
          {area({ ...head('period'), hint: '예: 3/2–3/16' })}
          {area({ ...head('category'), hint: '예: 자유' })}
          <label className="rl-f">
            <span className="rl-lab">언어</span>
            <select className="rl-input" value={lang || bookLang({ title: d.content.title || '' })} onChange={e => setLang(e.target.value as BookLang)}>
              {BOOK_LANGS.map(v => <option key={v}>{v}</option>)}
            </select>
          </label>
        </div>
        {x?.content?.summary && <p className="stu-sub">{READING_FIELDS.find(f => f.key === 'summary')!.label} · {x.content.summary}</p>}
        <label className="rl-total">전체 챕터 수 <input className="rl-input rl-num" inputMode="numeric" value={d.total} onChange={e => setD({ ...d, total: e.target.value.replace(/\D/g, '').slice(0, 3) })} placeholder="선택" />장</label>
      </Card>
      {d.chapters.map((c, i) => {
        const n = countChars(c.text);
        return (
          <div key={c.id} data-ch={c.id}>
            <Card className="rl-chap">
              <div className="rl-chap-head">
                <span className="rl-num-dot" aria-hidden>{i + 1}</span>
                <input className="rl-input rl-chap-name" value={c.name} onChange={e => setCh(c.id, { name: e.target.value })} placeholder={chapterHint(i + 1)} aria-label={`${i + 1}번째 ${nameF.label}`} />
                <input className="rl-input rl-chap-date" value={c.date} onChange={e => setCh(c.id, { date: e.target.value })} placeholder={dateF.hint} aria-label={dateF.label} />
                <button type="button" className="linklike small ei-del" onClick={() => setD({ ...d, chapters: d.chapters.filter(v => v.id !== c.id) })}>삭제</button>
              </div>
              <textarea className="rl-input rl-area rl-chap-text" rows={6} value={c.text} onChange={e => setCh(c.id, { text: e.target.value })} placeholder={textF.hint} aria-label={`${c.name || `${i + 1}번째 챕터`} ${textF.label}`} />
              <CharMeter n={n} />
            </Card>
          </div>
        );
      })}
      <button type="button" className="rl-add" onClick={() => setD({ ...d, chapters: [...d.chapters, blankChapter(rid())] })}>+ 챕터 추가</button>
      <Card className="rl-close" title="마무리" meta="책을 다 읽은 뒤 써요">
        {CLOSE_FIELDS.map(f => area({ ...f, hint: closingHints[f.key] || f.hint }, 3))}
      </Card>
    </div>
  );
  const teacherBook = teacherRead && !x ? { id: teacherRead.id, title: teacherRead.title, content: { title: teacherRead.title, period: mdDate(teacherRead.date) } } : null;

  return (
    <div ref={box} className="rl-detail" onBlur={e => { if (editing && (e.target as HTMLElement).matches('input, textarea')) void flush(); }}>
      {bar}
      {err && <p className="ei-err" role="alert">{err}</p>}
      {offer && <p className="stu-sub rl-local">저장하지 않은 글이 있어요.
        <button type="button" className="linklike" onClick={() => { const v = local!.d; saved.current = draftOf(x); setLocal(null); setEditing(true); setD(v); }}>복구</button>
        <button type="button" className="linklike" onClick={() => { dropLocal(keyRef.current); setLocal(null); }}>삭제</button>
      </p>}
      {editing ? form
        : x ? <ReadingLogBook x={x} student file={<><button type="button" className="linklike" onClick={() => open(x)}>파일</button> · {x.fileName}</>} />
        : teacherBook ? <ReadingLogBook x={teacherBook} student /> : null}
      {ask === 'del' && x && <ConfirmDialog title={studentAskRemove(`'${x.title}'`).title} ok="삭제" cancel="취소" danger onClose={() => setAsk(null)} onOk={() => { setAsk(null); void remove(x.id); }}>
        <p>{studentAskRemove(`'${x.title}'`, x.fileId ? '올린 파일도 함께 삭제돼요.' : undefined).body}</p>
      </ConfirmDialog>}
      {ask === 'done' && <ConfirmDialog title="이 책을 읽기 완료로 표시해요." ok="읽기 완료" cancel="취소" onClose={() => setAsk(null)} onOk={() => void confirmDone()}>
        <p>완료 뒤에도 글은 고칠 수 있어요.</p>
      </ConfirmDialog>}
    </div>
  );
}
