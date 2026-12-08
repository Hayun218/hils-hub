'use client';
// 쿼터 성장 목표 쓰기 칸 (오더 AE 추가, 하윤 12/8): 교사 검토 화면(/students/kpi/[학생])과 학생 화면 목표 쓰기가 같은 부품 · 같은 규칙.
// - 목표마다 한 덩어리: 머리 "목표 N" + 오른쪽 "빼기", 안은 같은 격자
//   1줄 구분 | 목표(여러 줄) / 2줄 측정 방법(전체 폭, 여러 줄 + 안내 한 줄) / 3줄 출발 | 목표 값 | 단위(같은 폭 세 칸)
// - 기본 3줄, "+ 목표 추가"로 KPI_MAX개까지(1개 이상), 구분은 겹쳐도 된다
// - 숫자 칸은 빈 칸 = null(0이 채워진 것처럼 보이지 않게). showErrors면 칸 아래 한 줄(자리는 늘 남겨 줄 높이가 밀리지 않음)
import { useLayoutEffect, useRef } from 'react';
import type { KpiItem, KpiKind } from '@/lib/types';
import { KPI_KINDS, KPI_MAX, numErrors } from '@/lib/quarterKpi';

export const blankKpiItem = (kind: KpiKind = '학업 결과'): KpiItem => ({ id: `k${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, kind, name: '', measure: '', unit: '', start: null, target: null, log: {} });

/** 글 길이만큼 자라는 여러 줄 칸 */
function GrowText({ value, onChange, rows, label, placeholder, describedBy }: { value: string; onChange: (v: string) => void; rows: number; label: string; placeholder?: string; describedBy?: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const t = ref.current;
    if (!t) return;
    t.style.height = 'auto';
    t.style.height = `${t.scrollHeight + 2}px`;
  }, [value]);
  return <textarea ref={ref} className="input kpi-ed-text" rows={rows} value={value} onChange={e => onChange(e.target.value)} aria-label={label} placeholder={placeholder} aria-describedby={describedBy} />;
}

const numVal = (v: number | null) => (v === null || v === undefined || !Number.isFinite(v) ? '' : String(v));
const toNum = (s: string): number | null => (s.trim() === '' ? null : Number.isFinite(Number(s)) ? Number(s) : null);

export default function KpiItemsEditor({ items, onChange, showErrors, student, extra, placeholders }: {
  items: KpiItem[];
  onChange: (f: (xs: KpiItem[]) => KpiItem[]) => void;
  showErrors?: boolean;          // 제출 · 승인을 눌러 막혔을 때만 칸 아래 한 줄
  student?: boolean;             // 학생 화면 말투(안내 · 까닭 줄)
  extra?: (x: KpiItem, i: number) => React.ReactNode; // 목표 칸 아래 덧붙임(예: 학생 화면 "진로 목표에서 가져오기")
  placeholders?: { name?: string; measure?: string };
}) {
  const set = (id: string, p: Partial<KpiItem>) => onChange(xs => xs.map(x => (x.id === id ? { ...x, ...p } : x)));
  const full = items.length >= KPI_MAX;
  return (
    <div className="kpi-ed">
      {items.map((x, i) => {
        const err = showErrors ? numErrors(x) : {};
        const hid = `kpi-ed-h-${x.id}`;
        return (
          <section key={x.id} className="kpi-ed-item" aria-label={`목표 ${i + 1}`}>
            <div className="kpi-ed-head">
              <b>목표 {i + 1}</b>
              <button type="button" className="linklike small kpi-ed-del" disabled={items.length <= 1} title={items.length <= 1 ? (student ? '목표는 하나 이상 있어야 해요' : '목표는 하나 이상 있어야 합니다.') : undefined}
                onClick={() => onChange(xs => xs.filter(y => y.id !== x.id))} aria-label={`목표 ${i + 1} 빼기`}>빼기</button>
            </div>
            <div className="kpi-ed-r1">
              <label className="kpi-ed-f"><span>구분</span>
                <select className="input" value={x.kind} onChange={e => set(x.id, { kind: e.target.value as KpiKind })}>{KPI_KINDS.map(t => <option key={t}>{t}</option>)}</select>
              </label>
              <label className="kpi-ed-f"><span>목표</span>
                <GrowText rows={2} value={x.name} onChange={v => set(x.id, { name: v })} label={`목표 ${i + 1} 목표`} placeholder={placeholders?.name} />
                {extra?.(x, i)}
              </label>
            </div>
            <label className="kpi-ed-f"><span>측정 방법</span>
              <GrowText rows={3} value={x.measure} onChange={v => set(x.id, { measure: v })} label={`목표 ${i + 1} 측정 방법`} placeholder={placeholders?.measure} describedBy={hid} />
              <small id={hid} className="kpi-ed-hint">무엇을, 언제, 어떻게 세는지 적어 주세요.</small>
            </label>
            <div className="kpi-ed-r3">
              <label className="kpi-ed-f"><span>출발</span>
                <input className="input" type="number" inputMode="numeric" value={numVal(x.start)} onChange={e => set(x.id, { start: toNum(e.target.value) })} aria-invalid={!!err.start} />
                <small className="field-err kpi-ed-err" role={err.start ? 'alert' : undefined}>{err.start || ''}</small>
              </label>
              <label className="kpi-ed-f"><span>목표 값</span>
                <input className="input" type="number" inputMode="numeric" value={numVal(x.target)} onChange={e => set(x.id, { target: toNum(e.target.value) })} aria-invalid={!!err.target} />
                <small className="field-err kpi-ed-err" role={err.target ? 'alert' : undefined}>{err.target || ''}</small>
              </label>
              <label className="kpi-ed-f"><span>단위</span>
                <input className="input" value={x.unit} onChange={e => set(x.id, { unit: e.target.value })} aria-invalid={!!err.unit} />
                <small className="field-err kpi-ed-err" role={err.unit ? 'alert' : undefined}>{err.unit || ''}</small>
              </label>
            </div>
          </section>
        );
      })}
      <div className="kpi-ed-add">
        <button type="button" className="btn sm" disabled={full} onClick={() => onChange(xs => (xs.length >= KPI_MAX ? xs : [...xs, blankKpiItem()]))}>+ 목표 추가</button>
        {full && <span className="tiny muted">{student ? `목표는 ${KPI_MAX}개까지 넣을 수 있어요.` : `목표는 ${KPI_MAX}개까지 넣을 수 있습니다.`}</span>}
      </div>
    </div>
  );
}
