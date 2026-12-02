'use client';
import Link from 'next/link';
import { financeOf, useHub } from '@/lib/store';
import { useAuth } from '@/lib/auth';
import { can } from '@/lib/permissions';
import { DEMO_TODAY, QUARTER_LABEL, guidanceCount, lateDishes, quarterOf, stageFor, won } from '@/lib/rules';
import { fmtRange, upcoming } from '@/lib/calendar';
import { periodLabel, periodOf } from '@/lib/reports';
import { Badge } from '@/components/ui';
import CadenceTodos from '@/components/CadenceTodos';
import { unpaidInvoices } from '@/lib/finance';

const DOW = ['일', '월', '화', '수', '목', '금', '토'];

export default function Dashboard() {
  const hub = useHub();
  const auth = useAuth();
  const today = DEMO_TODAY;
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
  const waitingPurchase = hub.purchases.filter(p => p.status === '신청');
  const pendingAccounts = can(auth.me, 'admin') ? auth.accounts.filter(a => a.status === '대기').length : 0;
  // 재무 (회계 권한): 미납 학생 · 확인할 입금
  const fin = financeOf(hub);
  const money = can(auth.me, 'accounting') ? {
    unpaid: new Set(unpaidInvoices(fin.invoices, today).map(i => i.studentId)).size,
    toCheck: fin.bankTx.filter(t => t.inAmount > 0 && !t.link).length,
  } : null;

  const todos: { label: string; href: string; n: number; tone?: 'red' | 'gold' }[] = [
    { label: `${periodLabel(period)} 학습 진도 보고서 작성 전`, href: '/reports', n: noReport.length + (reports.length - reportDone), tone: 'gold' },
    { label: '오늘 출석 미기록', href: '/records/attendance', n: active.length - checked, tone: 'gold' },
    { label: '지도 면담 대기 (제33조)', href: '/records/interviews', n: pendingGuidance.length, tone: 'red' },
    { label: '구입 신청 결재 대기', href: '/admin/accounting', n: waitingPurchase.length },
    ...(pendingAccounts ? [{ label: '가입 승인 대기', href: '/admin/users', n: pendingAccounts, tone: 'red' as const }] : []),
    ...(money ? [
      { label: '미납 학생', href: '/admin/finance', n: money.unpaid, tone: 'red' as const },
      { label: '확인할 입금', href: '/admin/finance', n: money.toCheck, tone: 'gold' as const },
    ] : []),
  ];
  const d = new Date(today);

  // 담임 계정: 내 담임 학생의 할 일 (제35조 제3항: 월 1회 모임, 쿼터마다 개별 면담)
  const me = auth.me?.teacherId;
  const q = quarterOf(today);
  const mine = me ? active.filter(s => s.homeroom === me) : [];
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
  }).sort((a, b) => b.items.length - a.items.length);

  // 주기별 할 일(출석 · 진도 보고서 등)과 겹치지 않는, 지금 처리할 일만 (0건은 숨김)
  const now = todos.filter(t => t.n > 0 && t.href !== '/reports' && t.href !== '/records/attendance');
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
        <Link href="/records/attendance">오늘 출석 <b>{checked}</b>/{active.length}{checked > 0 && (absent || late) ? ` (결석 ${absent} · 지각 ${late})` : ''}</Link>
        <Link href="/reports">{quarterOf(today)}쿼터 진도 보고서 <b>{reportDone}</b>/{active.length}</Link>
        {waitingPurchase.length > 0 && <Link href="/admin/accounting">결재 대기 <b>{waitingPurchase.length}</b>건 · {won(waitingPurchase.reduce((x, p) => x + p.amount, 0))}</Link>}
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

      {me && (
        <div className="card dash-line my-students">
          <div className="spread"><h2>내 담임 학생 {mine.length}명</h2><Link className="small" href="/students">학생 명단</Link></div>
          {mine.length === 0 ? <p className="small muted">담임 학생이 없습니다. 학생 명단이나 교직원 화면에서 담임을 배정하세요.</p> : (
            <ul className="todo">
              {myTodos.map(({ s, items }) => (
                <li key={s.id}>
                  <Link href={`/students/${s.id}`}><b>{s.name}</b> <span className="tiny muted">{s.classGroup}</span></Link>
                  <span className="row" style={{ gap: 4 }}>
                    {items.length ? items.map(i => <Link key={i.label} href={i.href} className={`chip todo-chip ${i.tone}`}>{i.label}</Link>) : <span className="tiny muted">할 일 없음</span>}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <CadenceTodos students={mine.length ? mine : active} today={today} scope={mine.length ? '내 담임 학생' : '전체 재학생'} />

      {!me && can(auth.me, 'admin') && (
        <p className="small muted">이 계정은 교사와 연결되어 있지 않습니다. <Link href="/admin/users">계정 · 권한</Link>에서 교사와 연결하면 내 담임 학생의 할 일이 먼저 나옵니다.</p>
      )}
    </div>
  );
}

