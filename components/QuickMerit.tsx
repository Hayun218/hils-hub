'use client';
import { toast } from '@/lib/toast';
// 상점·벌점 빠른 입력 (별표 8). 일지가 아니라 한 줄로 기록한다.
// 표 안 입력 줄 (오더 U 패턴 1-2 · 4-3, check 1차 (1)(2)(3)): 기록 표의 맨 위 줄로 칸마다 같은 열에 놓는다.
// 열면 학생 칸 포커스, Enter = 기록, 기록 뒤 알림 한 줄 + 학생 칸을 비우고 다시 포커스(이어 적기, 같은 기록이 또 들어가지 않게).
import { useEffect, useRef, useState } from 'react';
import { useHub } from '@/lib/store';
import { useAuth } from '@/lib/auth';
import { today, DEMERIT_ITEMS, MERIT_ITEMS } from '@/lib/rules';
import { optionLabel, pickable } from '@/lib/staff';
import { pointLabel } from '@/lib/recordDetail';
import { CloseIcon, DateNav } from './ui';

type Item = { area: string; label: string; points: number; action?: string };
// 항목 고르기 맨 아래 "직접 입력" (오더 AE 나, 하윤 12/8): 같은 칸이 글 입력 칸으로 바뀌고 점수는 옆에서 고른다.
// 점수 범위 = 별표 8 항목 점수의 최소 ~ 최대 (상점 1 ~ 3, 벌점 1 ~ 5). 벌점이면 쿼터 5점 → 지도 사유 자동은 같은 길(store.addRecord)
const CUSTOM = -1;
const range = (list: Item[]) => { const ps = list.map(i => i.points); const lo = Math.min(...ps), hi = Math.max(...ps); return Array.from({ length: hi - lo + 1 }, (_, n) => lo + n); };

/** 표 맨 위 줄 (check U1 반드시 1, 하윤 "테이블 내에서 추가 버튼"): 평소에는 "+ 상점 · 벌점" 한 줄, 누르면 그 줄이 입력 줄. 머리 단추는 없다 */
export default function QuickMerit({ onSaved, studentId, initialOpen }: { onSaved: (recordId: string, incidentFor?: string) => void; studentId?: string; initialOpen?: boolean }) {
  const [open, setOpen] = useState(!!initialOpen);
  const addRef = useRef<HTMLButtonElement>(null);
  const close = () => { setOpen(false); requestAnimationFrame(() => addRef.current?.focus()); };
  if (!open) return (
    <tr className="t-add-open">
      <td colSpan={6}><button ref={addRef} type="button" className="row-add" onClick={() => setOpen(true)}>+ 상점 · 벌점</button></td>
    </tr>
  );
  return <QuickMeritRow onSaved={onSaved} onClose={close} studentId={studentId} />;
}

function QuickMeritRow({ onSaved, onClose, studentId }: { onSaved: (recordId: string, incidentFor?: string) => void; onClose: () => void; studentId?: string }) {
  const hub = useHub();
  const auth = useAuth();
  const [sid, setSid] = useState(studentId || ''); // 학생 상세 "상점 · 벌점"에서 오면 그 학생이 골라져 있다
  const [kind, setKind] = useState<'merit' | 'demerit'>('merit');
  const items: Item[] = (kind === 'merit' ? MERIT_ITEMS : DEMERIT_ITEMS);
  const [idx, setIdx] = useState(0);
  const item: Item = idx === CUSTOM ? { area: '직접 입력', label: '', points: 1 } : items[Math.min(idx, items.length - 1)];
  const custom = idx === CUSTOM;
  const [text, setText] = useState('');
  const [xErr, setXErr] = useState('');
  const textRef = useRef<HTMLInputElement>(null);
  const [pts, setPts] = useState<number | null>(null);
  const [editPts, setEditPts] = useState(false); // 점수는 항목(별표 8)이 정한다, 바꿀 때만 칸을 연다 (check 목록 3 G-2)
  const [date, setDate] = useState(today());
  const [err, setErr] = useState('');
  const first = useRef<HTMLSelectElement>(null);
  useEffect(() => { first.current?.focus(); }, []);
  const points = pts ?? item.points;
  const students = hub.students.filter(x => x.status === '재학').sort((a, b) => a.name.localeCompare(b.name));
  // 기록 교사 = 로그인한 계정에 연결된 교사(바꿀 수 있음). 연결이 없는 계정(관리자)은 고른다 (오더 AD 가 3)
  const mine = auth.me?.teacherId && hub.teachers.some(t => t.id === auth.me?.teacherId) ? auth.me.teacherId : '';
  const [author, setAuthor] = useState(mine);
  const [tErr, setTErr] = useState('');
  const teacherRef = useRef<HTMLSelectElement>(null);

  const save = () => {
    const s = hub.students.find(x => x.id === sid);
    // 빠진 칸 = 단추는 늘 눌리고 그 칸 아래 한 줄 + 그 칸 포커스 (패턴 4-1)
    if (!s) { setErr('학생을 골라 주세요.'); first.current?.focus(); return; }
    if (custom && !text.trim()) { setXErr('내용을 적어 주세요.'); textRef.current?.focus(); return; }
    if (!author) { setTErr('교사를 골라 주세요.'); teacherRef.current?.focus(); return; }
    const triggers = kind === 'demerit' && !custom ? (item.area === '공동체' ? '제32조 행동' : item.area === '전자기기' ? '전자기기' : '') : '';
    const created = hub.addRecord({
      studentId: s.id, type: kind, date, title: custom ? text.trim() : item.label, author, private: false,
      data: { points, area: item.area, ...(custom ? { custom: true } : {}), ...(triggers ? { triggers } : {}), ...(item.action ? { action: item.action } : {}) },
    });
    const main = created.find(r => r.type === kind);
    const inc = created.filter(r => r.type === 'incident').length;
    toast(`${s.name} ${kind === 'merit' ? '상점' : '벌점'} ${pointLabel(kind, points)}점을 기록했습니다${item.action ? ` · 즉시 조치: ${item.action}` : ''}. 학생에게 그 자리에서 이유를 말해 주세요`, 'ok');
    onSaved(main?.id || '', inc ? s.id : undefined);
    // 이어 적기: 학생 칸만 비운다(구분 · 기준 · 날짜는 그대로). 같은 학생에게 같은 기록이 한 번 더 들어가지 않게
    setSid(''); setPts(null); setEditPts(false); setErr(''); setText(''); // 직접 입력 글도 비운다 (같은 글이 다른 학생에게 또 들어가지 않게)
    first.current?.focus();
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Enter' && (e.target as HTMLElement).closest('button, .date-nav')) return; // 단추 · 날짜 고르기의 Enter는 그 단추가 받는다
    if (e.key === 'Enter') { e.preventDefault(); save(); }
    if (e.key === 'Escape') { e.preventDefault(); onClose(); }
  };

  // 상자 하나 (하윤 2026-12-08): 회색 띠 칸 대신 흰 상자 안에서 위에서 아래로 학생 → 상점 · 벌점 → 항목 → 날짜 · 교사 → 닫기 · 기록.
  // 표의 맨 위 한 줄(td colSpan)에 들어가 열고 닫을 때 아래 목록은 상자 높이만큼만 내려간다. 휴대폰은 한 칸 세로, 웹은 두 칸
  return (
    <tr className="t-add quick-merit-row" onKeyDown={onKey}>
      <td colSpan={6}>
        <div className="qm-box">
          <div className="qm-field">
            <span className="qm-label">학생</span>
            <select ref={first} name="student" className="input" value={sid} onChange={e => { setSid(e.target.value); setErr(''); }} aria-label="학생" aria-invalid={!!err}><option value="">학생 고르기</option>{students.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
            {err && <p className="field-err" role="alert">{err}</p>}
          </div>
          <div className="qm-field">
            <span className="qm-label">구분</span>
            <div className="seg">
              <button type="button" className={kind === 'merit' ? 'on' : ''} onClick={() => { setKind('merit'); if (!custom) setIdx(0); setPts(null); }}>상점</button>
              <button type="button" className={kind === 'demerit' ? 'on' : ''} onClick={() => { setKind('demerit'); if (!custom) setIdx(0); setPts(null); }}>벌점</button>
            </div>
          </div>
          <div className="qm-field qm-wide">
            <span className="qm-label">항목</span>
            <div className="quick-merit-item">
              {custom
                ? <span className="quick-merit-custom grow">
                    <input ref={textRef} className="input" value={text} onChange={e => { setText(e.target.value); setXErr(''); }} placeholder="내용 직접 입력" aria-label="내용" aria-invalid={!!xErr} autoFocus />
                    <button type="button" className="quick-merit-x" aria-label="목록으로" title="목록으로" onClick={() => { setIdx(0); setText(''); setPts(null); setXErr(''); }}><CloseIcon /></button>
                  </span>
                : <select className="input grow" value={idx} onChange={e => { setIdx(Number(e.target.value)); setPts(null); }} aria-label="기준">
                    {items.map((i, n) => <option key={i.label} value={n}>[{i.area}] {i.label} · {pointLabel(kind, i.points)}점{i.action ? ` · ${i.action}` : ''}</option>)}
                    <option value={CUSTOM}>직접 입력</option>
                  </select>}
              {custom && <select className="input quick-merit-pts" value={points} onChange={e => setPts(Number(e.target.value))} aria-label="점수">{range(items).map(n => <option key={n} value={n}>{pointLabel(kind, n)}점</option>)}</select>}
            </div>
            {!custom && (editPts
              ? <span className="qm-pts"><input className="input compact" type="number" min={1} max={5} value={points} onChange={e => setPts(Number(e.target.value))} aria-label="점수" autoFocus /> 점</span>
              : <button type="button" className="linklike tiny qm-pts" onClick={() => setEditPts(true)}>점수 바꾸기 ({pointLabel(kind, points)}점)</button>)}
            {xErr && <p className="field-err quick-merit-err" role="alert">{xErr}</p>}
          </div>
          <div className="qm-field">
            <span className="qm-label">날짜</span>
            <DateNav value={date} onChange={setDate} max={today()} />
          </div>
          <div className="qm-field">
            <span className="qm-label">교사</span>
            <select ref={teacherRef} className="input" value={author} onChange={e => { setAuthor(e.target.value); setTErr(''); }} aria-label="교사" aria-invalid={!!tErr}>
              <option value="">교사 고르기</option>
              {pickable(hub.teachers, today(), author).map(t => <option key={t.id} value={t.id}>{optionLabel(t, today())}</option>)}
            </select>
            {tErr && <p className="field-err quick-merit-err" role="alert">{tErr}</p>}
          </div>
          <div className="qm-acts">
            <button type="button" className="btn" onClick={onClose}>닫기</button>
            <button type="button" className="btn primary" onClick={save}>기록</button>
          </div>
        </div>
      </td>
    </tr>
  );
}
