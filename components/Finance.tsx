'use client';
// 재무 화면 (회계 권한): 이번 달(청구 · 미납 · 확인할 거래) · 거래 내역(은행 파일 올리기 · 출금 분류) · 청구 · 예산 · 결산 · 설정(비용표 · 감면 · 규칙).
// 계산은 lib/finance.ts, 파일 읽기는 lib/bankFile.ts. 설계: docs/plan/system-spec.md 4장
import { useMemo, useState } from 'react';
import { financeOf, useHub } from '@/lib/store';
import { useAuth } from '@/lib/auth';
import { today as kstToday, won } from '@/lib/rules';
import { dayShort } from '@/lib/weeks';
import { applyPayment, autoMatch, generateInvoices, invoiceFor, isOpen, learnRule, remaining, suggestMatch, unpaidInvoices } from '@/lib/finance';
import { mergeTx, readBankFile, rowsToTx } from '@/lib/bankFile';
import { EXPENSE_CATEGORIES, FIXED_CATEGORIES, autoCategorize, budgetReport, fiscalMonths, monthClose, projectSummary, schoolYearOf } from '@/lib/budget';
import { toast } from '@/lib/toast';
import TuitionCert from '@/components/TuitionCert';
import type { BankTx, BudgetLine, Discount, FeeCycle, FeeItem, Invoice } from '@/lib/types';
import { Badge, CountStrip, FilterChips, ListTabs, Select, ask, EmptyState } from '@/components/ui';
import { askRemove } from '@/lib/messages';

type Tab = '당월' | '거래 내역' | '청구' | '예산' | '결산' | '설정';
const CYCLES: FeeCycle[] = ['매월', '쿼터', '학기', '한 번'];
const INCOME_KINDS = ['후원금', '지원사업', '이자', '환불', '기타 수입'];

const monthLabel = (ym: string) => `${ym.slice(0, 4)}년 ${Number(ym.slice(5))}월`;

function InvoiceBadge({ i, today }: { i: Invoice; today: string }) {
  if (isOpen(i) && i.due < today) return <Badge tone="red">{i.status === '일부' ? '일부 · 미납' : '미납'}</Badge>;
  const tone = i.status === '납부' ? 'green' : i.status === '일부' ? 'orange' : 'line';
  return <Badge tone={tone}>{i.status}</Badge>;
}

export default function Finance() {
  const hub = useHub();
  const auth = useAuth();
  const today = kstToday();
  const months = fiscalMonths(today, hub.schoolInfo?.fiscalStartMonth ?? 1); // 회계 연도 열두 달 (기본 1–12월)
  const [tab, setTab] = useState<Tab>('당월');
  const [month, setMonth] = useState(today.slice(0, 7));
  const thisYear = schoolYearOf(today, hub.schoolInfo?.fiscalStartMonth ?? 1);
  const [year, setYear] = useState(thisYear); // 예산 탭의 학년도 (기간 자리에)
  const f = financeOf(hub);
  const name = (id?: string) => hub.students.find(s => s.id === id)?.name || '–';

  const monthInv = f.invoices.filter(i => i.period === month);
  const monthTx = f.bankTx.filter(t => t.date.startsWith(month));
  const toCheck = f.bankTx.filter(t => t.inAmount > 0 && !t.link).sort((a, b) => a.date.localeCompare(b.date));
  const unpaid = unpaidInvoices(f.invoices, today);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>수납</h1>
        </div>
      </div>
      {/* 기간은 머리 아래 첫 줄 왼쪽, 탭을 바꿔도 이 자리는 늘 있다(탭 줄이 움직이지 않게, D1 재무 반드시 4): 예산은 학년도, 설정은 달과 상관없다는 안내 */}
      <div className="period-bar fin-period">
        {tab === '예산'
          ? <Select title="학년도" value={String(year)} onChange={v => setYear(Number(v))} options={[thisYear + 1, thisYear, thisYear - 1, thisYear - 2].map(y => ({ value: String(y), label: `${y}학년도` }))} />
          : tab === '설정'
            ? <span className="small muted">설정은 모든 달에 적용됩니다</span>
            : <Select title="달" value={month} onChange={setMonth} options={months.map(m => ({ value: m, label: monthLabel(m) }))} />}
      </div>
      <div className="fin-tabs"><ListTabs<Tab> value={tab} onChange={setTab} items={[
        { key: '당월', label: `${Number(month.slice(5))}월` }, // 고른 달 이름 (manager: "당월"은 딱딱함)
        { key: '거래 내역', short: '거래', count: monthTx.length }, // 휴대폰 360에서 탭 6개가 한 줄에 들어가게
        { key: '청구', count: monthInv.length },
        { key: '예산' },
        { key: '결산' },
        { key: '설정' },
      ]} /></div>
      {tab === '당월' && <MonthTab month={month} today={today} toCheck={toCheck} unpaid={unpaid} name={name} me={auth.me?.name || ''} onSetup={() => setTab('설정')} />}
      {tab === '거래 내역' && <TxTab month={month} name={name} />}
      {tab === '청구' && <InvoiceTab month={month} today={today} name={name} />}
      {tab === '예산' && <BudgetTab year={year} />}
      {tab === '결산' && <CloseTab month={month} today={today} />}
      {tab === '설정' && <SettingsTab />}
    </>
  );
}

function MonthTab({ month, today, toCheck, unpaid, name, me, onSetup }: { month: string; today: string; toCheck: BankTx[]; unpaid: Invoice[]; name: (id?: string) => string; me: string; onSetup: () => void }) {
  const hub = useHub();
  const f = financeOf(hub);
  const fresh = generateInvoices({ students: hub.students, feeItems: f.feeItems, discounts: f.discounts, invoices: f.invoices }, month);
  const inv = f.invoices.filter(i => i.period === month);
  const billed = inv.filter(i => i.status !== '취소' && i.status !== '면제').reduce((a, i) => a + i.amount, 0);
  const paid = inv.reduce((a, i) => a + i.paid, 0);
  const [msg, setMsg] = useState('');

  const bill = () => {
    hub.updateFinance(x => ({ invoices: [...x.invoices, ...fresh] }));
    setMsg(`${monthLabel(month)} 청구 ${fresh.length}건을 만들었습니다.`);
  };
  const waive = (id: string) => hub.updateFinance(x => ({ invoices: x.invoices.map(i => (i.id === id ? { ...i, status: '면제' } : i)) }));

  // 아직 아무것도 없으면(비용표 · 청구 · 거래 내역 0) 안내 하나와 설정으로 가기만 (D1 행정 R1 권장 7)
  if (!f.feeItems.length && !f.invoices.length && !f.bankTx.length) return (
    <EmptyState title="아직 비용표가 없습니다" action={<button className="btn primary" onClick={onSetup}>설정으로 가기</button>}>
      등록금 · 입학금 같은 비용을 먼저 정하면 학생별 청구가 자동으로 만들어집니다.
    </EmptyState>
  );

  return (
    <div className="stack">
      <p className="summary-line">
        청구 {won(billed)} · 받은 돈 {won(paid)} · 남은 돈 {won(Math.max(0, billed - paid))}
      </p>
      {!f.feeItems.length ? (
        <p className="muted">아직 비용표가 없습니다. <b>설정</b> 탭에서 등록금 · 입학금 같은 비용을 먼저 정하세요.</p>
      ) : (
        <div className="row">
          {fresh.length
            ? <button className="btn primary" onClick={bill}>청구 만들기 {fresh.length}건</button>
            : <span className="small muted">이 달 청구는 모두 만들었습니다.</span>}
          {msg && <span className="small muted">{msg}</span>}
        </div>
      )}

      <section>
        <h2>확인할 입금 <span className="muted">{toCheck.length}</span></h2>
        {toCheck.length === 0
          ? <p className="small muted">모든 입금이 청구에 맞춰졌습니다. 은행 파일은 <b>거래 내역</b> 탭에서 올립니다.</p>
          : <div className="table-wrap"><table className="t rows-m"><thead><tr><th>날짜</th><th>입금자 · 내용</th><th className="num">금액</th><th>누구의 돈인가요</th></tr></thead>
            <tbody>{toCheck.map(t => <CheckRow key={t.id} t={t} me={me} />)}</tbody></table></div>}
      </section>

      <section>
        <h2>미납 <span className="muted">{unpaid.length}</span></h2>
        {unpaid.length === 0 ? <p className="small muted">기한 지난 미납이 없습니다.</p> : (
          <div className="table-wrap"><table className="t rows-m"><thead><tr><th>학생</th><th>비용</th><th>기간</th><th className="num">남은 돈</th><th>기한</th><th /></tr></thead>
            <tbody>{unpaid.sort((a, b) => a.due.localeCompare(b.due)).map(i => (
              <tr key={i.id}><td><b>{name(i.studentId)}</b></td><td>{i.feeName}</td><td>{monthLabel(i.period)}</td>
                <td className="num">{won(remaining(i))}</td><td><span className="nowrap" title={i.due}>{dayShort(i.due, today)}</span> <InvoiceBadge i={i} today={today} /></td>
                <td className="num act"><button className="btn sm" onClick={() => waive(i.id)}>면제</button></td></tr>
            ))}</tbody></table></div>
        )}
      </section>
    </div>
  );
}

/** 자동으로 못 맞춘 입금 한 줄: 학생을 고르면 그 학생 미납에 넣고, 입금자명을 규칙으로 기억한다 */
function CheckRow({ t, me }: { t: BankTx; me: string }) {
  const hub = useHub();
  const f = financeOf(hub);
  const sug = suggestMatch(t, { students: hub.students, invoices: f.invoices, rules: f.matchRules });
  const [pick, setPick] = useState(sug.studentId || '');
  const [kind, setKind] = useState('');
  const students = hub.students.filter(s => s.status === '재학' || f.invoices.some(i => i.studentId === s.id && isOpen(i)));
  const toStudent = () => hub.updateFinance(x => {
    const open = x.invoices.filter(i => i.studentId === pick && isOpen(i)).map(i => i.id);
    return {
      invoices: applyPayment(x.invoices, t, open),
      bankTx: x.bankTx.map(b => (b.id === t.id ? { ...b, link: { kind: 'invoice', ids: open }, confirmedBy: me } : b)),
      matchRules: learnRule(x.matchRules, t.memo, { studentId: pick }),
    };
  });
  const toOther = () => hub.updateFinance(x => ({
    bankTx: x.bankTx.map(b => (b.id === t.id ? { ...b, category: kind, link: { kind: 'other', ids: [] }, confirmedBy: me } : b)),
    matchRules: learnRule(x.matchRules, t.memo, { category: kind }),
  }));
  const open = f.invoices.filter(i => i.studentId === pick && isOpen(i));
  return (
    <tr>
      <td className="date" title={t.date}>{dayShort(t.date, kstToday())}</td>
      <td>{t.memo || '–'}<div className="tiny muted">{sug.reason}</div></td>
      <td className="num">{won(t.inAmount)}</td>
      <td className="act">
        <div className="row" style={{ gap: 6 }}>
          <select value={pick} onChange={e => setPick(e.target.value)} aria-label="학생">
            <option value="">학생 고르기</option>
            {students.map(s => <option key={s.id} value={s.id}>{s.name}{s.classGroup ? ` · ${s.classGroup}` : ''}</option>)}
          </select>
          <button className="btn sm primary" disabled={!pick} onClick={toStudent}>넣기</button>
          <span className="tiny muted">또는</span>
          <select value={kind} onChange={e => setKind(e.target.value)} aria-label="학생 입금이 아님">
            <option value="">학생 입금 아님</option>
            {INCOME_KINDS.map(k => <option key={k}>{k}</option>)}
          </select>
          <button className="btn sm" disabled={!kind} onClick={toOther}>분류</button>
        </div>
        {pick && <div className="tiny muted">미납 {open.length}건 · {won(open.reduce((a, i) => a + remaining(i), 0))} → 기한 오래된 것부터 넣습니다. 이 입금자명은 다음부터 자동.</div>}
      </td>
    </tr>
  );
}

function TxTab({ month, name }: { month: string; name: (id?: string) => string }) {
  const hub = useHub();
  const auth = useAuth();
  const f = financeOf(hub);
  const [account, setAccount] = useState('운영 계좌');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState<'전체' | '입금' | '출금' | '확인 필요' | '분류 필요'>('전체');
  // 출금 항목 고르기: 고르면 받는 분을 규칙으로 기억해 다음 달부터 자동 (입금자명 규칙과 같은 방식)
  const setCategory = (t: BankTx, category: string) => hub.updateFinance(x => ({
    bankTx: x.bankTx.map(y => (y.id === t.id ? { ...y, category: category || undefined, confirmedBy: category ? (auth.me?.name || '교직원') : undefined } : y)),
    matchRules: category ? learnRule(x.matchRules, t.memo, { category }) : x.matchRules,
  }));

  const upload = async (file: File) => {
    setBusy(true); setErr(''); setMsg('');
    try {
      const rows = await readBankFile(file.name, await file.arrayBuffer());
      const incoming = rowsToTx(rows, account.trim() || '운영 계좌', new Date().toISOString());
      let added = 0;
      let matched = 0;
      let sorted = 0;
      hub.updateFinance(x => {
        const m = mergeTx(x.bankTx, incoming);
        added = m.added;
        const r = autoMatch({ students: hub.students, invoices: x.invoices, matchRules: x.matchRules }, m.all);
        matched = r.matched;
        const c = autoCategorize(r.bankTx, x.matchRules, hub.purchases || []);
        sorted = c.done;
        return { bankTx: c.bankTx, invoices: r.invoices };
      });
      setMsg(`${file.name}: 거래 ${incoming.length}줄 중 새 거래 ${added}건 (겹침 ${incoming.length - added}건), 입금 자동 매칭 ${matched}건, 출금 자동 분류 ${sorted}건`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally { setBusy(false); }
  };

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
      <section>
        <h2>은행 거래내역 올리기</h2>
        <p className="small muted">인터넷뱅킹 → 거래내역 조회 → 엑셀(.xlsx) 또는 CSV로 내려받아 그대로 올립니다. 같은 파일을 다시 올려도 겹치지 않습니다. 원본 파일은 저장하지 않고 거래 줄만 남깁니다.</p>
        <div className="row">
          <label className="acct-field"><span className="pick-label">계좌</span><input className="input" value={account} onChange={e => setAccount(e.target.value)} style={{ width: 160 }} /></label>
          <label className={`btn primary${busy ? ' disabled' : ''}`}>
            {busy ? '읽는 중…' : '파일 올리기'}
            <input type="file" accept=".csv,.xlsx,.xls" hidden disabled={busy} onChange={e => { const x = e.target.files?.[0]; if (x) upload(x); e.target.value = ''; }} />
          </label>
        </div>
        {msg && <p className="small">{msg}</p>}
        {err && <p className="small" style={{ color: 'var(--tone-danger)' }}>{err}</p>}
      </section>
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

function InvoiceTab({ month, today, name }: { month: string; today: string; name: (id?: string) => string }) {
  const hub = useHub();
  const f = financeOf(hub);
  const inv = f.invoices.filter(i => i.period === month);
  const once = f.feeItems.filter(x => x.cycle === '한 번' && x.active);
  const [sid, setSid] = useState('');
  const [fid, setFid] = useState('');
  const counts = (s: Invoice['status']) => inv.filter(i => i.status === s).length;
  const addOnce = () => {
    const s = hub.students.find(x => x.id === sid);
    const fee = f.feeItems.find(x => x.id === fid);
    if (!s || !fee) return;
    const i = invoiceFor(s, fee, month, f.discounts);
    hub.updateFinance(x => ({ invoices: x.invoices.some(y => y.id === i.id) ? x.invoices : [...x.invoices, i] }));
    setSid('');
  };
  const byStudent = hub.students.map(s => ({ s, list: inv.filter(i => i.studentId === s.id) })).filter(x => x.list.length);
  return (
    <div className="stack">
      <CountStrip items={[{ label: '납부', n: counts('납부'), tone: 'ok' }, { label: '일부', n: counts('일부'), tone: 'caution' }, { label: '청구', n: counts('청구'), tone: 'neutral' }, { label: '미납', n: inv.filter(i => isOpen(i) && i.due < today).length, tone: 'danger' }]} />
      {once.length > 0 && (
        <div className="row">
          <select value={sid} onChange={e => setSid(e.target.value)} aria-label="학생"><option value="">학생</option>{hub.students.filter(s => s.status !== '졸업' && s.status !== '퇴교').map(s => <option key={s.id} value={s.id}>{s.name} · {s.status}</option>)}</select>
          <select value={fid} onChange={e => setFid(e.target.value)} aria-label="비용"><option value="">한 번 내는 비용</option>{once.map(x => <option key={x.id} value={x.id}>{x.name} {won(x.amount)}</option>)}</select>
          <button className="btn" disabled={!sid || !fid} onClick={addOnce}>{monthLabel(month)}에 청구</button>
        </div>
      )}
      {byStudent.length === 0 ? <EmptyState>{monthLabel(month)} 청구가 없습니다. <b>{monthLabel(month)}</b> 탭에서 청구를 만드세요.</EmptyState> : (
        <div className="table-wrap"><table className="t m-rows"><thead><tr><th>학생</th><th>비용</th><th className="num">금액</th><th className="num">낸 돈</th><th>기한</th><th>상태</th></tr></thead>
          <tbody>{byStudent.flatMap(({ s, list }) => list.map((i, k) => (
            <tr key={i.id}><td>{k === 0 ? <b>{s.name}</b> : <b className="m-only">{s.name}</b>}</td><td>{i.feeName}</td><td className="num m-end">{won(i.amount)}</td><td className="num" data-label="낸 돈">{i.paid ? won(i.paid) : '–'}</td><td className="date" title={i.due} data-label="기한">{dayShort(i.due, today)}</td><td className="m-end"><InvoiceBadge i={i} today={today} /></td></tr>
          )))}</tbody></table></div>
      )}
      <p className="tiny muted">청구는 비용표 · 감면으로 계산합니다. 금액을 바꾸려면 설정에서 고친 뒤 새 달부터 적용됩니다 (이미 만든 청구는 그대로).</p>
      <TuitionCert />
    </div>
  );
}

function SettingsTab() {
  const hub = useHub();
  const f = financeOf(hub);
  const setFee = (id: string, patch: Partial<FeeItem>) => hub.updateFinance(x => ({ feeItems: x.feeItems.map(y => (y.id === id ? { ...y, ...patch } : y)) }));
  const addFee = () => hub.updateFinance(x => ({ feeItems: [...x.feeItems, { id: hub.newId('fee'), name: '등록금', amount: 0, cycle: '매월', dueDay: 10, active: true }] }));
  const [d, setD] = useState<Partial<Discount>>({ percent: 50, reason: '형제' });
  const addDiscount = () => {
    if (!d.studentId || !d.from || !(d.percent || d.amount)) return;
    hub.updateFinance(x => ({ discounts: [...x.discounts, { id: hub.newId('disc'), studentId: d.studentId!, feeId: d.feeId || undefined, percent: d.percent || undefined, amount: d.amount || undefined, from: d.from!, to: d.to || undefined, reason: d.reason || '' }] }));
    setD({ percent: 50, reason: '형제' });
  };
  const num = (v: string) => Math.max(0, Number(v.replace(/[^\d]/g, '')) || 0);
  return (
    <div className="stack fin-settings">
      <section>
        <div className="spread"><h2>비용표</h2><button className="btn sm" onClick={addFee}>비용 더하기</button></div>
        <p className="small muted">매월 = 매달 청구, 쿼터 = 3 · 6 · 9 · 12월, 학기 = 3 · 9월, 한 번 = 입학금처럼 청구 탭에서 손으로. 기숙비는 "기숙만"을 켭니다.</p>
        {f.feeItems.length === 0 ? <EmptyState>비용이 없습니다. "비용 더하기"로 시작하세요.</EmptyState> : (
          <div className="table-wrap"><table className="t rows-m"><thead><tr><th>이름</th><th className="num">금액(원)</th><th>주기</th><th className="num">기한(일)</th><th>기숙만</th><th>사용</th></tr></thead>
            <tbody>{f.feeItems.map(x => (
              <tr key={x.id}>
                <td data-label="이름"><input className="input compact" value={x.name} onChange={e => setFee(x.id, { name: e.target.value })} aria-label="이름" /></td>
                <td className="num" data-label="금액(원)"><input className="input compact" aria-label="금액" inputMode="numeric" value={x.amount.toLocaleString()} onChange={e => setFee(x.id, { amount: num(e.target.value) })} style={{ textAlign: 'right', width: 120 }} /></td>
                <td data-label="주기"><select className="input compact" aria-label="주기" value={x.cycle} onChange={e => setFee(x.id, { cycle: e.target.value as FeeCycle })}>{CYCLES.map(c => <option key={c}>{c}</option>)}</select></td>
                <td className="num" data-label="기한(일)"><input className="input compact" aria-label="기한(일)" inputMode="numeric" value={x.dueDay} onChange={e => setFee(x.id, { dueDay: Math.min(28, num(e.target.value)) || 1 })} style={{ textAlign: 'right', width: 56 }} /></td>
                <td data-label="기숙만"><input type="checkbox" checked={!!x.boardingOnly} onChange={e => setFee(x.id, { boardingOnly: e.target.checked })} aria-label="기숙 학생만" /></td>
                <td data-label="사용"><input type="checkbox" checked={x.active} onChange={e => setFee(x.id, { active: e.target.checked })} aria-label="사용" /></td>
              </tr>
            ))}</tbody></table></div>
        )}
      </section>

      <section>
        <h2>감면</h2>
        {/* 칸마다 머리 글 (D1 재무 반드시 3) */}
        <div className="disc-form">
          <label className="field">학생<select className="input compact" value={d.studentId || ''} onChange={e => setD({ ...d, studentId: e.target.value })}><option value="">고르기</option>{hub.students.filter(s => s.status === '재학').map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          <label className="field">비용<select className="input compact" value={d.feeId || ''} onChange={e => setD({ ...d, feeId: e.target.value })}><option value="">모든 비용</option>{f.feeItems.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
          <label className="field">%<input className="input compact" placeholder="50" inputMode="numeric" value={d.percent || ''} onChange={e => setD({ ...d, percent: num(e.target.value), amount: undefined })} style={{ width: 64 }} /></label>
          <label className="field">또는 금액<input className="input compact" placeholder="원" inputMode="numeric" value={d.amount || ''} onChange={e => setD({ ...d, amount: num(e.target.value), percent: undefined })} style={{ width: 110 }} /></label>
          <label className="field">시작<input className="input compact" type="month" value={d.from || ''} onChange={e => setD({ ...d, from: e.target.value })} /></label>
          <label className="field">끝<input className="input compact" type="month" value={d.to || ''} onChange={e => setD({ ...d, to: e.target.value })} title="비우면 계속" /></label>
          <label className="field">사유<input className="input compact" placeholder="형제" value={d.reason || ''} onChange={e => setD({ ...d, reason: e.target.value })} style={{ width: 100 }} /></label>
          <button className="btn sm" disabled={!d.studentId || !d.from || !(d.percent || d.amount)} onClick={addDiscount}>감면 더하기</button>
        </div>
        {f.discounts.length > 0 && (
          <div className="table-wrap"><table className="t small m-rows"><thead><tr><th>학생</th><th>비용</th><th className="num">감면</th><th>기간</th><th>사유</th><th /></tr></thead><tbody>{f.discounts.map(x => (
            <tr key={x.id}><td>{hub.students.find(s => s.id === x.studentId)?.name}</td><td>{f.feeItems.find(y => y.id === x.feeId)?.name || '모든 비용'}</td>
              <td className="num m-end">{x.percent ? `${x.percent}%` : won(x.amount || 0)}</td><td>{x.from} – {x.to || '계속'}</td><td>{x.reason}</td>
              <td className="num m-line"><button className="btn sm" onClick={async () => { if (await ask(askRemove('이 감면'))) hub.updateFinance(y => ({ discounts: y.discounts.filter(z => z.id !== x.id) })); }}>삭제</button></td></tr>
          ))}</tbody></table></div>
        )}
      </section>

      <section>
        <h2>입금자명 규칙 <span className="muted">{f.matchRules.length}</span></h2>
        <p className="small muted">확인할 입금에서 학생을 한 번 고르면 생깁니다. 같은 입금자명은 다음부터 자동으로 그 학생에게 들어갑니다.</p>
        {f.matchRules.length > 0 && (
          <div className="table-wrap"><table className="t small m-rows"><tbody>{f.matchRules.map(r => (
            <tr key={r.id}><td>{r.pattern}</td><td className="m-end">→ {r.studentId ? hub.students.find(s => s.id === r.studentId)?.name : r.category}</td>
              <td className="num m-line"><button className="btn sm" onClick={async () => { if (await ask(askRemove('이 입금자명 규칙'))) hub.updateFinance(y => ({ matchRules: y.matchRules.filter(z => z.id !== r.id) })); }}>삭제</button></td></tr>
          ))}</tbody></table></div>
        )}
      </section>
    </div>
  );
}

/** 예산 (틀): 학년도 × 항목 예산과 실제 쓴 돈. 값은 지난 내역을 올려 분석한 뒤 채운다 (사용자 2026-12-03). */
function BudgetTab({ year }: { year: number }) {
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
      <p className="small muted">예산은 현재 틀만 있습니다. 지난 해 거래내역 · 결산 자료를 올리면 항목별로 분석해 금액을 채웁니다. 쓴 돈은 거래 내역의 출금 분류에서 자동으로 더해집니다.</p>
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
function CloseTab({ month, today }: { month: string; today: string }) {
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
        ].filter(Boolean).join(' · ')}. 월 탭 · 거래 내역 탭에서 정리해 주세요.</div>
      ) : c.totalIn + c.totalOut > 0 ? <p className="small muted no-print">확인할 것이 없습니다. 인쇄해 보관해 주세요.</p> : null}
      {c.totalIn + c.totalOut === 0 ? <EmptyState>{monthLabel(month)} 거래가 없습니다. 거래 내역 탭에서 은행 파일을 올리세요.</EmptyState> : (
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
