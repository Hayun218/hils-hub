'use client';
// 교과 로드맵 "과목 한 장" (오더 R): 목표 한 줄 + 표 하나(단계 | 교재 | 수업 방식 | 평가 방법 | 통과 기준).
// 칸을 누르면 그 자리에서 적고(따로 편집 모드 없음, 바로 저장), Tab은 옆 칸, Enter는 아래 칸(Shift+Enter 줄바꿈).
// 위 줄과 같은 값은 흐리게 보이고, 적은 칸에 들어가 있으면 "아래 빈 칸 채우기"로 여섯 번 치지 않는다.
// 단계 이름 바꾸기 · 줄 더하기 · 빼기는 그 학교급의 단계 줄만 따로 갖게 할 뿐 보고서 격자(cols)는 건드리지 않는다 (lib/roadmapSheet.ts).
import { useRef, useState } from 'react';
import { bandSlice, type Band } from '@/lib/roadmaps';
import { BAND_CLASS } from '@/lib/curriculum';
import { addRow, fillDown, memoOf, removeRow, renameRow, resetRows, setCell, sheetRows, type SheetKey } from '@/lib/roadmapSheet';
import type { RoadmapDef, RoadmapGuide } from '@/lib/types';
import RoadmapView from './Roadmap';
import CellInput from './CellInput';

const COLS: { k: SheetKey; label: string; ph: string }[] = [
  { k: 'books', label: '교재', ph: '예) 교재 이름 · 권' },
  { k: 'method', label: '수업 방식', ph: '예) 함께 읽기 → 혼자 풀기 → 채점' },
  { k: 'evaluation', label: '평가 방법', ph: '예) 단원평가' },
  { k: 'pass', label: '통과 기준', ph: '예) 단원평가 80점 이상이면 다음 단계' },
];

export default function RoadmapSheet({ rm, band, editable, onChange, onEditGrid }: {
  rm: RoadmapDef; band: Band; editable: boolean; onChange: (rm: RoadmapDef) => void; onEditGrid: () => void;
}) {
  const g: RoadmapGuide = { goal: '', method: '', operation: '', evaluation: '', ...rm.guides?.[band] };
  const setGuide = (p: Partial<RoadmapGuide>) => onChange({ ...rm, guides: { ...rm.guides, [band]: { ...g, ...p } } });
  const rows = sheetRows(rm, band);
  const own = !!rm.stageRows?.[band];
  const memo = memoOf(rm, band);
  const slice = bandSlice(rm, band);
  const tableRef = useRef<HTMLTableElement>(null);
  const [focus, setFocus] = useState<{ r: number; k: SheetKey } | null>(null);

  /** Enter: 같은 칸 아래 줄로 */
  const down = (r: number, k: SheetKey) => {
    const el = tableRef.current?.querySelector<HTMLTextAreaElement>(`[data-r="${r + 1}"][data-k="${k}"]`);
    el?.focus();
  };
  const cell = (r: number, k: SheetKey, ph: string) => {
    const v = rows[r][k];
    const same = r > 0 && !!v.trim() && v === rows[r - 1][k];
    if (!editable) return <div className={`ghost-read${same ? ' same' : ''}`}>{v || <span className="undecided">-</span>}</div>;
    const emptyBelow = rows.some((x, j) => j > r && !x[k].trim());
    const isFocus = focus?.r === r && focus.k === k;
    return <>
      <CellInput className={`ghost${same ? ' same' : ''}`} value={v} data-r={r} data-k={k} aria-label={`${rows[r].name || `${r + 1}번째 단계`} ${COLS.find(c => c.k === k)!.label}`}
        placeholder={r === 0 ? ph : ''}
        onFocus={() => setFocus({ r, k })}
        onBlur={() => setTimeout(() => setFocus(f => (f?.r === r && f.k === k ? null : f)), 150)}
        onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); down(r, k); } }}
        onChange={e => onChange(setCell(rm, band, r, k, e.target.value))} />
      {isFocus && v.trim() && emptyBelow && (
        <button type="button" className="sheet-fill" onMouseDown={e => e.preventDefault()} onClick={() => onChange(fillDown(rm, band, r, k))}>↓ 아래 빈 칸 채우기</button>
      )}
    </>;
  };

  return (
    <div className="sheet">
      <div className="sheet-goal">
        <div className="sheet-label">{band} 과정 목표 <span className="lvl-sub">{BAND_CLASS[band]}</span></div>
        {editable
          ? <CellInput className="ghost goal" value={g.goal} onChange={e => setGuide({ goal: e.target.value })} placeholder="이 과정을 마치면 학생이 할 수 있는 것" />
          : <div className="ghost-read goal">{g.goal || <span className="undecided">이 과정을 마치면 학생이 할 수 있는 것</span>}</div>}
      </div>

      <div className="table-wrap sheet-wrap">
        <table className="t sheet-table" ref={tableRef}>
          <thead><tr><th className="sheet-stage">단계</th>{COLS.map(c => <th key={c.k}>{c.label}</th>)}{editable && <th className="sheet-x" />}</tr></thead>
          <tbody>
            {rows.map((row, r) => (
              <tr key={r}>
                <td className="sheet-stage">
                  {editable
                    ? <CellInput className="ghost stage" value={row.name} placeholder="단계 이름" aria-label={`${r + 1}번째 단계 이름`}
                        onChange={e => onChange(renameRow(rm, band, r, e.target.value))} title="학년 대신 레벨 이름으로 바꿀 수 있습니다" />
                    : <b>{row.name}</b>}
                </td>
                {COLS.map(c => <td key={c.k}>{cell(r, c.k, c.ph)}</td>)}
                {editable && <td className="sheet-x">
                  <button type="button" className="rec-del" title="이 단계 줄 빼기" aria-label={`${row.name || `${r + 1}번째`} 단계 줄 빼기`}
                    onClick={() => { const has = COLS.some(c => row[c.k].trim()); if (has && !confirm(`${row.name || '이'} 단계 줄을 뺄까요? 적어 둔 칸도 이 표에서 빠집니다.`)) return; onChange(removeRow(rm, band, r)); }}>×</button>
                </td>}
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={editable ? 6 : 5} className="empty-cell">{band} 단계가 없습니다.{editable && ' 아래 “+ 단계 줄”로 더하세요.'}</td></tr>}
          </tbody>
        </table>
      </div>
      {editable && (
        <div className="sheet-tools">
          <button type="button" className="linklike small" onClick={() => onChange(addRow(rm, band, rows.length))}>+ 단계 줄</button>
          {own && <button type="button" className="linklike small muted" onClick={() => { if (confirm(`${band} 단계 줄을 처음(학년)으로 되돌릴까요? 레벨 줄에 적은 글은 사라지고, 학년 줄에 적어 두었던 값이 다시 보입니다.`)) onChange(resetRows(rm, band)); }}>학년 줄로 되돌리기</button>}
        </div>
      )}

      {/* 예전 과정 칸(학습 방법 · 수업 운영 · 평가)에 글이 있으면 잃지 않게 접어서 (비어 있으면 이 구역은 없다) */}
      {memo.length > 0 && (
        <details className="sheet-fold">
          <summary>과정 메모 <span className="muted">· {memo.map(m => m.label).join(' · ')}</span></summary>
          <dl className="lvl-dl">
            {memo.map(m => (
              <div key={m.k}>
                <dt>{m.label}</dt>
                <dd>{editable ? <CellInput className="ghost" value={g[m.k]} onChange={e => setGuide({ [m.k]: e.target.value })} /> : <div className="ghost-read">{g[m.k]}</div>}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}

      {/* 학습 진도 보고서가 읽는 격자는 뒤로 (보고서에 넣지 않는 과목은 숨김) */}
      {rm.inReport !== false && (
        <details className="sheet-fold">
          <summary>학습 진도 보고서에 들어가는 표</summary>
          <div className="sheet-grid">
            {slice.cols.length ? <RoadmapView rm={{ ...slice, title: '' }} /> : <p className="muted small">이 표에는 {band} 열이 없습니다.</p>}
            <button type="button" className="btn sm" onClick={onEditGrid}>{editable ? '표 편집' : '전체 표 보기'}</button>
          </div>
        </details>
      )}
    </div>
  );
}
