'use client';
// 정기 업무 (기획 7장 7번): 주기마다 돌아오는 일(매주 · 매월 · 쿼터 · 학기 · 매년)과 문서 · 계약 만료(보험 · 임대차 · 점검)를 한 화면에.
// 다음 기한은 lib/recurring.ts가 "마지막으로 한 날"에서 계산한다. "했음"을 누르면 다음 기한으로 넘어간다. 홈에 지난 것 · 곧 다가오는 것이 뜬다.
import { ask } from '@/components/ui';
import { rowLink } from '@/components/ui';
import { askRemove } from '@/lib/messages';
import { useState } from 'react';
import Link from 'next/link';
import { useHub } from '@/lib/store';
import { MONTHLY_ON } from '@/lib/monthlySwitch';
import { today as kstToday } from '@/lib/rules';
import { daysBetween, dueState, expiryState, nextDue } from '@/lib/recurring';
import { ListTabs, PageHead, backdropClose, EmptyState } from '@/components/ui';
import { toast } from '@/lib/toast';
import type { Cadence, RecurringTask, SchoolDocument } from '@/lib/types';
import { optionLabel, pickable } from '@/lib/staff';
import { today as todayKst } from '@/lib/rules';

type View = '정기 업무' | '문서 · 계약';
const CADENCES: Cadence[] = ['매주', '매월', '쿼터', '학기', '매년'];
const WEEKDAYS = ['', '월', '화', '수', '목', '금', '토', '일'];
const DOC_KINDS: SchoolDocument['kind'][] = ['보험', '계약', '점검', '인허가', '기타'];
const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
const when = (t: RecurringTask) =>
  t.cadence === '매주' ? `매주 ${WEEKDAYS[t.dueDay ?? 1]}요일`
  : t.cadence === '매년' ? `매년 ${t.dueMonthDay ? md(`0000-${t.dueMonthDay}`) : ''}`
  : t.cadence === '쿼터' ? '쿼터 기한(학사일정)'
  : `${t.cadence === '학기' ? '학기 끝 달(6 · 12월)' : '매월'} ${t.dueDay ? `${t.dueDay}일` : '말일'}`;

/** 처음 쓸 때 고를 수 있는 예시 (학교가 실제로 쓰는 것만 남기면 된다) */
const SAMPLES: Omit<RecurringTask, 'id'>[] = [
  { title: '은행 거래내역 올리기 · 월 결산', cadence: '매월', dueDay: 5, href: '/admin/finance' },
  ...(MONTHLY_ON ? [{ title: '지난달 학부모 월간 일지 보내기', cadence: '매월' as const, dueDay: 10, href: '/students/monthly' }] : []), // B-70 스위치
  { title: '소방 시설 자체 점검', cadence: '쿼터' },
  { title: '학기 말 졸업 지표 · 생기부 점검', cadence: '학기', dueDay: 20, href: '/students/graduation' },
  { title: '교육비 납입 증명서 일괄 발급 (연말정산)', cadence: '매년', dueMonthDay: '01-15', href: '/admin/finance' },
];

export default function RoutinePage() {
  const hub = useHub();
  const today = kstToday();
  const [view, setView] = useState<View>('정기 업무');
  const [editTask, setEditTask] = useState<RecurringTask | 'new' | null>(null);
  const [editDoc, setEditDoc] = useState<SchoolDocument | 'new' | null>(null);
  const tasks = [...(hub.duties || [])].map(t => ({ t, due: nextDue(t, today, hub.calendar), st: dueState(t, today, hub.calendar) })).sort((a, b) => a.due.localeCompare(b.due));
  const docs = [...(hub.documents || [])].map(d => ({ d, st: expiryState(d, today), left: daysBetween(today, d.expiresAt) })).sort((a, b) => a.d.expiresAt.localeCompare(b.d.expiresAt));
  const late = tasks.filter(x => x.st === '지남').length, soon = tasks.filter(x => x.st === '곧').length;
  const expired = docs.filter(x => x.st === '만료').length, closing = docs.filter(x => x.st === '곧 만료').length;
  const done = (t: RecurringTask) => { hub.saveDuty({ ...t, lastDone: today }); toast(`${t.title} 완료를 저장했습니다 · 다음 기한 ${md(nextDue({ ...t, lastDone: today }, today, hub.calendar))}`, 'ok'); };

  return (
    <div className="page flat">
      <PageHead
        title="정기 업무"
        right={<button className="btn primary" onClick={() => (view === '정기 업무' ? setEditTask('new') : setEditDoc('new'))}>{view === '정기 업무' ? '+ 정기 업무' : '+ 문서 · 계약'}</button>}
      />
      <ListTabs value={view} onChange={setView} items={[{ key: '정기 업무', count: tasks.length }, { key: '문서 · 계약', count: docs.length }]} />

      {view === '정기 업무' ? (
        <>
          {tasks.length === 0 ? (
            // 빈 상태: 빈 표 · 0 요약 대신 다음 행동 하나 (오더 M)
            <EmptyState title="아직 정기 업무가 없습니다."
              action={SAMPLES.map(x => <button key={x.title} className="btn sm" onClick={() => hub.saveDuty({ ...x, id: hub.newId('duty') })}>{x.title}</button>)}>
              처음이면 아래 예시를 눌러 넣어 보세요. 넣은 뒤에도 기한 · 담당을 고치거나 지울 수 있습니다. 직접 쓰려면 오른쪽 위 "+ 정기 업무".
            </EmptyState>
          ) : <>
          <p className="summary-line">
            <span className={late ? 'over' : ''}>지남 <b>{late}</b></span>
            <span>곧 <b>{soon}</b></span>
          </p>
          <div className="table-wrap"><table className="t routine-t m-rows">
            <thead><tr><th>할 일</th><th>주기</th><th>다음 기한</th><th className="hide-m">마지막으로 한 날</th><th className="hide-m">담당</th><th /><th /></tr></thead>
            <tbody>
              {tasks.map(({ t, due, st }) => (
                <tr key={t.id} {...rowLink(() => setEditTask(t))}>
                  <td><b>{t.title}</b>{t.href && <> <Link className="tiny" href={t.href} onClick={e => e.stopPropagation()}>바로 가기</Link></>}{t.note && <div className="tiny muted">{t.note}</div>}</td>
                  <td className="small">{when(t)}</td>
                  <td className={`small m-end${st === '지남' ? ' danger-text' : st === '곧' ? ' caution-text' : ''}`}>{md(due)}{st === '지남' ? ' · 지남' : st === '곧' ? ' · 곧' : ''}</td>
                  <td className="small hide-m" data-label="마지막">{t.lastDone ? md(t.lastDone) : <span className="muted">-</span>}</td>
                  <td className="small hide-m">{t.owner ? hub.teacherName(t.owner) : <span className="muted">-</span>}</td>
                  <td className="adm-act m-line"><button className="btn sm" onClick={e => { e.stopPropagation(); done(t); }}>했음</button></td>
                  <td className="chev" aria-hidden>›</td>
                </tr>
              ))}
            </tbody>
          </table></div>
          </>}
        </>
      ) : (
        <>
          {docs.length === 0 ? (
            <EmptyState title="아직 문서 · 계약이 없습니다.">
              화재보험 · 임대차 계약 · 차량 보험 · 소방 점검처럼 만료일이 있는 것을 오른쪽 위 "+ 문서 · 계약"으로 넣으면, 만료 전(기본 30일 전)부터 홈에 뜹니다.
            </EmptyState>
          ) : <>
          <p className="summary-line">
            <span className={expired ? 'over' : ''}>만료 <b>{expired}</b></span>
            <span>곧 만료 <b>{closing}</b></span>
          </p>
          <div className="table-wrap"><table className="t routine-t m-rows">
            <thead><tr><th>문서 · 계약</th><th className="hide-m">종류</th><th>만료일</th><th>남은 날</th><th className="hide-m">담당</th><th /></tr></thead>
            <tbody>
              {docs.map(({ d, st, left }) => (
                <tr key={d.id} {...rowLink(() => setEditDoc(d))}>
                  <td><b>{d.title}</b>{d.url && <> <a className="tiny" href={d.url} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()}>문서 열기</a></>}{d.note && <div className="tiny muted">{d.note}</div>}</td>
                  <td className="small hide-m">{d.kind}</td>
                  <td className="small" data-label="만료일">{d.expiresAt}</td>
                  <td className={`small m-end${st === '만료' ? ' danger-text' : st === '곧 만료' ? ' caution-text' : ''}`}>{left < 0 ? `${-left}일 지남` : `${left}일`}</td>
                  <td className="small hide-m">{d.owner ? hub.teacherName(d.owner) : <span className="muted">-</span>}</td>
                  <td className="chev" aria-hidden>›</td>
                </tr>
              ))}
            </tbody>
          </table></div>
          </>}
        </>
      )}

      {editTask && <TaskModal t={editTask === 'new' ? null : editTask} onClose={() => setEditTask(null)} />}
      {editDoc && <DocModal d={editDoc === 'new' ? null : editDoc} onClose={() => setEditDoc(null)} />}
    </div>
  );
}

function OwnerSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const hub = useHub();
  return <label className="field">담당<select value={value} onChange={e => onChange(e.target.value)}><option value="">정하지 않음</option>{pickable(hub.teachers, todayKst(), value).map(t => <option key={t.id} value={t.id}>{optionLabel(t, todayKst())}</option>)}</select></label>;
}

function TaskModal({ t, onClose }: { t: RecurringTask | null; onClose: () => void }) {
  const hub = useHub();
  const [f, setF] = useState<RecurringTask>(t || { id: hub.newId('duty'), title: '', cadence: '매월', dueDay: 10 });
  const set = (p: Partial<RecurringTask>) => setF({ ...f, ...p });
  const save = () => { hub.saveDuty({ ...f, title: f.title.trim() }); toast('저장했습니다', 'ok'); onClose(); };
  return (
    <div className="modal-bg" onClick={backdropClose(onClose)}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <h2>{t ? '정기 업무 고치기' : '정기 업무 넣기'}</h2>
        <div className="stack">
          <label className="field">할 일<input value={f.title} onChange={e => set({ title: e.target.value })} placeholder="예: 은행 거래내역 올리기 · 월 결산" autoFocus /></label>
          <div className="grid g2">
            <label className="field">주기<select value={f.cadence} onChange={e => set({ cadence: e.target.value as Cadence, dueDay: e.target.value === '매주' ? 1 : f.dueDay, dueMonthDay: e.target.value === '매년' ? (f.dueMonthDay || '03-02') : undefined })}>{CADENCES.map(c => <option key={c}>{c}</option>)}</select></label>
            {f.cadence === '매주' ? (
              <label className="field">요일<select value={f.dueDay ?? 1} onChange={e => set({ dueDay: Number(e.target.value) })}>{WEEKDAYS.slice(1).map((w, i) => <option key={w} value={i + 1}>{w}요일</option>)}</select></label>
            ) : f.cadence === '매년' ? (
              <label className="field">날짜<input type="date" value={`2027-${f.dueMonthDay || '03-02'}`} onChange={e => set({ dueMonthDay: e.target.value.slice(5) })} /></label>
            ) : f.cadence === '쿼터' ? (
              // 쿼터 기한은 학사일정에서 정해진다: 고칠 수 없는 칸에 실제 다음 기한을 보인다
              (() => {
                const due = nextDue({ ...f, cadence: '쿼터', lastDone: t?.lastDone }, kstToday(), hub.calendar);
                // 그해 학사일정에 쿼터 개학이 없으면 월 기준(3 · 6 · 9 · 12월 말)으로 셈한다 (lib/rules.ts quarterDeadline)
                const fromCal = hub.calendar.some(e => e.start.startsWith(due.slice(0, 4)) && /쿼터 개학/.test(e.title));
                return <label className="field">기한<input readOnly value={`다음 기한 ${md(due)}`} /><span className="tiny muted">{fromCal ? '학사일정의 쿼터 기간 기준 (방학 전날)' : `${due.slice(0, 4)}년 학사일정에 쿼터가 없어 월 말 기준`}</span></label>;
              })()
            ) : (
              <label className="field">날짜 (비우면 말일)<input inputMode="numeric" value={f.dueDay ?? ''} onChange={e => { const v = Number(e.target.value.replace(/[^\d]/g, '')); set({ dueDay: v ? Math.min(31, v) : undefined }); }} placeholder="말일" /></label>
            )}
          </div>
          <OwnerSelect value={f.owner || ''} onChange={v => set({ owner: v || undefined })} />
          <label className="field">메모<input value={f.note || ''} onChange={e => set({ note: e.target.value || undefined })} /></label>
        </div>
        <div className="row modal-actions">
          {t && <button className="btn ghost-danger" onClick={async () => { if (await ask(askRemove(`"${t.title}"`))) { hub.removeDuty(t.id); onClose(); } }}>삭제</button>}
          <span className="grow" />
          <button className="btn" onClick={onClose}>취소</button>
          <button className="btn primary" disabled={!f.title.trim()} onClick={save}>저장</button>
        </div>
      </div>
    </div>
  );
}

function DocModal({ d, onClose }: { d: SchoolDocument | null; onClose: () => void }) {
  const hub = useHub();
  const [f, setF] = useState<SchoolDocument>(d || { id: hub.newId('doc'), title: '', kind: '보험', expiresAt: '', remindDays: 30 });
  const set = (p: Partial<SchoolDocument>) => setF({ ...f, ...p });
  const ok = f.title.trim() && /^\d{4}-\d{2}-\d{2}$/.test(f.expiresAt);
  const save = () => { hub.saveDocument({ ...f, title: f.title.trim() }); toast('저장했습니다', 'ok'); onClose(); };
  return (
    <div className="modal-bg" onClick={backdropClose(onClose)}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <h2>{d ? '문서 · 계약 고치기' : '문서 · 계약 넣기'}</h2>
        <div className="stack">
          <div className="grid g2">
            <label className="field">이름<input value={f.title} onChange={e => set({ title: e.target.value })} placeholder="예: 화재보험" autoFocus /></label>
            <label className="field">종류<select value={f.kind} onChange={e => set({ kind: e.target.value as SchoolDocument['kind'] })}>{DOC_KINDS.map(k => <option key={k}>{k}</option>)}</select></label>
          </div>
          <div className="grid g2">
            <label className="field">만료일<input type="date" value={f.expiresAt} onChange={e => set({ expiresAt: e.target.value })} /></label>
            <label className="field">며칠 전부터 알릴까요<input inputMode="numeric" value={f.remindDays ?? 30} onChange={e => set({ remindDays: Number(e.target.value.replace(/[^\d]/g, '')) || 0 })} /></label>
          </div>
          <OwnerSelect value={f.owner || ''} onChange={v => set({ owner: v || undefined })} />
          <label className="field">문서 링크 (드라이브 등)<input value={f.url || ''} onChange={e => set({ url: e.target.value || undefined })} placeholder="https://" /></label>
          <label className="field">메모<input value={f.note || ''} onChange={e => set({ note: e.target.value || undefined })} placeholder="예: 갱신 담당 보험사 연락처" /></label>
        </div>
        <div className="row modal-actions">
          {d && <button className="btn ghost-danger" onClick={async () => { if (await ask(askRemove(`"${d.title}"`))) { hub.removeDocument(d.id); onClose(); } }}>삭제</button>}
          <span className="grow" />
          <button className="btn" onClick={onClose}>취소</button>
          <button className="btn primary" disabled={!ok} onClick={save}>저장</button>
        </div>
      </div>
    </div>
  );
}
