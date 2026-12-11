'use client';
// 쿼터 공통 목표 한 줄 (B-63, 교사 쿼터 성장 목표 목록 맨 위): 「2쿼터 공통 목표 · 독서 국문 3 · 영문 2 · 읽기 완료 독서록 자동 집계」 + 「수정」.
// 「수정」을 누르면 그 줄 아래 작은 표로 고치고, 「수정」 자리에 「취소 · 저장」(제자리 편집). 저장하면 그 쿼터 한 벌만 바뀌고,
// 다음 쿼터는 새로 정하기 전까지 이 값이 이어진다(lib/commonGoal). 실적 입력은 없다: 학생 독서록 「읽기 완료」로 자동.
// 언어는 국문 · 영문만 고른다(언어 없는 필수 지표는 셀 규칙이 생길 때까지 만들지 않음, 모델 lang?은 그대로).
import { useEffect, useState } from 'react';
import { useHub } from '@/lib/store';
import { useAuth } from '@/lib/auth';
import { commonGoalsFor, goalSummary } from '@/lib/commonGoal';
import { useLeaveGuard } from '@/lib/leaveGuard';
import { canEditCommonGoals } from '@/lib/permissions';
import { ASK_DISCARD_EDIT } from '@/lib/messages';
import { toast } from '@/lib/toast';
import type { ClassGroupName, CommonGoal } from '@/lib/types';
import { CLASS_OPTIONS, ask } from './ui';

const qName = (p: string) => `${Number(p.slice(-1))}쿼터`;
const newGoalId = () => `cg${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
type Errs = Record<string, { name?: string; target?: string }>;
const errsOf = (items: CommonGoal[]): Errs => Object.fromEntries(items.map(g => [g.id, {
  ...(!g.name.trim() ? { name: '항목 이름을 적어 주세요.' } : {}),
  ...(!Number.isInteger(g.target) || g.target < 1 ? { target: '1 이상의 숫자로 적어 주세요.' } : {}),
}] as const).filter(([, e]) => Object.keys(e).length));

/** onDirty: 적던 값이 있는지 (목록의 쿼터 고르기가 바꾸기 전에 묻는다) */
export default function CommonGoalLine({ period, editable: openPeriod, onDirty }: { period: string; editable: boolean; onDirty?: (dirty: boolean) => void }) {
  const hub = useHub();
  const auth = useAuth();
  const goals = commonGoalsFor(hub.commonGoals, period);
  const editable = openPeriod && canEditCommonGoals(auth.me); // 관리자 + 풀타임 교사만 (파트 교사 · 보조 직원은 「수정」 없음)
  const [edit, setEdit] = useState<CommonGoal[] | null>(null);
  const [errs, setErrs] = useState<Errs>({});
  const changed = !!edit && JSON.stringify(edit) !== JSON.stringify(goals);
  useLeaveGuard(changed, true);
  useEffect(() => { onDirty?.(changed); }, [changed]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => onDirty?.(false), []); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (id: string, p: Partial<CommonGoal>) => setEdit(xs => (xs || []).map(g => (g.id === id ? { ...g, ...p } : g)));
  const close = () => { setEdit(null); setErrs({}); };
  const cancel = async () => { if (!changed || await ask(ASK_DISCARD_EDIT)) close(); };
  const save = () => {
    if (!edit) return;
    const items = edit.map(g => ({ ...g, name: g.name.trim(), lang: g.lang || '국문' as const, classes: g.classes?.length ? g.classes : undefined }));
    const e = errsOf(items);
    setErrs(e);
    if (Object.keys(e).length) return;
    hub.saveCommonGoals({ period, items, by: auth.me?.teacherId || auth.me?.id, at: new Date().toISOString() });
    close();
    toast(`${qName(period)} 공통 목표를 저장했습니다.`);
  };

  return (
    <>
      <div className="summary-line">
        <span className="summary-label">{qName(period)} 공통 목표</span>
        <span>{goals.length ? goalSummary(goals) : '없음'}</span>
        <span className="muted">읽기 완료 독서록 자동 집계</span>
        {editable && (edit
          ? <span className="row"><button type="button" className="btn sm" onClick={() => void cancel()}>취소</button><button type="button" className="btn sm primary" onClick={save}>저장</button></span>
          : <button type="button" className="btn sm" onClick={() => setEdit(goals)}>수정</button>)}
      </div>
      {edit && <>
        <div className="table-wrap"><table className="t m-rows">
          <thead><tr><th>항목</th><th>언어</th><th className="num">목표 수</th><th>대상 반</th><th /></tr></thead>
          <tbody>
            {edit.map(g => (
              <tr key={g.id}>
                <td className="m-main" data-label="항목">
                  <input className="input compact" value={g.name} onChange={e => set(g.id, { name: e.target.value })} placeholder="예: 독서 국문" aria-label="항목 이름" aria-invalid={!!errs[g.id]?.name} />
                  {errs[g.id]?.name && <small className="field-err" role="alert">{errs[g.id].name}</small>}
                </td>
                <td data-label="언어"><select className="compact" value={g.lang || '국문'} onChange={e => set(g.id, { lang: e.target.value as CommonGoal['lang'] })} aria-label="언어">
                  <option value="국문">국문</option><option value="영문">영문</option>
                </select></td>
                <td className="num" data-label="목표 수">
                  <input className="input compact" type="number" inputMode="numeric" min={1} value={Number.isFinite(g.target) ? g.target : ''} onChange={e => set(g.id, { target: e.target.value === '' ? NaN : Number(e.target.value) })} aria-label="목표 수" aria-invalid={!!errs[g.id]?.target} />
                  {errs[g.id]?.target && <small className="field-err" role="alert">{errs[g.id].target}</small>}
                </td>
                <td data-label="대상 반"><select className="compact" value={g.classes?.[0] || '전체'} onChange={e => set(g.id, { classes: e.target.value === '전체' ? undefined : [e.target.value as ClassGroupName] })} aria-label="대상 반">
                  {CLASS_OPTIONS.map(c => <option key={c} value={c}>{c}</option>)}
                </select></td>
                <td className="m-end"><button type="button" className="btn sm" onClick={() => setEdit(xs => (xs || []).filter(x => x.id !== g.id))}>삭제</button></td>
              </tr>
            ))}
            {!edit.length && <tr><td colSpan={5} className="empty-cell">공통 목표가 없습니다.</td></tr>}
          </tbody>
        </table></div>
        <div className="summary-line">
          <button type="button" className="btn sm" onClick={() => setEdit(xs => [...(xs || []), { id: newGoalId(), name: '', lang: '국문', target: 1 }])}>+ 추가</button>
          <span>다음 쿼터에도 이 값이 이어집니다.</span>
        </div>
      </>}
    </>
  );
}
