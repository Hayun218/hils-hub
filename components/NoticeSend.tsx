'use client';
// 학부모 납부 안내 (B-05 범위 추가 20): 월별 내역 보조 단추 「알림 보내기」 → 창: 가정마다 안내문(lib/finance noticeDrafts) · 「복사」 · 「보냄 표시」.
// 실제 발송(알림톡)은 후속 카드: send(draft)만 바꿔 끼우면 된다(지금은 복사 → 사람이 보냄 → 표시). 안내문에는 그 가정 학생 이름 · 금액 · 기한 · 지난 미납 · 납부 안내만.
import { useState } from 'react';
import { financeOf, useHub } from '@/lib/store';
import { useAuth } from '@/lib/auth';
import { noticeDrafts, type NoticeDraft } from '@/lib/finance';
import { today as kstToday, won } from '@/lib/rules';
import { toast } from '@/lib/toast';
import { backdropClose } from '@/components/ui';

const monthLabel = (ym: string) => `${ym.slice(0, 4)}년 ${Number(ym.slice(5))}월`;
/** 연락처 가운데 자리 가림: 010-****-0001 */
export const maskPhone = (p: string) => { const d = p.replace(/\D/g, ''); return d.length >= 8 ? `${d.slice(0, 3)}-****-${d.slice(-4)}` : ''; };
const copy = async (text: string) => { try { await navigator.clipboard.writeText(text); toast('복사했습니다.'); } catch { toast('복사하지 못했습니다. 글을 직접 골라 복사해 주세요.', 'error'); } };

export default function NoticeSend({ month }: { month: string }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="btn" onClick={() => setOpen(true)}>알림 보내기</button>
    {open && <NoticeWindow month={month} onClose={() => setOpen(false)} />}
  </>;
}

function NoticeWindow({ month, onClose }: { month: string; onClose: () => void }) {
  const hub = useHub();
  const auth = useAuth();
  const f = financeOf(hub);
  const drafts = noticeDrafts({ students: hub.students, invoices: f.invoices, ym: month, today: kstToday(), account: hub.schoolInfo?.paymentNotice || '' });
  const sentAt = (d: NoticeDraft) => f.invoices.filter(i => d.invoiceIds.includes(i.id)).flatMap(i => i.notices || []).map(n => n.at).sort().pop();
  const markSent = (d: NoticeDraft) => {
    const n = { at: new Date().toISOString(), by: auth.me?.name || '교직원', channel: '복사' as const };
    hub.updateFinance(x => ({ invoices: x.invoices.map(i => (d.invoiceIds.includes(i.id) ? { ...i, notices: [...(i.notices || []), n] } : i)) }));
  };
  const names = (ids: string[]) => ids.map(id => hub.students.find(s => s.id === id)?.name || '').filter(Boolean).join(' · ');
  return (
    <div className="modal-bg" onClick={backdropClose(onClose)}>
      <div className="modal wide" role="dialog" aria-label="알림 보내기" onClick={e => e.stopPropagation()}>
        <div className="spread"><h2>{monthLabel(month)} 납부 안내 <span className="muted">{drafts.length}가정</span></h2>
          {drafts.length > 0 && <button type="button" className="btn sm" onClick={() => copy(drafts.map(d => d.text).join('\n\n'))}>전체 복사</button>}</div>
        <p className="small muted">가정마다 안내문을 복사해 보호자에게 보내고 「보냄 표시」를 눌러 주세요.{!hub.schoolInfo?.paymentNotice && ' 납부 계좌는 기본 설정의 납부 안내에 적으면 안내문 끝에 붙습니다.'}</p>
        {drafts.length === 0 ? <p className="small">안내할 청구 · 미납이 없습니다.</p> : (
          <ul className="notice-list">{drafts.map(d => {
            const at = sentAt(d);
            return (
              <li key={d.key}>
                <div className="spread">
                  <span><b>{d.guardian || names(d.studentIds)}</b> <span className="small muted">{d.phone ? maskPhone(d.phone) : '연락처가 없습니다'} · {names(d.studentIds)}</span></span>
                  <span className="num">{won(d.total + d.arrears)}</span>
                </div>
                <p className="notice-text">{d.text}</p>
                <div className="row">
                  <button type="button" className="btn sm" onClick={() => copy(d.text)}>복사</button>
                  <button type="button" className="btn sm" onClick={() => markSent(d)}>보냄 표시</button>
                  {at && <span className="small muted">{at.slice(5, 10).replace('-', '/')} 보냄</span>}
                </div>
              </li>
            );
          })}</ul>
        )}
        <div className="row modal-actions end"><button className="btn" onClick={onClose}>닫기</button></div>
      </div>
    </div>
  );
}
