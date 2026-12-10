'use client';
// 학생별 수납 상세 (B-05, 회계 권한): 머리 · 기준 달 · 요약 한 줄 → 청구 · 납부(InvoiceEdit) → 금액표(기본 → 학생별 조정 → 감면 · 장학 → 최종, 줄을 누르면 조정) → 장학 · 감면 → 교육비 납입 증명서(B-64).
// 계산은 lib/finance.ts feeBreakdown(청구 invoiceFor와 같은 계산). 학생별 금액은 비용표(feeItems) 안 studentAmounts라 재무 RLS 그대로.
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { useAuth } from '@/lib/auth';
import { can } from '@/lib/permissions';
import { financeOf, useHub } from '@/lib/store';
import { feeBreakdown, periodLabel, remaining, unpaidInvoices } from '@/lib/finance';
import { toast } from '@/lib/toast';
import { fiscalMonths } from '@/lib/budget';
import { today as kstToday, won } from '@/lib/rules';
import { askRemove } from '@/lib/messages';
import { CountStrip, PageHead, Select, EmptyState, ask, rowLink, PageLoading } from '@/components/ui';
import InvoiceEdit from '@/components/InvoiceEdit';
import TuitionCert from '@/components/TuitionCert';
import { useAutoBilling } from '@/components/Finance';
import type { FeeItem, Student } from '@/lib/types';

const monthLabel = (ym: string) => `${ym.slice(0, 4)}년 ${Number(ym.slice(5))}월`;

export default function StudentFinancePage() {
  const auth = useAuth();
  if (!can(auth.me, 'accounting')) {
    return <div className="page flat"><PageHead title="학생별 수납" /><p className="small muted">학생별 수납은 회계 권한이 있는 교직원만 봅니다. 관리자에게 권한을 요청해 주세요.</p></div>;
  }
  return <Suspense fallback={<PageLoading />}><StudentFinance /></Suspense>;
}

function StudentFinance() {
  useAutoBilling(); // 규칙대로 생길 청구를 자동 기록 (수납 화면과 같은 것)
  const { id } = useParams<{ id: string }>();
  const hub = useHub();
  const f = financeOf(hub);
  const today = kstToday();
  const s = hub.students.find(x => x.id === id);
  const qMonth = useSearchParams().get('month'); // 수납 내역 · 미리보기에서 들어오면 그 달
  const [ym, setYm] = useState(qMonth && /^\d{4}-\d{2}$/.test(qMonth) ? qMonth : today.slice(0, 7)); // 기준 달: 금액표 · 청구 펼침 기준
  const [openFee, setOpenFee] = useState<string | null>(null);
  if (!hub.loaded) return <PageLoading />;
  if (!s) return <div className="page flat"><PageHead title="학생별 수납" back={{ href: '/admin/finance', label: '수납으로' }} /><EmptyState>학생을 찾지 못했습니다.</EmptyState></div>;

  const months = [...new Set([...fiscalMonths(today, hub.schoolInfo?.fiscalStartMonth ?? 1), ym])].sort();
  // 금액표는 정기 항목(매월 · 쿼터 · 학기)만. 1회 항목은 청구된 것이 있으면 청구 · 납부에서 보인다
  const fees = f.feeItems.filter(x => x.active && x.cycle !== '한 번' && (!x.boardingOnly || s.boarding));
  const arrears = unpaidInvoices(f.invoices, today).filter(i => i.studentId === s.id).reduce((n, i) => n + remaining(i), 0);
  const discounts = f.discounts.filter(d => d.studentId === s.id);
  const invoices = f.invoices.filter(i => i.studentId === s.id).sort((a, b) => b.period.localeCompare(a.period) || a.feeName.localeCompare(b.feeName));
  const monthLive = invoices.filter(i => i.period === ym && i.status !== '취소' && i.status !== '면제');
  const mBilled = monthLive.reduce((n, i) => n + i.amount, 0), mPaid = monthLive.reduce((n, i) => n + i.paid, 0), mLeft = monthLive.reduce((n, i) => n + remaining(i), 0);
  const w = (n: number) => (n ? won(n) : '–');
  const head = [s.classGroup || '반 없음', s.boarding ? '기숙' : '통학', !s.boarding && s.commuteReason?.reason ? `통학 사유: ${s.commuteReason.reason}` : ''].filter(Boolean).join(' · ');

  return (
    <div className="page flat">
      <PageHead title={`${s.name} 수납`} desc={head} back={{ href: '/admin/finance', label: '수납으로' }} />
      {/* 기준 달은 머리 아래 첫 줄 왼쪽 하나(수납 화면과 같은 자리): 금액표 · 청구 펼침 기준 */}
      <div className="period-bar">
        <Select title="기준 달" value={ym} onChange={v => { setYm(v); setOpenFee(null); }} options={months.map(m => ({ value: m, label: monthLabel(m) }))} />
      </div>
      {/* 요약 한 줄: 수납 화면과 같은 CountStrip 모양, 미납만 danger 톤 */}
      <CountStrip items={[
        { label: `${Number(ym.slice(5))}월 청구`, n: mBilled, text: w(mBilled) }, { label: '낸 돈', n: mPaid, text: w(mPaid), tone: 'ok' },
        { label: '남은 돈', n: mLeft, text: w(mLeft), tone: 'caution' }, { label: '누적 미납', n: arrears, text: w(arrears), tone: 'danger' },
      ]} />

      <div className="fin-sections">
        <section>
          <h2>청구 · 납부</h2>
          {/* 줄을 누르면 그 줄 아래 펼침: 연결된 입금(연결 풀기) · 메모 · 면제 · 취소 (공통 InvoiceEdit, 금액 칸 없음) */}
          {invoices.length === 0 ? <p className="small muted">아직 청구가 없습니다.</p>
            : <InvoiceEdit invoices={invoices} today={today} openFirst={invoices.find(i => i.period === ym)?.id} />}
        </section>

        <section>
          <h2>금액표 <span className="muted">{monthLabel(ym)}</span></h2>
          {fees.length === 0 ? <p className="small muted">이 학생에게 해당하는 정기 비용이 없습니다.</p> : (
            <div className="table-wrap"><table className="t rows-m"><thead><tr><th>항목</th><th className="num">기본</th><th className="num">학생별 조정</th><th className="num">감면 · 장학</th><th className="num">최종</th><th /></tr></thead>
              <tbody>{fees.flatMap(x => {
                const b = feeBreakdown(s, x, ym, f.discounts);
                const on = openFee === x.id;
                const row = (
                  <tr key={x.id} {...rowLink(() => setOpenFee(on ? null : x.id), on ? 'on' : '')} aria-expanded={on}>
                    <td><b>{x.name}</b></td><td className="num" data-label="기본">{w(b.base)}</td>
                    <td className="num" data-label="학생별 조정">{b.adjusted ? w(b.adjusted.amount) : '–'}</td>
                    <td className="num" data-label="감면 · 장학">{b.discount ? `−${won(b.discount)}` : '–'}</td>
                    <td className="num" data-label="최종"><b>{w(b.final)}</b></td>
                    <td className="chev" aria-hidden>{on ? '⌃' : '›'}</td>
                  </tr>
                );
                return on ? [row, <tr key={`${x.id}-adj`} className="fin-adj-row"><td colSpan={6}><AdjustPanel s={s} fee={x} current={b.adjusted?.amount ?? b.base} ym={ym} onClose={() => setOpenFee(null)} /></td></tr>] : [row];
              })}</tbody></table></div>
          )}
        </section>

        <section>
          <h2>장학 · 감면</h2>
          {discounts.length === 0 ? <p className="small muted">장학 · 감면이 없습니다.</p> : (
            <div className="table-wrap"><table className="t rows-m"><thead><tr><th>비용</th><th className="num">감면</th><th>기간</th><th>사유</th></tr></thead>
              <tbody>{discounts.map(d => (
                <tr key={d.id}><td>{f.feeItems.find(y => y.id === d.feeId)?.name || '모든 비용'}</td><td className="num" data-label="감면">{d.percent ? `${d.percent}%` : w(d.amount || 0)}</td><td data-label="기간">{periodLabel(d.from, d.to)}</td><td data-label="사유">{d.reason || '–'}</td></tr>
              ))}</tbody></table></div>
          )}
          <p className="small muted">장학 · 감면은 <Link href="/admin/finance">수납</Link> 기본 설정 탭의 감면에서 고칩니다.</p>
        </section>

        <section>
          <h2>교육비 납입 증명서</h2>
          {/* 연말정산용: 기간 안에 청구와 연결된 입금만, 입금된 날 기준 (lib/tuitionCert.ts). 발급하면 기록 + 인쇄 */}
          <TuitionCert student={s} />
        </section>
      </div>
    </div>
  );
}

/** 금액표 한 줄 펼침: 학생별 금액 조정(금액 · 시작 달 · 사유 필수) + 그 항목의 조정 이력. 저장은 비용표 feeItems.studentAmounts에 더한다 */
function AdjustPanel({ s, fee, current, ym, onClose }: { s: Student; fee: FeeItem; current: number; ym: string; onClose: () => void }) {
  const hub = useHub();
  const auth = useAuth();
  const f = financeOf(hub);
  const today = kstToday();
  // 시작 달 후보: 기준 달부터 12달. 기본 = 이 항목 청구가 아직 없는 첫 달(다음 청구 달)
  const startMonths = Array.from({ length: 12 }, (_, i) => { const d = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + i, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; });
  const billed = new Set(f.invoices.filter(i => i.studentId === s.id && i.feeId === fee.id).map(i => i.period));
  const [amount, setAmount] = useState(String(current));
  const [from, setFrom] = useState(startMonths.find(m => m >= today.slice(0, 7) && !billed.has(m)) || startMonths[0]);
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');
  const num = (v: string) => Number(v.replace(/[^\d]/g, '')) || 0;
  const history = (fee.studentAmounts || []).filter(a => a.studentId === s.id).sort((p, q) => q.from.localeCompare(p.from) || q.at.localeCompare(p.at));
  const save = () => {
    if (!amount.replace(/[^\d]/g, '')) { setErr('금액을 넣어 주세요.'); return; }
    if (!reason.trim()) { setErr('조정 사유를 적어 주세요.'); return; }
    const entry = { studentId: s.id, amount: num(amount), from, reason: reason.trim(), by: auth.me?.name || '', at: new Date().toISOString() };
    hub.updateFinance(x => ({ feeItems: x.feeItems.map(y => (y.id === fee.id ? { ...y, studentAmounts: [...(y.studentAmounts || []), entry] } : y)) }));
    toast(`${fee.name} ${monthLabel(from)}부터 ${won(entry.amount)}으로 조정했습니다.`);
    onClose();
  };
  const remove = async (at: string) => {
    if (!(await ask(askRemove('이 학생별 금액 조정')))) return;
    hub.updateFinance(x => ({ feeItems: x.feeItems.map(y => (y.id === fee.id ? { ...y, studentAmounts: (y.studentAmounts || []).filter(a => !(a.studentId === s.id && a.at === at)) } : y)) }));
  };
  return (
    <div className="fin-adj">
      <p className="small muted">시작 달부터 새로 만드는 청구에 적용됩니다. 이미 기록된 청구는 그대로입니다.</p>
      <div className="disc-form">
        <label className="field">금액<input className="input compact fin-amount" inputMode="numeric" value={amount ? num(amount).toLocaleString() : ''} onChange={e => { setAmount(e.target.value); setErr(''); }} /></label>
        <label className="field">시작 달<select className="input compact" value={from} onChange={e => setFrom(e.target.value)}>{startMonths.map(m => <option key={m} value={m}>{monthLabel(m)}{billed.has(m) ? ' (청구 있음)' : ''}</option>)}</select></label>
        <label className="field fin-reason">사유<input className="input compact" value={reason} onChange={e => { setReason(e.target.value); setErr(''); }} aria-invalid={!!err && !reason.trim()} /></label>
        <button className="btn sm" onClick={onClose}>취소</button>
        <button className="btn sm primary" onClick={save}>저장</button>
      </div>
      {err && <p className="field-err" role="alert">{err}</p>}
      {history.length > 0 && (
        <table className="t small fin-adj-hist"><thead><tr><th className="num">금액</th><th>시작 달</th><th>사유</th><th>정한 사람</th><th /></tr></thead>
          <tbody>{history.map(a => (
            <tr key={a.at}><td className="num">{won(a.amount)}</td><td>{monthLabel(a.from)}</td><td>{a.reason}</td><td>{a.by || '–'} · {a.at.slice(0, 10)}</td>
              <td className="num"><button className="linklike small" onClick={() => remove(a.at)}>삭제</button></td></tr>
          ))}</tbody></table>
      )}
    </div>
  );
}
