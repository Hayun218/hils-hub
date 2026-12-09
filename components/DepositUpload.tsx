'use client';
// 입금 내역 · 은행 거래내역 올리기 (공통 부품, B-05 범위 추가 16 · 18): 파일(.csv · .xlsx · .xls) 읽기 → rowsToTx → mergeTx(같은 줄은 겹치지 않음)
// → autoMatch(학생 이름 · 보호자 이름 · 금액으로 청구에 자동 기입) → autoCategorize(출금 분류) → 저장. 못 맞춘 입금은 DepositReview 줄에서 확인한다.
// DepositAutoWindow = 수납 월별 내역의 주요 단추 「자동 기입」과 아래 「확인할 입금 N건 · 확인」이 함께 띄우는 창(남은 확인 · 파일 놓는 자리 → 결과 → 확인 단계, 한 창 안),
// 기본 내보내기 = 예산 · 결산 > 거래 내역 「은행 거래내역 올리기」 구역(계좌 칸 · 예전 문구, 올린 뒤 확인할 입금 창).
import { useState, type DragEvent } from 'react';
import { financeOf, useHub } from '@/lib/store';
import { autoMatch } from '@/lib/finance';
import { mergeTx, readBankFile, rowsToTx } from '@/lib/bankFile';
import { autoCategorize } from '@/lib/budget';
import { toast } from '@/lib/toast';
import { backdropClose } from '@/components/ui';
import DepositReview, { DepositReviewBody, reviewLeft } from '@/components/DepositReview';

type Result = { rows: number; added: number; newIn: number; matched: number; toCheck: number; sorted: number; checkIds: string[] };
const ACCEPT = '.csv,.xlsx,.xls';
const okName = (n: string) => /\.(csv|xlsx|xls)$/i.test(n);

/** 파일 하나를 읽어 저장까지 (두 모양이 같이 쓰는 처리 한 벌) */
function useUpload() {
  const hub = useHub();
  return async (file: File, account: string): Promise<Result> => {
    const rows = await readBankFile(file.name, await file.arrayBuffer());
    const incoming = rowsToTx(rows, account.trim() || '운영 계좌', new Date().toISOString());
    const r: Result = { rows: incoming.length, added: 0, newIn: 0, matched: 0, toCheck: 0, sorted: 0, checkIds: [] };
    hub.updateFinance(x => {
      const before = new Set(x.bankTx.map(t => t.id));
      const m = mergeTx(x.bankTx, incoming);
      r.added = m.added;
      const a = autoMatch({ students: hub.students, invoices: x.invoices, matchRules: x.matchRules }, m.all);
      r.matched = a.matched;
      const c = autoCategorize(a.bankTx, x.matchRules, hub.purchases || []);
      r.sorted = c.done;
      const fresh = c.bankTx.filter(t => !before.has(t.id) && t.inAmount > 0);
      r.newIn = fresh.length;
      r.checkIds = fresh.filter(t => !t.link).map(t => t.id);
      r.toCheck = r.checkIds.length;
      return { bankTx: c.bankTx, invoices: a.invoices };
    });
    return r;
  };
}
const resultLine = (r: Result) => `새 입금 ${r.newIn}건 · 자동 기입 ${r.matched}건 · 확인 필요 ${r.toCheck}건`;

/** 예산 · 결산 > 거래 내역의 올리기 구역. 수납 월별 내역은 DepositAutoWindow를 바로 띄운다(Finance MonthTab) */
export default function DepositUpload() {
  return <BankUpload />;
}

/** 수납 「입금 자동 기입」 창 (한 창 · 처리 한 벌): 처음 화면(남은 확인할 입금 · 파일 놓는 자리) → 결과 → 확인 단계.
 *  pending = 창을 열 때 남아 있던 확인할 입금, review면 바로 확인 단계로 (월별 내역 아래 「확인할 입금 N건 · 확인」) */
export function DepositAutoWindow({ pending, review, onClose }: { pending: string[]; review?: boolean; onClose: () => void }) {
  const hub = useHub();
  const upload = useUpload();
  const [file, setFile] = useState<File | null>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [res, setRes] = useState<Result | null>(null);
  const [checkIds, setCheckIds] = useState<string[] | null>(review ? pending : null);
  const pick = (f?: File | null) => {
    if (!f) return;
    if (!okName(f.name)) { setErr('엑셀(.xlsx · .xls)이나 CSV 파일을 골라 주세요.'); return; }
    setErr(''); setFile(f);
  };
  const drop = (e: DragEvent<HTMLDivElement>) => { e.preventDefault(); setOver(false); pick(e.dataTransfer.files?.[0]); };
  const run = async () => {
    if (!file) return;
    setBusy(true); setErr('');
    try {
      const r = await upload(file, '운영 계좌');
      setRes(r); toast(resultLine(r));
      // 확인 단계에는 새로 못 맞춘 입금 + 전에 남아 있던 입금을 함께
      setCheckIds([...new Set([...r.checkIds, ...pending])]);
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };
  const bank = financeOf(hub).bankTx;
  const left = checkIds ? reviewLeft(bank, checkIds) : 0;
  const pendingLeft = reviewLeft(bank, pending);
  return (
    <div className="modal-bg" onClick={backdropClose(onClose)}>
      <div className={`modal${checkIds && (left || res) ? ' wide' : ''}`} role="dialog" aria-label="입금 자동 기입" onClick={e => e.stopPropagation()}>
        <h2>입금 자동 기입</h2>
        {!checkIds ? <>
          {pendingLeft > 0 && (
            <div className="row dep-pending">
              <span className="small">확인할 입금 {pendingLeft}건이 남아 있습니다.</span>
              <button type="button" className="btn sm" onClick={() => setCheckIds(pending)}>확인</button>
            </div>
          )}
          <ul className="small muted dep-steps">
            <li>인터넷뱅킹 거래내역 또는 입금 내역을 엑셀(.xlsx) · CSV로 내려받아 올립니다.</li>
            <li>입금자명에서 학생 이름 · 보호자 이름을 찾고 금액이 청구와 맞으면 바로 기입합니다.</li>
            <li>맞지 않는 입금은 다음 화면에서 하나씩 확인합니다. 같은 파일을 다시 올려도 겹치지 않습니다.</li>
          </ul>
          <div className={`dep-drop${over ? ' over' : ''}`} onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}>
            {file ? <span className="dep-file"><b>{file.name}</b> <button type="button" className="linklike small" onClick={() => setFile(null)} disabled={busy}>삭제</button></span>
              : <span className="small muted">파일을 여기에 끌어 놓거나</span>}
            <label className={`btn sm${busy ? ' disabled' : ''}`}>파일 선택<input type="file" accept={ACCEPT} hidden disabled={busy} onChange={e => { pick(e.target.files?.[0]); e.target.value = ''; }} /></label>
          </div>
          {err && <p className="field-err" role="alert">{err}</p>}
          <div className="row modal-actions end">
            <button className="btn" onClick={onClose} disabled={busy}>취소</button>
            <button className="btn primary" onClick={run} disabled={!file || busy}>{busy ? '읽는 중…' : '자동 기입'}</button>
          </div>
        </> : <>
          {res && <p className="summary-line">{resultLine(res)}</p>}
          {(left > 0 || !res) && <DepositReviewBody ids={checkIds} />}
          <div className="row modal-actions end">
            <button className={`btn${left ? '' : ' primary'}`} onClick={onClose}>{left ? '나중에' : '닫기'}</button>
          </div>
        </>}
      </div>
    </div>
  );
}

/** 예산 · 결산 > 거래 내역: 은행 거래내역 올리기 구역 (예전 모양) */
function BankUpload() {
  const upload = useUpload();
  const [account, setAccount] = useState('운영 계좌');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [review, setReview] = useState<string[]>([]);
  const go = async (file: File) => {
    setBusy(true); setErr(''); setMsg('');
    try {
      const r = await upload(file, account);
      setMsg(`${file.name}: 거래 ${r.rows}줄 중 새 거래 ${r.added}건 (겹침 ${r.rows - r.added}건), 입금 자동 매칭 ${r.matched}건, 출금 자동 분류 ${r.sorted}건`);
      if (r.checkIds.length) setReview(r.checkIds);
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };
  return (
    <section>
      <h2>은행 거래내역 올리기</h2>
      <p className="small muted">인터넷뱅킹 → 거래내역 조회 → 엑셀(.xlsx) 또는 CSV로 내려받아 그대로 올립니다. 같은 파일을 다시 올려도 겹치지 않습니다. 원본 파일은 저장하지 않고 거래 줄만 남깁니다.</p>
      <div className="row">
        <label className="acct-field"><span className="pick-label">계좌</span><input className="input" value={account} onChange={e => setAccount(e.target.value)} style={{ width: 160 }} /></label>
        <label className={`btn primary${busy ? ' disabled' : ''}`}>
          {busy ? '읽는 중…' : '파일 올리기'}
          <input type="file" accept={ACCEPT} hidden disabled={busy} onChange={e => { const x = e.target.files?.[0]; if (x) go(x); e.target.value = ''; }} />
        </label>
      </div>
      {msg && <p className="small">{msg}</p>}
      {err && <p className="small" style={{ color: 'var(--tone-danger)' }}>{err}</p>}
      {review.length > 0 && <DepositReview ids={review} onClose={() => setReview([])} />}
    </section>
  );
}
