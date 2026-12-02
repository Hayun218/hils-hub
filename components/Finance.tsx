'use client';
// 재무 화면 (회계 권한): 이번 달(청구 · 미납 · 확인할 거래) · 거래 내역(은행 파일 올리기) · 청구 · 설정(비용표 · 감면 · 규칙).
// 계산은 lib/finance.ts, 파일 읽기는 lib/bankFile.ts. 설계: docs/plan/system-spec.md 4장
import { useMemo, useState } from 'react';
import { financeOf, useHub } from '@/lib/store';
import { useAuth } from '@/lib/auth';
import { DEMO_TODAY, won } from '@/lib/rules';
import { applyPayment, autoMatch, generateInvoices, invoiceFor, isOpen, learnRule, remaining, suggestMatch, unpaidInvoices } from '@/lib/finance';
import { mergeTx, readBankFile, rowsToTx } from '@/lib/bankFile';
import type { BankTx, Discount, FeeCycle, FeeItem, Invoice } from '@/lib/types';
import { Badge, CountStrip, FilterChips, ListTabs, Select } from '@/components/ui';

type Tab = '이번 달' | '거래 내역' | '청구' | '설정';
const CYCLES: FeeCycle[] = ['매월', '쿼터', '학기', '한 번'];
const INCOME_KINDS = ['후원금', '지원사업', '이자', '환불', '기타 수입'];

/** 학년도(3월 시작) 열두 달 */
function monthsOf(today: string) {
  const y = Number(today.slice(0, 4)) - (Number(today.slice(5, 7)) < 3 ? 1 : 0);
  return Array.from({ length: 12 }, (_, i) => {
    const m = ((i + 2) % 12) + 1;
    const yy = i < 10 ? y : y + 1;
    return `${yy}-${String(m).padStart(2, '0')}`;
  });
}
const monthLabel = (ym: string) => `${ym.slice(0, 4)}년 ${Number(ym.slice(5))}월`;

function InvoiceBadge({ i, today }: { i: Invoice; today: string }) {
  if (isOpen(i) && i.due < today) return <Badge tone="red">{i.status === '일부' ? '일부 · 미납' : '미납'}</Badge>;
  const tone = i.status === '납부' ? 'green' : i.status === '일부' ? 'orange' : 'line';
  return <Badge tone={tone}>{i.status}</Badge>;
}

export default function Finance() {
  const hub = useHub();
  const auth = useAuth();
  const today = DEMO_TODAY;
  const months = monthsOf(today);
  const [tab, setTab] = useState<Tab>('이번 달');
  const [month, setMonth] = useState(today.slice(0, 7));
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
          <p>비용표대로 청구를 만들고, 은행 거래내역 파일을 올리면 입금이 청구에 자동으로 맞춰집니다. 못 맞춘 것만 확인하세요.</p>
        </div>
        <div className="row"><Select label="달" value={month} onChange={setMonth} options={months.map(m => ({ value: m, label: monthLabel(m) }))} /></div>
      </div>
      <ListTabs<Tab> value={tab} onChange={setTab} items={[
        { key: '이번 달', label: monthLabel(month) },
        { key: '거래 내역', count: monthTx.length },
        { key: '청구', count: monthInv.length },
        { key: '설정' },
      ]} />
      {tab === '이번 달' && <MonthTab month={month} today={today} toCheck={toCheck} unpaid={unpaid} name={name} me={auth.me?.name || ''} />}
      {tab === '거래 내역' && <TxTab month={month} name={name} />}
      {tab === '청구' && <InvoiceTab month={month} today={today} name={name} />}
      {tab === '설정' && <SettingsTab />}
    </>
  );
}

function MonthTab({ month, today, toCheck, unpaid, name, me }: { month: string; today: string; toCheck: BankTx[]; unpaid: Invoice[]; name: (id?: string) => string; me: string }) {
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
          : <div className="table-wrap"><table className="t"><thead><tr><th>날짜</th><th>입금자 · 내용</th><th className="num">금액</th><th>누구의 돈인가요</th></tr></thead>
            <tbody>{toCheck.map(t => <CheckRow key={t.id} t={t} me={me} />)}</tbody></table></div>}
      </section>

      <section>
        <h2>미납 <span className="muted">{unpaid.length}</span></h2>
        {unpaid.length === 0 ? <p className="small muted">기한 지난 미납이 없습니다.</p> : (
          <div className="table-wrap"><table className="t"><thead><tr><th>학생</th><th>비용</th><th>기간</th><th className="num">남은 돈</th><th>기한</th><th /></tr></thead>
            <tbody>{unpaid.sort((a, b) => a.due.localeCompare(b.due)).map(i => (
              <tr key={i.id}><td><b>{name(i.studentId)}</b></td><td>{i.feeName}</td><td>{monthLabel(i.period)}</td>
                <td className="num">{won(remaining(i))}</td><td>{i.due} <InvoiceBadge i={i} today={today} /></td>
                <td className="num"><button className="btn sm" onClick={() => waive(i.id)}>면제</button></td></tr>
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
      <td>{t.date.slice(5)}</td>
      <td>{t.memo || '–'}<div className="tiny muted">{sug.reason}</div></td>
      <td className="num">{won(t.inAmount)}</td>
      <td>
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
  const f = financeOf(hub);
  const [account, setAccount] = useState('운영 계좌');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState<'전체' | '입금' | '출금' | '확인 필요'>('전체');

  const upload = async (file: File) => {
    setBusy(true); setErr(''); setMsg('');
    try {
      const rows = await readBankFile(file.name, await file.arrayBuffer());
      const incoming = rowsToTx(rows, account.trim() || '운영 계좌', new Date().toISOString());
      let added = 0;
      let matched = 0;
      hub.updateFinance(x => {
        const m = mergeTx(x.bankTx, incoming);
        added = m.added;
        const r = autoMatch({ students: hub.students, invoices: x.invoices, matchRules: x.matchRules }, m.all);
        matched = r.matched;
        return { bankTx: r.bankTx, invoices: r.invoices };
      });
      setMsg(`${file.name}: 거래 ${incoming.length}줄 중 새 거래 ${added}건 (겹침 ${incoming.length - added}건), 입금 자동 매칭 ${matched}건`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally { setBusy(false); }
  };

  const list = useMemo(() => f.bankTx.filter(t => t.date.startsWith(month)).filter(t =>
    show === '입금' ? t.inAmount > 0 : show === '출금' ? t.outAmount > 0 : show === '확인 필요' ? t.inAmount > 0 && !t.link : true,
  ).sort((a, b) => a.date.localeCompare(b.date)), [f.bankTx, month, show]);
  const linkText = (t: BankTx) => {
    if (t.link?.kind === 'invoice') {
      const sid = f.invoices.find(i => t.link!.ids.includes(i.id))?.studentId;
      return `${name(sid)} 청구${t.confirmedBy === 'auto' ? ' (자동)' : ''}`;
    }
    if (t.category) return t.category;
    return t.inAmount > 0 ? '확인 필요' : '–';
  };
  const sumIn = list.reduce((a, t) => a + t.inAmount, 0);
  const sumOut = list.reduce((a, t) => a + t.outAmount, 0);

  return (
    <div className="stack">
      <section>
        <h2>은행 거래내역 올리기</h2>
        <p className="small muted">인터넷뱅킹 → 거래내역 조회 → 엑셀(.xlsx) 또는 CSV로 내려받아 그대로 올립니다. 같은 파일을 다시 올려도 겹치지 않습니다. 원본 파일은 저장하지 않고 거래 줄만 남깁니다.</p>
        <div className="row">
          <label className="pick"><span className="pick-label">계좌</span><input value={account} onChange={e => setAccount(e.target.value)} style={{ width: 160 }} /></label>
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
          <FilterChips options={['전체', '입금', '출금', '확인 필요'] as const} value={show} onChange={setShow} />
          <span className="summary-line">입금 {won(sumIn)} · 출금 {won(sumOut)}</span>
        </div>
        {list.length === 0 ? <p className="small muted">{monthLabel(month)} 거래가 없습니다.</p> : (
          <div className="table-wrap"><table className="t"><thead><tr><th>날짜</th><th>내용</th><th className="num">입금</th><th className="num">출금</th><th className="num">잔액</th><th>연결</th></tr></thead>
            <tbody>{list.map(t => (
              <tr key={t.id}><td>{t.date.slice(5)}</td><td>{t.memo || '–'}<div className="tiny muted">{t.account}</div></td>
                <td className="num">{t.inAmount ? won(t.inAmount) : ''}</td><td className="num">{t.outAmount ? won(t.outAmount) : ''}</td>
                <td className="num">{t.balance !== undefined ? won(t.balance) : '–'}</td><td>{linkText(t)}</td></tr>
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
      {byStudent.length === 0 ? <p className="small muted">{monthLabel(month)} 청구가 없습니다. <b>{monthLabel(month)}</b> 탭에서 청구를 만드세요.</p> : (
        <div className="table-wrap"><table className="t"><thead><tr><th>학생</th><th>비용</th><th className="num">금액</th><th className="num">낸 돈</th><th>기한</th><th>상태</th></tr></thead>
          <tbody>{byStudent.flatMap(({ s, list }) => list.map((i, k) => (
            <tr key={i.id}><td>{k === 0 ? <b>{s.name}</b> : ''}</td><td>{i.feeName}</td><td className="num">{won(i.amount)}</td><td className="num">{i.paid ? won(i.paid) : '–'}</td><td>{i.due}</td><td><InvoiceBadge i={i} today={today} /></td></tr>
          )))}</tbody></table></div>
      )}
      <p className="tiny muted">청구는 비용표 · 감면으로 계산합니다. 금액을 바꾸려면 설정에서 고친 뒤 새 달부터 적용됩니다 (이미 만든 청구는 그대로).</p>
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
    <div className="stack">
      <section>
        <div className="spread"><h2>비용표</h2><button className="btn sm" onClick={addFee}>비용 더하기</button></div>
        <p className="small muted">매월 = 매달 청구, 쿼터 = 3 · 6 · 9 · 12월, 학기 = 3 · 9월, 한 번 = 입학금처럼 청구 탭에서 손으로. 기숙비는 "기숙만"을 켭니다.</p>
        {f.feeItems.length === 0 ? <p className="small muted">비용이 없습니다. "비용 더하기"로 시작하세요.</p> : (
          <div className="table-wrap"><table className="t"><thead><tr><th>이름</th><th className="num">금액(원)</th><th>주기</th><th className="num">기한(일)</th><th>기숙만</th><th>사용</th></tr></thead>
            <tbody>{f.feeItems.map(x => (
              <tr key={x.id}>
                <td><input value={x.name} onChange={e => setFee(x.id, { name: e.target.value })} /></td>
                <td className="num"><input inputMode="numeric" value={x.amount.toLocaleString()} onChange={e => setFee(x.id, { amount: num(e.target.value) })} style={{ textAlign: 'right', width: 120 }} /></td>
                <td><select value={x.cycle} onChange={e => setFee(x.id, { cycle: e.target.value as FeeCycle })}>{CYCLES.map(c => <option key={c}>{c}</option>)}</select></td>
                <td className="num"><input inputMode="numeric" value={x.dueDay} onChange={e => setFee(x.id, { dueDay: Math.min(28, num(e.target.value)) || 1 })} style={{ textAlign: 'right', width: 56 }} /></td>
                <td><input type="checkbox" checked={!!x.boardingOnly} onChange={e => setFee(x.id, { boardingOnly: e.target.checked })} aria-label="기숙 학생만" /></td>
                <td><input type="checkbox" checked={x.active} onChange={e => setFee(x.id, { active: e.target.checked })} aria-label="사용" /></td>
              </tr>
            ))}</tbody></table></div>
        )}
      </section>

      <section>
        <h2>감면</h2>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <select value={d.studentId || ''} onChange={e => setD({ ...d, studentId: e.target.value })} aria-label="학생"><option value="">학생</option>{hub.students.filter(s => s.status === '재학').map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
          <select value={d.feeId || ''} onChange={e => setD({ ...d, feeId: e.target.value })} aria-label="비용"><option value="">모든 비용</option>{f.feeItems.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
          <input placeholder="%" inputMode="numeric" value={d.percent || ''} onChange={e => setD({ ...d, percent: num(e.target.value), amount: undefined })} style={{ width: 64 }} aria-label="감면 %" />
          <input placeholder="또는 금액" inputMode="numeric" value={d.amount || ''} onChange={e => setD({ ...d, amount: num(e.target.value), percent: undefined })} style={{ width: 110 }} aria-label="감면 금액" />
          <input type="month" value={d.from || ''} onChange={e => setD({ ...d, from: e.target.value })} aria-label="시작 달" />
          <input type="month" value={d.to || ''} onChange={e => setD({ ...d, to: e.target.value })} aria-label="끝 달 (비우면 계속)" />
          <input placeholder="사유" value={d.reason || ''} onChange={e => setD({ ...d, reason: e.target.value })} style={{ width: 100 }} />
          <button className="btn sm" disabled={!d.studentId || !d.from || !(d.percent || d.amount)} onClick={addDiscount}>감면 더하기</button>
        </div>
        {f.discounts.length > 0 && (
          <div className="table-wrap"><table className="t small"><tbody>{f.discounts.map(x => (
            <tr key={x.id}><td>{hub.students.find(s => s.id === x.studentId)?.name}</td><td>{f.feeItems.find(y => y.id === x.feeId)?.name || '모든 비용'}</td>
              <td className="num">{x.percent ? `${x.percent}%` : won(x.amount || 0)}</td><td>{x.from} – {x.to || '계속'}</td><td>{x.reason}</td>
              <td className="num"><button className="btn sm" onClick={() => hub.updateFinance(y => ({ discounts: y.discounts.filter(z => z.id !== x.id) }))}>지우기</button></td></tr>
          ))}</tbody></table></div>
        )}
      </section>

      <section>
        <h2>입금자명 규칙 <span className="muted">{f.matchRules.length}</span></h2>
        <p className="small muted">확인할 입금에서 학생을 한 번 고르면 생깁니다. 같은 입금자명은 다음부터 자동으로 그 학생에게 들어갑니다.</p>
        {f.matchRules.length > 0 && (
          <div className="table-wrap"><table className="t small"><tbody>{f.matchRules.map(r => (
            <tr key={r.id}><td>{r.pattern}</td><td>→ {r.studentId ? hub.students.find(s => s.id === r.studentId)?.name : r.category}</td>
              <td className="num"><button className="btn sm" onClick={() => hub.updateFinance(y => ({ matchRules: y.matchRules.filter(z => z.id !== r.id) }))}>지우기</button></td></tr>
          ))}</tbody></table></div>
        )}
      </section>
    </div>
  );
}
