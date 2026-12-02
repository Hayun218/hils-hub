'use client';
// 교과 로드맵 상태 한 줄: 시간 배분 검사(① 코어 최소 블록 ② 반별 총 블록 ≤ 가용 ③ 영어가 코어 중 가장 많음)와 미정 칸.
// 누르면 자세히 (쿼터별 반 총 블록 표와 항목).
import { useState } from 'react';
import { QUARTERS, curriculumChecks, totals, undecided } from '@/lib/curriculum';
import { CORE_MIN, CORE_MIN_DRAFT, CORE_SUBJECTS, quarterKind } from '@/lib/rules';
import type { RoadmapDef } from '@/lib/types';

export default function CurriculumChecks({ list, onPick }: { list: RoadmapDef[]; ver?: '현행' | '제안'; onPick: (subject: string) => void }) {
  const [open, setOpen] = useState(false);
  const checks = curriculumChecks(list);
  const red = checks.filter(c => c.level === 'red');
  const gold = checks.filter(c => c.level === 'gold');
  const und = list.reduce((s, r) => s + undecided(r).total, 0);
  const t = totals(list);
  const tone = red.length ? 'red' : gold.length ? 'gold' : 'ok';
  return (
    <div className={`status-line ${tone}`}>
      <button type="button" className="status-main" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="status-dot" />
        {red.length ? `시간 배분 경고 ${red.length}건` : gold.length ? `확인할 것 ${gold.length}건` : '시간 배분 이상 없음'}
        <span className="status-sep">·</span>
        <span className="status-muted">미정 {und}칸</span>
        <span className="status-caret">{open ? '접기' : '자세히'}</span>
      </button>
      {open && (
        <div className="status-detail">
          {checks.length > 0 && (
            <ul className="status-list">
              {checks.map((c, i) => (
                <li key={i} className={c.level}>
                  {c.text}
                  {c.subject && <button type="button" className="linklike tiny" onClick={() => onPick(c.subject!)}>보기</button>}
                </li>
              ))}
            </ul>
          )}
          <table className="t small">
            <thead><tr><th>주당 총 블록</th>{QUARTERS.map(q => <th key={q}>{q}쿼터 · {quarterKind(q)}</th>)}<th>가용</th></tr></thead>
            <tbody>{t.map(r => (
              <tr key={r.c}><td>{r.c}</td>{r.q.map((x, i) => (
                <td key={i} className={x.total > r.cap ? 'over' : ''}>{x.total}{x.undecided ? <span className="status-muted"> (미정 {x.undecided})</span> : ''}</td>
              ))}<td>{r.cap}</td></tr>
            ))}</tbody>
          </table>
          <p className="status-note">
            코어 최소 블록{CORE_MIN_DRAFT ? ' (안)' : ''} 집중학습/프로젝트 — {CORE_SUBJECTS.map(k => `${k} ${CORE_MIN[k].집중학습}/${CORE_MIN[k].프로젝트}`).join(' · ')}. 가용 블록은 별표 5 수업 시간(주 5일). 영어는 코어 중 가장 많아야 합니다 (별표 3).
          </p>
        </div>
      )}
    </div>
  );
}
