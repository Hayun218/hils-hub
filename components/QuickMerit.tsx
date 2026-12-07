'use client';
import { toast } from '@/lib/toast';
// 상점·벌점 빠른 입력 (별표 8). 일지가 아니라 한 줄로 기록한다.
import { useState } from 'react';
import { useHub } from '@/lib/store';
import { useAuth } from '@/lib/auth';
import { today, DEMERIT_ITEMS, MERIT_ITEMS } from '@/lib/rules';
import { defaultTeacher } from '@/lib/staff';

type Item = { area: string; label: string; points: number; action?: string };

export default function QuickMerit({ onSaved, studentId }: { onSaved: (m: string) => void; studentId?: string }) {
  const hub = useHub();
  const auth = useAuth();
  const [sid, setSid] = useState(studentId || ''); // 학생 상세 "상점 · 벌점"에서 오면 그 학생이 골라져 있다
  const [kind, setKind] = useState<'merit' | 'demerit'>('merit');
  const items: Item[] = (kind === 'merit' ? MERIT_ITEMS : DEMERIT_ITEMS);
  const [idx, setIdx] = useState(0);
  const item = items[Math.min(idx, items.length - 1)];
  const [pts, setPts] = useState<number | null>(null);
  const [editPts, setEditPts] = useState(false); // 점수는 항목(별표 8)이 정한다, 바꿀 때만 칸을 연다 (check 목록 3 G-2)
  const [date, setDate] = useState(today());
  const points = pts ?? item.points;
  const students = hub.students.filter(x => x.status === '재학').sort((a, b) => a.name.localeCompare(b.name));
  // 기록 교사: 내 연결 교사 → 학생 담임 → 담임 교사들, 퇴직자는 건너뜀 (lib/staff.ts defaultTeacher)
  const author = defaultTeacher(hub.teachers, today(), auth.me?.teacherId, hub.students.find(x => x.id === sid)?.homeroom, ...hub.teachers.filter(t => t.homeroomFor).map(t => t.id));

  const save = () => {
    const s = hub.students.find(x => x.id === sid);
    if (!s) return;
    const triggers = kind === 'demerit' ? (item.area === '공동체' ? '제32조 행동' : item.area === '전자기기' ? '전자기기' : '') : '';
    const created = hub.addRecord({
      studentId: s.id, type: kind, date, title: item.label, author, private: false,
      data: { points, area: item.area, ...(triggers ? { triggers } : {}), ...(item.action ? { action: item.action } : {}) },
    });
    const inc = created.filter(r => r.type === 'incident').length;
    onSaved(`${s.name} ${kind === 'merit' ? '상점' : '벌점'} ${points}점${item.action ? ` · 즉시 조치: ${item.action}` : ''}${inc ? ` · 지도 사유 ${inc}건이 생겼습니다` : ''}. 학생에게 그 자리에서 이유를 말해 주세요.`);
    // 지도 사유가 생기면 지도 면담 쓰기로 바로 갈 수 있게 (토스트 대신 화면 안 안내 + 링크)
    if (inc) toast(`${s.name} 지도 사유가 생겼습니다 · 면담 일지에서 지도 면담을 쓰세요`, 'ok');
    setPts(null); setEditPts(false);
  };

  return (
    <div className="quick-merit">
      <select className="input" value={sid} onChange={e => setSid(e.target.value)} aria-label="학생"><option value="">학생</option>{students.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
      <div className="seg">
        <button className={kind === 'merit' ? 'on' : ''} onClick={() => { setKind('merit'); setIdx(0); setPts(null); }}>상점</button>
        <button className={kind === 'demerit' ? 'on' : ''} onClick={() => { setKind('demerit'); setIdx(0); setPts(null); }}>벌점</button>
      </div>
      <select className="input grow" value={idx} onChange={e => { setIdx(Number(e.target.value)); setPts(null); }} aria-label="기준">
        {items.map((i, n) => <option key={i.label} value={n}>[{i.area}] {i.label} · {i.points}점{i.action ? ` · ${i.action}` : ''}</option>)}
      </select>
      {editPts
        ? <input className="input" style={{ width: 64 }} type="number" min={1} max={5} value={points} onChange={e => setPts(Number(e.target.value))} aria-label="점수" autoFocus />
        : <button type="button" className="linklike tiny" onClick={() => setEditPts(true)}>점수 바꾸기</button>}
      <input className="input" type="date" value={date} onChange={e => setDate(e.target.value)} aria-label="날짜" />
      <button className="btn primary" onClick={save} disabled={!sid}>기록</button>
    </div>
  );
}
