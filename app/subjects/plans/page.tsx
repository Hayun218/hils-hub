'use client';
// 과목 운영안 (별지 6, 제21조): 실라버스 형식. 주차별 계획은 학사일정에서 쿼터 주차를 만들어 채운다.
import { ask } from '@/components/ui';
import { rowLink } from '@/components/ui';
import { askRemove, askOverwrite } from '@/lib/messages';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useHub } from '@/lib/store';
import { useAuth } from '@/lib/auth';
import { schoolYear, QUARTER_LABEL } from '@/lib/rules';
import { md, quarterRange, weeksOf, type Week } from '@/lib/weeks';
import type { CalendarEvent } from '@/lib/types';
import type { RoadmapDef, SyllabusPlan } from '@/lib/types';
import { PageHead, ArtLink, Badge, YearSelect } from '@/components/ui';
import CellInput from '@/components/CellInput';
import { CLASSES, CLASS_BAND, QUARTERS, blockOf, stageOf } from '@/lib/curriculum';
import { bandOf } from '@/lib/roadmaps';
import { subjectKey, subjectKind } from '@/lib/rules';
import { SubjectKindBadge } from '@/components/ui';
import { toast } from '@/lib/toast';
import { optionLabel, pickable } from '@/lib/staff';
import { today as todayKst } from '@/lib/rules';

/** 학사일정으로 주차별 계획 채우기: 빈 칸만 채운다 (수업 없는 주·진단·점검·수업일이 줄어든 주) */
function autoWeekly(cal: CalendarEvent[], weekly: SyllabusPlan['weekly'], year: number) {
  const out = { ...weekly };
  for (const q of [1, 2, 3, 4]) {
    for (const w of weeksOf(cal, q, year) as Week[]) {
      const k = w.off ? `${q}-${w.mon}` : `${q}-${w.no}`;
      const cur = out[k] || { topic: '', task: '' };
      if (cur.topic.trim()) continue;
      const ev = w.events.map(e => e.title).join(', ');
      const topic = w.off ? '수업 없음'
        : w.role === '진단' ? '진단·레벨 확정 (제25조)'
        : w.role === '점검' ? '점검 · 학습 진도 보고서 작성 (제25조)'
        : w.classDays < 5 && ev ? `수업 ${w.classDays}일 (${ev})` : '';
      if (topic) out[k] = { ...cur, topic };
    }
  }
  return out;
}

// 과목: 별표 3의 모든 과목 (코어·기초교과·특강) + 로드맵에 있는 과목 (제21조 제1항)
const BASE_SUBJECTS = ['영성', '사고력·독서', '영어', '수학', '국어', '과학', '사회', '특강 (AI·코딩)', '한자'];

/** 로드맵(버전)에서 교재·수업 방식·평가·쿼터 블록을 가져온다. 대상에 반 이름이 있으면 그 반(학교급)만 */
function fromRoadmap(rm: RoadmapDef, target: string): Partial<SyllabusPlan> {
  const cls = CLASSES.find(c => target.includes(c));
  const cols = cls ? rm.cols.filter(c => bandOf(c) === CLASS_BAND[cls]) : rm.cols;
  const uniq = (k: 'books' | 'method' | 'evaluation') => [...new Set(cols.map(c => stageOf(rm, c)[k].trim()).filter(Boolean))];
  const line = (k: 'books' | 'method' | 'evaluation') => cols.map(c => stageOf(rm, c)[k].trim() ? `${c}: ${stageOf(rm, c)[k].trim()}` : '').filter(Boolean);
  const pick = (k: 'books' | 'method' | 'evaluation') => (uniq(k).length <= 1 ? uniq(k).join('') : line(k).join('\n'));
  const blocks: Record<number, number> = {};
  if (cls) QUARTERS.forEach(q => { const v = blockOf(rm, cls, q); if (v !== null) blocks[q] = v; });
  return { textbooks: pick('books'), method: pick('method'), evaluation: { diagnosis: '', formative: pick('evaluation'), final: '' }, blocks };
}
const TONE = { 작성중: 'gold', 검토: 'orange', 승인: 'green' } as const;

export default function PlansPage() {
  const hub = useHub();
  const SUBJECTS = [...new Set([...BASE_SUBJECTS, ...hub.roadmaps.map(r => subjectKey(r.subject)), ...(hub.roadmapProposal || []).map(r => subjectKey(r.subject))])];
  const auth = useAuth();
  const [openId, setOpenId] = useState<string | null>(null);
  const plan = hub.syllabi.find(p => p.id === openId);
  // 다음 해 운영안을 12월에 미리 만든다
  const years = [...new Set([schoolYear() + 1, schoolYear(), ...hub.syllabi.map(p => p.year)])].sort((a, b) => b - a);
  const [yf, setYf] = useState(schoolYear());
  const copyNext = (p: SyllabusPlan) => {
    const c: SyllabusPlan = { ...JSON.parse(JSON.stringify(p)), id: hub.newId('sy'), year: p.year + 1, status: '작성중', weekly: autoWeekly(hub.calendar, {}, p.year + 1) };
    hub.saveSyllabus(c); setYf(c.year);
  };
  const newPlan = () => {
    const p: SyllabusPlan = {
      id: hub.newId('sy'), subject: '영어', target: '', year: yf, teacher: auth.me?.teacherId || '', status: '작성중',
      goal: '', profile: '', levels: '', method: '', textbooks: '', readings: '', evaluation: { diagnosis: '', formative: '', final: '' },
      blocks: {}, focus: {}, weekly: autoWeekly(hub.calendar, {}, yf), notes: '', updatedAt: new Date().toISOString(),
    };
    hub.saveSyllabus(p); setOpenId(p.id);
  };
  const filled = (p: SyllabusPlan) => Object.values(p.weekly).filter(w => w.topic?.trim()).length;

  if (plan) return <PlanSheet plan={plan} onBack={() => setOpenId(null)} />;

  return (
    <div className="page flat">
      <PageHead
        title="과목 운영안"
        refs={<ArtLink no={21} />}
        right={<button className="btn primary" onClick={newPlan}>+ 새 과목 운영안</button>}
      />
      <div style={{ marginBottom: 16 }}><YearSelect value={yf} onChange={setYf} years={years} /></div>
      <div className="card" style={{ padding: 0 }}>
        <table className="t m-rows">
          <thead><tr><th>과목</th><th>대상</th><th>학년도</th><th>담당</th><th>주차 계획</th><th>상태</th><th /><th /></tr></thead>
          <tbody>
            {hub.syllabi.filter(p => p.year === yf).map(p => (
              <tr key={p.id} {...rowLink(() => setOpenId(p.id))}>
                <td><b>{p.subject}</b> <SubjectKindBadge kind={subjectKind(p.subject)} /></td><td className="small">{p.target || '-'}</td><td className="small m-hide">{p.year}</td>
                <td className="small">{p.teacher ? hub.teacherName(p.teacher) : '-'}</td><td className="small">{filled(p)}주 작성</td>
                <td className="m-end"><Badge tone={TONE[p.status]}>{p.status}</Badge></td>
                <td className="m-hide" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}><button className="btn sm" onClick={e => { e.stopPropagation(); copyNext(p); }} title="목표·교재·평가는 그대로, 주차는 새 학사일정으로">{p.year + 1}학년도로 복사</button></td>
                <td className="chev" aria-hidden>›</td>
              </tr>
            ))}
            {hub.syllabi.filter(p => p.year === yf).length === 0 && <tr><td colSpan={8} className="empty-cell">아직 이 학년도 운영안이 없습니다. 오른쪽 위 “새 과목 운영안”으로 시작하세요.</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="tiny muted">주차는 <Link href="/admin/calendar">학사일정</Link>의 쿼터 개학·방학으로 자동 계산합니다. 학사일정을 고치면 주차도 바뀝니다.</p>
    </div>
  );
}

function PlanSheet({ plan: p, onBack }: { plan: SyllabusPlan; onBack: () => void }) {
  const hub = useHub();
  const SUBJECTS = [...new Set([...BASE_SUBJECTS, ...hub.roadmaps.map(r => subjectKey(r.subject)), p.subject])];
  const [q, setQ] = useState(1);
  const up = (patch: Partial<SyllabusPlan>) => hub.saveSyllabus({ ...p, ...patch });
  const weeks = useMemo(() => weeksOf(hub.calendar, q, p.year), [hub.calendar, q, p.year]); // 그 운영안의 학년도 주차
  const range = quarterRange(hub.calendar, q, p.year);
  const onWeeks = weeks.filter(w => !w.off);
  // 주차 키: 수업 주는 '쿼터-주차', 수업 없는 주는 '쿼터-월요일날짜'
  const keyOf = (w: { no: number; mon: string; off: boolean }) => (w.off ? `${q}-${w.mon}` : `${q}-${w.no}`);
  const wk = (k: string) => p.weekly[k] || { topic: '', task: '' };
  const setWk = (k: string, patch: Partial<{ topic: string; task: string; note: string }>) => up({ weekly: { ...p.weekly, [k]: { ...wk(k), ...patch } } });
  const area = (v: string, on: (x: string) => void, ph: string, label: string) => <textarea className="paper-area" value={v} onChange={e => on(e.target.value)} placeholder={ph} aria-label={label} />;

  return (
    <div className="page flat">
      <div className="paper-wrap">
        <div className="paper-top no-print">
          <button className="btn sm" onClick={onBack}>← 목록</button>
          <RoadmapImport plan={p} onApply={patch => up(patch)} />
          <div className="seg">{(['작성중', '검토', '승인'] as const).map(s => <button key={s} className={p.status === s ? 'on' : ''} onClick={() => up({ status: s })}>{s}</button>)}</div>
          <span style={{ flex: 1 }} />
          <button className="btn sm warn" onClick={async () => { if (await ask(askRemove('이 운영안'))) { hub.removeSyllabus(p.id); onBack(); } }}>삭제</button>
          <button className="btn sm" onClick={() => window.print()}>인쇄</button>
        </div>
        <div className="paper">
          <div className="paper-no">별지 6</div>
          <h1 className="paper-title">과 목 운 영 안</h1>
          <div className="paper-sub">{p.year}학년도 {p.subject}{p.target ? ` · ${p.target}` : ''}</div>

          <table className="paper-table"><tbody>
            <tr>
              <th>과목</th>
              <td><SubjectKindBadge kind={subjectKind(p.subject)} /> <select value={SUBJECTS.includes(p.subject) ? p.subject : ''} onChange={e => up({ subject: e.target.value })} aria-label="과목">{!SUBJECTS.includes(p.subject) && <option value="">{p.subject}</option>}{SUBJECTS.map(x => <option key={x}>{x}</option>)}</select></td>
              <th>대상</th>
              <td><CellInput value={p.target} onChange={e => up({ target: e.target.value })} placeholder="반·레벨 (예: 콜링반, EN-B)" aria-label="대상" /></td>
            </tr>
            <tr>
              <th>학년도</th>
              <td><input type="number" value={p.year} onChange={e => up({ year: Number(e.target.value) })} aria-label="학년도" /></td>
              <th>담당 교사</th>
              <td><select value={p.teacher} onChange={e => up({ teacher: e.target.value })} aria-label="담당 교사"><option value="">선택</option>{pickable(hub.teachers, todayKst(), p.teacher).map(t => <option key={t.id} value={t.id}>{optionLabel(t, todayKst())}</option>)}</select></td>
            </tr>
          </tbody></table>

          <section className="paper-sec">
            <h2>1. 과목 목표</h2>
            <table className="paper-table"><tbody>
              <tr><th>졸업 시점 목표</th><td>{area(p.goal, v => up({ goal: v }), '이 과목을 마친 학생은 무엇을 할 수 있는가 (별표 2 졸업 기준)', '졸업 시점 목표')}</td></tr>
              <tr><th>졸업생 상</th><td><CellInput value={p.profile} onChange={e => up({ profile: e.target.value })} placeholder="연결되는 졸업생 상 (별표 1)" aria-label="졸업생 상" /></td></tr>
              <tr><th>레벨 정의</th><td>{area(p.levels, v => up({ levels: v }), '레벨별로 할 수 있는 것, 진단 도구 (별표 7)', '레벨 정의')}</td></tr>
            </tbody></table>
          </section>

          <section className="paper-sec">
            <h2>2. 수업 방식과 교재</h2>
            <table className="paper-table"><tbody>
              <tr><th>수업 방식</th><td>{area(p.method, v => up({ method: v }), '자기주도·코칭·하브루타·강의 등', '수업 방식')}</td></tr>
              <tr><th>교재</th><td><CellInput value={p.textbooks} onChange={e => up({ textbooks: e.target.value })} aria-label="교재" /> <Link className="tiny" href="/subjects/books">교재 목록 보기 →</Link></td></tr>
              <tr><th>필독서·독서</th><td><CellInput value={p.readings} onChange={e => up({ readings: e.target.value })} placeholder="필독서와 활용 시점, 하브루타·발표 주제" aria-label="필독서" /></td></tr>
            </tbody></table>
          </section>

          <section className="paper-sec">
            <h2>3. 평가 방법</h2>
            <table className="paper-table"><tbody>
              <tr><th>쿼터 첫 주 진단</th><td><CellInput value={p.evaluation.diagnosis} onChange={e => up({ evaluation: { ...p.evaluation, diagnosis: e.target.value } })} aria-label="진단" /></td></tr>
              <tr><th>본 기간 형성 평가</th><td><CellInput value={p.evaluation.formative} onChange={e => up({ evaluation: { ...p.evaluation, formative: e.target.value } })} placeholder="단원평가, 영단어 시험 등 → 성적 입력" aria-label="형성 평가" /></td></tr>
              <tr><th>마지막 주 점검</th><td><CellInput value={p.evaluation.final} onChange={e => up({ evaluation: { ...p.evaluation, final: e.target.value } })} placeholder="집중학습: 단원평가 / 프로젝트: 결과물 평가" aria-label="점검" /></td></tr>
            </tbody></table>
          </section>

          <section className="paper-sec">
            <h2>4. 주차별 계획</h2>
            <div className="row no-print" style={{ marginBottom: 6 }}>
              <div className="tabs sm" style={{ marginBottom: 0 }}>{[1, 2, 3, 4].map(n => <button key={n} className={q === n ? 'on' : ''} onClick={() => setQ(n)}>{n}쿼터</button>)}</div>
              <span className="tiny muted">{range ? `${md(range.start)}–${md(range.end)} · 수업 ${onWeeks.length}주` : '학사일정에 이 쿼터 개학·방학이 없습니다'}</span>
              <button className="btn sm" style={{ marginLeft: 'auto' }} onClick={() => up({ weekly: autoWeekly(hub.calendar, p.weekly, p.year) })} title="빈 칸만 채웁니다">학사일정으로 다시 채우기</button>
            </div>
            <table className="paper-table"><tbody>
              <tr><th>{QUARTER_LABEL[q]}</th><td>주당 <input style={{ width: 50, display: 'inline-block' }} type="number" min={0} value={p.blocks[q] ?? ''} onChange={e => up({ blocks: { ...p.blocks, [q]: Number(e.target.value) } })} aria-label="주당 블록" /> 블록 · 중점 <CellInput style={{ width: 'calc(100% - 170px)', display: 'inline-block' }} value={p.focus[q] || ''} onChange={e => up({ focus: { ...p.focus, [q]: e.target.value } })} aria-label="중점 내용" /></td></tr>
            </tbody></table>
            <table className="paper-table weekly">
              <thead><tr><th style={{ width: 54 }}>주차</th><th style={{ width: 84 }}>기간</th><th style={{ width: 170 }}>학사일정</th><th>단원·주제</th><th>활동·과제·평가</th></tr></thead>
              <tbody>
                {weeks.map(w => {
                  const k = keyOf(w);
                  const ref = w.events.map(e => e.title).join(', ');
                  return (
                    <tr key={w.mon} className={w.off ? 'off' : w.role ? 'role' : undefined}>
                      <td>{w.off ? '-' : `${w.no}주`}</td>
                      <td className="small">{md(w.mon)}–{md(w.fri)}{!w.off && w.classDays < 5 && <div className="tiny muted">수업 {w.classDays}일</div>}</td>
                      <td><CellInput className="cal-ref" value={wk(k).note || ''} onChange={e => setWk(k, { note: e.target.value })} placeholder={ref || (w.off ? '수업 없음' : '')} title={ref ? `학사일정: ${ref}` : undefined} aria-label={`${md(w.mon)} 주 학사일정 메모`} /></td>
                      <td><CellInput value={wk(k).topic || (w.off ? '수업 없음' : '')} onChange={e => setWk(k, { topic: e.target.value })} aria-label={`${md(w.mon)} 주 주제`} /></td>
                      <td><CellInput value={wk(k).task} onChange={e => setWk(k, { task: e.target.value })} aria-label={`${md(w.mon)} 주 과제`} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>

          <section className="paper-sec">
            <h2>5. 운영상 필요 사항</h2>
            {area(p.notes, v => up({ notes: v }), '교사 협력(로테이션·보조교사), 필요한 자원과 예산, 지난 학년도 대비 바뀐 점', '운영상 필요 사항')}
          </section>
        </div>
      </div>
    </div>
  );
}

/** 교과 로드맵(현행·제안)에서 교재·수업 방식·평가·쿼터 블록 불러오기 (대상에 반 이름이 있으면 그 반만) */
function RoadmapImport({ plan, onApply }: { plan: SyllabusPlan; onApply: (p: Partial<SyllabusPlan>) => void }) {
  const hub = useHub();
  const versions = [['현행', hub.roadmaps], ['제안', hub.roadmapProposal]] as const;
  const run = async (name: string, list?: RoadmapDef[]) => {
    const rm = list?.find(r => subjectKey(r.subject) === subjectKey(plan.subject));
    if (!rm) { toast(`${name} 교과 로드맵에 「${plan.subject}」이(가) 없습니다. 교과 로드맵에서 먼저 만드세요.`, 'error'); return; }
    const filledNow = plan.textbooks.trim() || plan.method.trim() || plan.evaluation.formative.trim() || Object.keys(plan.blocks).length;
    if (filledNow && !await ask(askOverwrite('운영안 내용', `${name} 로드맵의 교재 · 수업 방식 · 평가 · 쿼터 블록으로 바뀝니다.`))) return;
    onApply(fromRoadmap(rm, plan.target));
  };
  return (
    <span className="row" style={{ gap: 4 }}>
      {versions.filter(([, l]) => l).map(([n, l]) => <button key={n} className="btn sm" onClick={() => run(n, l as RoadmapDef[])}>로드맵({n})에서 불러오기</button>)}
    </span>
  );
}
