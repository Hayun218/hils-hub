'use client';
// 학생 계정 화면 (운영 모드): 본인 것만 본다 (/api/me). 학교 방향 — 자기주도 학습·독서·진로 설계 — 을 학생이 직접 쓰고, 담임이 피드백한다.
// 탭: 홈(졸업 지표·이번 주) · 학습 계획(주간 자기주도) · 독서 · 자료(포트폴리오·실적·발표) · 성적 · 진로 설계.
import { studentAskRemove } from '@/lib/messages';
import { useCallback, useEffect, useRef, useState } from 'react';
import { today } from '@/lib/rules';
import type React from 'react';
import { useAuth } from '@/lib/auth';
import type { CareerPlan, CareerTerm, CertKind, CertRequest, InterviewRequest, KpiChangeField, KpiItem, PlanItem, PresentType, QuarterKpi, StudyPlan, Submission, SubmissionKind } from '@/lib/types';
import { mondayOf, planProgress } from '@/lib/studyPlan';
import { toast } from '@/lib/toast';
import { checkStudentRequest, missingFields, studentGradeBlock } from '@/lib/certificates';
import { backdropClose, ConfirmDialog } from './ui';
import StudentKpi, { rateWord, type MeKpi } from './StudentKpi';
import { achievement, quarterRate, CHANGE_FIELDS, CHANGE_LABEL, type StudentKpiOp } from '@/lib/quarterKpi';
import { QuarterReflection, ReflectionLine, type MeSelfEval } from './StudentReflection';
import { upsertRequest } from '@/lib/interviewRequest';
import { upsertSelfEval, withLiveKpi, type QuarterMetrics, type SelfEvalReq } from '@/lib/quarterReflection';
import { HOMEROOM_ON, hrText } from '@/lib/homeroom';

type Me = {
  student: { id: string; name: string; classGroup: string; enLevel?: string; mathLevel?: string };
  homeroom?: string; track: string;
  indicators: { key: string; area: string; label: string; target: string | null; status: '충족' | '진행' | '미충족' | '해당 없음'; detail: string }[];
  reading: { count: number; target: number | null };
  submissions: (Omit<Submission, 'content'> & { hasContent: boolean })[];
  readingRecords?: { id: string; date: string; title: string }[];
  merits: { id: string; date: string; type: string; title: string; points: number }[];
  grades: { id: string; date: string; subject: string; kind: string; title: string; columns: string[]; score: Record<string, string> }[];
  attendance: Record<string, number>;
  studyPlans: StudyPlan[];
  books?: { subject: string; book: string }[]; // 내 학년 교과 로드맵 교재 (계획 줄 고르기)
  interviewRequests?: MeSelfEval[];
  period?: string; // 이번 쿼터 'YYYY-Qn'
  certKinds?: CertKind[];
  certRequests?: CertRequest[];
  careerPlan: CareerPlan | null;
  kpi?: MeKpi; // 쿼터 KPI (묶음 K)
  reflection?: { metrics: QuarterMetrics; past: { period: string; rate: number | null; grade?: string; reflection?: MeSelfEval }[] }; // 쿼터 돌아보기 (오더 Q)
};
type Tab = '홈' | '계획' | '기록' | '성장' | '신청';
const monday = () => mondayOf(today()); // 내 컴퓨터 날짜 기준 (UTC로 바꾸면 한국 월요일 아침이 전 주가 된다)
const uid = () => Math.random().toString(36).slice(2, 10);

/** preview: 로컬 모드 미리보기(/preview/student)에서 가상 학생 데이터로 그린다. 저장 · 파일은 하지 않는다 */
/** preview.live: 로컬 검수 저장소(가상 명단만)일 때 — 읽기는 저장소에서 studentView로, 쓰기는 lib/studentWrite.ts(서버와 같은 함수)로 저장소에 */
export type PreviewLive = { read: () => unknown; write: (body: unknown) => { error?: string } };
export default function StudentHome({ preview }: { preview?: { me: unknown; exit: React.ReactNode; live?: PreviewLive } } = {}) {
  const auth = useAuth();
  const [me, setMe] = useState<Me | null>(null);
  const [err, setErr] = useState('');
  const [tab, setTab] = useState<Tab>('홈');
  // 미리보기: 증명서 신청만 이 창 안에서 가짜로 저장한다(새로 고치면 사라짐) — 신청 → "승인 대기" 흐름을 눌러 볼 수 있게. 다른 저장은 하지 않는다
  const previewMe = useRef<Me | null>(null);
  const call = useCallback(async (init?: RequestInit) => {
    if (preview?.live) {
      if (init?.method !== 'POST') return new Response(JSON.stringify(preview.live.read()), { status: 200 });
      if (typeof init.body !== 'string') return new Response(JSON.stringify({ error: '미리보기에서는 파일을 올리지 않습니다' }), { status: 400 });
      const r = preview.live.write(JSON.parse(init.body));
      return new Response(JSON.stringify(r.error ? { error: r.error } : { ok: true }), { status: r.error ? 400 : 200 });
    }
    if (preview) {
      const pm = (previewMe.current ||= JSON.parse(JSON.stringify(preview.me)) as Me);
      if (init?.method !== 'POST') return new Response(JSON.stringify(pm), { status: 200 });
      const b = typeof init.body === 'string' ? JSON.parse(init.body) : null;
      const ok = () => new Response(JSON.stringify({ ok: true }), { status: 200 });
      const no = (error: string) => new Response(JSON.stringify({ error }), { status: 400 });
      // 오더 Q 흐름(주간 마무리 · 쿼터 돌아보기 · 정기 면담 전에)도 이 창 안에서만 가짜로 저장한다
      if (b?.action === 'selfEval' && pm.kpi) {
        const out = upsertSelfEval((pm.interviewRequests || []) as InterviewRequest[], b.req, { sid: pm.student.id, period: pm.kpi.period, now: new Date().toISOString(), newId: `pv-${uid()}`, finalOpen: pm.kpi.window.finalOpen && !pm.kpi.window.ended, kpiItemIds: (pm.kpi.current?.items || []).map(x => x.id), young: pm.kpi.young });
        if ('error' in out) return no(out.error);
        pm.interviewRequests = out; return ok();
      }
      // 별도 면담 신청(오더 X 신청 탭 확인용): 서버와 같은 규칙(대기 3건까지)으로 이 창 안에서만
      if (b?.action === 'interviewRequest' && pm.kpi) {
        const out = upsertRequest((pm.interviewRequests || []) as InterviewRequest[], b.request, pm.student.id, pm.kpi.period, `${today()}${new Date().toISOString().slice(10)}`, `pv-${uid()}`); // 미리보기 날짜(DEMO_TODAY) 기준
        if ('error' in out) return no(out.error);
        pm.interviewRequests = out; return ok();
      }
      if (b?.action === 'study') { pm.studyPlans = [b.plan, ...pm.studyPlans.filter(x => x.week !== b.plan.week)]; return ok(); }
      if (b?.action === 'kpi' && b.req?.op === 'log' && pm.kpi?.current) {
        if (b.req.value !== null && b.req.value < 0) return no('0 이상인 숫자로 적어 주세요');
        pm.kpi.current = { ...pm.kpi.current, items: pm.kpi.current.items.map(x => { if (x.id !== b.req.itemId) return x; const { [b.req.week]: _g, ...rest } = x.log || {}; return { ...x, log: b.req.value === null ? rest : { ...rest, [b.req.week]: b.req.value } }; }) }; return ok();
      }
      // 미리보기: KPI 쓰는 중 저장(자동 저장 확인용). 보내기 · 마감 제출은 미리보기에서 하지 않는다
      if (b?.action === 'kpi' && b.req?.op === 'save' && pm.kpi) {
        const at = new Date().toISOString();
        const cur = pm.kpi.current || { id: `pv-kpi-${pm.student.id}`, studentId: pm.student.id, period: pm.kpi.period, status: '작성 중', items: [], history: [], updatedAt: at } as QuarterKpi;
        pm.kpi.current = { ...cur, items: b.req.items, updatedAt: at };
        if (pm.kpi.shown === '미작성') pm.kpi.shown = '작성 중';
        return ok();
      }
      if (b?.action !== 'certRequest') return no('미리보기에서는 저장하지 않습니다');
      const why = checkStudentRequest(pm.certRequests, pm.student.id, b.kind, b.purpose, b.submitTo) || studentGradeBlock(b.kind, pm.grades || [], Number(today().slice(0, 4)));
      if (why) return new Response(JSON.stringify({ error: why }), { status: 400 });
      pm.certRequests = [{ id: `pv-${uid()}`, kind: b.kind, studentId: pm.student.id, purpose: b.purpose.trim(), submitTo: b.submitTo.trim(), requestedBy: pm.student.name, requestedAt: new Date().toISOString(), status: '신청' } as CertRequest, ...(pm.certRequests || [])];
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }
    const t = await auth.token();
    return fetch('/api/me', { ...init, headers: { ...(init?.headers || {}), authorization: `Bearer ${t}` } });
  }, [auth, preview]);
  const load = useCallback(async () => {
    const r = await call();
    const j = await r.json().catch(() => ({}));
    if (!r.ok) setErr(j.error || '불러오지 못했습니다'); else { setMe(j); setErr(''); }
  }, [call]);
  useEffect(() => { load(); }, [load]);
  const friday = [0, 5, 6].includes(new Date(`${today()}T00:00:00`).getDay()); // 그 주 마지막 수업일(금)부터 "이번 주 마무리" 상태
  // 쿼터 돌아보기는 그 일만 하는 화면: 주소 #q-reflection이라 뒤로 가기로 닫힌다
  const [rfView, setRfView] = useState(false);
  const rfViewRef = useRef(false); rfViewRef.current = rfView;
  // 돌아보기 화면이 정한다(StudentReflection guard): 나가도 되면 proceed를 부른다. 학생 화면의 나가는 길은 모두 leaveReflection을 거친다 (오더 Q R4)
  const rfGuard = useRef<((proceed: () => void) => void) | null>(null);
  const leaveReflection = useCallback((then: () => void) => {
    const g = rfGuard.current;
    if (!rfViewRef.current || !g) { then(); return; }
    g(() => { rfGuard.current = null; then(); });
  }, []);
  const dropHash = () => { if (window.location.hash === '#q-reflection') window.history.replaceState(null, '', window.location.pathname + window.location.search); };
  useEffect(() => {
    const sync = () => {
      const on = window.location.hash === '#q-reflection';
      if (!on && rfViewRef.current && rfGuard.current) {
        // 뒤로 가기: 주소를 되돌려 두고 돌아보기 화면이 정하게 한다(나가도 되면 다시 뒤로)
        window.history.pushState(null, '', '#q-reflection');
        leaveReflection(() => window.history.back());
        return;
      }
      setRfView(on);
    };
    sync(); window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, [leaveReflection]);
  const openReflection = () => { setTab('계획'); window.history.pushState(null, '', '#q-reflection'); setRfView(true); window.scrollTo(0, 0); };
  const closeReflection = () => leaveReflection(() => { if (window.location.hash === '#q-reflection') window.history.back(); else setRfView(false); });
  /** 탭 바꾸기 (메뉴 · 아래 탭 · 홈 바로가기 · 신청 탭 이동): 돌아보기 화면이면 먼저 묻고, 주소의 #q-reflection도 지운다 */
  const goTab = (t: Tab) => leaveReflection(() => { dropHash(); setRfView(false); setTab(t); window.scrollTo(0, 0); });
  const logout = () => leaveReflection(() => { dropHash(); auth.logout(); });
  const selfEval = me?.kpi ? (me.interviewRequests || []).find(r => r.kind === '자기 평가' && r.period === me.kpi!.period) : undefined;
  // KPI 띠에 학생이 할 단계(쓰기 · 다시 보내기 · 마감 제출)가 있으면 그 버튼이 주요, 계획 저장은 보조 — 주요 버튼은 화면에 하나 (manager 11:42)
  const kpiAction = !!me?.kpi && (['미작성', '작성 중', '돌려받음'].includes(me.kpi.shown) || (me.kpi.shown === '승인' && me.kpi.window.finalOpen && !me.kpi.window.ended));
  const approvedKpi = me?.kpi?.current && ['승인', '마감 제출', '확정'].includes(me.kpi.current.status) ? me.kpi.current : null;
  const post = async (body: unknown) => {
    const r = await call({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { toast(j.error || '저장하지 못했습니다', 'error'); return false; }
    await load(); return true;
  };
  const upload = async (fd: FormData) => {
    const r = await call({ method: 'POST', body: fd });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { toast(j.error || '올리지 못했습니다', 'error'); return false; }
    await load(); return true;
  };
  const openFile = async (x: { fileId?: string; fileName?: string }) => {
    if (preview) { toast('미리보기에서는 파일을 열지 않습니다', 'info'); return; }
    const r = await fetch(`/api/me/file?id=${encodeURIComponent(x.fileId!)}`, { headers: { authorization: `Bearer ${await auth.token()}` } });
    if (!r.ok) { toast('파일을 열 수 없습니다', 'error'); return; }
    const url = URL.createObjectURL(await r.blob());
    const a = document.createElement('a'); a.href = url; a.download = x.fileName || 'file'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  return (
    <div className="stu">
      <header className="stu-top">
        <div className="stu-brand"><img src="/hils-emblem.svg" alt="" /><b>HILS Hub</b></div>
        {!preview && <span className="stu-who">{me ? `${me.student.name} · ${me.student.classGroup}` : auth.me?.name}</span>}
        {preview ? preview.exit : <button className="stu-out" onClick={logout}>로그아웃</button>}
      </header>
      <main className="stu-main">
        {err && <div className="stu-block stu-err">{err}</div>}
        {!me && !err && <p className="stu-loading">불러오는 중…</p>}
        {me && <>
          {tab === '홈' && <Home me={me} go={goTab} />}
          {tab === '계획' && (rfView && me.kpi && me.reflection
            ? <QuarterReflection key={me.kpi.period} period={me.kpi.period} young={me.kpi.young} open={me.kpi.window.finalOpen && !me.kpi.window.ended}
                mine={selfEval} metrics={withLiveKpi(me.reflection.metrics, me.kpi.current, me.student.id)} back={closeReflection} guard={rfGuard}
                kpiItems={approvedKpi ? approvedKpi.items.map(x => ({ id: x.id, name: x.name })) : []} plans={me.studyPlans}
                post={(req: SelfEvalReq, quiet?: boolean) => post({ action: 'selfEval', req }).then(ok => { if (ok && !quiet) toast(req.part === 'reflection' && req.submit ? '돌아보기를 제출했어요' : '저장했어요', 'ok'); return ok; })} />
            : <>
              <h1 className="stu-title">계획</h1>
              {me.kpi && <StudentKpi kpi={me.kpi} career={me.careerPlan} friday={friday}
                post={req => post({ action: 'kpi', req })} goPlan={() => document.getElementById('stu-plan')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                pastNote={p => { const r = me.reflection?.past.find(x => x.period === p)?.reflection; return r && <PastReflection r={r} />; }}>
                {me.reflection && <ReflectionLine period={me.kpi.period} mine={selfEval} open={me.kpi.window.finalOpen && !me.kpi.window.ended} go={openReflection} />}
              </StudentKpi>}
              <Study me={me} friday={friday} primary={!kpiAction} kpiNote={!!approvedKpi && !kpiAction} save={p => post({ action: 'study', plan: p })} />
            </>)}
          {tab === '기록' && <Records me={me} upload={upload} remove={id => post({ action: 'removeSubmission', id })} open={openFile} />}
          {tab === '성장' && <Growth me={me} save={p => post({ action: 'career', plan: p })} />}
          {tab === '신청' && <Requests me={me} post={post} />}
        </>}
      </main>
      <nav className="stu-nav" aria-label="학생 메뉴">
        <div className="stu-brand"><img src="/hils-emblem.svg" alt="" /><b>HILS Hub</b></div>
        {TABS.map(t => (
          <button key={t.key} className={tab === t.key ? 'on' : ''} aria-current={tab === t.key ? 'page' : undefined} onClick={() => goTab(t.key)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={t.icon} /></svg><span>{t.key}</span>
          </button>
        ))}
        <div className="stu-foot">
          {!preview && <span>{me ? `${me.student.name} · ${me.student.classGroup}` : auth.me?.name}</span>}
          {preview ? preview.exit : <button onClick={logout}>로그아웃</button>}
        </div>
      </nav>
    </div>
  );
}

const TABS: { key: Tab; icon: string }[] = [
  { key: '홈', icon: 'M4 11l8-7 8 7v9a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1z' },
  { key: '계획', icon: 'M7 3v3M17 3v3M4 8h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM8 13h3M8 16h6' },
  { key: '기록', icon: 'M6 3h9l4 4v13a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM14 3v5h5M9 13h6M9 17h6' },
  { key: '성장', icon: 'M4 20h16M7 16v-4M12 16V8M17 16V5' },
  { key: '신청', icon: 'M4 6h16v10H8l-4 4zM8 10h8M8 13h5' },
];

function Home({ me, go }: { me: Me; go: (t: Tab) => void }) {
  const week = monday();
  const plan = me.studyPlans.find(p => p.week === week);
  const inds = me.indicators.filter(i => i.status !== '해당 없음');
  const met = inds.filter(i => i.status === '충족').length;
  const next = inds.filter(i => i.status !== '충족').slice(0, 3);
  const lastFb = [...me.studyPlans].filter(p => p.feedback).sort((a, b) => b.week.localeCompare(a.week))[0];
  const prog = planProgress(plan);
  const planState = !plan ? '아직 세우지 않았어요' : plan.reflection ? '돌아보기까지 마쳤어요' : prog.total ? `${prog.total}개 중 ${prog.done}개 끝냈어요` : '진행 중이에요';
  const att = me.attendance;
  return (
    <>
      <h1 className="stu-title">{me.student.name}님의 이번 주</h1>

      {me.kpi && <KpiSummary kpi={me.kpi} go={() => go('계획')} />}

      <section className="stu-block">
        <div className="stu-row-head"><h2>이번 주 계획</h2><span className="stu-meta">{week.slice(5).replace('-', '/')} 주</span></div>
        <p className="stu-lead">{planState}</p>
        {prog.total > 0 && <div className="stu-bar" role="img" aria-label={`할 일 ${prog.total}개 중 ${prog.done}개 끝냄`}><span style={{ width: `${(prog.done / prog.total) * 100}%` }} /></div>}
        {!prog.total && plan?.goals && <p className="stu-quote">{plan.goals.split('\n')[0]}</p>}
        <button className="stu-cta" onClick={() => go('계획')}>{!plan ? '계획 세우기' : plan.reflection ? '계획 보기' : '돌아보기 쓰기'}</button>
      </section>

      <section className="stu-block">
        <div className="stu-row-head"><h2>{me.track}까지</h2><span className="stu-meta"><b>{met}</b> / {inds.length} 충족</span></div>
        <div className="stu-cells" role="img" aria-label={`지표 ${inds.length}개 중 ${met}개 충족`}>
          {inds.map(i => <span key={i.key} className={`c-${i.status}`} title={`${i.label}: ${i.status}`} />)}
        </div>
        {next.length > 0 && <ul className="stu-rows">{next.map(i => (
          <li key={i.key}><div><b>{i.label}</b><small>{i.target}</small></div><em className={`s-${i.status}`}>{i.detail}</em></li>
        ))}</ul>}
        <button className="stu-link" onClick={() => go('성장')}>지표 모두 보기</button>
      </section>

      {/* 쿼터 돌아보기 (오더 Q): 쿼터 끝 2주 전부터, 아직 제출하지 않았으면 */}
      {me.kpi?.window.finalOpen && !me.kpi.window.ended && !(me.interviewRequests || []).some(r => r.kind === '자기 평가' && r.period === me.period && (r.submittedAt || (!r.draft && (r.good || r.hard)))) && <section className="stu-block">
        <div className="stu-row-head"><h2>{qLabel(me.period)} 돌아보기</h2></div>
        <p className="stu-lead">이번 쿼터 지표를 보고 잘한 것 · 어려웠던 것을 써서 내요</p>
        <button className="stu-ghost" onClick={() => go('계획')}>쿼터 돌아보기 쓰기</button>
      </section>}

      {lastFb && <section className="stu-block">
        <div className="stu-row-head"><h2>{hrText('담임 선생님', '선생님')} 피드백</h2><span className="stu-meta">{lastFb.week.slice(5).replace('-', '/')} 주</span></div>
        <p className="stu-body">{lastFb.feedback}</p>
      </section>}

      <section className="stu-block">
        <div className="stu-row-head"><h2>올해 출결</h2>{HOMEROOM_ON && me.homeroom && <span className="stu-meta">담임 {me.homeroom}</span>}</div>
        <dl className="stu-stats">
          {(['출석', '지각', '조퇴', '결석'] as const).map(k => <div key={k}><dt>{k}</dt><dd className={k !== '출석' && att[k] ? 'warn' : ''}>{att[k] || 0}</dd></div>)}
        </dl>
      </section>
    </>
  );
}

/** 홈 요약 한 줄: "1쿼터 KPI · 진행 중 · 2 / 3개 반 넘음 →" (막대 없음) */
function KpiSummary({ kpi, go }: { kpi: MeKpi; go: () => void }) {
  const k = kpi.current;
  const q = `${Number(kpi.period.slice(-1))}쿼터 성장 목표`;
  const st = kpi.shown;
  const word = st === '미작성' ? '아직 안 썼어요' : st === '작성 중' ? (k?.draftedBy ? '선생님 초안이 왔어요' : '쓰는 중') : st === '돌려받음' ? '다시 고쳐 주세요' : st === '검토 대기' ? '선생님이 보는 중'
    : st === '승인' ? (k ? `진행 중 · ${k.items.filter(x => (achievement(x) ?? 0) >= 0.5).length} / ${k.items.length}개 반 넘음` : '진행 중')
    : st === '마감 제출' ? '발표 평가를 기다려요' : st === '확정' ? `끝 · ${k ? rateWord(quarterRate(k)) : ''}` : '이번 쿼터는 쓰지 않았어요';
  return <button type="button" className="stu-kpi-sum" onClick={go}><b>{q}</b> · {word} <span aria-hidden="true">→</span></button>;
}

/** 자기주도 학습 주간 계획: 월요일에 과목별 할 일(교재 · 분량)을 적고, 끝낼 때마다 체크(진도 체크) → 금요일에 돌아보기.
 *  담임 피드백은 읽기만. 교재 목록은 교과 로드맵의 내 학년 열에서 온다 */
function Study({ me, save, friday, primary, kpiNote }: { me: Me; save: (p: StudyPlan) => Promise<boolean>; friday: boolean; primary: boolean; kpiNote: boolean }) {
  const week = monday();
  const cur = me.studyPlans.find(p => p.week === week);
  const blank: StudyPlan = { id: uid(), studentId: me.student.id, week, items: [], goals: '', reading: '', reflection: '', updatedAt: '' };
  const [p, setP] = useState<StudyPlan>(cur ? { ...cur, items: cur.items || [] } : blank);
  const [dirty, setDirty] = useState(false);
  const [more, setMore] = useState(false); // 읽을 책 · 메모는 접어 두고 적은 글은 한 줄로 (계획 탭 = 할 일 하나 · 돌아보기 하나)
  const [pastOpen, setPastOpen] = useState(false);
  const [err, setErr] = useState('');
  const past = me.studyPlans.filter(x => x.week !== week).sort((a, b) => b.week.localeCompare(a.week));
  const books = me.books || [];
  const items = p.items || [];
  const edit = (next: StudyPlan) => { setP(next); setDirty(true); setErr(''); };
  const setItem = (id: string, patch: Partial<PlanItem>) => edit({ ...p, items: items.map(i => (i.id === id ? { ...i, ...patch } : i)) });
  const addItem = (subject = '', book = '') => edit({ ...p, items: [...items, { id: uid(), subject, book, amount: '', done: false }] });
  // 진도 체크는 누르는 즉시 저장한다 (계획을 다 고치지 않아도)
  const check = async (id: string, done: boolean) => {
    const next = { ...p, items: items.map(i => (i.id === id ? { ...i, done } : i)) };
    setP(next);
    if (cur && !dirty) await save(next);
  };
  const prog = planProgress(p);
  const unused = books.filter(b => !items.some(i => i.subject === b.subject));
  // 이 버튼은 계획 글(할 일 · 읽을 책 · 메모 · 돌아보기)만 저장한다. KPI 이번 주 값은 KPI 띠에서 그 자리 저장. 금요일부터 글만 "이번 주 마무리"
  const submit = async () => {
    if (!items.some(i => i.subject || i.amount) && !p.goals.trim() && !p.reflection.trim() && !p.reading.trim()) { setErr('할 일을 한 줄 이상 적어 주세요'); return; }
    if (await save(p)) { setDirty(false); toast(friday ? '이번 주를 마무리했어요' : '저장했어요', 'ok'); }
  };
  return (
    <>
      <section className="stu-block" id="stu-plan">
        {friday && <p className="stu-wrap-note">{kpiNote ? '이번 주를 마무리해요: 목표 이번 주 값 → 할 일 체크 → 돌아보기' : '이번 주를 마무리해요: 할 일 체크 → 돌아보기'}</p>}
        <div className="stu-row-head"><h2>주간 계획</h2><span className="stu-meta">{week.slice(5).replace('-', '/')} 주{prog.total ? ` · ${prog.done}/${prog.total}` : ''}</span></div>
        <p className="stu-sub">과목마다 이번 주에 할 분량을 적고, 끝내면 체크해요.</p>
        {items.length > 0 && <ul className="plan-items">{items.map(i => (
          <li key={i.id} className={i.done ? 'done' : ''}>
            <input type="checkbox" checked={i.done} onChange={e => check(i.id, e.target.checked)} aria-label={`${i.subject || '할 일'} 끝냄`} />
            <div className="plan-fields">
              <input value={i.subject} onChange={e => setItem(i.id, { subject: e.target.value })} placeholder="과목" aria-label="과목" className="pf-subject" />
              <input value={i.book} onChange={e => setItem(i.id, { book: e.target.value })} placeholder="교재" aria-label="교재" className="pf-book" />
              <input value={i.amount} onChange={e => setItem(i.id, { amount: e.target.value })} placeholder="분량 (예: 4단원 개념, Unit 3)" aria-label="분량" className="pf-amount" />
            </div>
            <button type="button" className="plan-x" onClick={() => edit({ ...p, items: items.filter(x => x.id !== i.id) })} aria-label="이 줄 삭제">×</button>
          </li>
        ))}</ul>}
        {unused.length > 0 && <div className="plan-add">
          <span className="stu-sub">내 교재에서 넣기</span>
          {unused.map(b => <button key={b.subject} type="button" className="stu-chip" onClick={() => addItem(b.subject, b.book.replace(/ \([^()]*출판사\)$/, ''))}>{b.subject}</button>)}
        </div>}
        <button type="button" className="stu-link" onClick={() => addItem()}>+ 직접 한 줄 넣기</button>
        {more ? <>
          <Field label="읽을 책" help="책 제목과 분량">
            <textarea rows={2} value={p.reading} onChange={e => edit({ ...p, reading: e.target.value })} placeholder="어린 왕자 1–5장" /></Field>
          <Field label="메모" help="이번 주 목표나 방법 (선택)">
            <textarea rows={2} value={p.goals} onChange={e => edit({ ...p, goals: e.target.value })} /></Field>
        </> : <button type="button" className="stu-link stu-more" onClick={() => setMore(true)}>{p.reading || p.goals ? `읽을 책 · 메모 — ${[p.reading, p.goals].filter(Boolean).join(' · ')}` : '+ 읽을 책 · 메모'}</button>}
        <Field label="돌아보기" help={friday ? '지킨 것, 못 지킨 것과 이유, 다음 주에 바꿀 것' : '금요일에 써요: 지킨 것, 못 지킨 것과 이유, 다음 주에 바꿀 것'}>
          <textarea rows={3} value={p.reflection} onChange={e => edit({ ...p, reflection: e.target.value })} /></Field>
        <button className={primary ? 'stu-cta' : 'stu-ghost'} onClick={submit}>{friday ? '이번 주 마무리' : cur ? '저장' : '계획 내기'}</button>
        {err && <p className="stu-err stu-err-line" role="alert">{err}</p>}
        {cur?.feedback && <><p className="rf-sec-h stu-fb-h">{hrText('담임 선생님', '선생님')} 피드백</p><p className="stu-fb">{cur.feedback}</p></>}
      </section>
      {past.length > 0 && <section className="stu-block">
        <button type="button" className="stu-link" aria-expanded={pastOpen} onClick={() => setPastOpen(!pastOpen)}>{pastOpen ? '지난 계획 접기 ▴' : `지난 계획 ${past.length}주 ▾`}</button>
        {pastOpen && <ul className="stu-rows">{past.map(x => { const pr = planProgress(x); return (
          <li key={x.id} className="stack"><b>{x.week.slice(5).replace('-', '/')} 주{pr.total ? ` · ${pr.done}/${pr.total} 끝냄` : ''}</b>
            {(x.items || []).length > 0
              ? <p className="stu-body">{(x.items || []).map(i => `${i.done ? '✓' : '·'} ${i.subject} ${i.amount}`).join('\n')}</p>
              : <p className="stu-body">{x.goals}</p>}
            {x.reflection && <p className="stu-sub">돌아보기 · {x.reflection}</p>}
            {x.feedback && <p className="stu-fb">{x.feedback}</p>}</li>
        ); })}</ul>}
      </section>}
    </>
  );
}

const qLabel = (p?: string) => (p ? `${p.slice(6)}쿼터` : '이번 쿼터');

/** 신청 (오더 X, 하윤 13:12): 신청 종류 세 줄 + 신청 내역 표. 열린 양식은 없고, 줄을 누르면 그 신청 하나만 쓰는 창.
 *  저장은 전과 같다 — 면담 신청(정기) = 그 쿼터 자기 평가의 ask, 추가 진단평가 = 자기 평가의 wantDiagnosis(둘 다 selfEval part 'ask'),
 *  면담 신청(별도) = interviewRequest, 증명서 = certRequest. 고치기 · 취소는 정기 질문 · 진단만(별도 면담 · 증명서는 담임이 반려). 돌아보기는 계획 탭.
 *  면담 일지는 교사용이라 학생에게는 "완료"만 보인다 (제38조 비공개 기록은 아예 없다) */
type ReqWin = null | { kind: '면담'; mode: '정기' | '별도' } | { kind: '진단' } | { kind: '증명서' } | { kind: '목표' };
const semesterOf = (p: string) => `${p.slice(0, 4)}-${Number(p.slice(6)) <= 2 ? 1 : 2}`;
const mdOf = (iso: string) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;
function Requests({ me, post }: { me: Me; post: (b: unknown) => Promise<boolean> }) {
  const reqs = me.interviewRequests || [];
  const kpiCur = me.kpi?.current || null;
  const mine = reqs.find(r => r.kind === '자기 평가' && r.period === me.period);
  const locked = mine?.status === '면담 완료';
  const kinds = me.certKinds || [];
  const [win, setWinRaw] = useState<ReqWin>(null);
  // 창을 닫으면(닫기 · 바깥 · Esc · 버리고 닫기 · 신청 뒤) 연 줄 · 단추로 포커스를 돌린다 (check 권장, 오더 U 패턴 3-2)
  const opener = useRef<HTMLElement | null>(null);
  const setWin = (w: ReqWin) => { if (w) opener.current = document.activeElement as HTMLElement | null; setWinRaw(w); };
  useEffect(() => { if (!win && opener.current?.isConnected) { opener.current.focus(); opener.current = null; } }, [win]);
  const [askCancel, setAskCancel] = useState<null | 'ask' | 'diag'>(null);
  const q = Number((me.period || '').slice(6)) || 0;
  // 추가 진단평가: 학기당 1회 — 그 학기(1 · 2쿼터 / 3 · 4쿼터)에 낸 신청이 있으면 줄에 상태만 보이고 창을 열지 않는다
  const semDiag = reqs.find(r => r.kind === '자기 평가' && r.wantDiagnosis && !!me.period && semesterOf(r.period) === semesterOf(me.period));
  const openTalks = reqs.filter(r => r.kind === '면담 신청' && r.status === '신청').length;
  // 정기 질문 · 진단은 같은 칸 묶음(part 'ask')이라 하나를 고칠 때 다른 하나는 그대로 보낸다
  const saveAsk = (v: { ask?: string; wantDiagnosis?: string }) =>
    post({ action: 'selfEval', req: { part: 'ask', ask: v.ask ?? mine?.ask ?? '', wantDiagnosis: (v.wantDiagnosis ?? mine?.wantDiagnosis) || undefined } });

  // 신청 내역: 내가 낸 것 전부, 최근 것부터
  type Row = { id: string; kind: string; text: string; at: string; status: string; note?: string; tone: 'ok' | 'wait' | 'bad' | 'none'; edit?: 'ask' | 'diag' };
  // 정기 면담 질문 · 진단은 쿼터마다 하나 → 종류에 쿼터 이름. 쿼터가 지나도 담임이 면담을 쓰기 전까지는 "대기"(교사 목록에도 남아 있다, manager 13:45 — "종료"는 철회)
  // 학년도가 다르면 앞에 학년도 (교사 목록과 같은 이름, check U2 권장 3)
  const qOf = (p: string) => `${p.slice(0, 4) === today().slice(0, 4) ? '' : `${p.slice(0, 4)}학년도 `}${Number(p.slice(6))}쿼터`;
  const evalState = (r: InterviewRequest): Pick<Row, 'status' | 'tone'> => r.status === '면담 완료' ? { status: '면담 완료', tone: 'ok' } : { status: '대기', tone: 'wait' };
  const rows: Row[] = [
    ...reqs.filter(r => r.kind === '자기 평가' && r.ask).map(r => ({ id: `${r.id}-a`, kind: `면담 신청(정기 · ${qOf(r.period)})`, text: r.ask, at: r.createdAt, ...evalState(r), edit: r.period === me.period && r.status !== '면담 완료' ? 'ask' as const : undefined })),
    ...reqs.filter(r => r.kind === '자기 평가' && r.wantDiagnosis).map(r => ({ id: `${r.id}-d`, kind: `추가 진단평가 신청(${qOf(r.period)})`, text: r.wantDiagnosis!, at: r.createdAt, ...(r.diagnosisDecision ? { status: r.diagnosisDecision, tone: (r.diagnosisDecision === '승인' ? 'ok' : 'bad') as Row['tone'], note: r.diagnosisNote } : evalState(r)), edit: r.period === me.period && r.status !== '면담 완료' ? 'diag' as const : undefined })),
    ...reqs.filter(r => r.kind === '면담 신청').map(r => ({ id: r.id, kind: '면담 신청(별도)', text: r.ask, at: r.createdAt, status: r.status === '면담 완료' ? '면담 완료' : '대기', tone: (r.status === '면담 완료' ? 'ok' : 'wait') as Row['tone'] })),
    ...(me.kpi?.current?.changeRequest ? [(() => { const c = me.kpi!.current!.changeRequest!; const it = me.kpi!.current!.items.find(x => x.id === c.itemId);
      return { id: `kpi-ch-${c.at}`, kind: '성장 목표 변경 요청', text: `${it?.name || ''} ${CHANGE_LABEL[c.field]} ${c.from} → ${c.to}`, at: c.at, status: c.status, note: c.status === '반려' ? c.note : undefined, tone: (c.status === '승인' ? 'ok' : c.status === '반려' ? 'bad' : 'wait') as Row['tone'] }; })()] : []),
    ...(me.certRequests || []).map(r => ({ id: r.id, kind: '증명서 발급 신청', text: [r.kind, r.purpose].filter(Boolean).join(' · '), at: r.requestedAt, status: r.status === '신청' ? '대기' : r.status === '발급' ? '발급' : '반려', note: r.status === '반려' ? r.note : r.status === '발급' && r.certNo ? r.certNo : undefined, tone: (r.status === '발급' ? 'ok' : r.status === '반려' ? 'bad' : 'wait') as Row['tone'] })),
  ].sort((a, b) => b.at.localeCompare(a.at));

  const lines: { key: string; name: string; desc: string; open: () => void; off?: string }[] = [
    { key: 'talk', name: '면담 신청', desc: hrText('담임과 상담', '선생님과 상담'), open: () => setWin({ kind: '면담', mode: '정기' }) },
    { key: 'diag', name: '추가 진단평가 신청', desc: '학기당 1회', open: () => setWin({ kind: '진단' }),
      off: semDiag ? `${semDiag.wantDiagnosis} · ${evalState(semDiag).status} (${qOf(semDiag.period)})` : undefined },
    ...(kinds.length ? [{ key: 'cert', name: '증명서 발급 신청', desc: '재학 · 성적 등', open: () => setWin({ kind: '증명서' }) }] : []),
    // 성장 목표 변경 요청 (오더 AD 나 4): 승인된(진행 중) 목표만, 한 번에 하나
    ...(kpiCur?.status === '승인' ? [{ key: 'kpi', name: '성장 목표 변경 요청', desc: '목표 값 · 측정 방법 · 이름', open: () => setWin({ kind: '목표' }),
      off: kpiCur.changeRequest?.status === '대기' ? '변경 요청 대기 중' : undefined }] : []),
  ];

  return (
    <>
      <h1 className="stu-title">신청</h1>
      <section className="stu-block">
        <h2 className="stu-sec">신청 종류</h2>
        <ul className="stu-req-lines">{lines.map(l => (
          <li key={l.key}>
            {l.off
              ? <div className="stu-req-line off" aria-disabled="true"><b>{l.name}</b><span>{l.off}</span></div>
              : <button type="button" className="stu-req-line" onClick={l.open}><b>{l.name}</b><span>{l.desc}</span><i aria-hidden>›</i></button>}
          </li>
        ))}</ul>
      </section>

      <section className="stu-block">
        <h2 className="stu-sec">신청 내역</h2>
        {rows.length === 0 ? <p className="stu-meta">아직 낸 신청이 없어요.</p> : (
          <table className="stu-req-table">
            <thead><tr><th>종류</th><th>내용</th><th>신청일</th><th>상태</th><th /></tr></thead>
            <tbody>{rows.map(r => (
              <tr key={r.id}>
                <td className="req-kind">{r.kind}</td>
                <td className="req-txt">{r.text}{r.note && <small>{r.status === '반려' ? `반려 사유: ${r.note}` : r.note}</small>}</td>
                <td className="req-date">{mdOf(r.at)}</td>
                <td className="req-st"><span className={`stu-req-status tone-${r.tone}`}>{r.status}</span></td>
                <td className="req-acts">{r.edit && <>
                  <button type="button" className="linklike" onClick={() => setWin(r.edit === 'ask' ? { kind: '면담', mode: '정기' } : { kind: '진단' })}>수정</button>
                  <button type="button" className="linklike" onClick={() => setAskCancel(r.edit!)}>취소</button>
                </>}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </section>

      {win?.kind === '면담' && <TalkWin q={q} mine={mine} locked={locked} openTalks={openTalks} initial={win.mode} saveAsk={saveAsk} post={post} onClose={() => setWin(null)} />}
      {win?.kind === '진단' && <DiagWin mine={mine} saveAsk={saveAsk} onClose={() => setWin(null)} />}
      {win?.kind === '증명서' && <CertWin me={me} kinds={kinds} post={post} onClose={() => setWin(null)} />}
      {win?.kind === '목표' && kpiCur && <KpiChangeWin items={kpiCur.items} post={req => post({ action: 'kpi', req })} onClose={() => setWin(null)} />}
      {askCancel && <ConfirmDialog title={askCancel === 'ask' ? '면담 신청을 삭제할까요?' : '추가 진단평가 신청을 삭제할까요?'} ok="삭제" cancel="취소" danger
        onClose={() => setAskCancel(null)}
        onOk={async () => { if (await saveAsk(askCancel === 'ask' ? { ask: '' } : { wantDiagnosis: '' })) toast('신청을 취소했어요', 'ok'); }}>
        <p>{askCancel === 'ask' ? '적은 상담 내용은 삭제돼요.' : '고른 과목은 삭제돼요.'}</p>
      </ConfirmDialog>}
    </>
  );
}

/** 면담 신청 창: 정기 면담(그 쿼터 자기 평가 ask, 면담 완료면 잠김) · 별도 면담(면담 신청, 대기 3건까지, 신청 뒤 고칠 수 없음) */
function TalkWin({ q, mine, locked, openTalks, initial, saveAsk, post, onClose }: { q: number; mine?: InterviewRequest; locked: boolean; openTalks: number; initial: '정기' | '별도'; saveAsk: (v: { ask?: string }) => Promise<boolean>; post: (b: unknown) => Promise<boolean>; onClose: () => void }) {
  const [mode, setMode] = useState<'정기' | '별도'>(initial);
  // 정기 · 별도는 서로 다른 신청이라 글도 따로 둔다 (정기 글을 별도 신청으로 옮겨 내지 않게)
  const [texts, setTexts] = useState({ 정기: mine?.ask || '', 별도: '' });
  const text = texts[mode];
  const setText = (v: string) => setTexts(t => ({ ...t, [mode]: v }));
  const [err, setErr] = useState('');
  const editing = mode === '정기' && !!mine?.ask;
  const full = mode === '별도' && openTalks >= 3;
  const switchTo = (m: '정기' | '별도') => { setMode(m); setErr(''); };
  const send = async () => {
    if (!text.trim()) { setErr('상담 내용을 적어 주세요'); return; }
    if (mode === '정기') {
      if (locked) { setErr(`${q}쿼터 정기 면담이 끝났어요. 별도 면담으로 신청해요`); return; }
      if (await saveAsk({ ask: text })) { toast(editing ? '고쳤어요' : '신청했어요', 'ok'); onClose(); }
    } else {
      if (full) return; // 까닭은 창 안내 줄이 이미 빨갛게 말한다 (같은 말 두 번 내지 않음)
      if (await post({ action: 'interviewRequest', request: { kind: '면담 신청', ask: text } })) { toast('신청했어요', 'ok'); onClose(); }
    }
  };
  return (
    <div className="modal-bg" onClick={backdropClose(onClose)}>
      <div className="modal stu-req-win" role="dialog" aria-label="면담 신청">
        <h2>면담 신청</h2>
        <div className="stu-seg" role="radiogroup" aria-label="면담 구분">{(['정기', '별도'] as const).map(m => (
          <button key={m} type="button" role="radio" aria-checked={mode === m} className={mode === m ? 'on' : ''} onClick={() => switchTo(m)}>{m} 면담</button>
        ))}</div>
        <p className={full ? 'stu-err stu-err-line' : 'stu-meta'} role={full ? 'alert' : undefined}>{mode === '정기' ? (locked ? `${q}쿼터 정기 면담이 끝났어요. 별도 면담으로 신청해요.` : `${q}쿼터 정기 면담 때 ${hrText('담임이', '선생님이')} 봐요.`) : full ? `기다리는 면담 신청이 3개 있어요. ${hrText('담임 선생님', '선생님')}과 먼저 이야기해요.` : '정기 면담과 따로 ' + hrText('담임과', '선생님과') + ' 이야기해요.'}</p>
        <Field label="상담 내용"><textarea rows={4} value={text} autoFocus disabled={(mode === '정기' && locked) || full} onChange={e => { setText(e.target.value); setErr(''); }} placeholder="예: 영어 레벨이 너무 어려워요" /></Field>
        {err && <p className="stu-err stu-err-line" role="alert">{err}</p>}
        <div className="row modal-actions">
          {mode === '별도' && <span className="stu-meta stu-req-note">신청 뒤에는 고칠 수 없어요.</span>}
          <button type="button" className="btn" onClick={onClose}>닫기</button>
          <button type="button" className="btn primary" onClick={send} disabled={full || (mode === '정기' && locked)}>{editing ? '수정' : '신청'}</button>
        </div>
      </div>
    </div>
  );
}

/** 추가 진단평가 신청 창: 과목만 (자기 평가 wantDiagnosis). 학기당 1회 — 그 학기에 이미 냈으면 줄에서 창을 열지 않는다 */
function DiagWin({ mine, saveAsk, onClose }: { mine?: InterviewRequest; saveAsk: (v: { wantDiagnosis?: string }) => Promise<boolean>; onClose: () => void }) {
  const [subj, setSubj] = useState<string>(mine?.wantDiagnosis || '');
  const [err, setErr] = useState('');
  const editing = !!mine?.wantDiagnosis;
  return (
    <div className="modal-bg" onClick={backdropClose(onClose)}>
      <div className="modal stu-req-win" role="dialog" aria-label="추가 진단평가 신청">
        <h2>추가 진단평가 신청</h2>
        <p className="stu-meta">학기당 1회, 시행 여부는 {hrText('담임이', '선생님이')} 정해요.</p>
        <Field label="과목"><select value={subj} autoFocus onChange={e => { setSubj(e.target.value); setErr(''); }}>
          <option value="" disabled hidden>선택</option><option>영어</option><option>수학</option><option>문해력</option>
        </select></Field>
        {err && <p className="stu-err stu-err-line" role="alert">{err}</p>}
        <div className="row modal-actions">
          <button type="button" className="btn" onClick={onClose}>닫기</button>
          <button type="button" className="btn primary" onClick={async () => {
            if (!subj) { setErr('과목을 골라 주세요'); return; }
            if (await saveAsk({ wantDiagnosis: subj })) { toast(editing ? '고쳤어요' : '신청했어요', 'ok'); onClose(); }
          }}>{editing ? '수정' : '신청'}</button>
        </div>
      </div>
    </div>
  );
}

/** 성장 목표 변경 요청 창 (오더 AD 나 4): 승인된 목표는 학생이 직접 못 고치고, 무엇을 · 왜 · 바꿀 값을 보낸다. 선생님이 승인하면 바뀐다 */
function KpiChangeWin({ items, post, onClose }: { items: KpiItem[]; post: (req: StudentKpiOp) => Promise<boolean>; onClose: () => void }) {
  const [itemId, setItemId] = useState(items[0]?.id || '');
  const [field, setField] = useState<KpiChangeField>('target');
  const [to, setTo] = useState('');
  const [why, setWhy] = useState('');
  const [err, setErr] = useState('');
  const item = items.find(x => x.id === itemId);
  return (
    <div className="modal-bg" onClick={backdropClose(onClose)}>
      <div className="modal stu-req-win" role="dialog" aria-label="성장 목표 변경 요청">
        <h2>성장 목표 변경 요청</h2>
        <p className="stu-meta">선생님이 승인하면 그 값으로 바뀌어요.</p>
        <Field label="목표"><select value={itemId} autoFocus onChange={e => { setItemId(e.target.value); setErr(''); }}>{items.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
        <Field label="바꿀 것"><select value={field} onChange={e => { setField(e.target.value as KpiChangeField); setErr(''); }}>{CHANGE_FIELDS.map(f => <option key={f} value={f}>{CHANGE_LABEL[f]}</option>)}</select></Field>
        {item && <p className="stu-meta">지금: {field === 'target' ? `${item.target} ${item.unit}` : String(item[field])}</p>}
        <Field label="바꿀 값"><input value={to} inputMode={field === 'target' ? 'decimal' : undefined} onChange={e => { setTo(e.target.value); setErr(''); }} /></Field>
        <Field label="까닭"><textarea rows={2} value={why} onChange={e => { setWhy(e.target.value); setErr(''); }} /></Field>
        {err && <p className="stu-err stu-err-line" role="alert">{err}</p>}
        <div className="row modal-actions">
          <button type="button" className="btn" onClick={onClose}>닫기</button>
          <button type="button" className="btn primary" onClick={async () => {
            if (!to.trim()) { setErr('바꿀 값을 적어 주세요'); return; }
            if (!why.trim()) { setErr('바꾸려는 까닭을 적어 주세요'); return; }
            if (await post({ op: 'requestChange', itemId, field, to: to.trim(), why: why.trim() })) { toast('요청했어요', 'ok'); onClose(); }
          }}>요청</button>
        </div>
      </div>
    </div>
  );
}

/** 증명서 발급 신청 창: 전의 양식 그대로(빠진 칸은 그 칸 아래 한 번에, 대기 중 · 성적 없음은 단추 위 한 줄). 신청 뒤 고칠 수 없음 */
function CertWin({ me, kinds, post, onClose }: { me: Me; kinds: CertKind[]; post: (b: unknown) => Promise<boolean>; onClose: () => void }) {
  const [cert, setCert] = useState<{ kind: CertKind | ''; purpose: string; submitTo: string }>({ kind: kinds[0] || '', purpose: '', submitTo: '' });
  type CertField = 'kind' | 'purpose' | 'submitTo' | 'block';
  const [certErr, setCertErr] = useState<{ field: CertField; msg: string }[]>([]);
  const winRef = useRef<HTMLDivElement>(null);
  const send = async () => {
    const miss = missingFields(cert);
    // 빈 칸이 있으면 첫 빈 칸으로 포커스, 이유는 칸 아래 (check 권장, 패턴 3-4)
    if (miss.length) { setCertErr(miss); (winRef.current?.querySelector(`[name="${miss[0].field}"]`) as HTMLElement | null)?.focus(); return; }
    const why = checkStudentRequest(me.certRequests, me.student.id, cert.kind as CertKind, cert.purpose, cert.submitTo)
      || studentGradeBlock(cert.kind, me.grades || [], Number(today().slice(0, 4)));
    if (why) { setCertErr([{ field: 'block', msg: why }]); return; }
    setCertErr([]);
    if (await post({ action: 'certRequest', kind: cert.kind, purpose: cert.purpose, submitTo: cert.submitTo })) { toast('신청했어요. 선생님이 승인하면 발급돼요', 'ok'); onClose(); }
  };
  const clearErr = (f: CertField) => setCertErr(e => e.filter(x => x.field !== f && x.field !== 'block'));
  const errFor = (f: CertField) => certErr.filter(x => x.field === f).map(x => <p key={f} className="stu-err stu-err-line" role="alert">{x.msg}</p>);
  return (
    <div className="modal-bg" onClick={backdropClose(onClose)}>
      <div ref={winRef} className="modal stu-req-win" role="dialog" aria-label="증명서 발급 신청">
        <h2>증명서 발급 신청</h2>
        <Field label="종류"><select name="kind" value={cert.kind} autoFocus onChange={e => { setCert({ ...cert, kind: e.target.value as CertKind }); clearErr('kind'); }}>{kinds.map(k => <option key={k}>{k}</option>)}</select></Field>
        {errFor('kind')}
        <Field label="용도" help="예: 장학금 신청"><input name="purpose" value={cert.purpose} onChange={e => { setCert({ ...cert, purpose: e.target.value }); clearErr('purpose'); }} /></Field>
        {errFor('purpose')}
        <Field label="제출처" help="예: ○○재단"><input name="submitTo" value={cert.submitTo} onChange={e => { setCert({ ...cert, submitTo: e.target.value }); clearErr('submitTo'); }} onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} /></Field>
        {errFor('submitTo')}
        {errFor('block')}
        <div className="row modal-actions">
          <span className="stu-meta stu-req-note">신청 뒤에는 고칠 수 없어요.</span>
          <button type="button" className="btn" onClick={onClose}>닫기</button>
          <button type="button" className="btn primary" onClick={send}>신청</button>
        </div>
      </div>
    </div>
  );
}

function Field({ label, help, children }: { label: string; help?: string; children: React.ReactNode }) {
  return <label className="stu-field"><span className="l">{label}{help && <span className="h">{help}</span>}</span>{children}</label>;
}

type FileProps = { me: Me; upload: (fd: FormData) => Promise<boolean>; remove: (id: string) => Promise<boolean>; open: (x: { fileId?: string; fileName?: string }) => void };
const OTHER_KINDS: SubmissionKind[] = ['포트폴리오', '실적', '발표', '독서 보고서', '진로 탐색 보고서', '진로 계획서', '프로젝트 결과물', '기타'];

/** 기록: 독서록과 자료(포트폴리오 · 실적 · 발표)를 한 곳에 */
function Records(props: FileProps) {
  const [view, setView] = useState<'독서록' | '자료'>('독서록');
  return (
    <>
      <h1 className="stu-title">기록</h1>
      <div className="stu-seg" role="tablist">{(['독서록', '자료'] as const).map(v => (
        <button key={v} role="tab" aria-selected={view === v} className={view === v ? 'on' : ''} onClick={() => setView(v)}>{v}</button>
      ))}</div>
      {view === '독서록'
        ? <Files {...props} kinds={['독서록']} hint="책 제목을 적고, 손으로 쓴 독서록은 사진이나 PDF로 올려요." />
        : <Files {...props} kinds={OTHER_KINDS} hint="대회 · 자격 · 봉사 실적, 프로젝트 결과물, 발표 자료. 포트폴리오는 PDF로 올려요." />}
    </>
  );
}

function Files({ me, kinds, hint, upload, remove, open }: FileProps & { kinds: SubmissionKind[]; hint: string }) {
  const [kind, setKind] = useState<SubmissionKind>(kinds[0]);
  const [ptype, setPtype] = useState<PresentType>('3분 발표');
  const [t, setT] = useState('');
  const [url, setUrl] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [key, setKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [askDel, setAskDel] = useState<Submission | null>(null); // 파일도 지워져 되돌릴 수 없다 → 화면 안 확인 창 (오더 U 패턴 5)
  const list = me.submissions.filter(x => kinds.includes(x.kind)).sort((a, b) => b.date.localeCompare(a.date));
  const teacherReads = [...(me.readingRecords || [])].sort((a, b) => b.date.localeCompare(a.date)); // 홈 독서 수와 맞게
  const reading = kinds[0] === '독서록';
  const add = async () => {
    const fd = new FormData();
    fd.append('kind', kind); fd.append('title', t); fd.append('url', url); fd.append('date', today());
    if (kind === '발표') fd.append('presentType', ptype);
    if (file) fd.append('file', file);
    setBusy(true);
    if (await upload(fd)) { setT(''); setUrl(''); setFile(null); setKey(k => k + 1); }
    setBusy(false);
  };
  return (
    <>
      <section className="stu-block">
        <div className="stu-row-head"><h2>{reading ? '독서록 올리기' : '자료 올리기'}</h2></div>
        <p className="stu-sub">{hint}</p>
        {!reading && <Field label="종류"><select value={kind} onChange={e => setKind(e.target.value as SubmissionKind)}>{kinds.map(k => <option key={k}>{k}</option>)}</select></Field>}
        {kind === '발표' && <Field label="발표 종류"><select value={ptype} onChange={e => setPtype(e.target.value as PresentType)}>{['3분 발표', '영어 발표', '프로젝트 발표', '진로 발표', '포트폴리오 발표', '기타 발표'].map(x => <option key={x}>{x}</option>)}</select></Field>}
        <Field label={reading ? '책 제목' : '제목'} help={reading ? undefined : '비우면 파일 이름으로 남아요'}><input value={t} onChange={e => setT(e.target.value)} /></Field>
        <label className={`stu-file${file ? ' has' : ''}`}>
          <span>{file ? file.name : kind === '포트폴리오' ? 'PDF 파일 고르기' : '사진 · 파일 고르기'}</span>
          <input key={key} type="file" hidden accept={kind === '포트폴리오' ? 'application/pdf,.pdf' : undefined} onChange={e => setFile(e.target.files?.[0] || null)} />
        </label>
        {!reading && <Field label="링크" help="파일 대신 드라이브 · 영상 주소를 남겨도 돼요"><input value={url} onChange={e => setUrl(e.target.value)} inputMode="url" /></Field>}
        <button className="stu-cta" onClick={add} disabled={busy || (!t.trim() && !file)}>{busy ? '올리는 중…' : '올리기'}</button>
      </section>
      <section className="stu-block">
        <div className="stu-row-head"><h2>{reading ? '읽은 책' : '올린 자료'}</h2><span className="stu-meta">{list.length + (reading ? teacherReads.length : 0)}{reading ? '권' : '개'}</span></div>
        {list.length || (reading && teacherReads.length) ? <ul className="stu-rows">{list.map(x => (
          <li key={x.id}>
            <div><b>{reading ? x.title : x.title}</b><small>{x.date.slice(5).replace('-', '/')}{!reading && ` · ${x.kind === '발표' ? x.presentType : x.kind}`}{x.by !== 'student' && ' · 선생님이 올림'}</small></div>
            <span className="stu-acts">
              {x.fileId && <button onClick={() => open(x)}>파일</button>}
              {x.url && <a href={x.url} target="_blank" rel="noreferrer">링크</a>}
              {x.by === 'student' && <button className="del" onClick={() => setAskDel(x)}>지우기</button>}
            </span>
          </li>
        ))}{reading && teacherReads.map(r => (
          <li key={r.id}><div><b>{r.title}</b><small>{r.date.slice(5).replace('-', '/')} · 선생님 기록</small></div></li>
        ))}</ul> : <p className="stu-empty">{reading ? '첫 독서록을 올려 보세요.' : '아직 올린 자료가 없어요.'}</p>}
      </section>
      {askDel && <ConfirmDialog title={studentAskRemove(`'${askDel.title}'`).title} ok="삭제" cancel="취소" danger onClose={() => setAskDel(null)} onOk={() => { const x = askDel; setAskDel(null); void remove(x.id); }}>
        <p>{studentAskRemove(`'${askDel.title}'`, askDel.fileId ? '올린 파일도 함께 삭제돼요.' : undefined).body}</p>
      </ConfirmDialog>}
    </>
  );
}

/** 성장: 수료 · 졸업 지표 → 성적 → 진로 설계 */
function Growth({ me, save }: { me: Me; save: (p: CareerPlan) => Promise<boolean> }) {
  const [view, setView] = useState<'지표' | '성적' | '진로'>('지표');
  const inds = me.indicators.filter(i => i.status !== '해당 없음');
  return (
    <>
      <h1 className="stu-title">성장</h1>
      <div className="stu-seg" role="tablist">{(['지표', '성적', '진로'] as const).map(v => (
        <button key={v} role="tab" aria-selected={view === v} className={view === v ? 'on' : ''} onClick={() => setView(v)}>{v}</button>
      ))}</div>
      {view === '지표' && <section className="stu-block">
        <div className="stu-row-head"><h2>{me.track} 지표</h2><span className="stu-meta"><b>{inds.filter(i => i.status === '충족').length}</b> / {inds.length} 충족</span></div>
        <ul className="stu-rows">{inds.map(i => (
          <li key={i.key}><div><b>{i.label}</b><small>{i.target}</small></div><em className={`s-${i.status}`}>{i.status === '충족' ? '충족' : i.detail}</em></li>
        ))}</ul>
      </section>}
      {view === '성적' && <Grades me={me} />}
      {view === '진로' && <Career me={me} save={save} />}
    </>
  );
}

function Grades({ me }: { me: Me }) {
  const list = [...me.grades].sort((a, b) => b.date.localeCompare(a.date));
  return (
    <>
      <section className="stu-block">
        <dl className="stu-stats two">
          <div><dt>영어 레벨</dt><dd>{me.student.enLevel || '-'}</dd></div>
          <div><dt>수학 레벨</dt><dd>{me.student.mathLevel || '-'}</dd></div>
        </dl>
      </section>
      <section className="stu-block">
        <div className="stu-row-head"><h2>평가</h2><span className="stu-meta">{list.length}개</span></div>
        {list.length ? <ul className="stu-rows">{list.map(g => (
          <li key={g.id}><div><b>{g.subject} · {g.title}</b><small>{g.date.slice(5).replace('-', '/')} · {g.kind}</small></div>
            <em>{g.columns.map(c => g.score[c] || '-').join(' / ')}</em></li>
        ))}</ul> : <p className="stu-empty">아직 입력된 성적이 없어요.</p>}
      </section>
    </>
  );
}

/** 진로 설계: 비전 → 강점 · 관심 → 목표(올해 · 졸업까지 · 졸업 후) → 실천 계획. 피드백은 담임 · 교사가 남긴다 */
function Career({ me, save }: { me: Me; save: (p: CareerPlan) => Promise<boolean> }) {
  const [p, setP] = useState<CareerPlan>(me.careerPlan || { studentId: me.student.id, vision: '', strengths: '', interests: '', goals: [], steps: '', feedback: [], updatedAt: '' });
  const [saved, setSaved] = useState('');
  const TERMS: CareerTerm[] = ['올해', '졸업까지', '졸업 후'];
  const upd = (x: Partial<CareerPlan>) => { setSaved(''); setP({ ...p, ...x }); };
  const setGoal = (id: string, g: Partial<CareerPlan['goals'][number]>) => upd({ goals: p.goals.map(x => (x.id === id ? { ...x, ...g } : x)) });
  return (
    <>
      <section className="stu-block">
        <div className="stu-row-head"><h2>나의 진로 설계</h2>{p.updatedAt && <span className="stu-meta">{p.updatedAt.slice(5, 10).replace('-', '/')} 고침</span>}</div>
        <Field label="나의 비전" help="하나님이 주신 소명, 어떤 사람이 되고 싶은지"><textarea rows={3} value={p.vision} onChange={e => upd({ vision: e.target.value })} /></Field>
        <Field label="강점 · 좋아하는 것" help="잘하는 것, 시간 가는 줄 모르는 일"><textarea rows={2} value={p.strengths} onChange={e => upd({ strengths: e.target.value })} /></Field>
        <Field label="관심 분야 · 직업" help="알아보고 싶은 분야, 만나 보고 싶은 사람"><textarea rows={2} value={p.interests} onChange={e => upd({ interests: e.target.value })} /></Field>
      </section>
      <section className="stu-block">
        <div className="stu-row-head"><h2>목표</h2><span className="stu-meta">{p.goals.filter(g => g.done).length} / {p.goals.length} 이룸</span></div>
        <ul className="stu-goals">{p.goals.map(g => (
          <li key={g.id}>
            <input type="checkbox" checked={!!g.done} onChange={e => setGoal(g.id, { done: e.target.checked })} aria-label="이룸" />
            <select value={g.term} onChange={e => setGoal(g.id, { term: e.target.value as CareerTerm })} aria-label="기간">{TERMS.map(x => <option key={x}>{x}</option>)}</select>
            <input value={g.text} onChange={e => setGoal(g.id, { text: e.target.value })} placeholder="예: 관심 분야 인터뷰 2번" aria-label="목표" />
            <button className="del" onClick={() => upd({ goals: p.goals.filter(x => x.id !== g.id) })} aria-label="목표 빼기">빼기</button>
          </li>
        ))}</ul>
        <button className="stu-ghost" onClick={() => upd({ goals: [...p.goals, { id: uid(), term: '올해', text: '' }] })}>목표 더하기</button>
        <Field label="실천 계획" help="활동, 독서, 자격, 진학 준비를 쿼터별로"><textarea rows={4} value={p.steps} onChange={e => upd({ steps: e.target.value })} /></Field>
        <button className="stu-cta" onClick={async () => { if (await save(p)) setSaved('저장했어요'); }}>{saved || '저장하기'}</button>
      </section>
      <section className="stu-block">
        <div className="stu-row-head"><h2>선생님 피드백</h2><span className="stu-meta">{me.careerPlan?.feedback.length || 0}개</span></div>
        {me.careerPlan?.feedback.length ? <ul className="stu-rows">{me.careerPlan.feedback.map(f => (
          <li key={f.id} className="stack"><b>{f.by}<small> {f.date.slice(5).replace('-', '/')}</small></b><p className="stu-body">{f.text}</p></li>
        ))}</ul> : <p className="stu-empty">저장하면 {hrText('담임 선생님', '선생님')}이 읽고 피드백을 남겨요.</p>}
      </section>
    </>
  );
}

/** 지난 쿼터의 돌아보기 · 선생님 피드백 (읽기만) */
function PastReflection({ r }: { r: MeSelfEval }) {
  return (
    <div className="rf-past">
      {r.good && <p className="stu-sub">잘한 것 · {r.good}</p>}
      {r.hard && <p className="stu-sub">어려웠던 것 · {r.hard}</p>}
      {r.next && <p className="stu-sub">다음 쿼터에 바꿀 것 · {r.next}</p>}
      {r.feedback && <p className="stu-fb">{r.feedback}</p>}
    </div>
  );
}
