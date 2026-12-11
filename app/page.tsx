'use client';
import Link from 'next/link';
import { financeOf, useHub } from '@/lib/store';
import { useAuth } from '@/lib/auth';
import { can } from '@/lib/permissions';
import { today as kstToday, QUARTER_LABEL, guidanceCount, lateDishes, quarterOf, stageFor, won } from '@/lib/rules';
import { isNoClassDay } from '@/lib/weeks';
import { fmtRange, upcoming } from '@/lib/calendar';
import { periodLabel, periodOf } from '@/lib/reports';
import { Badge, EmptyState } from '@/components/ui';
import CadenceTodos from '@/components/CadenceTodos';
import { unpaidInvoices } from '@/lib/finance';
import { requestRows } from '@/components/StudentRequests';
import { stepOf, trialDue } from '@/lib/admissionFlow';
import { dueSoon, expiring } from '@/lib/recurring';
import { leaveTodos } from '@/lib/staff';
import { kpiTodos } from '@/lib/kpiTodos';
import { planMissing } from '@/lib/studyPlan';
import { isMoreHref } from '@/lib/menu';
import { MONTHLY_ON } from '@/lib/monthlySwitch';
import { HOMEROOM_ON, myHomeroomStudents, scopeStudents } from '@/lib/homeroom';

const prevMonth = (d: string) => { const x = new Date(`${d.slice(0, 7)}-01T00:00:00`); x.setMonth(x.getMonth() - 1); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`; };

const DOW = ['일', '월', '화', '수', '목', '금', '토'];

export default function Dashboard() {
  const hub = useHub();
  const auth = useAuth();
  const today = kstToday();
  const period = periodOf(today);
  const active = hub.students.filter(s => s.status === '재학');

  // 학습 진도 보고서
  const reports = hub.reports.filter(r => r.period === period);
  const reportDone = reports.filter(r => r.status !== '작성중').length;
  const noReport = active.filter(s => !reports.some(r => r.studentId === s.id));

  // 출석
  const day = hub.attendance[today] || {};
  const checked = active.filter(s => day[s.id]).length;
  const absent = active.filter(s => day[s.id]?.status === '결석').length;
  const late = active.filter(s => day[s.id]?.status === '지각').length;

  // 지도 면담 대기 (제33조)
  const pendingGuidance = active.flatMap(s => {
    const n = guidanceCount(hub.records, s.id);
    if (!n) return [];
    const st = stageFor(n)!;
    const done = hub.records.some(r => r.studentId === s.id && r.type === 'interview' && r.data.kind === '지도' && Number(r.data.step) === st.step);
    return done ? [] : [{ s, st }];
  });
  // 결재 대기는 회계 권한자에게만 (담임 홈에는 학생 일만)
  const waitingPurchase = can(auth.me, 'accounting') ? hub.purchases.filter(p => p.status === '신청') : [];
  const pendingAccounts = can(auth.me, 'accounts') ? auth.accounts.filter(a => a.status === '대기').length : 0;
  // 재무 (회계 권한): 미납 학생 · 확인할 입금
  const fin = financeOf(hub);
  const money = can(auth.me, 'accounting') ? {
    unpaid: new Set(unpaidInvoices(fin.invoices, today).map(i => i.studentId)).size,
    toCheck: fin.bankTx.filter(t => t.inAmount > 0 && !t.link).length,
  } : null;

  // 할 일 범위: 담임이면 내 담임 학생만 (월간 일지 · 쿼터 KPI · 자기 평가 신청)
  // 주간 계획 피드백은 할 일로 세지 않는다: 학생이 쓰는 계획이고 교사는 필요할 때 점검만 (오더 M, 2026-12-07).
  // 다만 작성 기간이 끝났는데 그 주 계획이 없는 학생은 센다 (B-63 「주간 계획 미작성」, lib/studyPlan planMissing)
  // 담임 스위치가 꺼져 있으면(오더 Z) 늘 전체 재학생
  const planStudents = scopeStudents(active, auth.me?.teacherId, hub.students);
  const kpi = kpiTodos(hub.quarterKpis || [], planStudents, hub.calendar || [], today, hub.interviewRequests || []);
  const todos: { label: string; href: string; n: number; tone?: 'red' | 'gold' }[] = [
    // 월간 일지: 스위치가 켜져 있을 때만(B-70, lib/monthlySwitch.ts), 매달 1~10일에 지난달 일지를 아직 보내지 않은 학생 (담임이면 내 담임만)
    ...(MONTHLY_ON && Number(today.slice(8, 10)) <= 10 ? [{ label: '지난달 월간 일지 보내기', href: '/students/monthly', n: planStudents.filter(s => (hub.monthlyLogs || []).find(l => l.studentId === s.id && l.month === prevMonth(today))?.status !== '발송').length }] : []),
    // 쿼터 KPI (묶음 K5): 상태 기준. 검토 대기는 늘, 안 쓴 학생은 마감 창 전까지, 발표 평가는 마감 제출이 있을 때, 마감 안 함은 쿼터 마지막 주
    // 안 쓴 학생: 마감 창 전까지 센다. 첫 주가 지나면 빨강 "아직 없는" (KPI는 쿼터 초 필수, 오더 Q)
    { label: kpi.late ? '쿼터 성장 목표 아직 없는 학생' : '쿼터 성장 목표 안 쓴 학생', href: '/students/kpi?tab=missing', n: kpi.missing, ...(kpi.late ? { tone: 'red' as const } : {}) },
    // KPI 검토 · 발표 평가 · 돌아보기 확인 한 줄 (manager 12:22 · 12:40): KPI 화면 "지금 할 일"과 같은 목록(lib/kpiTodos kpiNow)의 길이
    { label: '쿼터 성장 목표 · 돌아보기 확인', href: '/students/kpi?tab=review', n: kpi.confirm, tone: 'gold' },
    { label: '쿼터 성장 목표 마감 안 한 학생', href: '/students/kpi?tab=notClosed', n: kpi.notClosed },
    // 입학 절차 (오더 AA): 입학 절차 중인 학생 모두(문의 ~ 입학), 각자 다음 할 일은 입학 화면 줄의 단추
    // 정기 업무 · 문서 만료 (지난 것 + 곧 다가오는 것)
    { label: '주간 계획 미작성', href: '/students/plans?state=미제출', n: planMissing(hub.studyPlans, planStudents, today, d => isNoClassDay(hub.calendar, d)).length, tone: 'gold' },
    { label: '정기 업무', href: '/admin/routine', n: dueSoon(hub.duties || [], today, hub.calendar).length },
    // 이직 예정 교직원: 예정일 14일 전부터(지나도 계속) 담임 · 시간표 · 정기 업무가 남아 있으면 관리자에게 (오더 S)
    ...(can(auth.me, 'admin') ? [{ label: HOMEROOM_ON ? '이직 예정 교직원의 담임 · 시간표 넘기기' : '이직 예정 교직원의 시간표 · 정기 업무 넘기기', href: '/admin/staff', n: leaveTodos(hub.teachers, hub, today).length, tone: 'gold' as const }] : []),
    { label: '만료 다가오는 문서', href: '/admin/routine', n: expiring(hub.documents || [], today).length },
    { label: '입학 절차 진행', href: '/students/admission', n: hub.students.filter(x => !!stepOf(x, hub.forms)).length },
    // 체험 입학 진단(별지 2): 체험 마지막 주부터, 완료 전까지 (오더 AE 가). 한 명이면 그 학생의 진단으로 바로
    ...(() => { const due = hub.students.filter(x => trialDue(x, hub.forms, today)); return [{ label: '체험 입학 진단 (별지 2)', href: due.length === 1 ? `/students/${due[0].id}?form=trial` : '/students/admission', n: due.length, tone: 'gold' as const }]; })(),
    // 증명서 승인 대기 (오더 C): 학생 신청은 교직원 모두, 관리자는 교직원 본인 신청까지
    { label: '증명서 요청 승인 대기', href: '/admin/certificates', n: (hub.certRequests || []).filter(r => r.status === '신청' && (r.studentId || can(auth.me, 'admin'))).length, tone: 'gold' },
    { label: '학생 요청', href: '/records/interviews?tab=requests', n: requestRows(hub.interviewRequests, hub.certRequests, hub.quarterKpis).filter(x => x.status === '대기' && x.kind !== '증명서 요청' && planStudents.some(s => s.id === x.sid)).length, tone: 'gold' },
    { label: `${periodLabel(period)} 학습 진도 보고서 작성 전`, href: '/reports', n: noReport.length + (reports.length - reportDone), tone: 'gold' },
    // 수업 없는 날(주말 · 휴일 · 방학)에는 출석 할 일을 띄우지 않는다
    { label: '오늘 출석 미기록', href: '/records/attendance', n: isNoClassDay(hub.calendar, today) ? 0 : active.length - checked, tone: 'gold' },
    { label: '지도 면담 대기 (제33조)', href: '/records/interviews', n: pendingGuidance.length, tone: 'red' },
    { label: '구입 신청 결재 대기', href: '/admin/accounting/approve', n: waitingPurchase.length },
    ...(pendingAccounts ? [{ label: '가입 승인 대기', href: '/admin/users', n: pendingAccounts, tone: 'red' as const }] : []),
    ...(money ? [
      { label: '미납 학생', href: '/admin/finance', n: money.unpaid, tone: 'red' as const },
      { label: '확인할 입금', href: '/admin/finance', n: money.toCheck, tone: 'gold' as const },
    ] : []),
  ];
  const d = new Date(today);

  // 담임 계정: 내 담임 학생의 할 일 — 담임 스위치를 켰을 때만 (lib/homeroomSwitch.ts, 정기 면담은 제35조 제2항 제4호)
  const me = auth.me?.teacherId;
  const q = quarterOf(today);
  const mine = myHomeroomStudents(active, me);
  const myTodos = mine.map(s => {
    const r = reports.find(x => x.studentId === s.id);
    const items: { label: string; href: string; tone: 'gold' | 'red' }[] = [];
    if (!r || r.status === '작성중') items.push({ label: r ? '진도 보고서 작성 중' : '진도 보고서 미작성', href: '/reports', tone: 'gold' });
    if (!day[s.id]) items.push({ label: '오늘 출석', href: '/records/attendance', tone: 'gold' });
    if (!hub.records.some(x => x.studentId === s.id && x.type === 'interview' && x.data.kind === '정기' && quarterOf(x.date) === q && x.date.startsWith(today.slice(0, 4))))
      items.push({ label: `${q}쿼터 정기 면담`, href: '/records/interviews', tone: 'gold' });
    const g = pendingGuidance.find(x => x.s.id === s.id);
    if (g) items.push({ label: `지도 면담 ${g.st.step}단계`, href: '/records/interviews', tone: 'red' });
    return { s, items };
  }).sort((a, b) => Number(b.items.some(i => i.tone === 'red')) - Number(a.items.some(i => i.tone === 'red')) || b.items.length - a.items.length);
  // 모두 같은 할 일(급한 것 없이)이면 학생 줄 대신 요약 한 줄
  const sig = (items: { label: string }[]) => items.map(i => i.label).join('|');
  const allSame = myTodos.length > 1 && myTodos.every(x => !x.items.some(i => i.tone === 'red') && sig(x.items) === sig(myTodos[0].items));

  // 주기별 할 일(출석 · 진도 보고서 등)과 겹치지 않는, 지금 처리할 일만 (0건은 숨김)
  // 지금 처리할 일 = 오늘 할 것과 기다리는 것 (진도 보고서처럼 쿼터 단위 일은 아래 주기별 할 일에만)
  const pending0 = todos.filter(t => t.n > 0 && t.href !== '/reports');
  // 보조 화면(월간 일지 · 정기 업무 · 만료 문서 …, lib/menu.ts more)에 딸린 할 일은 "그 밖의 할 일"로 접는다. 재무 · 계정은 제 탭이라 앞에 (오더 M 재정정).
  // 빨간 할 일(지도 면담 · 가입 승인)은 어디 화면이든 앞에 둔다
  const now = pending0.filter(t => t.tone === 'red' || !isMoreHref(t.href));
  const other = pending0.filter(t => !now.includes(t));
  const dishes = lateDishes(hub.records, today);

  return (
    <div className="page flat">
      <div className="dash-head">
        <div>
          <h1>안녕하세요, {auth.me?.name}님</h1>
          <p>{today} ({DOW[d.getDay()]}) · {QUARTER_LABEL[quarterOf(today)]}</p>
        </div>
      </div>

      <p className="summary-line dash-summary">
        <Link href="/students">재학생 <b>{active.length}</b>명</Link>
        {checked > 0 && <Link href="/records/attendance">오늘 결석 <b>{absent}</b> · 지각 <b>{late}</b></Link>}
        {waitingPurchase.length > 0 && <Link href="/admin/accounting/approve">결재 대기 <b>{waitingPurchase.length}</b>건 · {won(waitingPurchase.reduce((x, p) => x + p.amount, 0))}</Link>}
      </p>

      <div className="dash-grid">
        <div className="card dash-box">
          <h2>처리할 일</h2>
          {now.length || dishes.length ? (
            <ul className="todo">
              {now.map(t => (
                <li key={t.label}><Link href={t.href}>{t.label}</Link><Badge tone={t.tone || 'line'}>{t.n}</Badge></li>
              ))}
              {dishes.length > 0 && <li><span>오늘 저녁 설거지 (지각, 별표 8)</span><span className="small muted">{dishes.map(id => hub.students.find(s => s.id === id)?.name).join(', ')}</span></li>}
            </ul>
          ) : <EmptyState size="sm">바로 처리할 일이 없습니다. 아래 주기별 할 일을 확인해 주세요.</EmptyState>}
          {other.length > 0 && (
            <details className="todo-other">
              <summary>그 밖의 할 일 <b>{other.reduce((a, t) => a + t.n, 0)}</b>건 <span className="muted">· {other.map(t => `${t.label} ${t.n}`).join(' · ')}</span></summary>
              <ul className="todo">{other.map(t => <li key={t.label}><Link href={t.href}>{t.label}</Link><Badge tone={t.tone || 'line'}>{t.n}</Badge></li>)}</ul>
            </details>
          )}
          {pendingGuidance.length > 0 && (
            <p className="small muted" style={{ marginTop: 8 }}>지도 면담: {pendingGuidance.map(({ s, st }) => `${s.name}(${st.step}단계)`).join(', ')}</p>
          )}
        </div>

        <div className="card dash-line">
          <div className="spread"><h2>다가오는 학사일정</h2><Link className="small" href="/admin/calendar">전체 보기</Link></div>
          <ul className="events">
            {upcoming(today, 7, hub.calendar).map(e => (
              <li key={e.start + e.title}>
                <span className="when">{fmtRange(e)}</span>
                <span className={`kind k-${e.kind}`}>{e.kind}</span>
                <span>{e.title}{e.note && <span className="tiny muted"> · {e.note}</span>}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {HOMEROOM_ON && me && (
        <div className="card dash-line my-students">
          <div className="spread"><h2>내 담임 학생 {mine.length}명</h2><Link className="small" href="/students">학생 명단</Link></div>
          {mine.length === 0 ? <EmptyState size="sm">담임 학생이 없습니다. 학생 명단이나 교직원 화면에서 담임을 배정하세요.</EmptyState> : (
            allSame ? (
              <p className="my-todo-line small">{myTodos[0].items.length ? <>{mine.length}명 모두 <TodoLinks items={myTodos[0].items} /></> : <span className="muted">{mine.length}명 모두 할 일 없음</span>}</p>
            ) : (
            <ul className="todo">
              {myTodos.map(({ s, items }) => (
                <li key={s.id}>
                  <Link href={`/students/${s.id}`}><b>{s.name}</b> <span className="tiny muted">{s.classGroup}</span></Link>
                  <span className="my-todo-line small">{items.length ? <TodoLinks items={items} /> : <span className="muted">할 일 없음</span>}</span>
                </li>
              ))}
            </ul>
            )
          )}
        </div>
      )}

      <CadenceTodos students={mine.length ? mine : active} today={today} scope={mine.length ? '내 담임 학생' : '전체 재학생'} />

      {HOMEROOM_ON && !me && can(auth.me, 'accounts') && (
        <p className="small muted">이 계정과 이어진 교직원을 찾지 못했습니다. <Link href="/admin/staff">교직원 화면</Link>에서 계정을 연결하면 내 담임 학생의 할 일이 먼저 나옵니다.</p>
      )}
    </div>
  );
}

/** 담임 학생 할 일: 알약 대신 회색 글자 링크 한 줄, 급한 것(지도 면담)만 빨간 글자 */
function TodoLinks({ items }: { items: { label: string; href: string; tone: 'gold' | 'red' }[] }) {
  return <>{items.map((i, n) => <span key={i.label}>{n > 0 && <span className="muted"> · </span>}<Link href={i.href} className={i.tone === 'red' ? 'todo-link urgent' : 'todo-link'}>{i.label}</Link></span>)}</>;
}
