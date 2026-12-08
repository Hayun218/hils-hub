'use client';
// 현행 ↔ 제안 비교: 과목·단계별 교재·수업 방식·평가를 나란히, 다른 칸은 강조
import { useState } from 'react';
import { pairSubjects, stageOf } from '@/lib/curriculum';
import { subjectKind } from '@/lib/rules';
import type { RoadmapDef, StageInfo } from '@/lib/types';
import { SubjectKindBadge } from './ui';

const FIELDS: [keyof StageInfo, string][] = [['books', '교재'], ['method', '수업 방식'], ['evaluation', '평가']];
const cell = (v: string) => (v.trim() ? v : <span className="undecided">미정</span>);

export default function RoadmapCompare({ cur, prop }: { cur: RoadmapDef[]; prop: RoadmapDef[] }) {
  const pairs = pairSubjects(cur, prop);
  const [only, setOnly] = useState(true); // 다른 칸만
  const diffCount = (a?: RoadmapDef, b?: RoadmapDef) => {
    let n = 0;
    const cols = [...new Set([...(a?.cols || []), ...(b?.cols || [])])];
    for (const c of cols) for (const [k] of FIELDS) if ((a ? stageOf(a, c)[k] : '') !== (b ? stageOf(b, c)[k] : '')) n++;
    return n;
  };
  return (
    <div className="stack">
      <div className="row">
        <label className="check small"><input type="checkbox" checked={only} onChange={e => setOnly(e.target.checked)} /> 다른 칸이 있는 단계만</label>
        <span className="tiny muted">왼쪽 현행(학습 진도 보고서 기준) · 오른쪽 제안. 다른 칸은 노란 바탕입니다.</span>
      </div>
      {pairs.map(({ name, cur: a, prop: b }) => {
        const cols = [...new Set([...(a?.cols || []), ...(b?.cols || [])])];
        const rows = cols.filter(c => !only || FIELDS.some(([k]) => (a ? stageOf(a, c)[k] : '') !== (b ? stageOf(b, c)[k] : '')));
        const n = diffCount(a, b);
        return (
          <div key={name} className="card cmp-card">
            <div className="spread">
              <h3 style={{ margin: 0 }}>{name} <SubjectKindBadge kind={subjectKind(name)} /></h3>
              <span className="tiny muted">{!a ? '제안에서 새로 추가' : !b ? '제안에서 빠짐' : n ? `다른 칸 ${n}` : '같음'}</span>
            </div>
            {rows.length > 0 && (
              <table className="t small cmp-table m-rows">
                <thead><tr><th>단계</th>{FIELDS.map(([, l]) => <th key={l} colSpan={2}>{l}</th>)}</tr>
                  <tr><th />{FIELDS.map(([, l]) => [<th key={l + 'a'} className="tiny">현행</th>, <th key={l + 'b'} className="tiny">제안</th>])}</tr></thead>
                <tbody>{rows.map(c => (
                  <tr key={c}><td><b>{c}</b></td>{FIELDS.map(([k]) => {
                    const x = a ? stageOf(a, c)[k] : '', y = b ? stageOf(b, c)[k] : '';
                    const diff = x !== y;
                    const l = FIELDS.find(f => f[0] === k)?.[1] || '';
                    return [<td key={k + 'a'} className={diff ? 'cmp-diff' : ''} data-label={`${l} 현행`}>{a ? cell(x) : '-'}</td>, <td key={k + 'b'} className={diff ? 'cmp-diff' : ''} data-label={`${l} 제안`}>{b ? cell(y) : '-'}</td>];
                  })}</tr>
                ))}</tbody>
              </table>
            )}
          </div>
        );
      })}
    </div>
  );
}
