'use client';
// 수납 화면 (회계 권한, 학생 교육비만): 월별 내역(규칙대로 기록된 청구 · 앞으로 올 달은 예정 · 자동 기입 · 확인할 입금) · 수납 내역 · 미납 내역 · 기본 설정(비용표 · 감면 · 규칙).
// 거래 내역 · 예산 · 결산은 「예산 · 결산」 화면(app/admin/finance/budget)이 이 파일의 TxTab · BudgetTab · CloseTab을 쓴다.
// 계산은 lib/finance.ts, 파일 읽기는 lib/bankFile.ts. 설계: docs/plan/system-spec.md 4장
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { financeOf, useHub } from '@/lib/store';
import { useAuth } from '@/lib/auth';
import { can } from '@/lib/permissions';
import { today as kstToday, won } from '@/lib/rules';
import { dayShort } from '@/lib/weeks';
import { byClassName, dueInvoices, entryInvoices, feeBreakdown, familyArrears, isOpen, learnRule, periodLabel, previewInvoices, remaining, unpaidInvoices, withClassAmount } from '@/lib/finance';
import { CLASSES } from '@/lib/curriculum';
import { EXPENSE_CATEGORIES, FIXED_CATEGORIES, budgetReport, fiscalMonths, monthClose, projectSummary, schoolYearOf } from '@/lib/budget';
import TuitionCert from '@/components/TuitionCert';
import { InvoiceBadge } from '@/components/InvoiceEdit';
import DepositUpload, { DepositAutoWindow } from '@/components/DepositUpload';
import FinanceStudentTable from '@/components/FinanceStudentTable';
import NoticeSend from '@/components/NoticeSend';
import { useRouter } from 'next/navigation';
import { toast } from '@/lib/toast';
import type { BankTx, BudgetLine, Discount, FeeCycle, FeeItem, Invoice } from '@/lib/types';
import { rowLink, Badge, ClassFilter, CountStrip, FilterBar, ExpandItem, FilterChips, ListTabs, Select, ask, EmptyState, useExpand } from '@/components/ui';
import { askRemove } from '@/lib/messages';

type Tab = '당월' | '수납 내역' | '미납 내역' | '설정';
const CYCLES: FeeCycle[] = ['매월', '쿼터', '학기', '한 번'];

const monthLabel = (ym: string) => `${ym.slice(0, 4)}년 ${Number(ym.slice(5))}월`;

export default function Finance() {
  const hub = useHub();
  useAutoBilling(); // 규칙대로 생길 청구를 자동 기록 (사람이 누르는 단추 없음)
  const auth = useAuth();
  const today = kstToday();
  const months = fiscalMonths(today, hub.schoolInfo?.fiscalStartMonth ?? 1); // 회계 연도 열두 달 (기본 1–12월)
  const [tab, setTab] = useState<Tab>('당월');
  const [month, setMonth] = useState(today.slice(0, 7));
  const f = financeOf(hub);
  const name = (id?: string) => hub.students.find(s => s.id === id)?.name || '–';

  const monthInv = f.invoices.filter(i => i.period === month);
  const toCheck = f.bankTx.filter(t => t.inAmount > 0 && !t.link).sort((a, b) => a.date.localeCompare(b.date));
  const unpaid = unpaidInvoices(f.invoices, today);
  const families = familyArrears(hub.students, f.invoices, today).length;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>수납</h1>
        </div>
      </div>
      <div className="fin-tabs"><ListTabs<Tab> value={tab} onChange={setTab} items={[
        // 탭 이름은 고정(달 이름을 탭 이름으로 쓰지 않음, 개발자 12/9): 달은 탭 아래 첫 줄에서 고른다
        { key: '당월', label: '월별 내역' },
        { key: '수납 내역', short: '수납' }, // 숫자 없음: 학생 줄이 늘 있어 0건 흐림 규칙(눌러도 빈 탭)에 해당하지 않는다
        { key: '미납 내역', short: '미납', count: families }, // 미납 가정 수 (모든 달 누적, 0이면 흐림)
        { key: '설정', label: '기본 설정' },
      ]} /></div>
      {/* 기간은 탭 줄 바로 아래, 그 탭 내용 첫 줄 왼쪽(개발자 12/9 범위 추가 13). 탭 줄은 맨 위라 탭을 바꿔도 움직이지 않는다: 예산은 학년도, 미납 내역 · 설정은 안내 한 줄 */}
      <div className="period-bar fin-period">
        {tab === '설정'
            ? <span className="small muted">기본 설정은 모든 달에 적용됩니다.</span>
            : tab === '미납 내역'
              ? <span className="small muted">기한 지난 미납을 모든 달 누적으로 봅니다</span>
            : <Select title="달" value={month} onChange={setMonth} options={months.map(m => ({ value: m, label: monthLabel(m) }))} />}
      </div>
      {tab === '당월' && <MonthTab month={month} toCheck={toCheck} name={name} onSetup={() => setTab('설정')} />}
      {tab === '미납 내역' && <ArrearsTab today={today} unpaid={unpaid} name={name} />}
      {tab === '수납 내역' && <PaymentsTab month={month} today={today} />}
      {tab === '설정' && <SettingsTab />}
    </>
  );
}

/** 한 학생 · 한 달 청구 묶음의 상태 (수납 내역 · 월별 내역 공통) */
function monthStatus(list: Invoice[], today: string): { label: string; tone: 'green' | 'orange' | 'red' | 'line' } {
  const live = list.filter(i => i.status !== '취소' && i.status !== '면제');
  const left = live.reduce((n, i) => n + remaining(i), 0);
  return !list.length ? { label: '청구 없음', tone: 'line' }
    : !live.length ? { label: '면제', tone: 'line' }
    : left === 0 ? { label: '납부', tone: 'green' }
    : live.some(i => isOpen(i) && i.due < today) ? { label: '미납', tone: 'red' }
    : live.some(i => i.paid > 0) ? { label: '일부', tone: 'orange' } : { label: '청구', tone: 'line' };
}

/** 자동 청구 기록 (B-05 범위 추가 19): 회계 권한자가 수납 · 학생 수납 상세를 열면 규칙대로 생겨야 하는데 없는 청구(dueInvoices)를 기록한다.
 *  같은 청구는 같은 id(inv-학생-비용-YYYY-MM)라 다시 계산하면 0건 → 렌더 루프 없음. 운영 모드 저장 병합(lib/kv merge3)은 id로 합쳐 두 사람이 동시에 열어도 겹치지 않는다 */
export function useAutoBilling() {
  const hub = useHub();
  const auth = useAuth();
  const today = kstToday();
  const f = financeOf(hub);
  const ok = hub.loaded && can(auth.me, 'accounting');
  const cal = hub.calendar || [];
  // 규칙대로 빠진 달 청구(dueInvoices) + 입학 처리한 학생의 입학금(entryInvoices, 기한 입학일 + 30일)
  const pending = (x: { feeItems: FeeItem[]; discounts: Discount[]; invoices: Invoice[] }) => {
    const base = { students: hub.students, feeItems: x.feeItems, discounts: x.discounts, invoices: x.invoices };
    return { rule: dueInvoices(base, today), entry: entryInvoices({ ...base, calendar: cal }, today) };
  };
  const due = ok ? pending(f) : { rule: [], entry: [] };
  const key = [...due.rule, ...due.entry].map(i => i.id).join(',');
  useEffect(() => {
    if (!key) return;
    hub.updateFinance(x => {
      const p = pending(x);
      const added = [...p.rule, ...p.entry];
      return added.length ? { invoices: [...x.invoices, ...added] } : {};
    });
    const ms = [...new Set(due.rule.map(i => i.period))].sort();
    const parts = [
      due.rule.length ? `${ms.length > 1 ? `${monthLabel(ms[0])} – ${monthLabel(ms[ms.length - 1])}` : monthLabel(ms[0])} 청구 ${due.rule.length}건` : '',
      due.entry.length ? `입학금 ${due.entry.length}건` : '',
    ].filter(Boolean);
    toast(`${parts.join(' · ')}을 규칙대로 기록했습니다.`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}

function MonthTab({ month, toCheck, name, onSetup }: { month: string; toCheck: BankTx[]; name: (id?: string) => string; onSetup: () => void }) {
  const hub = useHub();
  const router = useRouter();
  const f = financeOf(hub);
  const today = kstToday();
  const src = { students: hub.students, feeItems: f.feeItems, discounts: f.discounts, invoices: f.invoices };
  const future = month > today.slice(0, 7); // 현재 달보다 뒤 = 「예정」 미리보기, 그 밖 = 기록된 청구
  const inv = f.invoices.filter(i => i.period === month);
  const billed = inv.filter(i => i.status !== '취소' && i.status !== '면제').reduce((a, i) => a + i.amount, 0);
  const paid = inv.reduce((a, i) => a + i.paid, 0);
  // 표 줄: 기록된 달은 그달 청구를 학생별로(항목별 감면 전 금액 · 감면 · 합계 · 상태), 앞으로 올 달은 규칙대로 생길 청구 미리보기
  type Row = { studentId: string; classGroup?: string; boarding: boolean; noClass: boolean; items: { feeId: string; base: number }[]; discount: number; total: number; list: Invoice[] };
  const rows: Row[] = (future
    ? previewInvoices({ ...src, feeItems: f.feeItems.filter(x => x.cycle !== '한 번') }, month).map(r => ({ ...r, list: [] as Invoice[] }))
    : hub.students.filter(st => inv.some(i => i.studentId === st.id)).map(st => {
      const list = inv.filter(i => i.studentId === st.id);
      const live = list.filter(i => i.status !== '취소');
      const items = live.map(i => { const fee = f.feeItems.find(x => x.id === i.feeId); return { feeId: i.feeId, base: fee ? feeBreakdown(st, fee, month, []).final : i.amount, amount: i.amount }; });
      return { studentId: st.id, classGroup: st.classGroup, boarding: !!st.boarding, noClass: !st.classGroup, items, list,
        discount: items.reduce((n, i) => n + Math.max(0, i.base - i.amount), 0), total: live.filter(i => i.status !== '면제').reduce((n, i) => n + i.amount, 0) };
    })).sort((a, b) => byClassName({ classGroup: a.classGroup, name: name(a.studentId) }, { classGroup: b.classGroup, name: name(b.studentId) }));
  const tableFees = f.feeItems.filter(x => rows.some(r => r.items.some(i => i.feeId === x.id)));
  const [cls, setCls] = useState('전체');
  const [q, setQ] = useState('');
  const [dep, setDep] = useState<null | 'upload' | 'review'>(null);
  const shown = rows.filter(r => (cls === '전체' || r.classGroup === cls) && (!q.trim() || name(r.studentId).includes(q.trim())));

  // 아직 아무것도 없으면(비용표 · 청구 · 거래 내역 0) 안내 하나와 설정으로 가기만 (D1 행정 R1 권장 7)
  if (!f.feeItems.length && !f.invoices.length && !f.bankTx.length) return (
    <EmptyState title="아직 비용표가 없습니다" action={<button className="btn primary" onClick={onSetup}>설정으로 가기</button>}>
      등록금 · 입학금 같은 비용을 먼저 정하면 학생별 청구가 자동으로 만들어집니다.
    </EmptyState>
  );

  // 이 탭의 일 순서: 달 고르기 → 요약 확인 → 자동 기입(주요) → 확인할 입금 처리. 청구는 규칙대로 자동 기록(useAutoBilling)
  return (
    <div className="fin-sections">
      <div className="fin-month-head">
        <div className="fin-month-sum">
          <CountStrip items={[{ label: '청구', n: billed, text: won(billed) }, { label: '받은 돈', n: paid, text: won(paid), tone: 'ok' }, { label: '남은 돈', n: Math.max(0, billed - paid), text: won(Math.max(0, billed - paid)), tone: 'caution' }]} />
        </div>
        <div className="fin-month-acts">
          {!future && <NoticeSend month={month} />}
          <button type="button" className="btn primary" onClick={() => setDep('upload')}>자동 기입</button>
        </div>
      </div>
      {!f.feeItems.length ? (
        <p className="small muted">아직 비용표가 없습니다. 기본 설정 탭에서 등록금 · 입학금 같은 비용을 먼저 정해 주세요.</p>
      ) : (
        <section>
          <h2>{monthLabel(month)} 청구 {future && <Badge tone="line">예정</Badge>} <span className="muted">{rows.length}명</span></h2>
          <FilterBar right={<input className="input" placeholder="이름 검색" value={q} onChange={e => setQ(e.target.value)} aria-label="이름 검색" />}>
            <ClassFilter value={cls} onChange={setCls} />
          </FilterBar>
          <FinanceStudentTable empty={future ? '이 달에 규칙대로 생길 청구가 없습니다.' : '이 달에 기록된 청구가 없습니다.'}
            cols={[...tableFees.map(x => ({ label: x.name })), { label: '감면', minus: true }, { label: '합계' }]}
            rows={shown.map(r => ({ s: hub.students.find(x => x.id === r.studentId)!, noClass: r.noClass, badge: future ? undefined : monthStatus(r.list, today),
              values: [...tableFees.map(x => r.items.find(i => i.feeId === x.id)?.base), r.discount, r.total] }))}
            sum={[...tableFees.map(x => shown.reduce((n, r) => n + (r.items.find(i => i.feeId === x.id)?.base || 0), 0)), shown.reduce((n, r) => n + r.discount, 0), shown.reduce((n, r) => n + r.total, 0)]}
            badgeHead={future ? undefined : '상태'}
            rowProps={id => ({...rowLink(() => router.push(`/admin/finance/student/${id}?month=${month}`))})} />
        </section>
      )}
      {/* 못 맞춘 입금은 표 대신 흐린 한 줄, 「확인」은 자동 기입 창의 확인 단계를 바로 연다(창 · 처리 한 벌) */}
      {toCheck.length > 0 && (
        <p className="small muted fin-check-line">확인할 입금 {toCheck.length}건 <button type="button" className="linklike" onClick={() => setDep('review')}>확인</button></p>
      )}
      {dep && <DepositAutoWindow pending={toCheck.map(t => t.id)} review={dep === 'review'} onClose={() => setDep(null)} />}
    </div>
  );
}

/** 미납 내역 (모든 달 누적): 가정(보호자 연락처가 같은 형제)별로 합쳐 큰 순서, 줄을 누르면 그 가정의 밀린 청구 · 면제 (연락처는 보이지 않음) */
const ArrearsTab = ({ today, unpaid, name }: { today: string; unpaid: Invoice[]; name: (id?: string) => string }) => {
  const hub = useHub();
  const router = useRouter();
  const f = financeOf(hub);
  const families = familyArrears(hub.students, f.invoices, today);
  const arrearsTotal = families.reduce((n, g) => n + g.total, 0);
  const { open, toggle } = useExpand();
  const familyName = (ids: string[]) => {
    const guardian = hub.students.find(s => s.id === ids[0])?.guardian?.trim();
    return `${guardian ? `${guardian} · ` : ''}${ids.map(id => name(id)).join(' · ')}`;
  };
  const waive = (id: string) => hub.updateFinance(x => ({ invoices: x.invoices.map(i => (i.id === id ? { ...i, status: '면제' } : i)) }));
  return (
    <div className="stack">
      <div>
        {families.length === 0 ? <p className="small muted">기한 지난 미납이 없습니다.</p> : <>
          <CountStrip items={[{ label: '미납 가정', n: families.length, tone: 'danger' }, { label: '누적 미납', n: arrearsTotal, text: won(arrearsTotal), tone: 'danger' }]} />
          <ul className="x-list">{families.map(g => (
            <ExpandItem key={g.key} id={g.key} open={open === g.key} onToggle={toggle}
              title={<b>{familyName(g.studentIds)}</b>}
              meta={`${g.months}개월 · ${dayShort(g.oldestDue, today)}부터`}
              end={<b className="num">{won(g.total)}</b>}>
              {/* 표기법은 수납 내역 표와 같게: 첫 칸 이름 + 흐린 보조 글자, 숫자 오른쪽, 상태 배지, 끝에 › (줄 전체 = 학생 수납 상세) */}
              <div className="table-wrap"><table className="t rows-m"><thead><tr><th>이름</th><th>비용</th><th className="num">남은 돈</th><th>기한</th><th>상태</th><th /></tr></thead>
                <tbody>{unpaid.filter(i => g.invoiceIds.includes(i.id)).sort((a, b) => a.due.localeCompare(b.due)).map(i => (
                  <tr key={i.id} {...rowLink(() => router.push(`/admin/finance/student/${i.studentId}?month=${i.period}`))}><td className="nowrap" data-label="이름"><b className="fin-st-name">{name(i.studentId)}</b></td><td data-label="비용">{i.feeName} <span className="tiny muted">{monthLabel(i.period)}</span></td>
                    <td className="num" data-label="남은 돈">{won(remaining(i))}</td><td data-label="기한"><span className="nowrap" title={i.due}>{dayShort(i.due, today)}</span></td><td data-label="상태"><InvoiceBadge i={i} today={today} /></td>
                    <td className="chev-cell m-end"><button className="btn sm ghost" onClick={e => { e.stopPropagation(); waive(i.id); }}>면제</button><span className="chev" aria-hidden>›</span></td></tr>
                ))}</tbody></table></div>
            </ExpandItem>
          ))}</ul>
        </>}
      </div>
    </div>
  );
};

export function TxTab({ month, name }: { month: string; name: (id?: string) => string }) {
  const hub = useHub();
  const auth = useAuth();
  const f = financeOf(hub);
  const [show, setShow] = useState<'전체' | '입금' | '출금' | '확인 필요' | '분류 필요'>('전체');
  // 출금 항목 고르기: 고르면 받는 분을 규칙으로 기억해 다음 달부터 자동 (입금자명 규칙과 같은 방식)
  const setCategory = (t: BankTx, category: string) => hub.updateFinance(x => ({
    bankTx: x.bankTx.map(y => (y.id === t.id ? { ...y, category: category || undefined, confirmedBy: category ? (auth.me?.name || '교직원') : undefined } : y)),
    matchRules: category ? learnRule(x.matchRules, t.memo, { category }) : x.matchRules,
  }));

  const list = useMemo(() => f.bankTx.filter(t => t.date.startsWith(month)).filter(t =>
    show === '입금' ? t.inAmount > 0 : show === '출금' ? t.outAmount > 0 : show === '확인 필요' ? t.inAmount > 0 && !t.link : show === '분류 필요' ? t.outAmount > 0 && !t.category : true,
  ).sort((a, b) => a.date.localeCompare(b.date)), [f.bankTx, month, show]);
  const linkText = (t: BankTx) => {
    if (t.link?.kind === 'invoice') {
      const sid = f.invoices.find(i => t.link!.ids.includes(i.id))?.studentId;
      return `${name(sid)} 청구${t.confirmedBy === 'auto' ? ' (자동)' : ''}`;
    }
    if (t.category) return t.category;
    return t.inAmount > 0 ? '확인 필요' : '–';
  };
  const projects = [...new Set(f.bankTx.map(t => t.project).filter((p): p is string => !!p))].sort();
  const sumIn = list.reduce((a, t) => a + t.inAmount, 0);
  const sumOut = list.reduce((a, t) => a + t.outAmount, 0);

  return (
    <div className="stack">
      <DepositUpload />
      <section>
        <div className="spread">
          <FilterChips options={['전체', '입금', '출금', '확인 필요', '분류 필요'] as const} value={show} onChange={setShow} />
          <span className="summary-line">입금 {won(sumIn)} · 출금 {won(sumOut)}</span>
          <datalist id="fin-projects">{projects.map(p => <option key={p} value={p} />)}</datalist>
        </div>
        {list.length === 0 ? <EmptyState>{monthLabel(month)} 거래가 없습니다.</EmptyState> : (
          <div className="table-wrap"><table className="t m-rows"><thead><tr><th>날짜</th><th>내용</th><th className="num">입금</th><th className="num">출금</th><th className="num">잔액</th><th>연결</th><th>지원사업</th></tr></thead>
            <tbody>{list.map(t => (
              <tr key={t.id}><td className="date" title={t.date}>{dayShort(t.date, kstToday())}</td><td className="tx-memo m-main">{t.memo || '–'}<div className="tiny muted">{t.account}</div></td>
                <td className={`num${t.inAmount ? ' m-end' : ''}`} data-label="입금">{t.inAmount ? won(t.inAmount) : ''}</td><td className={`num${t.outAmount ? ' m-end' : ''}`} data-label="출금">{t.outAmount ? won(t.outAmount) : ''}</td>
                <td className="num" data-label="잔액">{t.balance !== undefined ? won(t.balance) : '–'}</td><td>{t.outAmount > 0 && t.link?.kind !== 'purchase' ? (
                  <select className={`input sm${t.category ? '' : ' need'}`} value={t.category || ''} onChange={e => setCategory(t, e.target.value)} aria-label="지출 항목">
                    <option value="">분류 필요</option>{EXPENSE_CATEGORIES.map(c => <option key={c}>{c}</option>)}
                  </select>) : <>{linkText(t)}{t.link?.kind === 'purchase' && <div className="tiny muted">구입 신청 연결</div>}</>}</td>
                <td data-label="지원사업"><input className="input sm tx-project" list="fin-projects" defaultValue={t.project || ''} placeholder="-" aria-label="지원사업"
                  onBlur={e => { const v = e.target.value.trim(); if (v !== (t.project || '')) hub.updateFinance(x => ({ bankTx: x.bankTx.map(y => (y.id === t.id ? { ...y, project: v || undefined } : y)) })); }} /></td></tr>
            ))}</tbody></table></div>
        )}
      </section>
    </div>
  );
}

/** 수납 내역 (그달): 학생마다 한 줄 — 재학생 전부 + 그달 청구가 있는 비재학생. 줄을 누르면 학생 수납 상세(그달 청구 펼침)로 간다 */
function PaymentsTab({ month, today }: { month: string; today: string }) {
  const hub = useHub();
  const router = useRouter();
  const f = financeOf(hub);
  const inv = f.invoices.filter(i => i.period === month);
  // 청구 한 건은 한 칸에만: 기한 지난 미납(청구 · 일부)은 「미납」, 그 밖은 상태대로. 네 칸 합 = 그달 청구 건수(취소 · 면제 제외)
  const overdue = (i: Invoice) => isOpen(i) && i.due < today;
  const counts = (s: Invoice['status']) => inv.filter(i => i.status === s && !overdue(i)).length;
  const rows = hub.students.filter(s => s.status === '재학' || inv.some(i => i.studentId === s.id)).map(s => {
    const list = inv.filter(i => i.studentId === s.id);
    const live = list.filter(i => i.status !== '취소' && i.status !== '면제');
    const billed = live.reduce((n, i) => n + i.amount, 0);
    const paid = live.reduce((n, i) => n + i.paid, 0);
    const left = live.reduce((n, i) => n + remaining(i), 0);
    return { s, billed: list.length ? billed : undefined, paid: list.length ? paid : undefined, left: list.length ? left : undefined, status: monthStatus(list, today) };
  });
  const [cls, setCls] = useState('전체');
  const [q, setQ] = useState('');
  const shown = rows.filter(r => (cls === '전체' || r.s.classGroup === cls) && (!q.trim() || r.s.name.includes(q.trim())));
  const href = (id: string) => `/admin/finance/student/${id}?month=${month}`;
  return (
    <div className="stack">
      {/* 머리 줄: 건수 요약 (입학금은 입학 처리 뒤 자동 청구, entryInvoices) */}
        <CountStrip items={[{ label: '납부', n: counts('납부'), tone: 'ok' }, { label: '일부', n: counts('일부'), tone: 'caution' }, { label: '청구', n: counts('청구'), tone: 'neutral' }, { label: '미납', n: inv.filter(overdue).length, tone: 'danger' }]} />
      <FilterBar right={<input className="input" placeholder="이름 검색" value={q} onChange={e => setQ(e.target.value)} aria-label="이름 검색" />}>
        <ClassFilter value={cls} onChange={setCls} />
      </FilterBar>
      {/* 줄 전체가 학생 수납 상세로 가는 링크(청구 줄 편집은 상세의 「청구 · 납부」, 공통 InvoiceEdit). 월별 내역과 같은 표(FinanceStudentTable) */}
      <FinanceStudentTable empty="조건에 맞는 학생이 없습니다. 반이나 이름을 바꿔 주세요."
        cols={[{ label: '청구' }, { label: '낸 돈' }, { label: '남은 돈' }]}
        rows={shown.map(r => ({ s: r.s, values: [r.billed, r.paid, r.left], badge: r.status }))}
        sum={[shown.reduce((n, r) => n + (r.billed || 0), 0), shown.reduce((n, r) => n + (r.paid || 0), 0), shown.reduce((n, r) => n + (r.left || 0), 0)]}
        badgeHead="상태"
        rowProps={id => ({...rowLink(() => router.push(href(id)))})} />
      <p className="tiny muted">청구는 비용표 · 학생별 금액 · 감면으로 계산합니다. 학생 줄을 누르면 그 학생의 청구 · 입금 연결 · 메모 · 면제 · 취소를 봅니다.</p>
      <TuitionCert />
    </div>
  );
}

function SettingsTab() {
  const hub = useHub();
  const f = financeOf(hub);
  const setFee = (id: string, patch: Partial<FeeItem>) => hub.updateFinance(x => ({ feeItems: x.feeItems.map(y => (y.id === id ? { ...y, ...patch } : y)) }));
  // 반별 금액 한 칸: 비우면 그 반 값을 지워 기본 금액으로 (lib/finance.ts withClassAmount)
  const setClassAmount = (id: string, cls: string, v: string) => hub.updateFinance(x => ({
    feeItems: x.feeItems.map(y => (y.id === id ? withClassAmount(y, cls, v.replace(/[^\d]/g, '') ? num(v) : undefined) : y)),
  }));
  // 비용표 · 감면은 글자 목록, 줄을 누르면 그 줄 아래 펼침에서 고친다 (공통 useExpand · ExpandItem, 한 번에 한 줄)
  const { open, setOpen, toggle } = useExpand();
  const addFee = () => {
    const id = hub.newId('fee');
    hub.updateFinance(x => ({ feeItems: [...x.feeItems, { id, name: '등록금', amount: 0, cycle: '매월', dueDay: 10, active: false }] }));
    setOpen(id); // 새 줄을 바로 펼쳐 둔다
  };
  const setDisc = (id: string, patch: Partial<Discount>) => hub.updateFinance(x => ({ discounts: x.discounts.map(y => (y.id === id ? { ...y, ...patch } : y)) }));
  const cycleLabel = (c: FeeCycle) => (c === '한 번' ? '1회' : c);
  const [d, setD] = useState<Partial<Discount>>({ percent: 50, reason: '형제' });
  const [discAdding, setDiscAdding] = useState(false); // 감면 목록 아래 「+ 추가」 → 그 자리 아래 양식
  const addDiscount = () => {
    if (!d.studentId || !d.from || !(d.percent || d.amount)) return;
    hub.updateFinance(x => ({ discounts: [...x.discounts, { id: hub.newId('disc'), studentId: d.studentId!, feeId: d.feeId || undefined, percent: d.percent || undefined, amount: d.amount || undefined, from: d.from!, to: d.to || undefined, reason: d.reason || '' }] }));
    setD({ percent: 50, reason: '형제' });
    setDiscAdding(false);
  };
  const removeFee = async (x: FeeItem) => {
    const used = f.invoices.some(i => i.feeId === x.id);
    if (!(await ask(askRemove(`비용 항목 「${x.name || '이름 없음'}」`, { extra: used ? '이미 기록된 청구는 그대로 남습니다.' : undefined })))) return;
    hub.updateFinance(y => ({ feeItems: y.feeItems.filter(z => z.id !== x.id) }));
    setOpen(null);
  };
  const num = (v: string) => Math.max(0, Number(v.replace(/[^\d]/g, '')) || 0);
  return (
    <div className="stack fin-settings">
      <section>
        <h2>비용표</h2>
        <ul className="small muted fin-notes">
          <li>사용을 켜면 그달부터 규칙대로 청구를 기록합니다.</li>
          <li>이미 기록된 청구는 금액을 바꿔도 그대로입니다.</li>
          <li>입학금은 입학 처리 때 입학 시기에 맞춰 자동 청구합니다. 기한은 입학일부터 30일입니다.</li>
          <li>반 칸을 비우면 기본 금액으로 청구합니다.</li>
          <li>입학 시기는 1회 항목에만 정합니다.</li>
          <li>시즌은 1 · 3쿼터 개학 30일 전부터 14일 뒤까지입니다.</li>
        </ul>
        {f.feeItems.length === 0 && <p className="small muted">비용 항목이 없습니다. 아래 「+ 추가」로 시작해 주세요.</p>}
        {f.feeItems.length > 0 && (
          <ul className="x-list">{f.feeItems.map(x => (
            <ExpandItem key={x.id} id={x.id} open={open === x.id} onToggle={toggle}
              title={<>
                <b>{x.name || '이름 없음'}</b> <span>{won(x.amount)}</span>
                {CLASSES.map(c => {
                  const v = x.classAmounts?.[c];
                  return <span key={c} className="small"> · {c.replace(/반$/, '')} {v === undefined ? <span className="muted">기본</span> : won(v)}</span>;
                })}
              </>}
              meta={[cycleLabel(x.cycle), x.cycle === '한 번' && x.entrySeason, `${x.dueDay}일`].filter(Boolean).join(' · ')}
              end={<>{x.boardingOnly && <Badge tone="line">기숙만</Badge>}{!x.active && <Badge tone="line">사용 안 함</Badge>}</>}>
              <div className="grid g4">
                <label className="field">이름<input className="input compact" value={x.name} onChange={e => setFee(x.id, { name: e.target.value })} /></label>
                <label className="field">기본 금액<input className="input compact" inputMode="numeric" value={x.amount.toLocaleString()} onChange={e => setFee(x.id, { amount: num(e.target.value) })} style={{ textAlign: 'right' }} /></label>
                {CLASSES.map(c => {
                  const v = x.classAmounts?.[c];
                  return <label key={c} className="field">{c}<input className="input compact" inputMode="numeric" placeholder={x.amount.toLocaleString()} value={v === undefined ? '' : v.toLocaleString()} onChange={e => setClassAmount(x.id, c, e.target.value)} style={{ textAlign: 'right' }} /></label>;
                })}
                <label className="field">주기<select className="input compact" value={x.cycle} onChange={e => setFee(x.id, { cycle: e.target.value as FeeCycle })}>{CYCLES.map(c => <option key={c} value={c}>{cycleLabel(c)}</option>)}</select></label>
                {x.cycle === '한 번' && (
                  <label className="field">입학 시기<select className="input compact" value={x.entrySeason || ''} onChange={e => setFee(x.id, { entrySeason: (e.target.value || undefined) as FeeItem['entrySeason'] })}>
                    <option value="">없음</option><option value="시즌">시즌</option><option value="시즌 밖">시즌 밖</option>
                  </select></label>
                )}
                <label className="field">기한(일)<input className="input compact" inputMode="numeric" value={x.dueDay} onChange={e => setFee(x.id, { dueDay: Math.min(28, num(e.target.value)) || 1 })} style={{ textAlign: 'right' }} /></label>
              </div>
              <div className="row" style={{ marginTop: 12 }}>
                <label className="check"><input type="checkbox" checked={!!x.boardingOnly} onChange={e => setFee(x.id, { boardingOnly: e.target.checked })} /> 기숙 학생만</label>
                <label className="check"><input type="checkbox" checked={x.active} onChange={e => setFee(x.id, e.target.checked ? { active: true, activeFrom: kstToday().slice(0, 7) } : { active: false })} /> 사용</label>
              </div>
              <div className="fin-panel-acts"><button type="button" className="linklike" onClick={() => removeFee(x)}>삭제</button></div>
            </ExpandItem>
          ))}</ul>
        )}
        <button type="button" className="row-add" onClick={addFee}>+ 추가</button>
      </section>

      <section>
        <h2>감면</h2>
        {f.discounts.length === 0 && !discAdding && <p className="small muted">감면이 없습니다. 아래 「+ 추가」로 시작해 주세요.</p>}
        {f.discounts.length > 0 && (
          <ul className="x-list">{f.discounts.map(x => (
            <ExpandItem key={x.id} id={x.id} open={open === x.id} onToggle={toggle}
              title={<><b>{hub.students.find(s => s.id === x.studentId)?.name || '–'}</b><span className="muted"> · {f.feeItems.find(y => y.id === x.feeId)?.name || '모든 비용'} · {x.reason || '사유 없음'}</span></>}
              meta={periodLabel(x.from, x.to)}
              end={<b>{x.percent ? `${x.percent}%` : won(x.amount || 0)}</b>}>
              <div className="disc-form">
                <label className="field">비용<select className="input compact" value={x.feeId || ''} onChange={e => setDisc(x.id, { feeId: e.target.value || undefined })}><option value="">모든 비용</option>{f.feeItems.map(y => <option key={y.id} value={y.id}>{y.name}</option>)}</select></label>
                <label className="field">%<input className="input compact" inputMode="numeric" value={x.percent || ''} onChange={e => setDisc(x.id, { percent: num(e.target.value) || undefined, amount: undefined })} style={{ width: 64 }} /></label>
                <label className="field">또는 금액<input className="input compact" placeholder="원" inputMode="numeric" value={x.amount || ''} onChange={e => setDisc(x.id, { amount: num(e.target.value) || undefined, percent: undefined })} style={{ width: 110 }} /></label>
                <label className="field">시작<input className="input compact" type="month" value={x.from} onChange={e => e.target.value && setDisc(x.id, { from: e.target.value })} /></label>
                <label className="field">끝<input className="input compact" type="month" value={x.to || ''} onChange={e => setDisc(x.id, { to: e.target.value || undefined })} title="비우면 계속" /></label>
                <label className="field">사유<input className="input compact" value={x.reason} onChange={e => setDisc(x.id, { reason: e.target.value })} style={{ width: 100 }} /></label>
              </div>
              <div className="fin-panel-acts"><button type="button" className="linklike" onClick={async () => { if (await ask(askRemove('이 감면'))) { hub.updateFinance(y => ({ discounts: y.discounts.filter(z => z.id !== x.id) })); setOpen(null); } }}>삭제</button></div>
            </ExpandItem>
          ))}</ul>
        )}
        {discAdding ? (
          // 칸마다 머리 글 (D1 재무 반드시 3)
          <div className="disc-form fin-add-form">
            <label className="field">학생<select className="input compact" value={d.studentId || ''} onChange={e => setD({ ...d, studentId: e.target.value })}><option value="" disabled hidden>선택</option>{hub.students.filter(s => s.status === '재학').sort(byClassName).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
            <label className="field">비용<select className="input compact" value={d.feeId || ''} onChange={e => setD({ ...d, feeId: e.target.value })}><option value="">모든 비용</option>{f.feeItems.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
            <label className="field">%<input className="input compact" placeholder="50" inputMode="numeric" value={d.percent || ''} onChange={e => setD({ ...d, percent: num(e.target.value), amount: undefined })} style={{ width: 64 }} /></label>
            <label className="field">또는 금액<input className="input compact" placeholder="원" inputMode="numeric" value={d.amount || ''} onChange={e => setD({ ...d, amount: num(e.target.value), percent: undefined })} style={{ width: 110 }} /></label>
            <label className="field">시작<input className="input compact" type="month" value={d.from || ''} onChange={e => setD({ ...d, from: e.target.value })} /></label>
            <label className="field">끝<input className="input compact" type="month" value={d.to || ''} onChange={e => setD({ ...d, to: e.target.value })} title="비우면 계속" /></label>
            <label className="field">사유<input className="input compact" placeholder="형제" value={d.reason || ''} onChange={e => setD({ ...d, reason: e.target.value })} style={{ width: 100 }} /></label>
            <button className="btn sm" onClick={() => setDiscAdding(false)}>취소</button>
            <button className="btn sm" disabled={!d.studentId || !d.from || !(d.percent || d.amount)} onClick={addDiscount}>저장</button>
          </div>
        ) : <button type="button" className="row-add" onClick={() => setDiscAdding(true)}>+ 추가</button>}
      </section>

      <section>
        <h2>납부 안내</h2>
        <p className="small muted">학부모 안내문 끝에 붙는 문구입니다. 계좌 · 예금주를 적어 주세요.</p>
        <input value={hub.schoolInfo?.paymentNotice || ''} placeholder="은행 · 계좌 번호 · 예금주" aria-label="납부 안내" className="input fin-text"
          onChange={e => hub.setSchoolInfo({ name: '', address: '', phone: '', principal: '', ...hub.schoolInfo, paymentNotice: e.target.value || undefined })} />
      </section>

      <section>
        <h2>입금자명 규칙 <span className="muted">{f.matchRules.length}</span></h2>
        <p className="small muted">확인할 입금에서 학생을 한 번 고르면 생깁니다. 같은 입금자명은 다음부터 자동으로 그 학생에게 들어갑니다.</p>
        {f.matchRules.length > 0 && (
          <div className="table-wrap"><table className="t small m-rows"><tbody>{f.matchRules.map(r => (
            <tr key={r.id}><td>{r.pattern}</td><td className="m-end">→ {r.studentId ? hub.students.find(s => s.id === r.studentId)?.name : r.category}</td>
              <td className="num m-line"><button type="button" className="linklike fin-del" onClick={async () => { if (await ask(askRemove('이 입금자명 규칙'))) hub.updateFinance(y => ({ matchRules: y.matchRules.filter(z => z.id !== r.id) })); }}>삭제</button></td></tr>
          ))}</tbody></table></div>
        )}
      </section>
    </div>
  );
}

/** 예산 (틀): 학년도 × 항목 예산과 실제 쓴 돈. 값은 지난 내역을 올려 분석한 뒤 채운다 (사용자 2026-12-03). */
export function BudgetTab({ year }: { year: number }) {
  const hub = useHub();
  const f = financeOf(hub);
  const start = hub.schoolInfo?.fiscalStartMonth ?? 1; // 회계 연도 시작 달 (결정 대기, 기본 1월)
  const r = budgetReport(f.budgetLines, f.bankTx, year, start);
  const projects = projectSummary(f.bankTx, year, start);
  const lineOf = (c: string) => f.budgetLines.find(l => l.year === year && l.category === c);
  const save = (c: string, patch: Partial<BudgetLine>) => hub.updateFinance(x => {
    const cur = x.budgetLines.find(l => l.year === year && l.category === c);
    const next: BudgetLine = { id: cur?.id || `bud-${year}-${c}`, year, category: c, kind: cur?.kind || (FIXED_CATEGORIES.has(c) ? '고정' : '변동'), amount: cur?.amount || 0, ...cur, ...patch };
    return { budgetLines: cur ? x.budgetLines.map(l => (l.id === cur.id ? next : l)) : [...x.budgetLines, next] };
  });
  const rowOf = (c: string) => r.rows.find(x => x.category === c);
  const cats = [...new Set([...EXPENSE_CATEGORIES, ...r.rows.map(x => x.category)])];
  return (
    <div className="stack">
      <div className="report-bar">
        <p className="summary-line">
          <span>예산 <b>{won(r.totalBudget)}</b></span>
          <span>쓴 돈 <b>{won(r.totalActual)}</b>{r.totalBudget ? ` (${Math.round((r.totalActual / r.totalBudget) * 100)}%)` : ''}</span>
          {r.uncategorized > 0 && <span className="over">분류 필요 <b>{won(r.uncategorized)}</b></span>}
        </p>
      </div>
      <p className="small muted">예산은 현재 틀만 있습니다. 이전 해 거래내역 · 결산 자료를 올리면 항목별로 분석해 금액을 채웁니다. 쓴 돈은 거래 내역의 출금 분류에서 자동으로 더해집니다.</p>
      <div className="table-wrap"><table className="t budget-t rows-m">
        <thead><tr><th>항목</th><th>구분</th><th className="num">예산</th><th className="num">쓴 돈</th><th className="num">집행률</th><th>메모</th></tr></thead>
        <tbody>{cats.map(c => {
          const l = lineOf(c), x = rowOf(c);
          return (
            <tr key={c}>
              <td className="grow"><b>{c}</b></td>
              <td className="half" data-label="구분"><select className="input sm" value={l?.kind || (FIXED_CATEGORIES.has(c) ? '고정' : '변동')} onChange={e => save(c, { kind: e.target.value as BudgetLine['kind'] })} aria-label={`${c} 구분`}>{['고정', '변동', '특별'].map(k => <option key={k}>{k}</option>)}</select></td>
              <td className="num half" data-label="예산"><input className="input sm num" inputMode="numeric" defaultValue={l?.amount ? l.amount.toLocaleString('ko-KR') : ''} placeholder="–" aria-label={`${c} 예산`}
                onBlur={e => { const v = Number(e.target.value.replace(/[^\d]/g, '')) || 0; if (v !== (l?.amount || 0)) save(c, { amount: v }); }} /></td>
              <td className="num half" data-label="쓴 돈">{x?.actual ? won(x.actual) : '–'}</td>
              <td data-label="집행률" className={`num half${x?.rate !== null && x?.rate !== undefined && x.rate > 100 ? ' over' : ''}`}>{x?.rate !== null && x?.rate !== undefined ? `${x.rate}%` : '–'}</td>
              <td className="grow" data-label="메모"><input className="input sm" defaultValue={l?.note || ''} placeholder="" aria-label={`${c} 메모`} onBlur={e => { if (e.target.value !== (l?.note || '')) save(c, { note: e.target.value }); }} /></td>
            </tr>
          );
        })}</tbody>
      </table></div>
      <section className="fin-projects">
        <h2>지원사업별</h2>
        {projects.length === 0 ? <EmptyState>아직 지원사업이 붙은 거래가 없습니다. 거래 내역의 "지원사업" 칸에 사업 이름을 적으면 여기서 사업별로 모입니다.</EmptyState> : (
          <div className="table-wrap"><table className="t m-rows">
            <thead><tr><th>사업</th><th className="num">들어온 돈</th><th className="num">쓴 돈</th><th className="num">남은 돈</th><th className="num">거래</th></tr></thead>
            <tbody>{projects.map(p => <tr key={p.project}><td><b>{p.project}</b></td><td className="num" data-label="들어온 돈">{p.inAmount ? won(p.inAmount) : '–'}</td><td className="num" data-label="쓴 돈">{p.outAmount ? won(p.outAmount) : '–'}</td><td className="num m-end">{won(p.inAmount - p.outAmount)}</td><td className="num">{p.count}건</td></tr>)}</tbody>
          </table></div>
        )}
        <p className="tiny muted">정산 서류(신청서 · 보고서)는 사람이 AI로 쓰고, 여기서는 사업별 거래 목록만 모읍니다 (기획 4장).</p>
      </section>
    </div>
  );
}

/** 월 결산 한 장: 들어온 돈 · 나간 돈 · 남은 돈 + 아직 확인할 것. 인쇄해 교사회 · 이사회에 낸다 */
export function CloseTab({ month, today }: { month: string; today: string }) {
  const hub = useHub();
  const f = financeOf(hub);
  const c = monthClose(month, f.bankTx, f.invoices, today);
  const left = c.toCheck.unlinkedIn + c.toCheck.uncategorizedOut + c.toCheck.unpaidInvoices;
  return (
    <div className="stack close-sheet">
      <div className="spread">
        <p className="summary-line">
          <span>들어온 돈 <b>{won(c.totalIn)}</b></span>
          <span>나간 돈 <b>{won(c.totalOut)}</b></span>
          <span className={c.net < 0 ? 'over' : ''}>차액 <b>{won(c.net)}</b></span>
          {c.closingBalance !== undefined && <span>월말 잔액 <b>{won(c.closingBalance)}</b></span>}
        </p>
        <button className="btn" onClick={() => window.print()}>인쇄</button>
      </div>
      {left > 0 ? (
        <div className="callout caution small no-print">결산 전에 확인할 것: {[
          c.toCheck.unlinkedIn && `연결 안 된 입금 ${c.toCheck.unlinkedIn}건`,
          c.toCheck.uncategorizedOut && `분류 안 된 출금 ${c.toCheck.uncategorizedOut}건`,
          c.toCheck.unpaidInvoices && `미납 청구 ${c.toCheck.unpaidInvoices}건`,
        ].filter(Boolean).join(' · ')}. <Link href="/admin/finance">수납</Link> 화면의 월별 내역 · 이 화면의 거래 내역 탭에서 정리해 주세요.</div>
      ) : c.totalIn + c.totalOut > 0 ? <p className="small muted no-print">확인할 것이 없습니다. 인쇄해 보관해 주세요.</p> : null}
      {c.totalIn + c.totalOut === 0 ? <EmptyState>{monthLabel(month)} 거래가 없습니다. 거래 내역 탭에서 은행 파일을 올려 주세요.</EmptyState> : (
        <div className="close-grid">
          <section>
            <h2>들어온 돈</h2>
            <table className="t fit close-t"><tbody>{c.income.map(x => <tr key={x.label}><td>{x.label}</td><td className="num">{won(x.amount)}</td></tr>)}</tbody>
              <tfoot><tr><td><b>합계</b></td><td className="num"><b>{won(c.totalIn)}</b></td></tr></tfoot></table>
          </section>
          <section>
            <h2>나간 돈</h2>
            <table className="t fit close-t"><tbody>{c.expense.map(x => <tr key={x.label}><td>{x.label}</td><td className="num">{won(x.amount)}</td></tr>)}</tbody>
              <tfoot><tr><td><b>합계</b></td><td className="num"><b>{won(c.totalOut)}</b></td></tr></tfoot></table>
          </section>
        </div>
      )}
    </div>
  );
}
