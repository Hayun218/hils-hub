'use client';
// 주간 계획 (교사, 점검용): 학생이 쓰는 자기주도 학습 주간 계획을 교사가 필요할 때 본다. 피드백은 선택 (오더 M, 하윤 2026-12-07: 교사 업무가 늘지 않게).
// 학생은 학생 화면 "계획"에서 과목별 할 일을 적고 끝낼 때마다 체크한다. 여기서는 진도(끝낸 줄/전체)와 돌아보기를 본다.
// 학생 줄을 누르면 그 학생의 주차별 표(학생 화면과 같은 부품, components/PlanWeeks): 펼친 주에서 피드백 · 잠긴 주 잠금 해제 (B-61).
import { Suspense, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { PlanView, PlanWeekTable } from '@/components/PlanWeeks';
import { isNoClassDay, md } from '@/lib/weeks';
import { useHub } from '@/lib/store';
import { useAuth } from '@/lib/auth';
import { today, gradeLabel } from '@/lib/rules';
import { addDays, mondayOf, nextClassDay, planProgress, planState, planWindow, type PlanState } from '@/lib/studyPlan';
import { CLASS_OPTIONS, FilterBar, FilterChips, ListTabs, PageHead, Select, PageLoading } from '@/components/ui';
import { rowLink } from '@/components/ui';
import { toast } from '@/lib/toast';
import { hrText, myHomeroomStudents } from '@/lib/homeroom';

const shift = (d: string, n: number) => {
  const x = new Date(`${d}T00:00:00`); x.setDate(x.getDate() + n);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
};
const STATES: (PlanState | '전체')[] = ['전체', '미제출', '진행', '돌아보기', '피드백 완료'];
/** 화면 이름: 피드백은 선택이라 "피드백 완료"(해야 할 일처럼 읽힘) 대신 "확인함" (저장 값은 그대로) */
const SHOWN: Partial<Record<PlanState | '전체', string>> = { '피드백 완료': '확인함' };

export default function Page() {
  return <Suspense fallback={<PageLoading />}><PlansPage /></Suspense>;
}

function PlansPage() {
  const params = useSearchParams();
  const hub = useHub();
  const auth = useAuth();
  const thisWeek = mondayOf(today());
  const weeks = useMemo(() => Array.from({ length: 8 }, (_, i) => shift(thisWeek, -7 * i)), [thisWeek]);
  const [week, setWeek] = useState(thisWeek);
  const myId = auth.me?.teacherId;
  const hasMine = myHomeroomStudents(hub.students, myId).length > 0; // 담임 스위치가 꺼져 있으면 늘 false (오더 Z)
  // ?student=로 들어오면(쿼터 KPI 검토 창의 "주간 계획 보기") 그 학생을 연 채로, 반은 전체
  const initial = params.get('student');
  const [cls, setCls] = useState(hasMine && !initial ? '내 담임' : '전체');
  // ?state=미제출로 들어오면(홈 할 일 「주간 계획 미작성」, B-63) 그 탭으로 연다
  const stateParam = params.get('state') as PlanState | null;
  const [state, setState] = useState<PlanState | '전체'>(stateParam && STATES.includes(stateParam) ? stateParam : '전체');
  const [openId, setOpenId] = useState<string | null>(initial);

  const students = hub.students
    .filter(s => s.status === '재학' && (cls === '전체' || (cls === '내 담임' ? s.homeroom === myId : s.classGroup === cls)))
    .sort((a, b) => b.birthYear - a.birthYear || a.name.localeCompare(b.name));
  const planOf = (sid: string) => (hub.studyPlans || []).find(p => p.studentId === sid && p.week === week);
  const rows = students.map(s => ({ s, p: planOf(s.id), st: planState(planOf(s.id)) }));
  const count = (x: PlanState) => rows.filter(r => r.st === x).length;
  const shown = rows.filter(r => state === '전체' || r.st === state);
  const open = openId ? hub.students.find(s => s.id === openId) : undefined;

  return (
    <div className="page flat">
      <PageHead
        title="주간 계획"
      />
      {open ? <StudentWeeks sid={open.id} week={week} students={students.some(s => s.id === open.id) ? students : [open, ...students]} onPick={setOpenId} onBack={() => setOpenId(null)} /> : <>
      <div className="report-bar">
        <Select title="주" value={week} onChange={v => { setWeek(v); setOpenId(null); }} options={weeks.map(w => ({ value: w, label: `${w.slice(5).replace('-', '/')} 주${w === thisWeek ? ' (현재)' : ''}` }))} />
        <p className="summary-line">
          <span>낸 학생 <b>{rows.length - count('미제출')}</b> / {rows.length}</span>
        </p>
      </div>
      <ListTabs value={state} onChange={setState} items={STATES.map(x => ({ key: x, label: SHOWN[x] || x, count: x === '전체' ? rows.length : count(x) }))} />
      <FilterBar><FilterChips label="반" options={hasMine ? ['내 담임', ...CLASS_OPTIONS] : (CLASS_OPTIONS as readonly string[])} value={cls} onChange={setCls} /></FilterBar>

        <div className="table-wrap"><table className="t m-rows">
          <thead><tr><th>이름</th><th>할 일</th><th>진도</th><th>돌아보기</th><th>상태</th><th /></tr></thead>
          <tbody>
            {shown.map(({ s, p, st }) => {
              const pr = planProgress(p);
              return (
                <tr key={s.id} {...rowLink(() => { setOpenId(s.id); window.scrollTo(0, 0); })}>
                  <td><b>{s.name}</b> <span className="tiny muted">{[gradeLabel(s.birthYear), s.classGroup].filter(Boolean).join(' · ')}</span></td>
                  <td className="small">{p ? ((p.items || []).map(i => i.subject).filter(Boolean).join(' · ') || (p.goals.split('\n')[0] || '')) : null}</td>
                  <td className="num" data-label="진도">{pr.total ? `${pr.done}/${pr.total}` : ''}</td>
                  <td className="small" data-label="돌아보기">{p?.reflection ? '씀' : null}</td>
                  <td className="small m-end">{st === '미제출' ? <span className="muted">미제출</span> : SHOWN[st] || st}</td>
                  <td className="chev" aria-hidden>›</td>
                </tr>
              );
            })}
            {shown.length === 0 && <tr><td colSpan={6} className="empty-cell">{rows.length ? '이 상태의 학생이 없습니다.' : '조건에 맞는 학생이 없습니다. 반을 바꿔 보세요.'}</td></tr>}
          </tbody>
        </table></div>

      </>}
    </div>
  );
}

/** 학생 한 명의 주차별 표 (학생 화면과 같은 부품): 학생 고르기 + 표, 펼친 주에서 피드백 · 다시 열기 */
function StudentWeeks({ sid, week, students, onPick, onBack }: { sid: string; week: string; students: { id: string; name: string }[]; onPick: (id: string) => void; onBack: () => void }) {
  const hub = useHub();
  const plans = (hub.studyPlans || []).filter(p => p.studentId === sid);
  return (
    <>
      <div className="report-bar">
        <Select title="학생" value={sid} onChange={onPick} options={students.map(s => ({ value: s.id, label: s.name }))} />
        <button type="button" className="btn sm" onClick={onBack}>목록</button>
        <Link className="btn sm" href={`/students/${sid}`}>학생 상세</Link>
      </div>
      <PlanWeekTable key={sid} plans={plans} current={mondayOf(today())} initialOpen={week} summary>
        {(w, p) => <WeekPanel key={`${sid}-${w}`} sid={sid} week={w} />}
      </PlanWeekTable>
    </>
  );
}

function WeekPanel({ sid, week }: { sid: string; week: string }) {
  const hub = useHub();
  const auth = useAuth();
  const p = (hub.studyPlans || []).find(x => x.studentId === sid && x.week === week);
  const [fb, setFb] = useState(p?.feedback || '');
  const t = today();
  const noClass = (d: string) => isNoClassDay(hub.calendar, d);
  const w = planWindow(week, t, noClass, p);
  const locked = t > w.locksAt; // 작성 기간이 끝난 주 (잠금 해제 중이면 「잠금」)
  const reopen = () => {
    const until = nextClassDay(addDays(t, 1), noClass);
    const base = p || { id: `sp${Date.now().toString(36)}`, studentId: sid, week, items: [], goals: '', reading: '', reflection: '', updatedAt: '' };
    hub.saveStudyPlan({ ...base, reopenUntil: until });
    toast(`${md(until)}까지 잠금을 해제했습니다`, 'ok');
  };
  const relock = () => { if (p) { const { reopenUntil: _r, ...rest } = p; hub.saveStudyPlan(rest); toast('잠금했습니다', 'ok'); } };
  return (
    <div className="pw-view">
      <PlanView plan={p} showFeedback={false} />
      {locked && <div className="row">
        {w.reopened
          ? <><span className="small">잠금 해제 · {md(p!.reopenUntil!)}까지</span><button type="button" className="btn sm" onClick={relock}>잠금</button></>
          : <><span className="small muted">잠김 · 학생은 할 일 체크와 추가만</span><button type="button" className="btn sm" onClick={reopen}>잠금 해제</button></>}
      </div>}
      {p && <>
        <label className="field">
          <span>{hrText('담임 교사', '교사')} 피드백 <span className="tiny muted">선택 · 남기면 학생 화면에 그대로 보입니다</span></span>
          <textarea className="input" rows={3} value={fb} onChange={e => setFb(e.target.value)} placeholder="잘한 것 한 가지, 다음 주에 바꿀 것 한 가지" />
        </label>
        <div className="row">
          <button className="btn" disabled={!fb.trim() || fb === (p.feedback || '')} onClick={() => {
            hub.saveStudyPlan({ ...p, feedback: fb.trim(), feedbackBy: auth.me?.teacherId || auth.me?.name });
            toast('피드백을 저장했습니다', 'ok');
          }}>피드백 저장</button>
        </div>
      </>}
    </div>
  );
}
