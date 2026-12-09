'use client';
// 독서록 쓰기 (A4 기록지). 저장하면 졸업 과제 제출 목록의 독서록이 된다.
// 서식 한 벌(lib/readingLog.ts, B-61): 머리(책 정보) → 챕터별 기록(늘어나는 줄, CHAPTER_FIELDS) → 마무리 → 완료. 학생 웹 · Word와 같은 칸.
// ReadingLogView: 읽기 모양(학생 자료 줄 펼침), ReadingFeedback: 교사 피드백 한 칸(선택, 학생 화면 상세 · 홈에 보인다).
import { useState } from 'react';
import { useHub } from '@/lib/store';
import { useAuth } from '@/lib/auth';
import { today } from '@/lib/rules';
import { CHAPTER_FIELDS, CLOSE_FIELDS, HEAD_FIELDS, READING_FIELDS, blankChapter, chapterCount, chapterHint, chapterText, cleanChapters, countChars, readingLogDocx } from '@/lib/readingLog';
import { downloadBlob } from '@/lib/formDocx';
import type { ReadingChapter, Submission } from '@/lib/types';
import { toast } from '@/lib/toast';

const rid = () => `ch${Math.random().toString(36).slice(2, 10)}`;
const OLD_SUMMARY = READING_FIELDS.find(f => f.key === 'summary')!;

export default function ReadingLogPaper({ initial, studentId, onDone }: { initial?: Submission; studentId?: string; onDone: (msg: string) => void }) {
  const hub = useHub();
  const [sid, setSid] = useState(initial?.studentId || studentId || '');
  const [v, setV] = useState<Record<string, string>>(initial?.content || {});
  const [chapters, setChapters] = useState<ReadingChapter[]>(initial?.chapters?.length ? initial.chapters.map(c => ({ id: c.id, name: c.name || '', date: c.date || '', text: chapterText(c) })) : [blankChapter(rid())]);
  const [total, setTotal] = useState(initial?.totalChapters ? String(initial.totalChapters) : '');
  const [done, setDone] = useState(!!initial?.doneAt);
  const students = hub.students.filter(s => s.status === '재학').sort((a, b) => a.name.localeCompare(b.name));
  const name = students.find(s => s.id === sid)?.name || '';
  const totalN = Number(total) > 0 ? Number(total) : undefined;
  const clean = () => cleanChapters(chapters, rid);
  const save = () => {
    if (!sid || !v.title?.trim()) return;
    hub.saveSubmission({
      ...(initial || {}), id: initial?.id || hub.newId('sub'), studentId: sid, kind: '독서록', title: v.title.trim(), author: v.author, date: initial?.date || today(), content: v,
      chapters: clean(), totalChapters: totalN, doneAt: done ? initial?.doneAt || today() : undefined, by: initial?.by || 'teacher',
    });
    onDone(`${name} 독서록 「${v.title}」을 저장했습니다`);
  };
  const setCh = (id: string, p: Partial<ReadingChapter>) => setChapters(chapters.map(c => (c.id === id ? { ...c, ...p } : c)));
  const fieldRow = (f: (typeof READING_FIELDS)[number]) => (
    <tr key={f.key}>
      <th>{f.label}</th>
      <td>{f.long
        ? <textarea className="paper-area" value={v[f.key] || ''} onChange={e => setV({ ...v, [f.key]: e.target.value })} placeholder={f.hint} aria-label={f.label} />
        : <input value={v[f.key] || ''} onChange={e => setV({ ...v, [f.key]: e.target.value })} placeholder={f.hint} aria-label={f.label} />}
      </td>
    </tr>
  );
  return (
    <div className="paper">
      <h1 className="paper-title">독 서 록</h1>
      <div className="paper-sub">사고력·독서 졸업 기준 (별표 2)</div>
      <table className="paper-table"><tbody>
        <tr><th>이름</th><td><select value={sid} onChange={e => setSid(e.target.value)} aria-label="학생"><option value="">선택</option>{students.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></td></tr>
        {HEAD_FIELDS.map(fieldRow)}
        {v.summary && fieldRow(OLD_SUMMARY)}
      </tbody></table>
      <h3 className="rlp-h">챕터별 기록 <span className="muted small">{chapterCount(clean().length, totalN)} · 전체 <input className="rlp-total" inputMode="numeric" value={total} onChange={e => setTotal(e.target.value.replace(/\D/g, '').slice(0, 3))} placeholder="선택" aria-label="전체 챕터 수" />장</span></h3>
      {/* 챕터 덩어리: 위 줄 챕터 · 읽은 날 + 아래 기록 한 칸(통으로). 교직원 A4는 글자 수만 보이고 막지 않는다 */}
      <div className="rlp-chs">{chapters.map((c, i) => (
        <table key={c.id} className="paper-table rlp-ch"><tbody>
          <tr>
            <th>{CHAPTER_FIELDS[0].label}</th><td><input value={c.name} onChange={e => setCh(c.id, { name: e.target.value })} placeholder={chapterHint(i + 1)} aria-label={`${i + 1}번째 챕터`} /></td>
            <th>{CHAPTER_FIELDS[1].label}</th><td><input value={c.date} onChange={e => setCh(c.id, { date: e.target.value })} placeholder={CHAPTER_FIELDS[1].hint} aria-label={CHAPTER_FIELDS[1].label} /></td>
            <td className="no-print rlp-ch-end"><span className="muted small">{countChars(c.text)}자</span> <button type="button" className="linklike small" onClick={() => setChapters(chapters.filter(x => x.id !== c.id))} aria-label="챕터 삭제">삭제</button></td>
          </tr>
          <tr><td colSpan={5}><textarea className="paper-area rlp-text" value={c.text} onChange={e => setCh(c.id, { text: e.target.value })} placeholder={CHAPTER_FIELDS[2].hint} aria-label={CHAPTER_FIELDS[2].label} /></td></tr>
        </tbody></table>
      ))}</div>
      <button type="button" className="linklike small no-print" onClick={() => setChapters([...chapters, blankChapter(rid())])}>+ 챕터 추가</button>
      <table className="paper-table"><tbody>
        {CLOSE_FIELDS.map(fieldRow)}
        <tr><th>완료</th><td><label><input type="checkbox" checked={done} onChange={e => setDone(e.target.checked)} /> {done ? initial?.doneAt || today() : '읽는 중'}</label></td></tr>
      </tbody></table>
      <div className="paper-actions no-print">
        <button className="btn" onClick={async () => downloadBlob(await readingLogDocx(v, name, clean(), { totalChapters: totalN, doneAt: done ? initial?.doneAt || today() : undefined }), `독서록_${name || '이름'}_${v.title || '제목'}.docx`)}>Word</button>
        <button className="btn" onClick={() => window.print()}>인쇄</button>
        <button className="btn primary" onClick={save} disabled={!sid || !v.title?.trim()}>저장</button>
      </div>
    </div>
  );
}

/** 교사 피드백 한 칸 (선택 칸, 비워도 됨): 저장하면 학생 독서록 상세 · 학생 홈 「교사 피드백」에 보인다 */
export function ReadingFeedback({ x }: { x: Submission }) {
  const hub = useHub();
  const auth = useAuth();
  const [fb, setFb] = useState(x.feedback || '');
  const dirty = fb.trim() !== (x.feedback || '');
  const who = x.feedbackBy ? hub.teachers.find(t => t.id === x.feedbackBy)?.name || x.feedbackBy : '';
  const save = () => {
    const text = fb.trim();
    hub.saveSubmission({ ...x, feedback: text || undefined, feedbackBy: text ? auth.me?.teacherId || auth.me?.name : undefined, feedbackAt: text ? today() : undefined });
    toast(text ? '교사 피드백을 저장했습니다.' : '교사 피드백을 비웠습니다.');
  };
  return (
    <div className="rlv-fb">
      <label className="rlv-h" htmlFor={`fb-${x.id}`}>교사 피드백 {x.feedback && <span className="muted">{who} · {x.feedbackAt}</span>}</label>
      <textarea id={`fb-${x.id}`} rows={3} value={fb} onChange={e => setFb(e.target.value)} placeholder="선택" />
      <div className="row"><button className="btn" disabled={!dirty} onClick={() => setFb(x.feedback || '')}>취소</button><button className="btn primary" disabled={!dirty} onClick={save}>저장</button></div>
    </div>
  );
}
