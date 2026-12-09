'use client';
// 청구 줄 편집 (공통 부품, B-05 범위 추가 13): 줄을 누르면 그 줄 아래 펼침 — 연결된 입금(연결 풀기 · 실행 취소) · 메모 · 면제 · 취소.
// 청구 금액은 여기서 고치지 않는다(비용표 · 학생별 금액 · 감면에서만). 학생 수납 상세 「청구 · 납부」에서 쓴다.
import { useEffect } from 'react';
import { financeOf, useHub } from '@/lib/store';
import { canCancel, canUnlink, isOpen, unlinkTx } from '@/lib/finance';
import { won } from '@/lib/rules';
import { dayShort } from '@/lib/weeks';
import { toast, undoToast } from '@/lib/toast';
import { askDo } from '@/lib/messages';
import { Badge, ExpandItem, ask, useExpand } from '@/components/ui';
import type { BankTx, Invoice } from '@/lib/types';

const monthLabel = (ym: string) => `${ym.slice(0, 4)}년 ${Number(ym.slice(5))}월`;

export function InvoiceBadge({ i, today }: { i: Invoice; today: string }) {
  if (isOpen(i) && i.due < today) return <Badge tone="red">{i.status === '일부' ? '일부 · 미납' : '미납'}</Badge>;
  const tone = i.status === '납부' ? 'green' : i.status === '일부' ? 'orange' : 'line';
  return <Badge tone={tone}>{i.status}</Badge>;
}

/** 청구 목록 (줄 = 기간 · 비용 · 기한 · 금액 · 상태). openFirst = 처음에 펼쳐 둘 청구 id */
export default function InvoiceEdit({ invoices, today, openFirst }: { invoices: Invoice[]; today: string; openFirst?: string }) {
  const hub = useHub();
  const f = financeOf(hub);
  const { open, setOpen, toggle } = useExpand();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (openFirst) setOpen(openFirst); }, [openFirst]);
  const setInv = (id: string, patch: Partial<Invoice>) => hub.updateFinance(x => ({ invoices: x.invoices.map(y => (y.id === id ? { ...y, ...patch } : y)) }));
  // 연결 풀기: 바뀐 청구 · 입금만 기억해 두었다가 "실행 취소"로 되돌린다
  const unlink = (t: BankTx) => {
    const r = unlinkTx(f.invoices, f.bankTx, t.id);
    if (r.blocked) { toast(r.blocked, 'error'); return; }
    const prevInv = new Map(f.invoices.filter((x, k) => r.invoices[k] !== x).map(x => [x.id, x]));
    hub.updateFinance(() => ({ invoices: r.invoices, bankTx: r.bankTx }));
    undoToast(`${t.memo || '입금'} ${won(t.inAmount)} 연결을 풀었습니다`, () => hub.updateFinance(x => ({
      invoices: x.invoices.map(y => prevInv.get(y.id) || y),
      bankTx: x.bankTx.map(y => (y.id === t.id ? t : y)),
    })));
  };
  const cancel = async (i: Invoice) => {
    if (await ask(askDo(`${monthLabel(i.period)} ${i.feeName} 청구를 취소합니다.`, '취소', '청구는 "취소"로 남고 미납 · 합계에서 빠집니다.'))) setInv(i.id, { status: '취소' });
  };
  // 그리는 함수(컴포넌트가 아님): 메모 칸이 글자마다 다시 만들어지지 않게
  const panel = (i: Invoice) => {
    const txs = f.bankTx.filter(t => i.txIds.includes(t.id)).sort((a, b) => a.date.localeCompare(b.date));
    return (
      <div className="stack">
        <div>
          <div className="inv-field-head">연결된 입금</div>
          {txs.length === 0 ? <p className="small muted inv-flush">연결된 입금이 없습니다.</p> : (
            <ul className="inv-tx-list">{txs.map(t => (
              <li key={t.id} className="row">
                <span className="date">{t.date}</span><span>{t.memo || '–'}</span><span className="num">{won(t.inAmount)}</span>
                {(() => { const why = canUnlink(f.invoices, f.bankTx, t.id); return why ? <span className="tiny muted">{why}</span> : <button className="btn sm" onClick={() => unlink(t)}>연결 풀기</button>; })()}
              </li>
            ))}</ul>
          )}
        </div>
        {(i.notices || []).length > 0 && <p className="small muted inv-flush">납부 안내 보냄: {(i.notices || []).map(n => `${n.at.slice(0, 10)} ${n.by}`).join(' · ')}</p>}
        <label className="field">메모<textarea className="input inv-memo" rows={2} value={i.note || ''} onChange={e => setInv(i.id, { note: e.target.value || undefined })} /></label>
        {(isOpen(i) || canCancel(i)) && (
          <div className="row">
            {isOpen(i) && <button className="btn sm" onClick={() => setInv(i.id, { status: '면제' })}>면제</button>}
            {canCancel(i) && <button className="btn sm" onClick={() => cancel(i)}>취소</button>}
          </div>
        )}
      </div>
    );
  };
  return (
    <ul className="x-list">{invoices.map(i => (
      <ExpandItem key={i.id} id={i.id} open={open === i.id} onToggle={toggle}
        title={<><b>{monthLabel(i.period)}</b><span className="muted"> · {i.feeName}</span></>}
        meta={`${dayShort(i.due, today)}${i.paid ? ` · 낸 돈 ${won(i.paid)}` : ''}`}
        end={<><span className="num">{won(i.amount)}</span>&nbsp;<InvoiceBadge i={i} today={today} /></>}>
        {panel(i)}
      </ExpandItem>
    ))}</ul>
  );
}
