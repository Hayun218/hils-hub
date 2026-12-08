'use client';
import { ask } from '@/components/ui';
import { askRemove } from '@/lib/messages';
import { useState } from 'react';
import { useHub } from '@/lib/store';
import { useAuth } from '@/lib/auth';
import { today, gradeLabel } from '@/lib/rules';
import { GED_COLUMNS } from '@/lib/reports';
import type { GradeKind, GradeSheet } from '@/lib/types';
import { backdropClose, PageHead, Badge, EmptyState, ExpandItem, useExpand } from '@/components/ui';

const KINDS: GradeKind[] = ['단원평가', '영단어', '검정고시 진단평가', '모의고사', '기타'];
const SUBJECTS = ['국어', '영어', '수학', '통합사회 / 통합과학', '한자', '검정고시', '기타'];
const CLASSES = ['어니스트반', '드림반', '콜링반'];

export default function GradesPage() {
  const hub = useHub();
  const [kind, setKind] = useState<GradeKind | '전체'>('전체');
  const [adding, setAdding] = useState(false);
  const list = hub.grades.filter(g => kind === '전체' || g.kind === kind).sort((a, b) => b.date.localeCompare(a.date));
  // 줄을 누르면 그 줄 바로 아래에 점수표가 펼쳐진다(하나만, 공통 useExpand · ExpandItem)
  const { open: sel, setOpen: setSel, toggle } = useExpand();

  return (
    <div className="page flat">
      <PageHead
        title="성적"
        right={<button className="btn primary" onClick={() => setAdding(true)}>+ 새 평가</button>}
      />
      {hub.grades.length > 0 && <div className="toolbar">
        <select className="input" value={kind} onChange={e => setKind(e.target.value as GradeKind | '전체')} aria-label="평가 종류">
          <option value="전체">전체 평가</option>{KINDS.map(k => <option key={k}>{k}</option>)}
        </select>
      </div>}
      {list.length === 0 ? <EmptyState>{hub.grades.length ? '이 종류의 평가가 없습니다. 다른 종류를 골라 주세요.' : '평가가 없습니다. "새 평가"로 만들어 주세요.'}</EmptyState> : (
        <ul className="x-list">
          {list.map(g => {
            const n = g.students.filter(id => Object.values(g.scores[id] || {}).some(v => v)).length;
            return (
              <ExpandItem key={g.id} id={g.id} open={sel === g.id} onToggle={toggle}
                title={<><b>{g.title}</b><span className="muted"> · {g.subject}</span></>} meta={`${g.kind} · ${g.date} · ${n}/${g.students.length}명`}>
                <ScoreSheet g={g} onDelete={() => { hub.removeGrade(g.id); setSel(null); }} />
              </ExpandItem>
            );
          })}
        </ul>
      )}
      {adding && <NewSheet onClose={id => { setAdding(false); if (id) { setKind('전체'); setSel(id); } }} />}
    </div>
  );
}

function ScoreSheet({ g, onDelete }: { g: GradeSheet; onDelete: () => void }) {
  const hub = useHub();
  const name = (id: string) => hub.students.find(s => s.id === id);
  const setScore = (sid: string, col: string, v: string) =>
    hub.saveGrade({ ...g, scores: { ...g.scores, [sid]: { ...(g.scores[sid] || {}), [col]: v } } });
  // 점수 검사: 숫자가 아니거나 만점을 넘으면 칸을 빨갛게 표시하고 평균에서 뺀다 (등급 · P/F 같은 글자는 비숫자 칸에만)
  const max = g.max || 100;
  const bad = (v: string | undefined) => !!v && v.trim() !== '' && (Number.isNaN(Number(v)) || Number(v) < 0 || Number(v) > max);
  const over = (v: string | undefined) => !!v && v.trim() !== '' && !Number.isNaN(Number(v)) && Number(v) > max;
  // Enter = 다음 학생의 같은 칸 (마지막 학생이면 그대로)
  const nextRow = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
    e.preventDefault();
    const td = e.currentTarget.closest('td'), tr = td?.parentElement;
    if (!td || !tr) return;
    const col = [...tr.children].indexOf(td);
    let next = tr.nextElementSibling;
    while (next && !next.children[col]?.querySelector('input')) next = next.nextElementSibling;
    next?.children[col]?.querySelector<HTMLInputElement>('input')?.focus();
  };
  const avg = (col: string) => {
    const xs = g.students.map(id => g.scores[id]?.[col]).filter(v => v && !bad(v)).map(Number).filter(x => x > 0);
    return xs.length ? (xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(1) : '-';
  };
  const entered = g.students.filter(id => Object.values(g.scores[id] || {}).some(v => v)).length;
  return (
    <div className="score-sheet">
      <div className="spread">
        <div className="row"><Badge tone="line">{g.kind}</Badge><span className="small muted">{g.subject} · {g.date}{g.max ? ` · 만점 ${g.max}` : ''}</span></div>
        <button className="btn sm warn" onClick={async () => { if (await ask(askRemove('이 평가와 점수'))) onDelete(); }}>삭제</button>
      </div>
      {/* 평균은 표 위 한 줄로 한눈에 (점수 검사에 걸린 칸은 평균에서 뺀다), 표는 내용만큼 폭 · 칸이 넘칠 때만 표 안에서 옆으로 */}
      <p className="summary-line score-avg">
        {g.columns.length === 1 ? <span>평균 <b>{avg(g.columns[0])}</b></span> : g.columns.map(c => <span key={c}>{c} <b>{avg(c)}</b></span>)}
        <span>입력 <b>{entered}/{g.students.length}명</b></span>
      </p>
      <div className="score-wrap"><table className="t score-table">
        <thead><tr><th>이름</th>{g.columns.map(c => <th key={c} className="num">{c}</th>)}</tr></thead>
        <tbody>
          {g.students.map(id => {
            const s = name(id);
            if (!s) return null;
            return (
              <tr key={id}>
                <td><b>{s.name}</b> <span className="tiny muted">{gradeLabel(s.birthYear)}</span></td>
                {g.columns.map(c => (
                  <td key={c} className="num">
                    <input className={`input score${bad(g.scores[id]?.[c]) ? ' invalid' : ''}`} title={bad(g.scores[id]?.[c]) ? `0~${max} 사이 숫자를 넣어 주세요` : undefined} inputMode="numeric" value={g.scores[id]?.[c] || ''} onChange={e => setScore(id, c, e.target.value)} onKeyDown={nextRow} aria-label={`${s.name} ${c}`} />
                    {over(g.scores[id]?.[c]) && <div className="tiny score-over">만점 {max}점을 넘었습니다</div>}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table></div>
    </div>
  );
}

function NewSheet({ onClose }: { onClose: (id?: string) => void }) {
  const hub = useHub();
  const auth = useAuth();
  const [kind, setKind] = useState<GradeKind>('단원평가');
  const [subject, setSubject] = useState('수학');
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(today());
  const [max, setMax] = useState(100);
  const [classes, setClasses] = useState<string[]>(CLASSES);
  const active = hub.students.filter(s => s.status === '재학');
  const targets = kind === '검정고시 진단평가'
    ? active.filter(s => s.gedThisQuarter || s.schoolLevel === '중고등').filter(s => !s.classGroup || classes.includes(s.classGroup))
    : active.filter(s => !s.classGroup || classes.includes(s.classGroup));
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const on = (id: string) => picked[id] ?? true;

  const create = () => {
    const g: GradeSheet = {
      id: hub.newId('g'), kind, subject: kind === '검정고시 진단평가' ? '검정고시' : subject, title: title.trim() || `${subject} ${kind}`, date,
      columns: kind === '검정고시 진단평가' ? GED_COLUMNS : ['점수'], max: kind === '검정고시 진단평가' ? 100 : max || undefined,
      students: targets.filter(s => on(s.id)).map(s => s.id), scores: {}, author: auth.me?.teacherId,
    };
    hub.saveGrade(g);
    onClose(g.id);
  };

  return (
    <div className="modal-bg" onClick={backdropClose(() => onClose())}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <h2>새 평가</h2>
        <div className="stack" style={{ marginTop: 12 }}>
          <label className="field">평가 종류<select value={kind} onChange={e => setKind(e.target.value as GradeKind)}>{KINDS.map(k => <option key={k}>{k}</option>)}</select></label>
          <div className="grid g2">
            {kind !== '검정고시 진단평가' && <label className="field">과목<select value={subject} onChange={e => setSubject(e.target.value)}>{SUBJECTS.map(x => <option key={x}>{x}</option>)}</select></label>}
            <label className="field">{kind === '검정고시 진단평가' ? '회차' : '평가 이름'}
              <input value={title} onChange={e => setTitle(e.target.value)} placeholder={kind === '검정고시 진단평가' ? '예: 24-1회차' : kind === '영단어' ? '예: Word Building 1015' : '예: 수와 연산 3-2 4단원 분수 1회'} />
            </label>
            <label className="field">날짜<input type="date" value={date} onChange={e => setDate(e.target.value)} /></label>
            {kind !== '검정고시 진단평가' && <label className="field">만점<input type="number" value={max} onChange={e => setMax(Number(e.target.value))} /></label>}
          </div>
          <div className="row">
            <span className="small muted">대상 반</span>
            {CLASSES.map(c => <label key={c} className="check small"><input type="checkbox" checked={classes.includes(c)} onChange={e => setClasses(e.target.checked ? [...classes, c] : classes.filter(x => x !== c))} /> {c}</label>)}
          </div>
          <div className="pick">
            {targets.map(s => <label key={s.id} className="check small"><input type="checkbox" checked={on(s.id)} onChange={e => setPicked({ ...picked, [s.id]: e.target.checked })} /> {s.name}</label>)}
          </div>
          {kind === '검정고시 진단평가' && <p className="tiny muted" style={{ margin: 0 }}>점수 칸: {GED_COLUMNS.join(' · ')}. 보고서에는 그 쿼터까지의 회차가 누적으로 들어갑니다.</p>}
        </div>
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 16 }}>
          <button className="btn" onClick={() => onClose()}>취소</button>
          <button className="btn primary" onClick={create} disabled={!targets.some(s => on(s.id))}>만들고 점수 입력</button>
        </div>
      </div>
    </div>
  );
}
