'use client';
// 확인할 입금 (B-05 범위 추가 18): 자동 기입이 못 맞춘 입금 한 줄 + 그 줄들을 바로 보여 주는 창.
// 줄(DepositCheckRow)은 자동 기입 창의 확인 단계와 거래 내역에서 올린 뒤 창이 함께 쓴다(처리 함수 한 벌).
//  - 맞음: 제안(학생 이름 · 보호자 이름 · 형제 합계)대로 기입. 한 학생이면 입금자명을 규칙으로 기억, 형제 여러 명이면 규칙을 남기지 않는다(규칙은 학생 하나만 가리키므로)
//  - 학생 고르기 → 넣기: 그 학생 미납에 기한 순으로 넣고 규칙 기억 · 「학생 입금 아님」을 누르면 분류 고르기 → 분류
import { useState } from 'react';
import { financeOf, useHub } from '@/lib/store';
import { useAuth } from '@/lib/auth';
import { applyPayment, isOpen, learnRule, remaining, suggestMatch } from '@/lib/finance';
import { today as kstToday, won } from '@/lib/rules';
import { dayShort } from '@/lib/weeks';
import { backdropClose } from '@/components/ui';
import type { BankTx, Invoice, MatchRule } from '@/lib/types';

export const INCOME_KINDS = ['후원금', '지원사업', '이자', '환불', '기타 수입'];

/** 입금 한 건을 청구 묶음에 넣는다 (규칙은 studentId가 있을 때만) */
function linkTx(t: BankTx, ids: string[], me: string, ruleStudent?: string) {
  return (x: { invoices: Invoice[]; bankTx: BankTx[]; matchRules: MatchRule[] }) => ({
    invoices: applyPayment(x.invoices, t, ids),
    bankTx: x.bankTx.map(b => (b.id === t.id ? { ...b, link: { kind: 'invoice' as const, ids }, confirmedBy: me } : b)),
    matchRules: ruleStudent ? learnRule(x.matchRules, t.memo, { studentId: ruleStudent }) : x.matchRules,
  });
}

export function DepositCheckRow({ t }: { t: BankTx }) {
  const hub = useHub();
  const auth = useAuth();
  const me = auth.me?.name || '교직원';
  const f = financeOf(hub);
  const sug = suggestMatch(t, { students: hub.students, invoices: f.invoices, rules: f.matchRules, bankTx: f.bankTx });
  const [pick, setPick] = useState(sug.studentId || '');
  const [kind, setKind] = useState('');
  const [other, setOther] = useState(false);
  const students = hub.students.filter(s => s.status === '재학' || f.invoices.some(i => i.studentId === s.id && isOpen(i)));
  const nameOf = (id?: string) => hub.students.find(s => s.id === id)?.name || '';
  const sugInv = f.invoices.filter(i => sug.invoiceIds.includes(i.id));
  const sugStudents = [...new Set(sugInv.map(i => i.studentId))];
  const accept = () => hub.updateFinance(linkTx(t, sug.invoiceIds, me, sugStudents.length === 1 ? sugStudents[0] : undefined));
  const toStudent = () => {
    const ids = f.invoices.filter(i => i.studentId === pick && isOpen(i)).map(i => i.id);
    hub.updateFinance(linkTx(t, ids, me, pick));
  };
  const toOther = () => hub.updateFinance(x => ({
    bankTx: x.bankTx.map(b => (b.id === t.id ? { ...b, category: kind, link: { kind: 'other', ids: [] }, confirmedBy: me } : b)),
    matchRules: learnRule(x.matchRules, t.memo, { category: kind }),
  }));
  const open = f.invoices.filter(i => i.studentId === pick && isOpen(i));
  const sugText = sugInv.length
    ? `${sugStudents.map(nameOf).join(' · ')} 청구 ${sugInv.length}건 ${won(sugInv.reduce((a, i) => a + remaining(i), 0))} · ${sug.reason}`
    : sug.reason;
  return (
    <tr>
      <td className="date" title={t.date}>{dayShort(t.date, kstToday())}</td>
      <td>{t.memo || '–'}<div className="tiny muted">{sugText}</div></td>
      <td className="num">{won(t.inAmount)}</td>
      <td className="act">
        {/* 첫 길: 학생 고르기 → 넣기. 「학생 입금 아님」을 눌러야 분류 고르기가 나온다(처음엔 고르기 하나만) */}
        {!other ? (
          <div className="row dep-act">
            {sugInv.length > 0 && <button className="btn sm" onClick={accept}>맞음</button>}
            <select value={pick} onChange={e => setPick(e.target.value)} aria-label="학생">
              <option value="" disabled hidden>선택</option>
              {students.map(s => <option key={s.id} value={s.id}>{s.name}{s.classGroup ? ` · ${s.classGroup}` : ''}</option>)}
            </select>
            <button className="btn sm" disabled={!pick} onClick={toStudent}>넣기</button>
            <button type="button" className="linklike small" onClick={() => setOther(true)}>학생 입금 아님</button>
          </div>
        ) : (
          <div className="row dep-act">
            <select value={kind} onChange={e => setKind(e.target.value)} aria-label="분류">
              <option value="" disabled hidden>선택</option>
              {INCOME_KINDS.map(k => <option key={k}>{k}</option>)}
            </select>
            <button className="btn sm" disabled={!kind} onClick={toOther}>분류</button>
            <button type="button" className="linklike small" onClick={() => { setOther(false); setKind(''); }}>학생 입금</button>
          </div>
        )}
        {pick && !other && <div className="tiny muted">미납 {open.length}건 · {won(open.reduce((a, i) => a + remaining(i), 0))} → 기한 오래된 것부터 넣습니다. 이 입금자명은 다음부터 자동.</div>}
      </td>
    </tr>
  );
}

/** 확인할 입금 목록(창 안 단계): ids 가운데 아직 연결되지 않은 입금만. 처리한 줄은 사라진다. 남은 수를 돌려준다 */
export function DepositReviewBody({ ids }: { ids: string[] }) {
  const hub = useHub();
  const left = financeOf(hub).bankTx.filter(t => ids.includes(t.id) && !t.link).sort((a, b) => a.date.localeCompare(b.date));
  if (!left.length) return <p className="small">올린 입금을 모두 확인했습니다.</p>;
  return <>
    <p className="small muted">자동으로 맞추지 못한 입금입니다. 제안이 맞으면 「맞음」, 아니면 학생을 골라 넣어 주세요.</p>
    <div className="table-wrap"><table className="t rows-m"><thead><tr><th>날짜</th><th>입금자 · 제안</th><th className="num">금액</th><th>학생 · 분류</th></tr></thead>
      <tbody>{left.map(t => <DepositCheckRow key={t.id} t={t} />)}</tbody></table></div>
  </>;
}

export const reviewLeft = (bankTx: BankTx[], ids: string[]) => bankTx.filter(t => ids.includes(t.id) && !t.link).length;

/** 확인할 입금 창 (예산 · 결산 > 거래 내역에서 올린 뒤). 「나중에」로 닫으면 남은 것은 월별 내역 「확인할 입금」에 그대로 */
export default function DepositReview({ ids, onClose }: { ids: string[]; onClose: () => void }) {
  const hub = useHub();
  const left = reviewLeft(financeOf(hub).bankTx, ids);
  return (
    <div className="modal-bg" onClick={backdropClose(onClose)}>
      <div className="modal wide" role="dialog" aria-label="확인할 입금" onClick={e => e.stopPropagation()}>
        <h2>확인할 입금 <span className="muted">{left}</span></h2>
        <DepositReviewBody ids={ids} />
        <div className="row modal-actions end">
          <button className={`btn${left ? '' : ' primary'}`} onClick={onClose}>{left ? '나중에' : '닫기'}</button>
        </div>
      </div>
    </div>
  );
}
