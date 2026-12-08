'use client';
import Link from 'next/link';
import { financeOf, useHub } from '@/lib/store';
import { useAuth } from '@/lib/auth';
import { can } from '@/lib/permissions';
import { today as kstToday, QUARTER_LABEL, guidanceCount, lateDishes, quarterOf, stageFor, won } from '@/lib/rules';
import { isNoClassDay } from '@/lib/weeks';
import { fmtRange, upcoming } from '@/lib/calendar';
import { periodLabel, periodOf } from '@/lib/reports';
import { Badge } from '@/components/ui';
import CadenceTodos from '@/components/CadenceTodos';
import { unpaidInvoices } from '@/lib/finance';
import { openRequests } from '@/lib/interviewRequest';
import { stageOf } from '@/lib/admission';
import { dueSoon, expiring } from '@/lib/recurring';
import { leaveTodos } from '@/lib/staff';
import { kpiTodos } from '@/lib/kpiTodos';
import { isMoreHref } from '@/lib/menu';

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
  // 결재 대기는 회계 권한자에게만
  const waitingPurchase = can(auth.me, 'accounting') ? hub.purchases.filter(p => p.status === '신청') : [];
  const pendingAccounts = can(auth.me, 'admin') ? auth.accounts.filter(a => a.status === '대기').length : 0;
  // 재무 (회계 권한): 미납 학생 · 확인할 입금
  const fin = financeOf(hub);
  const money = can(auth.me, 'accounting') ? {
    unpaid: new Set(unpaidInvoices(fin.invoices, today).map(i => i.studentId)).size,
    toCheck: fin.bankTx.filter(t => t.inAmount > 0 && !t.link).length,
  } : null;

  // 할 일 범위: 전체 재학생 (담임 제도 없앰, 오더 Z 2026-12-08 — 교사 2명이 모든 학생을 함께 본다)
  // 주간 계획 피드백은 할 일로 세지 않는다: 학생이 쓰는 계획이고 교사는 필요할 때 점검만 (오더 M, 하윤 2026-12-07)
  const planStudents = active;
  const kpi = kpiTodos(hub.quarterKpis || [], planStudents, hub.calendar || [], today, hub.interviewRequests || []);
  const todos: { label: string; href: string; n: number; tone?: 'red' | 'gold' }[] = [
    // 월간 일지: 매달 1~10일에 지난달 일지를 아직 보내지 않은 학생
    ...(Number(today.slice(8, 10)) <= 10 ? [{ label: '지난달 월간 일지 보내기', href: '/students/monthly', n: planStudents.filter(s => (hub.monthlyLogs || []).find(l => l.studentId === s.id && l.month === prevMonth(today))?.status !== '발송').length }] : []),
    // 쿼터 KPI (묶음 K5): 상태 기준. 검토 대기는 늘, 안 쓴 학생은 마감 창 전까지, 발표 평가는 마감 제출이 있을 때, 마감 안 함은 쿼터 마지막 주
    // 안 쓴 학생: 마감 창 전까지 센다. 첫 주가 지나면 빨강 "아직 없는" (KPI는 쿼터 초 필수, 오더 Q)
    { label: kpi.late ? '쿼터 KPI 아직 없는 학생' : '쿼터 KPI 안 쓴 학생', href: '/students/kpi?tab=missing', n: kpi.missing, ...(kpi.late ? { tone: 'red' as const } : {}) },
    // KPI 검토 · 발표 평가 · 돌아보기 확인 한 줄 (manager 12:22 · 12:40): KPI 화면 "지금 할 일"과 같은 목록(lib/kpiTodos kpiNow)의 길이
    { label: '쿼터 KPI · 돌아보기 확인', href: '/students/kpi?tab=review', n: kpi.confirm, tone: 'gold' },
    { label: '쿼터 KPI 마감 안 한 학생', href: '/students/kpi?tab=notClosed', n: kpi.notClosed },
    // 입학: 상담 잡을 문의 · 입학 처리할 합격 (체험 중인 학생은 기다리는 중이라 세지 않는다)
    // 정기 업무 · 문서 만료 (지난 것 + 곧 다가오는 것)
    { label: '정기 업무', href: '/admin/routine', n: dueSoon(hub.duties || [], today, hub.calendar).length },
    // 이직 예정 교직원: 예정일 14일 전부터(지나도 계속) 시간표 · 정기 업무가 남아 있으면 관리자에게 (오더 S)
    ...(can(auth.me, 'admin') ? [{ label: '이직 예정 교직원의 시간표 · 정기 업무 넘기기', href: '/admin/staff', n: leaveTodos(hub.teachers, hub, today).length, tone: 'gold' as const }] : []),
    { label: '만료 다가오는 문서', href: '/admin/routine', n: expiring(hub.documents || [], today).length },
    { label: '입학 문의 · 합격 처리', href: '/students/admission', n: hub.students.filter(x => { const st = stageOf(x); return st === '문의' || st === '합격'; }).length },
    // 증명서 승인 대기 (오더 C): 학생 신청은 교직원 모두, 관리자는 교직원 본인 신청까지
    { label: '증명서 신청 승인 대기', href: '/admin/certificates', n: (hub.certRequests || []).filter(r => r.status === '신청' && (r.studentId || can(auth.me, 'admin'))).length, tone: 'gold' },
    { label: '학생 자기 평가 · 면담 신청', href: '/records/interviews', n: openRequests(hub.interviewRequests).filter(r => planStudents.some(s => s.id === r.studentId)).length, tone: 'gold' },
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
          <h2>지금 처리할 일</h2>
          {now.length || dishes.length ? (
            <ul className="todo">
              {now.map(t => (
                <li key={t.label}><Link href={t.href}>{t.label}</Link><Badge tone={t.tone || 'line'}>{t.n}</Badge></li>
              ))}
              {dishes.length > 0 && <li><span>오늘 저녁 설거지 (지각, 별표 8)</span><span className="small muted">{dishes.map(id => hub.students.find(s => s.id === id)?.name).join(', ')}</span></li>}
            </ul>
          ) : <p className="muted">지금 바로 처리할 일은 없어요. 아래 주기별 할 일을 확인하세요.</p>}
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

      <CadenceTodos students={active} today={today} scope="전체 재학생" />

    </div>
  );
}
