'use client';
// 연도별 보관: 지금 판을 학년도(·쿼터)로 보관하고, 지난 판을 보거나 불러온다.
import { ask } from '@/components/ui';
import { askRemove, askOverwrite } from '@/lib/messages';
import { useState } from 'react';
import { useHub } from '@/lib/store';
import type { ArchiveEntry } from '@/lib/types';
import { YearSelect, EmptyState } from '@/components/ui';

/** years를 주면 "보관" 앞에서 학년도를 고른다 (준비 화면: 올해 · 다음 해). label은 고른 해로 만든다 */
/** size 'md': 화면 머리 한 줄(높이 40)에 들어갈 때. 기본 'sm'(32)은 도구 줄 · ⋯ 메뉴 안 */
export default function ArchiveBar({ kind, label, year, years, current, onRestore, renderView, size = 'sm', saveLabel = '보관', openLabel = '보관함' }: {
  size?: 'sm' | 'md';
  kind: ArchiveEntry['kind']; label: string | ((year: number) => string); year: number; years?: number[]; current: unknown; saveLabel?: string; openLabel?: string;
  onRestore: (data: unknown) => void; renderView?: (data: unknown) => React.ReactNode;
}) {
  const hub = useHub();
  const list = hub.archives.filter(a => a.kind === kind).sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  const [open, setOpen] = useState<ArchiveEntry | null>(null);
  const [show, setShow] = useState(false);
  const [picked, setY] = useState(year);
  const y = years ? picked : year; // years가 없으면 화면이 넘긴 해 그대로 (대상 쿼터가 바뀌면 따라감)
  const name = typeof label === 'function' ? label(y) : label;
  return (
    <>
      <span className="archive-bar">
        {years && years.length > 1 && <YearSelect value={y} onChange={setY} years={years} />}
        <button className={size === 'md' ? 'btn' : 'btn sm'} onClick={() => { hub.saveArchive({ kind, year: y, label: name, data: JSON.parse(JSON.stringify(current)) }); setShow(true); }} title="현재 판을 보관함에 남깁니다">{saveLabel}</button>
        <button className={size === 'md' ? 'btn' : 'btn sm'} onClick={() => setShow(true)}>{openLabel} {list.length || ''}</button>
      </span>
      {show && (
        <div className="modal-bg" onClick={() => { setShow(false); setOpen(null); }}>
          <div className="modal wide" onClick={e => e.stopPropagation()}>
            <h2>보관함</h2>
            <p className="small muted" style={{ marginTop: 0 }}>학년도마다 보관해 두면 지난해 것을 보고 불러올 수 있습니다.</p>
            {list.length === 0 && <EmptyState size="sm">보관한 판이 없습니다.</EmptyState>}
            <ul className="rec-list">
              {list.map(a => (
                <li key={a.id}><div className="rec-row" style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span><b>{a.label}</b> <span className="tiny muted">{a.savedAt.slice(0, 16).replace('T', ' ')} 보관</span></span>
                  <span className="row" style={{ gap: 4 }}>
                    {renderView && <button className="btn sm" onClick={() => setOpen(open?.id === a.id ? null : a)}>{open?.id === a.id ? '닫기' : '보기'}</button>}
                    <button className="btn sm primary" onClick={async () => { if (await ask(askOverwrite('현재 판', `${a.label} 판으로 바뀝니다. ⌘Z로 실행 취소할 수 있습니다.`))) { onRestore(JSON.parse(JSON.stringify(a.data))); setShow(false); } }}>불러오기</button>
                    <button className="btn sm warn" onClick={async () => { if (await ask(askRemove('보관한 판'))) hub.removeArchive(a.id); }}>삭제</button>
                  </span>
                </div></li>
              ))}
            </ul>
            {open && renderView && <div style={{ marginTop: 12, maxHeight: '50vh', overflow: 'auto' }}>{renderView(open.data)}</div>}
            <div className="row" style={{ justifyContent: 'flex-end', marginTop: 12 }}><button className="btn" onClick={() => { setShow(false); setOpen(null); }}>닫기</button></div>
          </div>
        </div>
      )}
    </>
  );
}
