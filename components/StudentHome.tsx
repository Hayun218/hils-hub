'use client';
// 학생 계정 화면 (운영 모드): 본인 것만 본다 (/api/me). 학교 방향 — 자기주도 학습·독서·진로 설계 — 을 학생이 직접 쓰고, 담임이 피드백한다.
// 탭: 홈(졸업 지표·이번 주) · 학습 계획(주간 자기주도) · 독서 · 자료(포트폴리오·실적·발표) · 성적 · 진로 설계.
import { STUDENT_ASK_DISCARD_EDIT, STUDENT_ASK_DISCARD_NEW, studentAskRemove } from '@/lib/messages';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { today } from '@/lib/rules';
import type React from 'react';
import { useAuth } from '@/lib/auth';
import type { CareerPlan, CareerTerm, CertKind, CertRequest, InterviewRequest, KpiChangeField, KpiItem, PlanItem, PresentType, QuarterKpi, StudyPlan, Submission, SubmissionKind } from '@/lib/types';
import { addDays, mergeStudentPlan, mondayOf, planProgress, planWindow } from '@/lib/studyPlan';
import { md } from '@/lib/weeks';
import { PlanView, PlanWeekTable, weekPeriod } from './PlanWeeks';
import { toast } from '@/lib/toast';
import { checkStudentRequest, missingFields, studentGradeBlock } from '@/lib/certificates';
import { backdropClose, Badge, Card, ConfirmDialog, CountStrip, ListTabs, PageHead, PageLoading, rowLink, Select } from './ui';
import { TRACKS, TRACK_LABEL } from '@/lib/graduation';
import { fmtRange, type EventKind } from '@/lib/calendar';
import StudentKpi, { rateWord, type MeKpi } from './StudentKpi';
import { achievement, quarterRate, CHANGE_FIELDS, CHANGE_LABEL, type StudentKpiOp } from '@/lib/quarterKpi';
import { QuarterReflection, ReflectionLine, TalkLine, type MeSelfEval } from './StudentReflection';
import { upsertRequest } from '@/lib/interviewRequest';
import { upsertSelfEval, withLiveKpi, type QuarterMetrics, type SelfEvalReq } from '@/lib/quarterReflection';
import { HOMEROOM_ON, hrText } from '@/lib/homeroom';
import StudentReadingLog, { LOG_PARAM, clearReadingDrafts, readParam, readingFlush, readingLeave, writeParam, type SaveLog } from './StudentReadingLog';
import { logoutReading } from '@/lib/readingLog';
import { applyStudentWrite } from '@/lib/studentWrite';

type Me = {
  student: { id: string; name: string; classGroup: string; enLevel?: string; mathLevel?: string };
  homeroom?: string; track: string;
  indicators: { key: string; area: string; label: string; target: string | null; status: '충족' | '진행' | '미충족' | '해당 없음'; detail: string; manual?: boolean }[];
  reading: { count: number; target: number | null };
  submissions: (Omit<Submission, 'feedbackBy'> & { hasContent: boolean; feedbackName?: string })[]; // 독서록만 content가 온다 (lib/studentView)
  readingRecords?: { id: string; date: string; title: string }[];
  merits: { id: string; date: string; type: string; title: string; points: number }[];
  grades: { id: string; date: string; subject: string; kind: string; title: string; columns: string[]; score: Record<string, string> }[];
  attendance: Record<string, number>;
  studyPlans: StudyPlan[];
  books?: { subject: string; book: string }[]; // 내 학년 교과 로드맵 교재 (계획 줄 고르기)
  weekPeriods?: Record<string, string>; // 주 → 쿼터 (학사일정 기준, lib/studentView)
  noClassDays?: string[]; // 오늘 앞뒤 3주의 수업 없는 날 (주간 계획 작성 기간, lib/studentView)
  interviewRequests?: MeSelfEval[];
  period?: string; // 이번 쿼터 'YYYY-Qn'
  certKinds?: CertKind[];
  certRequests?: CertRequest[];
  careerPlan: CareerPlan | null;
  calendar?: { start: string; end?: string; title: string; kind: EventKind }[]; // 다가오는 학사일정 (상담 · 검정고시 제외, lib/studentView)
  kpi?: MeKpi; // 쿼터 KPI (묶음 K)
  reflection?: { metrics: QuarterMetrics; past: { period: string; rate: number | null; grade?: string; reflection?: MeSelfEval }[] }; // 쿼터 돌아보기 (오더 Q)
};
type Tab = '홈' | '주간 계획' | '쿼터 성장 목표' | '학습 기록' | '졸업 요건' | '요청'; // 교직원 메뉴(lib/menu.ts)와 같은 낱말, 본인 자료는 「학습 기록」 (B-61)
type View = Tab | '마이페이지'; // 마이페이지는 탭이 아니라 오른쪽 위 프로필에서 연다 (교직원 Shell과 같음)
const monday = () => mondayOf(today()); // 내 컴퓨터 날짜 기준 (UTC로 바꾸면 한국 월요일 아침이 전 주가 된다)
const uid = () => Math.random().toString(36).slice(2, 10);

/** preview: 로컬 모드 미리보기(/preview/student)에서 가상 학생 데이터로 그린다. 저장 · 파일은 하지 않는다 */
/** preview.live: 로컬 검수 저장소(가상 명단만)일 때 — 읽기는 저장소에서 studentView로, 쓰기는 lib/studentWrite.ts(서버와 같은 함수)로 저장소에 */
export type PreviewLive = { read: () => unknown; write: (body: unknown) => { error?: string } };
export default function StudentHome({ preview }: { preview?: { me: unknown; exit: React.ReactNode; live?: PreviewLive } } = {}) {
  const auth = useAuth();
  const [me, setMe] = useState<Me | null>(null);
  const [err, setErr] = useState('');
  const [tab, setTab] = useState<View>('홈');
  const [profileOpen, setProfileOpen] = useState(false);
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
      if (b?.action === 'study') { const prev = pm.studyPlans.find(x => x.week === b.plan.week); pm.studyPlans = [mergeStudentPlan(prev, b.plan, today(), noClassOf(pm)), ...pm.studyPlans.filter(x => x.week !== b.plan.week)]; return ok(); } // 서버와 같은 잠금 규칙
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
      // 독서록(B-61): 서버와 같은 함수(lib/studentWrite)로 이 창 안에서만
      if (b?.action === 'readingLog') {
        const r = applyStudentWrite({ submissions: pm.submissions as unknown as Submission[] }, b, { sid: pm.student.id, name: pm.student.name, now: new Date().toISOString(), today: today(), newId: p => `pv-${p}${uid()}` });
        if ('error' in r) return no(r.error);
        pm.submissions = (r.value as Submission[]).map(x => ({ ...x, hasContent: !!x.content, feedbackName: pm.submissions.find(y => y.id === x.id)?.feedbackName }));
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
  // 주간 계획 화면 안 탭(?view=weeks = 주차별 기록). 다른 탭 · 홈 바로가기로 오면 늘 「현재 주」
  const setPlanView = (v: 'weeks' | null) => { const u = new URL(window.location.href); if (v) u.searchParams.set('view', v); else u.searchParams.delete('view'); window.history.replaceState(window.history.state, '', u.pathname + u.search + u.hash); };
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
  const openReflection = () => { setTab('쿼터 성장 목표'); window.history.pushState(null, '', '#q-reflection'); setRfView(true); window.scrollTo(0, 0); };
  const closeReflection = () => leaveReflection(() => { if (window.location.hash === '#q-reflection') window.history.back(); else setRfView(false); });
  /** 탭 바꾸기 (메뉴 · 아래 탭 · 홈 바로가기 · 신청 탭 이동): 돌아보기 화면이면 먼저 묻고, 주소의 #q-reflection도 지운다 */
  const goTab = (t: View) => { if (readingLeave.current && !readingLeave.current()) return; leaveReflection(() => { dropHash(); setPlanView(null); writeParam(LOG_PARAM, null); writeParam(ITEM_PARAM, null); setRfView(false); setTab(t); window.scrollTo(0, 0); }); };
  // 로그아웃 (공용 컴퓨터): 독서록 남은 글을 저장한 뒤에만 그 학생의 보관본을 지운다. 저장 실패면 확인 창 (lib/readingLog logoutReading)
  const [askLogout, setAskLogout] = useState(false);
  const signOut = () => { dropHash(); auth.logout(); };
  const logout = () => leaveReflection(async () => {
    const r = await logoutReading({ leave: readingLeave.current, flush: readingFlush.current, clear: () => clearReadingDrafts(me?.student.id) });
    if (r === 'done') signOut(); else if (r === 'ask') setAskLogout(true);
  });
  const selfEval = me?.kpi ? (me.interviewRequests || []).find(r => r.kind === '자기 평가' && r.period === me.kpi!.period) : undefined;
  // KPI 띠에 학생이 할 단계(쓰기 · 다시 보내기 · 마감 제출)가 있으면 그 버튼이 주요, 계획 저장은 보조 — 주요 버튼은 화면에 하나 (manager 11:42)
  const kpiAction = !!me?.kpi && (['미작성', '작성 중', '돌려받음'].includes(me.kpi.shown) || (me.kpi.shown === '승인' && me.kpi.window.finalOpen && !me.kpi.window.ended));
  const approvedKpi = me?.kpi?.current && ['승인', '마감 제출', '확정'].includes(me.kpi.current.status) ? me.kpi.current : null;
  const post = async (body: unknown, quiet = false) => { // quiet: 자동 임시 저장 — 실패는 화면 상태 글자로만 (알림 없음)
    const r = await call({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    if (!r || !r.ok) { if (!quiet) toast(j.error || '저장하지 못했습니다', 'error'); return false; }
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

  // 오른쪽 위 프로필: 교직원 Shell profile과 같은 부품 · 클래스 (마이페이지 · 로그아웃). 미리보기에서는 로그아웃 없음
  const who = me ? me.student.name : auth.me?.name || '';
  const profile = () => (
    <div className="profile">
      <button type="button" className="profile-btn" aria-haspopup="menu" aria-expanded={profileOpen} onClick={() => setProfileOpen(o => !o)}>
        <span className="avatar" aria-hidden>{(who || '?').slice(0, 1)}</span>
        <span className="profile-name">{who}</span>
      </button>
      {profileOpen && <>
        <div className="profile-scrim" onClick={() => setProfileOpen(false)} aria-hidden />
        <div className="profile-menu" role="menu" onClick={() => setProfileOpen(false)}>
          <div className="profile-head"><b>{who}</b>{me && <span>{me.student.classGroup} · {me.track}</span>}</div>
          <button type="button" role="menuitem" onClick={() => goTab('마이페이지')}>마이페이지</button>
          {/* 태블릿 · 휴대폰 아래 탭(5칸)에 없는 화면 */}
          {TABS.filter(t => !t.bar).map(t => <button key={t.key} type="button" role="menuitem" className="stu-menu-more" onClick={() => goTab(t.key)}>{t.key}</button>)}
          {!preview && <>
            <div className="profile-sep" />
            <button type="button" role="menuitem" onClick={logout}>로그아웃</button>
          </>}
        </div>
      </>}
    </div>
  );

  return (
    <div className="stu">
      {/* 컴퓨터(≥1001): 교직원 Shell과 같은 위 막대(로고 · 탭 · 프로필). 태블릿 · 휴대폰: 위 막대(.stu-top) + 아래 탭 (B-61) */}
      <header className="topnav no-print">
        <div className="topnav-brandcell">
          <a href="#" className="topnav-brand" aria-label="HILS Hub 홈" title="홈으로" aria-current={tab === '홈' ? 'page' : undefined} onClick={e => { e.preventDefault(); goTab('홈'); }}><img src="/hils-emblem.svg" alt="" /><b>HILS Hub</b></a>
        </div>
        {/* 탭(홈 없음, 홈은 로고): 교직원 Shell topnav-tabs와 같은 모양 · 밑줄 선택, 누르면 그 화면으로 바로(펼침 없음). 화면 안 나눔은 화면 안 탭(ListTabs) */}
        <nav className="topnav-tabs" aria-label="학생 메뉴">
          {TABS.filter(t => t.key !== '홈').map(t => (
            <a key={t.key} href="#" className={tab === t.key ? 'on' : ''} aria-current={tab === t.key ? 'true' : undefined} onClick={e => { e.preventDefault(); goTab(t.key); }}>{t.key}</a>
          ))}
        </nav>
        {preview?.exit}
        {profile()}
      </header>
      <header className="stu-top">
        <div className="stu-brand"><img src="/hils-emblem.svg" alt="" /><b>HILS Hub</b></div>
        {preview?.exit}
        {profile()}
      </header>
      <main className="stu-main">
        {!me && !err ? <PageLoading /> : <div className="page flat stu-page">
        {err && <div className="stu-block stu-err">{err}</div>}
        {me && <>
          {tab === '홈' && <Home me={me} go={goTab} />}
          {tab === '쿼터 성장 목표' && (rfView && me.kpi && me.reflection
            ? <QuarterReflection key={me.kpi.period} period={me.kpi.period} young={me.kpi.young} open={me.kpi.window.finalOpen && !me.kpi.window.ended}
                mine={selfEval} metrics={withLiveKpi(me.reflection.metrics, me.kpi.current, me.student.id)} back={closeReflection} guard={rfGuard}
                kpiItems={approvedKpi ? approvedKpi.items.map(x => ({ id: x.id, name: x.name })) : []} plans={me.studyPlans}
                post={(req: SelfEvalReq, quiet?: boolean) => post({ action: 'selfEval', req }).then(ok => { if (ok && !quiet) toast(req.part === 'reflection' && req.submit ? '돌아보기를 제출했어요' : '저장했어요', 'ok'); return ok; })} />
            : <>
              <PageHead title="쿼터 성장 목표" />
              {me.kpi ? <StudentKpi kpi={me.kpi} career={me.careerPlan} friday={friday} studentId={me.student.id} subs={me.submissions}
                post={req => post({ action: 'kpi', req })} goPlan={() => goTab('주간 계획')}
                pastNote={p => { const r = me.reflection?.past.find(x => x.period === p)?.reflection; return r && <PastReflection r={r} />; }}>
                <TalkLine key={`${me.kpi.period}-${selfEval?.ask || ''}`} mine={selfEval} save={ask => post({ action: 'selfEval', req: { part: 'ask', ask, wantDiagnosis: selfEval?.wantDiagnosis || undefined } }).then(ok => { if (ok) toast('저장했어요', 'ok'); return ok; })} />
                {me.reflection && <ReflectionLine period={me.kpi.period} mine={selfEval} open={me.kpi.window.finalOpen && !me.kpi.window.ended} go={openReflection} />}
              </StudentKpi> : <p className="stu-empty">쿼터 성장 목표가 없어요. 쿼터가 시작되면 여기서 써요.</p>}
            </>)}
          {tab === '주간 계획' && <>
            <PageHead title="주간 계획" />
            <Study me={me} friday={friday} primary={!kpiAction} kpiNote={!!approvedKpi && !kpiAction} save={p => post({ action: 'study', plan: p })} />
          </>}
          {tab === '학습 기록' && <Records me={me} upload={upload} remove={id => post({ action: 'removeSubmission', id })} open={openFile} saveLog={(log, quiet) => post({ action: 'readingLog', log }, quiet)} />}
          {tab === '졸업 요건' && <GradReq me={me} save={p => post({ action: 'career', plan: p })} />}
          {tab === '요청' && <Requests me={me} post={post} />}
          {tab === '마이페이지' && <MyAccount me={me} preview={!!preview} logout={logout} go={goTab} />}
        </>}
        </div>}
      </main>
      <nav className="stu-nav tabbar no-print" aria-label="학생 메뉴">
        {TABS.filter(t => t.bar).map(t => (
          <button key={t.key} className={tab === t.key ? 'on' : ''} aria-current={tab === t.key ? 'page' : undefined} onClick={() => goTab(t.key)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={t.icon} /></svg><span>{t.short || t.key}</span>
          </button>
        ))}
      </nav>
      {askLogout && <ConfirmDialog title="저장하지 못한 글이 있어요." ok="로그아웃" cancel="취소" danger onClose={() => setAskLogout(false)} onOk={() => { setAskLogout(false); clearReadingDrafts(me?.student.id); signOut(); }}>
        <p>로그아웃하면 이 컴퓨터에 남은 글도 지워져요.</p>
      </ConfirmDialog>}
    </div>
  );
}

// 순서 = 위 막대 탭 순서(홈 빼고). bar: 태블릿 · 휴대폰 아래 탭(5칸, 홈 가운데), short: 아래 탭의 짧은 이름. 졸업 요건은 홈 「요건 보기」와 프로필 메뉴에서
const TABS: { key: Tab; icon: string; bar?: boolean; short?: string }[] = [
  { key: '주간 계획', bar: true, icon: 'M7 3v3M17 3v3M4 8h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM8 13h3M8 16h6' },
  { key: '쿼터 성장 목표', bar: true, short: '성장 목표', icon: 'M4 20h16M7 16v-4M12 16V8M17 16V5' },
  { key: '홈', bar: true, icon: 'M4 11l8-7 8 7v9a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1z' }, // 아래 탭 가운데 (교직원과 같음)
  { key: '학습 기록', bar: true, icon: 'M6 3h9l4 4v13a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM14 3v5h5M9 13h6M9 17h6' },
  { key: '졸업 요건', icon: '' },
  { key: '요청', bar: true, icon: 'M4 6h16v10H8l-4 4zM8 10h8M8 13h5' },
];

function Home({ me, go }: { me: Me; go: (t: Tab) => void }) {
  const week = monday();
  const wk = `${Number(week.slice(5, 7))}/${Number(week.slice(8, 10))}`;
  const plan = me.studyPlans.find(p => p.week === week);
  const inds = me.indicators.filter(i => i.status !== '해당 없음');
  const met = inds.filter(i => i.status === '충족').length;
  // 교사 피드백 (B-61): 주간 계획 · 독서록 중 가장 최근 것 하나, 무엇에 대한 피드백인지 한 줄
  const planFb = [...me.studyPlans].filter(p => p.feedback).sort((a, b) => b.week.localeCompare(a.week))[0];
  const logFb = me.submissions.filter(x => x.kind === '독서록' && x.feedback).sort((a, b) => (b.feedbackAt || b.date).localeCompare(a.feedbackAt || a.date))[0];
  const lastFb = logFb && (!planFb || (logFb.feedbackAt || logFb.date) >= addDays(planFb.week, 4))
    ? { text: logFb.feedback!, about: `독서록 「${logFb.title}」`, meta: `${(logFb.feedbackAt || logFb.date).slice(5).replace('-', '/')}` }
    : planFb ? { text: planFb.feedback!, about: '주간 계획', meta: `${planFb.week.slice(5).replace('-', '/')} 주` } : null;
  const prog = planProgress(plan);
  const att = me.attendance;
  const d = new Date(`${today()}T00:00:00`);
  const dateLine = `오늘 ${d.getMonth() + 1}월 ${d.getDate()}일 ${'일월화수목금토'[d.getDay()]}요일`;
  const reflectDue = !!me.kpi?.window.finalOpen && !me.kpi.window.ended && !(me.interviewRequests || []).some(r => r.kind === '자기 평가' && r.period === me.period && (r.submittedAt || (!r.draft && (r.good || r.hard))));
  // 지금 할 일: 교직원 대시보드 "처리할 일"처럼 줄 목록(줄 전체를 누르면 그 탭), 오른쪽은 상태 한마디
  // 성장 목표 줄: 진행 중이면 미션 카드와 같은 막대(평균 달성) 한 줄
  const kpiAvg = me.kpi?.current && ['승인', '마감 제출', '확정'].includes(me.kpi.current.status) ? quarterRate(me.kpi.current) : null;
  const todos: { label: string; note: string; tab: Tab; bar?: number }[] = [
    ...(me.kpi ? [{ label: `${qLabel(me.kpi.period)} 성장 목표`, note: kpiWord(me.kpi), tab: '쿼터 성장 목표' as Tab, bar: kpiAvg === null ? undefined : Math.max(0, Math.min(1, kpiAvg)) }] : []),
    ...(!plan ? [{ label: `주간 계획 세우기`, note: `${wk} 주`, tab: '주간 계획' as Tab }]
      : !plan.reflection ? [{ label: prog.total ? '할 일 체크 · 돌아보기' : '주간 돌아보기', note: prog.total ? `${prog.done} / ${prog.total} 끝냄` : '진행 중', tab: '주간 계획' as Tab }] : []),
    ...(reflectDue ? [{ label: `${qLabel(me.period)} 돌아보기`, note: '쿼터 끝 전까지', tab: '쿼터 성장 목표' as Tab }] : []),
    ...((me.interviewRequests || []).some(r => r.kind !== '자기 평가' && r.status === '신청') ? [{ label: '보낸 면담 요청', note: '선생님 확인 중', tab: '요청' as Tab }] : []),
  ];
  const events = me.calendar || [];
  return (
    <>
      <PageHead title={`${me.student.name}님, 안녕하세요`} desc={dateLine} />
      {me.kpi?.current?.sentence && <p className="my-goal"><span className="my-goal-k">나의 목표</span><span className="my-goal-text">{me.kpi.current.sentence}</span></p>}

      {/* 두 칸: 왼쪽 할 일 + 교사 피드백 | 오른쪽 다가오는 일정 + 올해 출결 (높이 균형, 휴대폰은 이 순서로 쌓음) */}
      <div className="dash-grid">
        <div>
          <Card title="할 일" className="focus">
            {todos.length ? (
              <div>{/* 표를 한 겹 감싸 구역 선이 글자 시작선에서 시작하게(.card:has(> table.t)의 -12 여백은 줄 호버 면에만) */}
                <table className="t"><tbody>{todos.map(t => (
                  <tr key={t.label} {...rowLink(() => go(t.tab))}><td>{t.label}</td><td className="num">{t.bar !== undefined && <span className="mission-bar mini" aria-hidden><span style={{ '--mission-fill': t.bar } as React.CSSProperties} /></span>}{t.note}</td><td className="chev" aria-hidden>›</td></tr>
                ))}</tbody></table>
              </div>
            ) : <p className="stu-empty">할 일이 없어요. 다음 주 계획은 「주간 계획」에서 세워요.</p>}
          </Card>
          <Card title={`${hrText('담임 교사', '교사')} 피드백`} meta={lastFb?.meta}>
            {lastFb ? <><p className="stu-sub">{lastFb.about}</p><p className="stu-fb">{lastFb.text}</p></> : <p className="stu-empty">돌아보기를 쓰면 선생님이 답해 줘요.</p>}
          </Card>
        </div>
        <div>
          <Card title="다가오는 일정">
            {events.length ? <ul className="events">{events.map(e => (
              <li key={e.start + e.title}><span className="when">{fmtRange(e)}</span><span className={`kind k-${e.kind}`}>{e.kind}</span><span>{e.title}</span></li>
            ))}</ul> : <p className="stu-empty">다가오는 일정이 없어요.</p>}
          </Card>
          <Card title="올해 출결" meta={HOMEROOM_ON && me.homeroom ? `담임 ${me.homeroom}` : undefined}>
            <CountStrip items={[
              { label: '출석', n: att['출석'] || 0, tone: 'ok' }, { label: '지각', n: att['지각'] || 0, tone: 'caution' },
              { label: '조퇴', n: att['조퇴'] || 0, tone: 'caution' }, { label: '결석', n: att['결석'] || 0, tone: 'danger' },
            ]} />
          </Card>
        </div>
      </div>

      <section className="stu-block">
        <div className="stu-row-head"><h2>졸업 단계</h2><span className="stu-meta">{me.track} 요건 <b>{met} / {inds.length}</b> 충족 · <button type="button" className="linklike" onClick={() => go('졸업 요건')}>요건 현황</button></span></div>
        <GradStages track={me.track} met={met} total={inds.length} />
      </section>
    </>
  );
}

/** 본인의 졸업 단계: 초등 수료 → 중등 수료 → 고등 졸업 (lib/graduation TRACKS · TRACK_LABEL), 학생 상세 여정 막대(.journey)와 같은 부품.
 *  지난 단계 = 완료 점, 지금 단계 = green 큰 글자 + 노란 강조선(.journey.grad), 다음 단계 = 흐림 */
function GradStages({ track, met, total }: { track: string; met: number; total: number }) {
  const cur = TRACKS.findIndex(t => TRACK_LABEL[t] === track);
  return (
    <div className="journey grad" role="img" aria-label={`졸업 단계: ${TRACKS.map(t => TRACK_LABEL[t]).join(', ')} 중 현재 ${track} (요건 ${total}개 중 ${met}개 충족)`}>
      {TRACKS.map((t, i) => <div key={t} className={`st${i < cur ? ' done' : ''}${i === cur ? ' now' : ''}`}><span>{TRACK_LABEL[t]}</span></div>)}
    </div>
  );
}

/** 마이페이지 (학생): 교직원 마이페이지(app/me)와 같은 틀(.me-sec · .me-dl · .me-form). 증명서 신청은 신청 탭 그대로 */
function MyAccount({ me, preview, logout, go }: { me: Me; preview: boolean; logout: () => void; go: (t: Tab) => void }) {
  const auth = useAuth();
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [pwErr, setPwErr] = useState('');
  const change = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pw !== pw2) { setPwErr('두 비밀번호가 달라요'); return; }
    setBusy(true);
    const r = await auth.changePassword(pw);
    setBusy(false);
    if (r.ok) { toast(r.message, 'ok'); setPw(''); setPw2(''); setPwErr(''); }
    else setPwErr(r.message);
  };
  return (
    <>
      <PageHead title="마이페이지" right={!preview && <button className="btn" onClick={logout}>로그아웃</button>} />
      <section className="me-sec">
        <h2>내 정보</h2>
        <dl className="me-dl">
          <dt>이름</dt><dd>{me.student.name}</dd>
          <dt>반</dt><dd>{me.student.classGroup || '-'}</dd>
          <dt>아이디</dt><dd>{preview ? <span className="muted">미리보기</span> : auth.me?.email || '-'}</dd>
          <dt>졸업 단계</dt><dd>{me.track}</dd>
        </dl>
      </section>
      <section className="me-sec">
        <h2>비밀번호 변경</h2>
        {auth.cloud && !preview ? (
          <form className="me-form" onSubmit={change}>
            <label className="field">새 비밀번호<input className="input" type="password" value={pw} onChange={e => { setPw(e.target.value); setPwErr(''); }} autoComplete="new-password" minLength={8} required /></label>
            <label className="field">한 번 더<input className="input" type="password" value={pw2} onChange={e => { setPw2(e.target.value); setPwErr(''); }} autoComplete="new-password" minLength={8} required /></label>
            <p className="small muted m-0">8자 이상.</p>
            {pwErr && <div className="callout small red">{pwErr}</div>}
            <div><button className="btn primary" type="submit" disabled={busy}>비밀번호 변경</button></div>
          </form>
        ) : <p className="small muted">시안 모드에서는 비밀번호를 바꾸지 않습니다. 운영 서버에서 바꿀 수 있습니다.</p>}
      </section>
      <section className="me-sec">
        <h2>증명서</h2>
        <p className="small muted">재학 · 성적 증명서는 「요청」 탭에서 요청해요. <button type="button" className="linklike" onClick={() => go('요청')}>요청</button></p>
      </section>
    </>
  );
}

/** 홈 "지금 할 일"의 성장 목표 줄 오른쪽 상태 한마디 */
function kpiWord(kpi: MeKpi) {
  const k = kpi.current;
  const st = kpi.shown;
  return st === '미작성' ? '아직 안 썼어요' : st === '작성 중' ? (k?.draftedBy ? '선생님 초안이 왔어요' : '쓰는 중') : st === '돌려받음' ? '다시 고쳐 주세요' : st === '검토 대기' ? '선생님이 보는 중'
    : st === '승인' ? (k ? `진행 중 · ${k.items.filter(x => (achievement(x) ?? 0) >= 0.5).length} / ${k.items.length}개 반 넘음` : '진행 중')
    : st === '마감 제출' ? '발표 평가를 기다려요' : st === '확정' ? `끝 · ${k ? rateWord(quarterRate(k)) : ''}` : '쓰지 않았어요';
}

const DOW = '일월화수목금토';
const mdDow = (d: string) => `${md(d)} ${DOW[new Date(`${d}T00:00:00`).getDay()]}`;
/** 수업 없는 날: 서버가 보낸 앞뒤 3주(주말 · 학사일정 휴일 · 방학), 그 밖은 주말만 */
const noClassOf = (me: Me) => { const set = new Set(me.noClassDays || []); return (d: string) => set.has(d) || [0, 6].includes(new Date(`${d}T00:00:00`).getDay()); };

/** 자기주도 학습 주간 계획 (B-61): 전 주 금요일 ~ 그 주 월요일(수업 없으면 다음 수업일)에 할 일을 쓰고, 잠긴 뒤에는 체크와 할 일 추가만.
 *  금요일부터 다음 주 계획을 같은 화면에서(주 고르기). 아래 주차별 표(교사 화면과 같은 부품)에서 주마다 펼쳐 본다. 저장 규칙은 서버가 다시 본다(lib/studyPlan mergeStudentPlan) */
type PlanTab = '현재 주' | '주차별 기록';
function Study({ me, save, friday, primary, kpiNote }: { me: Me; save: (p: StudyPlan) => Promise<boolean>; friday: boolean; primary: boolean; kpiNote: boolean }) {
  const cur = monday();
  const noClass = noClassOf(me);
  const next = addDays(cur, 7);
  const weeks = today() >= planWindow(next, today(), noClass).opensAt ? [cur, next] : [cur];
  const [week, setWeek] = useState(cur);
  // 화면 안 탭 (B-61): 「현재 주」 | 「주차별 기록」, 주소 ?view=weeks로 유지
  const [view, setViewRaw] = useState<PlanTab>(() => (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('view') === 'weeks' ? '주차별 기록' : '현재 주'));
  const applyView = (v: PlanTab) => { setViewRaw(v); const u = new URL(window.location.href); if (v === '주차별 기록') u.searchParams.set('view', 'weeks'); else u.searchParams.delete('view'); window.history.replaceState(window.history.state, '', u.pathname + u.search + u.hash); };
  // 주 · 탭을 바꾸면 쓰던 칸이 사라지므로, 고친 것이 있으면 먼저 묻는다 (lib/messages 학생 버리기 확인)
  const dirtyRef = useRef<'new' | 'edit' | null>(null);
  const [askGo, setAskGo] = useState<null | (() => void)>(null);
  const guarded = (go: () => void) => { if (dirtyRef.current) setAskGo(() => go); else go(); };
  const pickWeek = (w: string) => { if (w !== week) guarded(() => setWeek(w)); };
  const pickView = (v: PlanTab) => { if (v !== view) guarded(() => { dirtyRef.current = null; applyView(v); }); };
  return (
    <>
      <ListTabs items={[{ key: '현재 주' as const }, { key: '주차별 기록' as const }]} value={view} onChange={pickView} />
      {view === '현재 주' && <>
        {weeks.length > 1 && <div><Select title="주" value={week} onChange={pickWeek} options={weeks.map(w => ({ value: w, label: `${md(w)} 주${w === cur ? ' (현재)' : ''}` }))} /></div>}
        <PlanEditor key={week} me={me} week={week} noClass={noClass} dirtyRef={dirtyRef} save={save} friday={friday && week === cur} primary={primary} kpiNote={kpiNote && week === cur} />
      </>}
      {view === '주차별 기록' && <section className="stu-block">
        <PlanWeekTable plans={me.studyPlans} current={cur} periodOfWeek={w => me.weekPeriods?.[w] || weekPeriod(w)}>{(_, p) => <PlanView plan={p} />}</PlanWeekTable>
      </section>}
      {askGo && (() => { const a = dirtyRef.current === 'new' ? STUDENT_ASK_DISCARD_NEW : STUDENT_ASK_DISCARD_EDIT; return (
        <ConfirmDialog title={a.title} ok={a.ok} cancel={a.cancel} danger={a.danger} onClose={() => setAskGo(null)} onOk={() => { dirtyRef.current = null; const go = askGo; setAskGo(null); go(); }}><p>{a.body}</p></ConfirmDialog>
      ); })()}
    </>
  );
}

function PlanEditor({ me, week, noClass, dirtyRef, save, friday, primary, kpiNote }: { me: Me; week: string; noClass: (d: string) => boolean; dirtyRef: React.MutableRefObject<'new' | 'edit' | null>; save: (p: StudyPlan) => Promise<boolean>; friday: boolean; primary: boolean; kpiNote: boolean }) {
  const cur = me.studyPlans.find(p => p.week === week);
  const blank: StudyPlan = { id: uid(), studentId: me.student.id, week, items: [], goals: '', reading: '', reflection: '', updatedAt: '' };
  const [p, setP] = useState<StudyPlan>(cur ? { ...cur, items: cur.items || [] } : blank);
  const [dirty, setDirty] = useState(false);
  const [more, setMore] = useState(false); // 읽을 책 · 메모는 접어 두고 적은 글은 한 줄로
  const [err, setErr] = useState('');
  const rfRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { const t = rfRef.current; if (t) { t.style.height = 'auto'; t.style.height = `${t.scrollHeight}px`; } }, [p.reflection]);
  dirtyRef.current = dirty ? (cur ? 'edit' : 'new') : null;
  const w = planWindow(week, today(), noClass, cur);
  const firstIds = new Set((cur?.items || []).filter(i => !i.added).map(i => i.id)); // 잠근 뒤 고치지 못하는 처음 할 일
  const fixed = (id: string) => !w.editable && firstIds.has(id);
  const canReflect = w.editable || w.reflect;
  const books = me.books || [];
  const items = p.items || [];
  const edit = (n: StudyPlan) => { setP(n); setDirty(true); setErr(''); };
  const setItem = (id: string, patch: Partial<PlanItem>) => edit({ ...p, items: items.map(i => (i.id === id ? { ...i, ...patch } : i)) });
  const addItem = (subject = '', book = '') => edit({ ...p, items: [...items, { id: uid(), subject, book, amount: '', done: false, ...(w.editable ? {} : { added: true }) }] });
  // 진도 체크는 누르는 즉시 저장한다 (계획을 다 고치지 않아도)
  const check = async (id: string, done: boolean) => {
    const n = { ...p, items: items.map(i => (i.id === id ? { ...i, done } : i)) };
    setP(n);
    if (cur && !dirty) await save(n);
  };
  const prog = planProgress(p);
  const unused = books.filter(b => !items.some(i => i.subject === b.subject));
  const status = w.reopened ? `교사가 ${md(cur!.reopenUntil!)}까지 열어 두었어요` : w.editable ? `${mdDow(w.opensAt)} ~ ${mdDow(w.locksAt)} 작성` : '잠김 · 할 일 체크와 추가만';
  // 이 버튼은 계획 글(할 일 · 읽을 책 · 메모 · 돌아보기)만 저장한다. 금요일부터 글만 "주간 마무리"
  const submit = async () => {
    if (!items.some(i => i.subject || i.amount) && !p.goals.trim() && !p.reflection.trim() && !p.reading.trim()) { setErr('할 일을 한 줄 이상 적어 주세요'); return; }
    if (await save(p)) { setDirty(false); toast(friday ? '주간 계획을 마무리했어요' : '저장했어요', 'ok'); }
  };
  return (
    <section className="stu-block" id="stu-plan">
      {friday && <p className="stu-wrap-note">{kpiNote ? '주간 마무리: 성장 목표 주간 값 → 할 일 체크 → 돌아보기' : '주간 마무리: 할 일 체크 → 돌아보기'}</p>}
      <div className="stu-row-head"><h2>{md(week)} 주{prog.total ? <span className="stu-meta"> · {prog.done}/{prog.total}</span> : null}</h2><span className="stu-meta">{status}</span></div>
      <p className="stu-sub">과목마다 그 주에 할 분량을 적고, 끝내면 체크해요.</p>
      {items.length > 0 && <table className="t t-fixed plan-table">
        <colgroup><col className="pc-check" /><col className="pc-subject" /><col /><col /><col className="pc-end" /></colgroup>
        <thead><tr><th>끝냄</th><th>과목</th><th>교재</th><th>분량</th><th /></tr></thead>
        <tbody>{items.map(i => {
          const remove = () => edit({ ...p, items: items.filter(x => x.id !== i.id) });
          return (
            <tr key={i.id} className={i.done ? 'done' : ''}>
              <td><input type="checkbox" checked={i.done} onChange={e => check(i.id, e.target.checked)} aria-label={`${i.subject || '할 일'} 끝냄`} /></td>
              {fixed(i.id)
                ? <><td className="pf-ro"><b>{i.subject}</b></td><td className="pf-ro">{i.book}</td><td className="pf-ro">{i.amount}</td></>
                : <>
                  <td><input className="ei-text" value={i.subject} onChange={e => setItem(i.id, { subject: e.target.value })} placeholder="과목" aria-label="과목" /></td>
                  <td><input className="ei-text" value={i.book} onChange={e => setItem(i.id, { book: e.target.value })} placeholder="교재" aria-label="교재" /></td>
                  <td><span className="pf-amount"><input className="ei-text" value={i.amount} onChange={e => setItem(i.id, { amount: e.target.value })} placeholder="예: 4단원 개념" aria-label="분량" />{i.added && !w.editable && <Badge tone="line">추가</Badge>}</span></td>
                </>}
              <td className="pf-end">{!fixed(i.id) && <button type="button" className="plan-x" onClick={remove} aria-label="삭제" title="삭제">×</button>}</td>
            </tr>
          );
        })}</tbody>
      </table>}
      {unused.length > 0 && <div className="plan-add">
        <span className="stu-sub">내 교재에서 넣기</span>
        {unused.map(b => <button key={b.subject} type="button" className="chip" onClick={() => addItem(b.subject, b.book.replace(/ \([^()]*출판사\)$/, ''))}>{b.subject}</button>)}
      </div>}
      <button type="button" className="linklike" onClick={() => addItem()}>+ 할 일 추가</button>
      {!w.editable
        ? (p.reading || p.goals) && <p className="stu-sub">읽을 책 · 메모 — {[p.reading, p.goals].filter(Boolean).join(' · ')}</p>
        : more ? <>
          <Field label="읽을 책" help="책 제목과 분량">
            <textarea rows={2} value={p.reading} onChange={e => edit({ ...p, reading: e.target.value })} placeholder="어린 왕자 1–5장" /></Field>
          <Field label="메모" help="주간 목표나 방법 (선택)">
            <textarea rows={2} value={p.goals} onChange={e => edit({ ...p, goals: e.target.value })} /></Field>
        </> : <button type="button" className="linklike stu-more" onClick={() => setMore(true)}>{p.reading || p.goals ? `읽을 책 · 메모 — ${[p.reading, p.goals].filter(Boolean).join(' · ')}` : '+ 읽을 책 · 메모'}</button>}
      {canReflect
        ? <Field label="돌아보기"><textarea ref={rfRef} className="ei-text" rows={1} value={p.reflection} onChange={e => edit({ ...p, reflection: e.target.value })} placeholder="지킨 것, 못 지킨 것과 이유, 다음 주에 바꿀 것" /></Field>
        : <p className="stu-sub">돌아보기는 {mdDow(addDays(week, 4))}부터 써요.</p>}
      <button className={primary ? 'btn primary' : 'btn'} onClick={submit}>{friday ? '주간 마무리' : cur ? '저장' : '제출'}</button>
      {err && <p className="stu-err stu-err-line" role="alert">{err}</p>}
      {cur?.feedback && <><p className="rf-sec-h stu-fb-h">{hrText('담임 교사', '교사')} 피드백</p><p className="stu-fb">{cur.feedback}</p></>}
    </section>
  );
}

const qLabel = (p?: string) => (p ? `${p.slice(6)}쿼터` : '쿼터');

/** 신청 (오더 X, 하윤 13:12): 신청 종류 세 줄 + 신청 내역 표. 열린 양식은 없고, 줄을 누르면 그 신청 하나만 쓰는 창.
 *  저장은 전과 같다 — 면담 신청(정기) = 그 쿼터 자기 평가의 ask, 추가 진단평가 = 자기 평가의 wantDiagnosis(둘 다 selfEval part 'ask'),
 *  면담 신청(별도) = interviewRequest, 증명서 = certRequest. 고치기 · 취소는 정기 질문 · 진단만(별도 면담 · 증명서는 담임이 반려). 돌아보기는 계획 탭.
 *  면담 일지는 교사용이라 학생에게는 "완료"만 보인다 (제38조 비공개 기록은 아예 없다) */
type ReqWin = null | { kind: '면담' } | { kind: '진단' } | { kind: '증명서' } | { kind: '목표' };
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
  const [askCancel, setAskCancel] = useState<null | 'diag'>(null);
  const q = Number((me.period || '').slice(6)) || 0;
  // 추가 진단평가: 학기당 1회 — 그 학기(1 · 2쿼터 / 3 · 4쿼터)에 낸 신청이 있으면 줄에 상태만 보이고 창을 열지 않는다
  const semDiag = reqs.find(r => r.kind === '자기 평가' && r.wantDiagnosis && !!me.period && semesterOf(r.period) === semesterOf(me.period));
  const openTalks = reqs.filter(r => r.kind === '면담 신청' && r.status === '신청').length;
  // 정기 질문 · 진단은 같은 칸 묶음(part 'ask')이라 하나를 고칠 때 다른 하나는 그대로 보낸다
  const saveAsk = (v: { ask?: string; wantDiagnosis?: string }) =>
    post({ action: 'selfEval', req: { part: 'ask', ask: v.ask ?? mine?.ask ?? '', wantDiagnosis: (v.wantDiagnosis ?? mine?.wantDiagnosis) || undefined } });

  // 신청 내역: 내가 낸 것 전부, 최근 것부터
  type Row = { id: string; kind: string; text: string; at: string; status: string; note?: string; tone: 'ok' | 'wait' | 'bad' | 'none'; edit?: 'diag' };
  // 정기 면담 질문 · 진단은 쿼터마다 하나 → 종류에 쿼터 이름. 쿼터가 지나도 담임이 면담을 쓰기 전까지는 "대기"(교사 목록에도 남아 있다, manager 13:45 — "종료"는 철회)
  // 학년도가 다르면 앞에 학년도 (교사 목록과 같은 이름, check U2 권장 3)
  const qOf = (p: string) => `${p.slice(0, 4) === today().slice(0, 4) ? '' : `${p.slice(0, 4)}학년도 `}${Number(p.slice(6))}쿼터`;
  const evalState = (r: InterviewRequest): Pick<Row, 'status' | 'tone'> => r.status === '면담 완료' ? { status: '면담 완료', tone: 'ok' } : { status: '대기', tone: 'wait' };
  const rows: Row[] = [
    // 정기 면담은 쿼터마다 모두 하는 것이라 요청 줄이 아니다: 그때 나눌 이야기는 쿼터 돌아보기 양식 안 칸(자기 평가 ask)
    ...reqs.filter(r => r.kind === '자기 평가' && r.wantDiagnosis).map(r => ({ id: `${r.id}-d`, kind: `진단평가 재응시 요청(${qOf(r.period)})`, text: r.wantDiagnosis!, at: r.createdAt, ...(r.diagnosisDecision ? { status: r.diagnosisDecision, tone: (r.diagnosisDecision === '승인' ? 'ok' : 'bad') as Row['tone'], note: r.diagnosisNote } : evalState(r)), edit: r.period === me.period && r.status !== '면담 완료' ? 'diag' as const : undefined })),
    ...reqs.filter(r => r.kind === '면담 신청').map(r => ({ id: r.id, kind: '면담 요청', text: r.ask, at: r.createdAt, status: r.status === '면담 완료' ? '면담 완료' : '대기', tone: (r.status === '면담 완료' ? 'ok' : 'wait') as Row['tone'] })),
    ...(me.kpi?.current?.changeRequest ? [(() => { const c = me.kpi!.current!.changeRequest!; const it = me.kpi!.current!.items.find(x => x.id === c.itemId);
      return { id: `kpi-ch-${c.at}`, kind: '성장 목표 변경 요청', text: `${it?.name || ''} ${CHANGE_LABEL[c.field]} ${c.from} → ${c.to}`, at: c.at, status: c.status, note: c.status === '반려' ? c.note : undefined, tone: (c.status === '승인' ? 'ok' : c.status === '반려' ? 'bad' : 'wait') as Row['tone'] }; })()] : []),
    ...(me.certRequests || []).map(r => ({ id: r.id, kind: '증명서 요청', text: [r.kind, r.purpose].filter(Boolean).join(' · '), at: r.requestedAt, status: r.status === '신청' ? '대기' : r.status === '발급' ? '발급' : '반려', note: r.status === '반려' ? r.note : r.status === '발급' && r.certNo ? r.certNo : undefined, tone: (r.status === '발급' ? 'ok' : r.status === '반려' ? 'bad' : 'wait') as Row['tone'] })),
  ].sort((a, b) => b.at.localeCompare(a.at));

  const lines: { key: string; name: string; desc: string; open: () => void; off?: string }[] = [
    { key: 'talk', name: '면담 요청', desc: hrText('담임과 상담', '선생님과 상담 (정기 면담 밖)'), open: () => setWin({ kind: '면담' }) },
    { key: 'diag', name: '진단평가 재응시 요청', desc: '학기당 1회', open: () => setWin({ kind: '진단' }),
      off: semDiag ? `${semDiag.wantDiagnosis} · ${evalState(semDiag).status} (${qOf(semDiag.period)})` : undefined },
    ...(kinds.length ? [{ key: 'cert', name: '증명서 요청', desc: '재학 · 성적 등', open: () => setWin({ kind: '증명서' }) }] : []),
    // 성장 목표 변경 요청 (오더 AD 나 4): 승인된(진행 중) 목표만, 한 번에 하나
    ...(kpiCur?.status === '승인' ? [{ key: 'kpi', name: '성장 목표 변경 요청', desc: '목표 값 · 측정 방법 · 이름', open: () => setWin({ kind: '목표' }),
      off: kpiCur.changeRequest?.status === '대기' ? '변경 요청 대기 중' : undefined }] : []),
  ];

  return (
    <>
      <PageHead title="요청" />
      <Card as="section" title="요청 종류">
        <ul className="stu-req-lines">{lines.map(l => (
          <li key={l.key}>
            {l.off
              ? <div className="stu-req-line off" aria-disabled="true"><b>{l.name}</b><span>{l.off}</span></div>
              : <button type="button" className="stu-req-line" onClick={l.open}><b>{l.name}</b><span>{l.desc}</span><i aria-hidden>›</i></button>}
          </li>
        ))}</ul>
      </Card>

      <section className="stu-block">
        <h2 className="stu-sec">요청 내역</h2>
        {rows.length === 0 ? <p className="stu-meta">아직 보낸 요청이 없어요.</p> : (
          <table className="stu-req-table">
            <thead><tr><th>종류</th><th>내용</th><th>요청일</th><th>상태</th><th /></tr></thead>
            <tbody>{rows.map(r => (
              <tr key={r.id}>
                <td className="req-kind">{r.kind}</td>
                <td className="req-txt">{r.text}{r.note && <small>{r.status === '반려' ? `반려 사유: ${r.note}` : r.note}</small>}</td>
                <td className="req-date">{mdOf(r.at)}</td>
                <td className="req-st"><span className={`stu-req-status tone-${r.tone}`}>{r.status}</span></td>
                <td className="req-acts">{r.edit && <>
                  <button type="button" className="linklike" onClick={() => setWin({ kind: '진단' })}>수정</button>
                  <button type="button" className="linklike" onClick={() => setAskCancel(r.edit!)}>삭제</button>
                </>}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </section>

      {win?.kind === '면담' && <TalkWin openTalks={openTalks} post={post} onClose={() => setWin(null)} />}
      {win?.kind === '진단' && <DiagWin mine={mine} saveAsk={saveAsk} onClose={() => setWin(null)} />}
      {win?.kind === '증명서' && <CertWin me={me} kinds={kinds} post={post} onClose={() => setWin(null)} />}
      {win?.kind === '목표' && kpiCur && <KpiChangeWin items={kpiCur.items} post={req => post({ action: 'kpi', req })} onClose={() => setWin(null)} />}
      {askCancel && <ConfirmDialog title="진단평가 재응시 요청을 삭제해요." ok="삭제" cancel="취소" danger
        onClose={() => setAskCancel(null)}
        onOk={async () => { if (await saveAsk({ wantDiagnosis: '' })) toast('요청을 삭제했어요', 'ok'); }}>
        <p>고른 과목은 삭제돼요.</p>
      </ConfirmDialog>}
    </>
  );
}

/** 면담 요청 창: 정기 면담 밖에서 따로 하는 면담 하나(대기 3건까지, 요청 뒤 수정 없음). 정기 면담 때 나눌 이야기는 쿼터 돌아보기 양식 안 칸 */
function TalkWin({ openTalks, post, onClose }: { openTalks: number; post: (b: unknown) => Promise<boolean>; onClose: () => void }) {
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const full = openTalks >= 3;
  const send = async () => {
    if (!text.trim()) { setErr('상담 내용을 적어 주세요'); return; }
    if (full) return; // 까닭은 창 안내 줄이 이미 말한다
    if (await post({ action: 'interviewRequest', request: { kind: '면담 신청', ask: text } })) { toast('요청했어요', 'ok'); onClose(); }
  };
  return (
    <div className="modal-bg" onClick={backdropClose(onClose)}>
      <div className="modal stu-req-win" role="dialog" aria-label="면담 요청">
        <h2>면담 요청</h2>
        <p className={full ? 'stu-err stu-err-line' : 'stu-meta'} role={full ? 'alert' : undefined}>{full ? `기다리는 면담 요청이 3개 있어요. ${hrText('담임 선생님', '선생님')}과 먼저 이야기해요.` : `정기 면담과 따로 ${hrText('담임과', '선생님과')} 이야기해요.`}</p>
        <Field label="상담 내용"><textarea rows={4} value={text} autoFocus disabled={full} onChange={e => { setText(e.target.value); setErr(''); }} placeholder="예: 영어 레벨이 너무 어려워요" /></Field>
        {err && <p className="stu-err stu-err-line" role="alert">{err}</p>}
        <div className="row modal-actions">
          <span className="stu-meta stu-req-note">요청 뒤에는 수정할 수 없어요.</span>
          <button type="button" className="btn" onClick={onClose}>취소</button>
          <button type="button" className="btn primary" onClick={send} disabled={full}>요청</button>
        </div>
      </div>
    </div>
  );
}

/** 진단평가 재응시 요청 창: 과목만 (자기 평가 wantDiagnosis). 학기당 1회 — 그 학기에 이미 냈으면 줄에서 창을 열지 않는다 */
function DiagWin({ mine, saveAsk, onClose }: { mine?: InterviewRequest; saveAsk: (v: { wantDiagnosis?: string }) => Promise<boolean>; onClose: () => void }) {
  const [subj, setSubj] = useState<string>(mine?.wantDiagnosis || '');
  const [err, setErr] = useState('');
  const editing = !!mine?.wantDiagnosis;
  return (
    <div className="modal-bg" onClick={backdropClose(onClose)}>
      <div className="modal stu-req-win" role="dialog" aria-label="진단평가 재응시 요청">
        <h2>진단평가 재응시 요청</h2>
        <p className="stu-meta">학기당 1회, 시행 여부는 {hrText('담임이', '선생님이')} 정해요.</p>
        <Field label="과목"><select value={subj} autoFocus onChange={e => { setSubj(e.target.value); setErr(''); }}>
          <option value="" disabled hidden>선택</option><option>영어</option><option>수학</option><option>문해력</option>
        </select></Field>
        {err && <p className="stu-err stu-err-line" role="alert">{err}</p>}
        <div className="row modal-actions">
          <button type="button" className="btn" onClick={onClose}>취소</button>
          <button type="button" className="btn primary" onClick={async () => {
            if (!subj) { setErr('과목을 골라 주세요'); return; }
            if (await saveAsk({ wantDiagnosis: subj })) { toast(editing ? '저장했어요' : '요청했어요', 'ok'); onClose(); }
          }}>{editing ? '저장' : '요청'}</button>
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
        {item && <p className="stu-meta">현재: {field === 'target' ? `${item.target} ${item.unit}` : String(item[field])}</p>}
        <Field label="바꿀 값"><input value={to} inputMode={field === 'target' ? 'decimal' : undefined} onChange={e => { setTo(e.target.value); setErr(''); }} /></Field>
        <Field label="까닭"><textarea rows={2} value={why} onChange={e => { setWhy(e.target.value); setErr(''); }} /></Field>
        {err && <p className="stu-err stu-err-line" role="alert">{err}</p>}
        <div className="row modal-actions">
          <button type="button" className="btn" onClick={onClose}>취소</button>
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
    if (await post({ action: 'certRequest', kind: cert.kind, purpose: cert.purpose, submitTo: cert.submitTo })) { toast('요청했어요. 선생님이 승인하면 발급돼요', 'ok'); onClose(); }
  };
  const clearErr = (f: CertField) => setCertErr(e => e.filter(x => x.field !== f && x.field !== 'block'));
  const errFor = (f: CertField) => certErr.filter(x => x.field === f).map(x => <p key={f} className="stu-err stu-err-line" role="alert">{x.msg}</p>);
  return (
    <div className="modal-bg" onClick={backdropClose(onClose)}>
      <div ref={winRef} className="modal stu-req-win" role="dialog" aria-label="증명서 요청">
        <h2>증명서 요청</h2>
        <Field label="종류"><select name="kind" value={cert.kind} autoFocus onChange={e => { setCert({ ...cert, kind: e.target.value as CertKind }); clearErr('kind'); }}>{kinds.map(k => <option key={k}>{k}</option>)}</select></Field>
        {errFor('kind')}
        <Field label="용도" help="예: 장학금 신청"><input name="purpose" value={cert.purpose} onChange={e => { setCert({ ...cert, purpose: e.target.value }); clearErr('purpose'); }} /></Field>
        {errFor('purpose')}
        <Field label="제출처" help="예: ○○재단"><input name="submitTo" value={cert.submitTo} onChange={e => { setCert({ ...cert, submitTo: e.target.value }); clearErr('submitTo'); }} onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} /></Field>
        {errFor('submitTo')}
        {errFor('block')}
        <div className="row modal-actions">
          <span className="stu-meta stu-req-note">요청 뒤에는 수정할 수 없어요.</span>
          <button type="button" className="btn" onClick={onClose}>취소</button>
          <button type="button" className="btn primary" onClick={send}>요청</button>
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
const ITEM_PARAM = 'item'; // 자료 상세 주소 ?item=<id>

/** 기록: 독서록과 자료(포트폴리오 · 실적 · 발표)를 한 곳에. 독서록은 웹 서식(components/StudentReadingLog), 자료는 표 + 상세 */
function Records(props: FileProps & { saveLog: SaveLog }) {
  const [view, setViewRaw] = useState<'독서록' | '자료' | '성적'>(() => (readParam(ITEM_PARAM) ? '자료' : '독서록'));
  // 독서록 편집 중 탭을 바꾸면 그 화면이 남은 글을 한 번 저장하고 닫힌다(자동 임시 저장 + 브라우저 보관) → 묻지 않는다
  const setView = (v: '독서록' | '자료' | '성적') => { if (readingLeave.current && !readingLeave.current()) return; writeParam(LOG_PARAM, null); writeParam(ITEM_PARAM, null); setViewRaw(v); };
  const { me } = props;
  return (
    <>
      <PageHead title="학습 기록" />
      <ListTabs items={[{ key: '독서록' as const }, { key: '자료' as const }, { key: '성적' as const, label: '성적 확인' }]} value={view} onChange={setView} />
      {view === '독서록' && <StudentReadingLog studentId={me.student.id} studentName={me.student.name} list={me.submissions.filter(x => x.kind === '독서록')} teacherReads={me.readingRecords || []}
        save={props.saveLog} remove={props.remove} upload={props.upload} open={props.open} />}
      {view === '자료' && <Files {...props} kinds={OTHER_KINDS} hint="대회 · 자격 · 봉사 실적, 프로젝트 결과물, 발표 자료. 포트폴리오는 PDF로 올려요." />}
      {view === '성적' && <Grades me={props.me} />}
    </>
  );
}

/** 자료: 올리기 + 목록 표(줄에 단추 없음, 누르면 상세). 삭제는 상세 머리 오른쪽, 본인이 올린 것만 (교사가 올린 것은 「교사 등록」) */
function Files({ me, kinds, hint, upload, remove, open }: FileProps & { kinds: SubmissionKind[]; hint: string }) {
  const [kind, setKind] = useState<SubmissionKind>(kinds[0]);
  const [ptype, setPtype] = useState<PresentType>('3분 발표');
  const [t, setT] = useState('');
  const [url, setUrl] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [key, setKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [sel, setSelRaw] = useState<string | null>(() => readParam(ITEM_PARAM));
  const setSel = (id: string | null) => { setSelRaw(id); writeParam(ITEM_PARAM, id); window.scrollTo(0, 0); };
  const [askDel, setAskDel] = useState<Submission | null>(null); // 파일도 지워져 되돌릴 수 없다 → 화면 안 확인 창 (오더 U 패턴 5)
  const list = me.submissions.filter(x => kinds.includes(x.kind)).sort((a, b) => b.date.localeCompare(a.date));
  const kindOf = (x: Me['submissions'][number]) => (x.kind === '발표' ? x.presentType || '발표' : x.kind);
  const add = async () => {
    const fd = new FormData();
    fd.append('kind', kind); fd.append('title', t); fd.append('url', url); fd.append('date', today());
    if (kind === '발표') fd.append('presentType', ptype);
    if (file) fd.append('file', file);
    setBusy(true);
    if (await upload(fd)) { setT(''); setUrl(''); setFile(null); setKey(k => k + 1); }
    setBusy(false);
  };
  const x = sel ? list.find(v => v.id === sel) : undefined;
  if (x) return (
    <div className="rl-detail">
      <button type="button" className="linklike rf-back" onClick={() => setSel(null)}>← 자료</button>
      <section className="stu-block">
        <div className="stu-row-head"><h2>{x.title}</h2>{x.by === 'student' ? <button type="button" className="btn sm" onClick={() => setAskDel(x as Submission)}>삭제</button> : <span className="stu-meta">교사 등록</span>}</div>
        <dl className="rl-dl">
          <div className="rl-row"><dt>종류</dt><dd><span className="rl-val">{kindOf(x)}</span></dd></div>
          <div className="rl-row"><dt>날짜</dt><dd><span className="rl-val">{x.date.slice(5).replace('-', '/')}</span></dd></div>
          <div className="rl-row"><dt>올린 사람</dt><dd><span className="rl-val">{x.by === 'student' ? '본인' : '교사'}</span></dd></div>
          {x.fileId && <div className="rl-row"><dt>파일</dt><dd><button type="button" className="linklike" onClick={() => open(x)}>파일</button> <span className="stu-meta">{x.fileName}</span></dd></div>}
          {x.url && <div className="rl-row"><dt>링크</dt><dd><a href={x.url} target="_blank" rel="noreferrer">링크</a></dd></div>}
        </dl>
      </section>
      {askDel && <ConfirmDialog title={studentAskRemove(`'${askDel.title}'`).title} ok="삭제" cancel="취소" danger onClose={() => setAskDel(null)} onOk={async () => { const d = askDel; setAskDel(null); if (await remove(d.id)) setSel(null); }}>
        <p>{studentAskRemove(`'${askDel.title}'`, askDel.fileId ? '올린 파일도 함께 삭제돼요.' : undefined).body}</p>
      </ConfirmDialog>}
    </div>
  );
  return (
    <>
      <section className="stu-block">
        <div className="stu-row-head"><h2>자료 업로드</h2></div>
        <p className="stu-sub">{hint}</p>
        <Field label="종류"><select value={kind} onChange={e => setKind(e.target.value as SubmissionKind)}>{kinds.map(k => <option key={k}>{k}</option>)}</select></Field>
        {kind === '발표' && <Field label="발표 종류"><select value={ptype} onChange={e => setPtype(e.target.value as PresentType)}>{['3분 발표', '영어 발표', '프로젝트 발표', '진로 발표', '포트폴리오 발표', '기타 발표'].map(x => <option key={x}>{x}</option>)}</select></Field>}
        <Field label="제목" help="비우면 파일 이름으로 남아요"><input value={t} onChange={e => setT(e.target.value)} /></Field>
        <label className={`stu-file${file ? ' has' : ''}`}>
          <span>{file ? file.name : kind === '포트폴리오' ? 'PDF 파일 선택' : '사진 · 파일 선택'}</span>
          <input key={key} type="file" hidden accept={kind === '포트폴리오' ? 'application/pdf,.pdf' : undefined} onChange={e => setFile(e.target.files?.[0] || null)} />
        </label>
        <Field label="링크" help="파일 대신 드라이브 · 영상 주소를 남겨도 돼요"><input value={url} onChange={e => setUrl(e.target.value)} inputMode="url" /></Field>
        <button className="btn primary" onClick={add} disabled={busy || (!t.trim() && !file)}>{busy ? '올리는 중…' : '업로드'}</button>
      </section>
      <section className="stu-block">
        <div className="stu-row-head"><h2>올린 자료</h2><span className="stu-meta">{list.length}개</span></div>
        {list.length ? (
          <table className="t rl-list">
            <thead><tr><th>제목</th><th>종류</th><th>올린 사람</th><th className="num">날짜</th></tr></thead>
            <tbody>{list.map(v => (
              <tr key={v.id} {...rowLink(() => setSel(v.id))}>
                <td data-k="제목"><b>{v.title}</b></td><td data-k="종류">{kindOf(v)}</td><td data-k="올린 사람">{v.by === 'student' ? '본인' : '교사'}</td><td className="num" data-k="날짜">{v.date.slice(5).replace('-', '/')}</td>
              </tr>
            ))}</tbody>
          </table>
        ) : <p className="stu-empty">아직 올린 자료가 없어요.</p>}
      </section>
    </>
  );
}

const REQ_ORDER: Record<string, number> = { 미충족: 0, 진행: 1, 충족: 2, '해당 없음': 3 };
/** 졸업 요건: 졸업 단계 + 요건별 현황(교직원 졸업 요건 현황과 같은 낱말), 진로 설계 */
function GradReq({ me, save }: { me: Me; save: (p: CareerPlan) => Promise<boolean> }) {
  const [view, setView] = useState<'요건 현황' | '진로 설계'>('요건 현황');
  const inds = me.indicators.filter(i => i.status !== '해당 없음');
  const met = inds.filter(i => i.status === '충족').length;
  return (
    <>
      <PageHead title="졸업 요건" />
      <ListTabs items={[{ key: '요건 현황' as const }, { key: '진로 설계' as const }]} value={view} onChange={setView} />
      {view === '요건 현황' && <>
        <Card as="section" title="졸업 단계" meta={<>{me.track} 요건 <b>{met} / {inds.length}</b> 충족</>}>
          <GradStages track={me.track} met={met} total={inds.length} />
          <div className="mission-bar" aria-hidden><span style={{ '--mission-fill': inds.length ? met / inds.length : 0 } as React.CSSProperties} /></div>
        </Card>
        <section className="stu-block">
          <h2>{me.track} 요건</h2>
          {/* 체크 목록 (B-61): 미충족 · 진행 먼저, 충족은 아래. 상태 원은 --tone-* 토큰만(노란색 없음) */}
          <ul className="mission-rows">{[...inds].sort((a, b) => REQ_ORDER[a.status] - REQ_ORDER[b.status]).map(i => (
            <li key={i.key} className={`mission-row s-${i.status}`}>
              <span className="mission-dot" aria-hidden>{i.status === '충족' && <svg viewBox="0 0 16 16"><path d="M4 8.5l2.5 2.5L12 5.5" /></svg>}</span>
              <div><b>{i.label}</b><small>{i.manual ? '교사 확인' : i.detail || i.target}</small></div>
              <em>{i.status}</em>
            </li>
          ))}</ul>
        </section>
      </>}
      {view === '진로 설계' && <Career me={me} save={save} />}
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
  const initial = me.careerPlan || { studentId: me.student.id, vision: '', strengths: '', interests: '', goals: [], steps: '', feedback: [], updatedAt: '' };
  const [p, setP] = useState<CareerPlan>(initial);
  const [saved, setSaved] = useState('');
  const dirty = JSON.stringify(p) !== JSON.stringify(initial);
  const TERMS: CareerTerm[] = ['올해', '졸업까지', '졸업 후'];
  const upd = (x: Partial<CareerPlan>) => { setSaved(''); setP({ ...p, ...x }); };
  const setGoal = (id: string, g: Partial<CareerPlan['goals'][number]>) => upd({ goals: p.goals.map(x => (x.id === id ? { ...x, ...g } : x)) });
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { box.current?.querySelectorAll<HTMLTextAreaElement>('textarea.ei-text').forEach(t => { t.style.height = 'auto'; t.style.height = `${t.scrollHeight}px`; }); }, [p]);
  return (
    <div ref={box} className="stu-career">
      <section className="stu-block">
        <div className="stu-row-head"><h2>나의 진로 설계</h2>{p.updatedAt && <span className="stu-meta">{p.updatedAt.slice(5, 10).replace('-', '/')} 고침</span>}</div>
        <Field label="나의 비전" help="하나님이 주신 소명, 어떤 사람이 되고 싶은지"><textarea className="ei-text" rows={1} value={p.vision} onChange={e => upd({ vision: e.target.value })} /></Field>
        <Field label="강점 · 좋아하는 것" help="잘하는 것, 시간 가는 줄 모르는 일"><textarea className="ei-text" rows={1} value={p.strengths} onChange={e => upd({ strengths: e.target.value })} /></Field>
        <Field label="관심 분야 · 직업" help="알아보고 싶은 분야, 만나 보고 싶은 사람"><textarea className="ei-text" rows={1} value={p.interests} onChange={e => upd({ interests: e.target.value })} /></Field>
      </section>
      <section className="stu-block">
        <div className="stu-row-head"><h2>목표</h2><span className="stu-meta">{p.goals.filter(g => g.done).length} / {p.goals.length} 이룸</span></div>
        <ul className="stu-goals">{p.goals.map(g => (
          <li key={g.id}>
            <input type="checkbox" checked={!!g.done} onChange={e => setGoal(g.id, { done: e.target.checked })} aria-label="이룸" />
            <select className="ei-text ei-select" value={g.term} onChange={e => setGoal(g.id, { term: e.target.value as CareerTerm })} aria-label="기간">{TERMS.map(x => <option key={x}>{x}</option>)}</select>
            <input className="ei-text" value={g.text} onChange={e => setGoal(g.id, { text: e.target.value })} placeholder="예: 관심 분야 인터뷰 2번" aria-label="목표" />
            <button type="button" className="linklike small ei-del" onClick={() => upd({ goals: p.goals.filter(x => x.id !== g.id) })} aria-label="목표 삭제">삭제</button>
          </li>
        ))}</ul>
        <button type="button" className="linklike" onClick={() => upd({ goals: [...p.goals, { id: uid(), term: '올해', text: '' }] })}>+ 목표 추가</button>
        <Field label="실천 계획" help="활동, 독서, 자격, 진학 준비를 쿼터별로"><textarea className="ei-text" rows={1} value={p.steps} onChange={e => upd({ steps: e.target.value })} /></Field>
        <div className="row">
          <button className="btn" disabled={!dirty} onClick={() => { setP(initial); setSaved(''); }}>취소</button>
          <button className="btn primary" onClick={async () => { if (await save(p)) setSaved('저장했어요'); }}>{saved || '저장'}</button>
        </div>
      </section>
      <section className="stu-block">
        <div className="stu-row-head"><h2>교사 피드백</h2><span className="stu-meta">{me.careerPlan?.feedback.length || 0}개</span></div>
        {me.careerPlan?.feedback.length ? <ul className="stu-rows">{me.careerPlan.feedback.map(f => (
          <li key={f.id} className="stack"><b>{f.by}<small> {f.date.slice(5).replace('-', '/')}</small></b><p className="stu-body">{f.text}</p></li>
        ))}</ul> : <p className="stu-empty">저장하면 {hrText('담임 선생님', '선생님')}이 읽고 피드백을 남겨요.</p>}
      </section>
    </div>
  );
}

/** 지난 쿼터의 돌아보기 → 교사 피드백 (읽기만) */
function PastReflection({ r }: { r: MeSelfEval }) {
  return (
    <div className="rf-past">
      {r.good && <p className="stu-sub">잘한 것 · {r.good}</p>}
      {r.hard && <p className="stu-sub">어려웠던 것 · {r.hard}</p>}
      {r.next && <p className="stu-sub">다음 쿼터에 바꿀 것 · {r.next}</p>}
      {r.feedback && <><p className="stu-sub">교사 피드백</p><p className="stu-fb">{r.feedback}</p></>}
    </div>
  );
}
