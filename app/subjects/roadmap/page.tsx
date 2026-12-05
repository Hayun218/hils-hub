'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useHub } from '@/lib/store';
import { useAuth } from '@/lib/auth';
import { can } from '@/lib/permissions';
import { DEFAULT_ROADMAPS, bandOf, bandsOf, overlaps, type Band } from '@/lib/roadmaps';
import type { RoadmapDef, RoadmapItem } from '@/lib/types';
import RoadmapView from '@/components/Roadmap';
import RoadmapEditor from '@/components/RoadmapEditor';
import RoadmapBand from '@/components/RoadmapBand';
import ArchiveBar from '@/components/ArchiveBar';
import { schoolYear } from '@/lib/rules';
import type { RoadmapDef as RD } from '@/lib/types';
import { SubjectKindBadge, ListTabs } from '@/components/ui';
import RoadmapCompare from '@/components/RoadmapCompare';
import { applyKeyProposal } from '@/lib/curriculumPresets';
import { BAND_CLASS, STANDARD_SUBJECTS, newSubjectRoadmap, sortSubjects, stageOf, withCurrentStages } from '@/lib/curriculum';
import { subjectKey, subjectKind } from '@/lib/rules';

/** 행 이름별 줄 수로 행 범위를 다시 계산 */
const relabel = (spans: { label: string; n: number }[]) => {
  let r = 0;
  return spans.map(s => { const x = { label: s.label, r: [r, r + s.n - 1] as [number, number] }; r += s.n; return x; });
};

export default function TemplatePage() {
  const hub = useHub();
  const auth = useAuth();
  const editable = can(auth.me, 'admin');
  // 버전: 현행(학습 진도 보고서 기준) · 제안. 비교 보기는 두 안을 나란히
  const [ver, setVer] = useState<'현행' | '제안' | '비교'>('현행');
  const list = ver === '제안' ? (hub.roadmapProposal || []) : hub.roadmaps;
  const setList = (next: RoadmapDef[]) => (ver === '제안' ? hub.setRoadmapProposal(next) : hub.setRoadmaps(next));
  const [rid, setRid] = useState(sortSubjects(hub.roadmaps)[0]?.id || ''); // 코어 과목이 먼저
  const [sel, setSel] = useState<string | null>(null);
  // 학교급은 화면 전체의 맥락 (초등 커리큘럼을 짜는 동안 과목을 바꿔도 초등에 머문다). 표 편집은 따로 켜는 모드
  const [band, setBand] = useState<Band>('초등');
  const [editing, setEditing] = useState(false);
  const [more, setMore] = useState(false); // ⋯ 메뉴
  const rm = list.find(x => x.id === rid) || list[0];

  const saveRm = (next: RoadmapDef) => setList(list.map(x => (x.id === next.id ? next : x)));
  const item = rm?.items.find(i => i.id === sel);
  const setItem = (patch: Partial<RoadmapItem>) => rm && item && saveRm({ ...rm, items: rm.items.map(i => (i.id === item.id ? { ...i, ...patch } : i)) });
  const bad = rm ? overlaps(rm) : [];

  const addRoadmap = () => {
    const id = hub.newId('rm');
    const r: RoadmapDef = { id, subject: '새 교과', title: '새 교과 ROAD MAP', level: '전체', cols: ['초1', '초2', '초3', '초4', '초5', '초6'], rowLabels: [{ label: '영역', r: [0, 0] }], rows: 1, items: [], inReport: false };
    setList([...list, r]);
    setRid(id); setSel(null);
  };
  const removeCol = (ci: number) => {
    if (!rm) return;
    const items = rm.items.filter(i => !(i.c[0] === ci && i.c[1] === ci)).map(i => ({
      ...i, c: [i.c[0] > ci ? i.c[0] - 1 : i.c[0], i.c[1] >= ci ? i.c[1] - 1 : i.c[1]] as [number, number],
    }));
    saveRm({ ...rm, cols: rm.cols.filter((_, j) => j !== ci), items });
  };
  const spans = rm ? rm.rowLabels.map(l => ({ label: l.label, n: l.r[1] - l.r[0] + 1 })) : [];
  const setSpans = (next: { label: string; n: number }[], drop?: [number, number], add?: { at: number; n: number }) => {
    if (!rm) return;
    let items = rm.items;
    if (drop) { // 지운 행의 항목은 빼고 아래 항목은 위로
      const [a, b] = drop, k = b - a + 1;
      items = items.filter(i => i.r[1] < a || i.r[0] > b).map(i => (i.r[0] > b ? { ...i, r: [i.r[0] - k, i.r[1] - k] as [number, number] } : i));
    }
    if (add) items = items.map(i => (i.r[0] >= add.at ? { ...i, r: [i.r[0] + add.n, i.r[1] + add.n] as [number, number] } : i.r[1] >= add.at ? { ...i, r: [i.r[0], i.r[1] + add.n] as [number, number] } : i));
    const rowLabels = relabel(next);
    saveRm({ ...rm, rowLabels, rows: next.reduce((x, s) => x + s.n, 0), items });
  };
  const rowName = (r: number) => {
    const l = rm?.rowLabels.find(x => r >= x.r[0] && r <= x.r[1]);
    return l ? (l.r[1] > l.r[0] ? `${l.label} ${r - l.r[0] + 1}줄` : l.label) : `${r + 1}행`;
  };
  const sorted = sortSubjects(list);
  // 과목 목록: 코어 4과목과 일반 과목(기초교과·특강)을 모두 보인다. 로드맵이 아직 없는 표준 과목은 흐리게, 누르면 만든다
  const order = (n: string) => { const i = STANDARD_SUBJECTS.findIndex(x => subjectKey(x) === subjectKey(n)); return i < 0 ? 99 : i; };
  type Entry = { rm?: RoadmapDef; name: string; std?: string };
  const entries: Entry[] = [...sorted.map(r => ({ rm: r, name: r.subject })), ...STANDARD_SUBJECTS.filter(n => !list.some(x => subjectKey(x.subject) === subjectKey(n))).map(n => ({ name: n, std: n }))];
  const groups = [
    { k: '코어', items: entries.filter(e => subjectKind(e.name) === '코어') },
    { k: '일반 과목', items: entries.filter(e => subjectKind(e.name) !== '코어') },
  ].map(g => ({ ...g, items: [...g.items].sort((a, b) => order(a.name) - order(b.name)) })).filter(g => g.items.length);
  const pick = (x: RoadmapDef) => { setRid(x.id); setSel(null); setEditing(false); };
  const addStandard = (n: string) => { const r = newSubjectRoadmap(hub.newId('rm'), n); setList([...list, r]); setRid(r.id); setEditing(false); };
  /** 이 학교급에서 비어 있는 단계 칸 (교재·수업 방식·평가) */
  const openIn = (x: RoadmapDef) => x.cols.filter(c => bandOf(c) === band).reduce((n, c) => { const st = stageOf(x, c); return n + [st.books, st.method, st.evaluation].filter(v => !v.trim()).length; }, 0);
  const hasProp = !!hub.roadmapProposal;

  return (
    <div className="page wide cur-page flat">
      <header className="page-head cur-head">
        <div>
          <h1>교과 로드맵</h1>
          <p>과목마다 단계별로 무엇을, 어떤 교재와 방법으로 가르치는지 정합니다.</p>
        </div>
        <div className="cur-head-tools">
          <div className="seg">
            <button className={ver === '현행' ? 'on' : ''} onClick={() => setVer('현행')} title="학습 진도 보고서가 쓰는 지금 커리큘럼">현행</button>
            <button className={ver === '제안' ? 'on' : ''} onClick={() => setVer('제안')} title="바꿔 보고 싶은 안">제안</button>
          </div>
          <button className={`btn${ver === '비교' ? ' on-outline' : ''}`} onClick={() => setVer(ver === '비교' ? '현행' : '비교')} disabled={!hasProp} title={hasProp ? '현행과 제안을 나란히' : '제안을 먼저 만드세요'}>비교</button>
          <div className="more">
            <button className="btn icon" onClick={() => setMore(!more)} aria-label="더보기" aria-expanded={more}>⋯</button>
            {more && (
              <div className="more-menu" onMouseLeave={() => setMore(false)}>
                {editable && ver === '제안' && hasProp && <>
                  <button onClick={() => {
                    if (!confirm('제안에 키출판사 자기주도 교재안(초 · 중 · 고)을 넣을까요? 각 과목의 단계 칸과 학교급 과정 안내를 이 안으로 덮어씁니다. 주당 블록은 그대로입니다.')) return;
                    hub.setRoadmapProposal(applyKeyProposal(hub.roadmapProposal!, () => hub.newId('rm'))); setMore(false);
                  }}>키출판사 자기주도 교재안 넣기</button>
                  <button onClick={() => {
                    if (!confirm('제안을 현행으로 채택할까요? 지금 현행은 보관함에 남기고, 학습 진도 보고서는 새 현행을 씁니다.')) return;
                    hub.saveArchive({ kind: 'roadmaps', year: schoolYear(), label: `${schoolYear()}학년도 교과 로드맵 (채택 전 현행)`, data: hub.roadmaps });
                    hub.setRoadmaps(hub.roadmapProposal!); hub.setRoadmapProposal(undefined); setVer('현행'); setMore(false);
                  }}>제안을 현행으로 채택</button>
                  <button className="danger" onClick={() => { if (confirm('제안을 지울까요?')) { hub.setRoadmapProposal(undefined); setVer('현행'); setMore(false); } }}>제안 지우기</button>
                  <hr />
                </>}
                <Link href="/subjects/plans">과목 운영안</Link>
                <Link href="/subjects/books">교재</Link>
                <hr />
                <div className="more-archive">
                  <ArchiveBar kind="roadmaps" year={schoolYear()} years={[schoolYear() + 1, schoolYear()]} label={y => `${y}학년도 교과 로드맵`} current={hub.roadmaps}
                    onRestore={d => hub.setRoadmaps(d as RD[])}
                    renderView={d => <div className="stack">{(d as RD[]).map(r => <RoadmapView key={r.id} rm={r} />)}</div>} />
                </div>
                {editable && ver === '현행' && <button className="danger" onClick={() => { if (confirm('현행 교과 로드맵을 처음 양식(2025년 3월 보고서)으로 되돌릴까요?')) { hub.setRoadmaps(withCurrentStages(DEFAULT_ROADMAPS)); setRid(DEFAULT_ROADMAPS[0].id); setSel(null); setMore(false); } }}>처음 양식으로 되돌리기</button>}
              </div>
            )}
          </div>
        </div>
      </header>

      {ver === '제안' && !hasProp ? (
        <div className="cur-empty">
          <h2>아직 제안이 없습니다</h2>
          <p>현행을 복사해 시작하고, 바꿀 칸만 고친 뒤 비교로 확인합니다.</p>
          {editable ? <div className="row" style={{ justifyContent: 'center' }}>
            <button className="btn primary" onClick={() => hub.setRoadmapProposal(JSON.parse(JSON.stringify(hub.roadmaps)))}>현행 복사해서 시작</button>
            <button className="btn" onClick={() => hub.setRoadmapProposal(applyKeyProposal(JSON.parse(JSON.stringify(hub.roadmaps)), () => hub.newId('rm')))}>키출판사 자기주도 교재안으로 시작</button>
          </div> : <span className="small muted">관리자가 만듭니다.</span>}
        </div>
      ) : ver === '비교' ? <RoadmapCompare cur={hub.roadmaps} prop={hub.roadmapProposal || []} /> : (<>
        <ListTabs items={(['초등', '중등', '고등'] as Band[]).map(b => ({ key: b, label: `${b} · ${BAND_CLASS[b]}` }))} value={band} onChange={b => { setBand(b); setEditing(false); }} />

        <div className="cur-layout">
          <nav className="subj-nav" aria-label="과목">
            {groups.map(g => (
              <div key={g.k} className="subj-group">
                <div className="subj-group-label">{g.k}</div>
                {g.items.map(({ rm: x, name, std }) => {
                  const special = subjectKind(name) === '특강';
                  if (!x) return (
                    <button key={name} className="subj-item ghost" disabled={!editable} onClick={() => std && addStandard(std)} title={editable ? '아직 로드맵이 없습니다 · 눌러서 만들기' : '아직 로드맵이 없습니다'}>
                      <span>{subjectKey(name)}{special && <span className="subj-tag">특강</span>}</span>
                      {editable && <span className="subj-new">+ 만들기</span>}
                    </button>
                  );
                  const has = bandsOf(x).includes(band);
                  const u = has ? openIn(x) : 0;
                  return (
                    <button key={x.id} className={`subj-item${x.id === rm?.id ? ' on' : ''}${has ? '' : ' na'}`} onClick={() => pick(x)} title={has ? undefined : `${band} 단계 없음`}>
                      <span>{subjectKey(x.subject)}{special && <span className="subj-tag">특강</span>}</span>
                      {u > 0 && <span className="subj-count" title={`${band} 미정 ${u}칸`}>{u}</span>}
                    </button>
                  );
                })}
              </div>
            ))}
            {editable && <button className="subj-item add" onClick={addRoadmap} title="목록에 없는 과목을 새 이름으로 만듭니다">+ 다른 과목 추가</button>}
          </nav>

          {rm && (
            <section className="cur-main">
              <div className="cur-main-head">
                <h2>{subjectKey(rm.subject)} {subjectKind(rm.subject) === '코어' && <SubjectKindBadge kind="코어" />}</h2>
                <button className={`btn sm${editing ? ' primary' : ''}`} onClick={() => setEditing(!editing)}>
                  {editing ? '편집 끝내기' : editable ? '표 편집' : '전체 표 보기'}
                </button>
              </div>

              {!editing && (bandsOf(rm).includes(band)
                ? <RoadmapBand rm={rm} band={band} editable={editable} onChange={saveRm} />
                : <div className="cur-na">
                    <p>{subjectKey(rm.subject)} 로드맵에는 {band} 단계가 없습니다.</p>
                    {editable && <button className="btn sm" onClick={() => setEditing(true)}>표 편집에서 {band} 열 더하기</button>}
                  </div>)}

              {editing && (
                <div className="cur-edit">
                  <div className="cur-edit-fields">
                    <label className="field">과목 이름<input value={rm.subject} disabled={!editable} onChange={e => saveRm({ ...rm, subject: e.target.value })} /></label>
                    <label className="field">표 제목<input value={rm.title} disabled={!editable} onChange={e => saveRm({ ...rm, title: e.target.value })} /></label>
                  </div>
                  {editable ? <RoadmapEditor rm={rm} onChange={saveRm} newId={() => hub.newId('')} /> : <RoadmapView rm={rm} />}
                  {editable && <details className="cur-help">
                    <summary>표 편집 방법</summary>
                    <ul>
                      <li>빈 칸을 끌어 범위를 고르고 글자를 입력하면 항목이 됩니다.</li>
                      <li>항목을 끌어 옮기고, 오른쪽·아래 끝을 끌어 늘이거나 줄입니다.</li>
                      <li>더블클릭으로 이름을 바꾸고, Delete로 지웁니다. 열·영역 머리글을 오른쪽 클릭하면 삽입·삭제가 나옵니다.</li>
                    </ul>
                  </details>}
                  {editable && list.length > 1 && (
                    <button className="linklike small danger-link" onClick={() => {
                      if (confirm(`${rm.subject} 로드맵을 지울까요? 보고서에서도 사라집니다.`)) { setList(list.filter(x => x.id !== rm.id)); setRid(list[0].id); setEditing(false); }
                    }}>이 과목 로드맵 지우기</button>
                  )}
                </div>
              )}
            </section>
          )}
        </div>
      </>)}
    </div>
  );
}
