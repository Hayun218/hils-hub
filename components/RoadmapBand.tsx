'use client';
// 교과 로드맵의 학교급 화면 (초등·중등·고등): 한 면에 과정 → 단계별 교재·방식·평가 → 로드맵 표 → 교재.
// 주당 블록(시간 배분)은 로드맵에서 정하지 않는다 (과목 운영안·시간표에서 정함).
// 칸은 글처럼 보이다가 누르면 고친다 (빈 칸은 "미정"). 표 자체는 "표 편집"에서 고친다.
import Link from 'next/link';
import { useHub } from '@/lib/store';
import { bandOf, bandSlice, type Band } from '@/lib/roadmaps';
import { BAND_CLASS, stageOf } from '@/lib/curriculum';
import type { RoadmapDef, RoadmapGuide, StageInfo, Textbook } from '@/lib/types';
import RoadmapView from './Roadmap';
import CellInput from './CellInput';

const SIDE: { k: Exclude<keyof RoadmapGuide, 'goal'>; label: string; ph: string }[] = [
  { k: 'method', label: '학습 방법', ph: '어떻게 배우는지' },
  { k: 'operation', label: '수업 운영', ph: '그룹, 교재 순서, 쿼터 흐름' },
  { k: 'evaluation', label: '평가', ph: '진단평가, 단원평가, 쿼터 말 점검' },
];
const COLS: [keyof StageInfo, string][] = [['books', '교재'], ['method', '수업 방식'], ['evaluation', '평가']];

/** 교재의 대상이 이 학교급인지 (대상이 학년이 아니면 모든 학교급에 보인다) */
const bookIn = (t: Textbook, band: Band) => !/^(예비초|초|중|고)/.test(t.target.trim()) || bandOf(t.target.trim()) === band;

export default function RoadmapBand({ rm, band, editable, onChange }: { rm: RoadmapDef; band: Band; editable: boolean; onChange: (rm: RoadmapDef) => void }) {
  const hub = useHub();
  const g: RoadmapGuide = { goal: '', method: '', operation: '', evaluation: '', ...rm.guides?.[band] };
  const set = (p: Partial<RoadmapGuide>) => onChange({ ...rm, guides: { ...rm.guides, [band]: { ...g, ...p } } });
  const slice = bandSlice(rm, band);
  const books = hub.textbooks.filter(t => t.subject === rm.subject && bookIn(t, band));
  const stageCols = rm.cols.filter(c => bandOf(c) === band);
  const setStage = (col: string, p: Partial<StageInfo>) => onChange({ ...rm, stages: { ...rm.stages, [col]: { ...stageOf(rm, col), ...p } } });
  const cls = BAND_CLASS[band];
  const text = (v: string, onSet: (s: string) => void, ph: string, cls2 = '') => (editable
    ? <CellInput className={`ghost ${cls2}`} value={v} onChange={e => onSet(e.target.value)} placeholder={ph} />
    : <div className={`ghost-read ${cls2}`}>{v || <span className="undecided">{ph}</span>}</div>);

  return (
    <div className="lvl">
      {/* 과정 */}
      <div className="lvl-sec">
        <div className="lvl-label">{band} 과정의 목표 <span className="lvl-sub">{cls}</span></div>
        {text(g.goal, v => set({ goal: v }), '이 과정을 마치면 학생이 할 수 있는 것', 'goal')}
        <dl className="lvl-dl">
          {SIDE.map(f => (
            <div key={f.k}>
              <dt>{f.label}</dt>
              <dd>{text(g[f.k], v => set({ [f.k]: v }), f.ph)}</dd>
            </div>
          ))}
        </dl>
      </div>

      {/* 단계별 교재·수업 방식·평가 */}
      <div className="lvl-sec">
        <div className="lvl-label">단계별 교재와 방법</div>
        <div className="stage-grid" role="table">
          <div className="stage-row head" role="row"><span>단계</span>{COLS.map(([, l]) => <span key={l}>{l}</span>)}</div>
          {stageCols.map(col => {
            const st = stageOf(rm, col);
            return (
              <div key={col} className="stage-row" role="row">
                <span className="stage-name">{col}</span>
                {COLS.map(([k]) => <span key={k}>{text(st[k], v => setStage(col, { [k]: v }), '미정')}</span>)}
              </div>
            );
          })}
        </div>
      </div>

      {/* 로드맵 표 */}
      <div className="lvl-sec">
        <div className="lvl-label">로드맵</div>
        {slice.cols.length ? <RoadmapView rm={{ ...slice, title: '' }} /> : <p className="muted small">이 로드맵에는 {band} 열이 없습니다. 표 편집에서 열을 더하세요.</p>}
      </div>

      {/* 교재 */}
      <div className="lvl-foot">
        {books.length ? <>교재 {books.length}권 · {books.slice(0, 3).map(b => b.title).join(', ')}{books.length > 3 ? ' …' : ''}</> : '교재 페이지에 등록한 교재가 없습니다'}
        <Link href="/subjects/books">교재 관리 →</Link>
      </div>
    </div>
  );
}
