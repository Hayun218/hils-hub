'use client';
// 성장 목표 변경 요청서 결정 (오더 AD 나 4): 쿼터 성장 목표 창과 면담 일지 "학생 신청" 탭이 같은 부품을 쓴다.
// 승인 = 그 값으로 바뀌고 이력 한 줄(학생에게 보임), 반려 = 사유 필수.
import { useEffect, useState } from 'react';
import { CHANGE_LABEL, type StaffKpiOp } from '@/lib/quarterKpi';
import type { QuarterKpi } from '@/lib/types';

export default function KpiChangeDecide({ k, onDecide, bare, onDirty }: { k: QuarterKpi; onDecide: (op: StaffKpiOp) => void; bare?: boolean; onDirty?: (v: boolean) => void }) {
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState('');
  // 반려 사유를 적는 중이면 화면을 떠날 때 묻는다 (부모의 useLeaveGuard로 알림)
  useEffect(() => { onDirty?.(rejecting && !!note.trim()); }, [rejecting, note]); // eslint-disable-line react-hooks/exhaustive-deps
  const [err, setErr] = useState('');
  const c = k.changeRequest;
  if (!c || c.status !== '대기' || k.status !== '승인') return null;
  const item = k.items.find(x => x.id === c.itemId);
  const confirmReject = () => {
    if (!note.trim()) { setErr('반려 사유를 적어 주세요'); return; }
    onDecide({ op: 'rejectChange', note: note.trim() });
  };
  return (
    <div className={bare ? 'req-act' : 'kpi-change'}>
      {!bare && <><p className="small"><b>변경 요청</b> · {item?.name} {CHANGE_LABEL[c.field]} <span className="muted">{c.from}</span> → <b>{c.to}</b>{c.field === 'target' && item ? ` ${item.unit}` : ''}</p>
      <p className="small muted">까닭: {c.why}</p></>}
      {rejecting && <>
        <input className="input" value={note} onChange={e => { setNote(e.target.value); setErr(''); }} placeholder="반려 사유" aria-label="반려 사유" aria-invalid={!!err} autoFocus
          onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); confirmReject(); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setRejecting(false); setErr(''); } }} />
        {err && <p className="field-err" role="alert">{err}</p>}
      </>}
      <div className="row">
        {!rejecting && <button type="button" className="btn sm primary" onClick={() => onDecide({ op: 'approveChange' })}>승인</button>}
        <button type="button" className="btn sm" onClick={() => {
          if (!rejecting) { setRejecting(true); return; }
          confirmReject();
        }}>{rejecting ? '반려 확인' : '반려'}</button>
        {rejecting && <button type="button" className="btn sm ghost" onClick={() => { setRejecting(false); setErr(''); }}>취소</button>}
      </div>
    </div>
  );
}
