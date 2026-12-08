'use client';
// 학부모 월간 일지 (기획 7장 4번): 기록에서 초안이 자동으로 만들어지고, 담임은 한마디만 보태 확인 → 복사해 보내고 "발송" 표시.
// 비공개 기록(제38조)과 면담 내용은 들어가지 않는다 (lib/monthlyLog.ts, 테스트로 지킨다).
// 카카오 알림톡 자동 발송은 후속 (기획 9장). 지금은 복사 · 인쇄.
import { useMemo, useState } from 'react';
import { useHub } from '@/lib/store';
import { useAuth } from '@/lib/auth';
import { can } from '@/lib/permissions';
import { today as kstToday, gradeLabel } from '@/lib/rules';
import { buildMonthly, monthlyText } from '@/lib/monthlyLog';
import { CLASS_OPTIONS, FilterBar, FilterChips, ListTabs, PageHead, Select } from '@/components/ui';
import { rowLink } from '@/components/ui';
import { toast, undoToast } from '@/lib/toast';
import type { MonthlyLog } from '@/lib/types';
import { myHomeroomStudents, hrText } from '@/lib/homeroom';

type St = MonthlyLog['status'];
const STATES: (St | '전체')[] = ['전체', '작성중', '확인', '발송'];
const months = (today: string) => Array.from({ length: 6 }, (_, i) => {
  const d = new Date(`${today.slice(0, 7)}-01T00:00:00`); d.setMonth(d.getMonth() - i);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
});

export default function MonthlyPage() {
  const hub = useHub();
  const auth = useAuth();
  const list = useMemo(() => months(kstToday()), []);
  const [month, setMonth] = useState(list[0]);
  const myId = auth.me?.teacherId;
  const hasMine = myHomeroomStudents(hub.students, myId).length > 0; // 담임 스위치가 꺼져 있으면 늘 false (오더 Z)
  const [cls, setCls] = useState(hasMine ? '내 담임' : '전체');
  const [state, setState] = useState<St | '전체'>('전체');
  const [openId, setOpenId] = useState<string | null>(null);
  const withBilling = can(auth.me, 'accounting');

  const students = hub.students
    .filter(s => s.status === '재학' && (cls === '전체' || (cls === '내 담임' ? s.homeroom === myId : s.classGroup === cls)))
    .sort((a, b) => b.birthYear - a.birthYear || a.name.localeCompare(b.name));
  const logOf = (sid: string) => (hub.monthlyLogs || []).find(l => l.studentId === sid && l.month === month);
  const rows = students.map(s => ({ s, l: logOf(s.id), st: (logOf(s.id)?.status || '작성중') as St }));
  const count = (x: St) => rows.filter(r => r.st === x).length;
  const shown = rows.filter(r => state === '전체' || r.st === state);
  const draftOf = (sid: string) => buildMonthly({
    student: { id: sid, name: '' }, month, attendance: hub.attendance, records: hub.records, grades: hub.grades || [],
    studyPlans: hub.studyPlans || [], calendar: hub.calendar || [], invoices: withBilling ? hub.invoices : undefined,
  });

  return (
    <div className="page flat">
      <PageHead
        title="월간 일지"
      />
      <div className="report-bar">
        <Select title="달" value={month} onChange={v => { setMonth(v); setOpenId(null); }} options={list.map(m => ({ value: m, label: `${m.slice(0, 4)}년 ${Number(m.slice(5))}월` }))} />
        <p className="summary-line">
          <span>확인 <b>{count('확인')}</b></span>
          <span>발송 <b>{count('발송')}</b> / {rows.length}</span>
          <span>비공개 기록 · 면담 내용은 넣지 않음</span>
        </p>
      </div>
      <ListTabs value={state} onChange={setState} items={STATES.map(x => ({ key: x, label: x, count: x === '전체' ? rows.length : count(x) }))} />
      <FilterBar><FilterChips label="반" options={hasMine ? ['내 담임', ...CLASS_OPTIONS] : (CLASS_OPTIONS as readonly string[])} value={cls} onChange={setCls} /></FilterBar>

      <div className={openId ? 'plans-split' : ''}>
        <div className="table-wrap"><table className="t m-rows">
          <thead><tr><th>이름</th><th>출결</th><th>상점 · 벌점</th><th>{hrText('담임', '교사')} 한마디</th><th>상태</th><th /></tr></thead>
          <tbody>
            {shown.map(({ s, l, st }) => {
              const d = draftOf(s.id);
              const a = d.attendance;
              return (
                <tr key={s.id} {...rowLink(() => { const next = openId === s.id ? null : s.id; setOpenId(next); if (next && window.innerWidth <= 1100) setTimeout(() => document.querySelector('.plan-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50); }, openId === s.id ? 'on' : '')}>
                  <td><b>{s.name}</b> <span className="tiny muted">{[gradeLabel(s.birthYear), s.classGroup].filter(Boolean).join(' · ')}</span></td>
                  <td className="small">{a.days ? [a.출석 && `출석 ${a.출석}`, a.지각 && `지각 ${a.지각}`, a.결석 && `결석 ${a.결석}`].filter(Boolean).join(' · ') : <span className="muted">기록 없음</span>}</td>
                  <td className="small">{d.merit || d.demerit ? [d.merit && `상점 ${d.merit}`, d.demerit && `벌점 ${d.demerit}`].filter(Boolean).join(' · ') : <span className="muted">-</span>}</td>
                  <td className="small" data-label={`${hrText('담임', '교사')} 한마디`}>{l?.note?.trim() ? '씀' : <span className="muted">-</span>}</td>
                  <td className="small m-end">{st === '발송' ? `발송 ${l?.sentAt?.slice(5, 10).replace('-', '/') || ''}` : st === '작성중' ? <span className="muted">작성중</span> : st}</td>
                  <td className="chev" aria-hidden>›</td>
                </tr>
              );
            })}
            {shown.length === 0 && <tr><td colSpan={6} className="empty-cell">{rows.length ? '이 상태의 일지가 없습니다.' : '조건에 맞는 학생이 없습니다. 반을 바꿔 보세요.'}</td></tr>}
          </tbody>
        </table></div>
        {openId && <LogPanel key={`${openId}-${month}`} sid={openId} month={month} withBilling={withBilling} onClose={() => setOpenId(null)} />}
      </div>
    </div>
  );
}

function LogPanel({ sid, month, withBilling, onClose }: { sid: string; month: string; withBilling: boolean; onClose: () => void }) {
  const hub = useHub();
  const s = hub.students.find(x => x.id === sid)!;
  const id = `ml-${sid}-${month}`;
  const saved = (hub.monthlyLogs || []).find(l => l.id === id);
  const [note, setNote] = useState(saved?.note || '');
  const d = buildMonthly({
    student: { id: sid, name: s.name }, month, attendance: hub.attendance, records: hub.records, grades: hub.grades || [],
    studyPlans: hub.studyPlans || [], calendar: hub.calendar || [], invoices: withBilling ? hub.invoices : undefined,
  });
  const sent = saved?.status === '발송';
  const confirmed = saved?.status === '확인';
  const text = sent && saved?.sentText ? saved.sentText : monthlyText(s.name, month, d, note);
  const save = (status: St, extra: Partial<MonthlyLog> = {}) => hub.saveMonthlyLog({ id, studentId: sid, month, note, status, ...extra });
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); toast('복사했습니다. 문자나 카카오톡에 붙여 넣어 주세요', 'ok'); }
    catch { toast('복사하지 못했습니다. 글을 직접 골라 복사해 주세요', 'error'); }
  };
  const print = () => {
    const w = window.open('', '_blank'); if (!w) return;
    w.document.write(`<!doctype html><meta charset="utf-8"><title>${s.name} ${month} 월간 일지</title><pre style="font:15px/1.7 'Pretendard','Noto Sans KR',sans-serif;white-space:pre-wrap;max-width:640px;margin:40px auto">${text.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!))}</pre>`);
    w.document.close(); w.print();
  };
  return (
    <aside className="plan-panel">
      <div className="spread">
        <h2>{s.name} · {Number(month.slice(5))}월</h2>
        <button className="btn sm" onClick={onClose}>닫기</button>
      </div>
      {!sent && <label className="field">
        <span>{hrText('담임', '교사')} 한마디 <span className="tiny muted">학부모에게 그대로 갑니다</span></span>
        <textarea className="input" rows={3} value={note} autoFocus onChange={e => setNote(e.target.value)} placeholder="그달 아이의 좋은 변화 한 가지, 집에서 함께 봐 주실 것 한 가지" />
      </label>}
      <div className="row">
        {sent ? (
          <>
            <button className="btn" onClick={copy}>다시 복사</button>
            <button className="btn" onClick={print}>인쇄</button>
            <button className="btn" onClick={() => {
              // 묻지 않고 풀고 알림에 되돌리기 (오더 U 패턴 5). 되돌리면 보낸 날짜 · 보낸 글까지 그대로
              const prev = saved!;
              save('확인', { sentAt: undefined, sentText: undefined });
              undoToast('발송 표시를 해제했습니다', () => hub.saveMonthlyLog(prev));
            }}>발송 취소</button>
          </>
        ) : (
          <>
            {/* 주요 버튼은 상태에 따라 하나: 작성중 = 저장 · 확인, 확인 뒤 = 복사. 발송 표시는 확인 뒤에만 (보조) */}
            <button className={confirmed ? 'btn' : 'btn primary'} onClick={() => { save('확인'); toast('확인했습니다', 'ok'); }}>{confirmed ? '다시 저장' : '저장 · 확인'}</button>
            <button className={confirmed ? 'btn primary' : 'btn'} onClick={copy}>복사</button>
            <button className="btn" onClick={print}>인쇄</button>
            <button className="btn" disabled={!confirmed} title={confirmed ? undefined : '먼저 저장 · 확인을 누르세요'} onClick={() => { save('발송', { sentAt: new Date().toISOString(), sentText: monthlyText(s.name, month, d, note) }); toast('발송으로 표시했습니다', 'ok'); }}>발송 표시</button>
            {!confirmed && <span className="tiny muted">확인한 뒤 발송 표시를 할 수 있습니다</span>}
          </>
        )}
      </div>
      <pre className="monthly-preview">{text}</pre>
      {!withBilling && <p className="tiny muted">교육비 안내는 회계 권한이 있는 교직원 화면에서만 붙습니다.</p>}
    </aside>
  );
}
