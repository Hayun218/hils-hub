'use client';
// 쿼터 KPI (교사, 묶음 K): 학생이 쓴 KPI(항목 · 출발 · 목표)를 담임이 검토해 승인 · 돌려보내고, 쿼터 끝에 발표 평가로 확정한다.
// 규칙은 전부 lib/quarterKpi.ts(staffKpi · shownStatus · quarterRate)를 부르고, 이 화면은 상태를 직접 바꾸지 않는다.
// 승인은 학생 권한(students)이 있는 교직원 모두. 담임 계정은 기본 목록이 내 담임 학생일 뿐이다.
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useHub } from '@/lib/store';
import { useAuth } from '@/lib/auth';
import { today, gradeLabel } from '@/lib/rules';
import { periodOf, periodLabel } from '@/lib/reports';
import { trackOf } from '@/lib/graduation';
import { exampleItems, kpiId, kpiWindow, quarterRate, shownStatus, staffKpi } from '@/lib/quarterKpi';
import { kpiNow } from '@/lib/kpiTodos';
import type { QuarterKpi, ShownStatus } from '@/lib/types';
import { CLASS_OPTIONS, FilterBar, FilterChips, ListTabs, PageHead, Select, ask, PageLoading } from '@/components/ui';
import { rowLink } from '@/components/ui';
import { ASK_DISCARD_EDIT, askDo } from '@/lib/messages';
import { toast } from '@/lib/toast';
import { saveKpiQueue } from '@/lib/kpiQueue';
import { hrText, myHomeroomStudents } from '@/lib/homeroom';
import { allMet, commonProgress, countRangeOf, goalsForStudent, progressShort } from '@/lib/commonGoal';
import CommonGoalLine from '@/components/CommonGoalLine';

// 탭 3 + 전체 (오더 M 2단계, check 목록 3 I-2): "지금 할 일" = 교사가 손댈 것(검토 대기 + 발표 평가 대기). 수는 탭에만
type Tab = '승인 · 평가 대기' | '미작성 · 작성 중 · 반려' | '진행 중' | '전체';
const TABS: Tab[] = ['승인 · 평가 대기', '미작성 · 작성 중 · 반려', '진행 중', '전체'];
/** 휴대폰(≤760) 탭 짧은 이름 — 긴 이름 짝 (360 폭에서 한 줄, 읽기용 이름은 긴 이름) */
const TAB_SHORT: Record<Tab, string> = { '승인 · 평가 대기': '승인 대기', '미작성 · 작성 중 · 반려': '작성', '진행 중': '진행', '전체': '전체' };
/** 탭 ↔ 화면 상태 (진행 중 = 승인, 승인 · 평가 대기 = 검토 대기 · 마감 제출, 미작성 · 작성 중 · 반려 = 장 없음 · 작성 중 · 돌려받음) */
const inTab = (t: Tab, s: ShownStatus) =>
  t === '전체' || (t === '승인 · 평가 대기' && (s === '검토 대기' || s === '마감 제출')) || (t === '진행 중' && s === '승인')
  || (t === '미작성 · 작성 중 · 반려' && (s === '미작성' || s === '작성 중' || s === '돌려받음'));
// 상태 한 벌 (오더 AD 나 4, 하윤 12/8): 저장 값은 그대로, 화면 글자만 — 누가 할 차례인지가 읽히게
// 미작성(학생) · 작성 중(학생, 승인 전) · 승인 대기(교사) · 반려(학생) · 진행 중(학생, 주마다 달성 값) · 평가 대기(교사, 발표 평가) · 확정
const STATUS_TEXT: Partial<Record<ShownStatus, string>> = { 미작성: '미작성', '작성 중': '작성 중', '검토 대기': '승인 대기', 돌려받음: '반려', 승인: '진행 중', '마감 제출': '평가 대기', '작성 안 함': '미작성 (기한 지남)' };

/** 홈 할 일에서 들어올 때 맞는 탭으로 연다 (?tab=review · missing · evaluate · notClosed) */
const TAB_PARAM: Record<string, Tab> = { review: '승인 · 평가 대기', missing: '미작성 · 작성 중 · 반려', evaluate: '승인 · 평가 대기', notClosed: '진행 중' };

export default function Page() {
  return <Suspense fallback={<PageLoading />}><KpiPage /></Suspense>;
}

function KpiPage() {
  const params = useSearchParams();
  const hub = useHub();
  const auth = useAuth();
  const now = today();
  const thisPeriod = periodOf(now);
  const periods = useMemo(() => {
    const has = new Set((hub.quarterKpis || []).map(x => x.period));
    return [thisPeriod, ...[...has].filter(p => p < thisPeriod).sort().reverse()];
  }, [hub.quarterKpis, thisPeriod]);
  // 탭 · 반 칩 · 쿼터는 주소에 남긴다: 검토 화면에서 뒤로 오면 그대로 (오더 AE 다)
  const router = useRouter();
  const [period, setPeriodRaw] = useState(params.get('period') || thisPeriod);
  const win = kpiWindow(hub.calendar || [], period, now);
  const myId = auth.me?.teacherId;
  const hasMine = myHomeroomStudents(hub.students, myId).length > 0; // 담임 스위치가 꺼져 있으면 늘 false (오더 Z)
  const [cls, setClsRaw] = useState(params.get('cls') || (hasMine ? '내 담임' : '전체'));
  const tabParam = params.get('tab') || '';
  const [tab, setTabRaw] = useState<Tab>(TAB_PARAM[tabParam] || ((TABS as string[]).includes(tabParam) ? (tabParam as Tab) : '승인 · 평가 대기'));
  const listUrl = (t: Tab, c: string, p: string) => `/students/kpi?${new URLSearchParams({ tab: t, cls: c, ...(p !== thisPeriod ? { period: p } : {}) })}`;
  const sync = (t: Tab, c: string, p: string) => router.replace(listUrl(t, c, p), { scroll: false });
  const setTab = (t: Tab) => { setTabRaw(t); sync(t, cls, period); };
  const setCls = (c: string) => { setClsRaw(c); sync(tab, c, period); };
  // 공통 목표를 고치는 중이면 쿼터를 바꾸기 전에 묻는다 (B-63: 적던 값이 묻지 않고 사라지지 않게)
  const goalDirty = useRef(false);
  const setPeriod = async (p: string) => { if (goalDirty.current && !(await ask(ASK_DISCARD_EDIT))) return false; goalDirty.current = false; setPeriodRaw(p); sync(tab, cls, p); return true; };
  const [more, setMore] = useState(false);

  const students = hub.students
    .filter(s => s.status === '재학' && (cls === '전체' || (cls === '내 담임' ? s.homeroom === myId : s.classGroup === cls)))
    .sort((a, b) => b.birthYear - a.birthYear || a.name.localeCompare(b.name));
  const sheet = (sid: string) => (hub.quarterKpis || []).find(x => x.id === kpiId(sid, period));
  // "지금 할 일" = 홈 할 일 배지와 같은 목록 한 곳(lib/kpiTodos kpiNow, manager 12:40): 검토 대기 ∪ 마감 제출 ∪ 돌아보기 확인(KPI 상태와 무관)
  const nowRows = kpiNow(hub.quarterKpis || [], students, hub.calendar || [], now, hub.interviewRequests || []);
  // 지난 쿼터를 고르면 첫 주가 지나도 확정 안 된 돌아보기가 지금 할 일에 남는다 (manager 13:00, 홈 수에는 없음)
  const hereRows = period < thisPeriod ? kpiNow(hub.quarterKpis || [], students, hub.calendar || [], now, hub.interviewRequests || [], period) : nowRows;
  const nowHere = new Map(hereRows.filter(x => x.period === period).map(x => [x.sid, x]));
  const rows = students.map(s => { const k = sheet(s.id); const n = nowHere.get(s.id); return { s, k, st: shownStatus(k, win.ended), rf: !!n?.reflection, now: !!n }; });
  const inTabRow = (t: Tab, r: { st: ShownStatus; now: boolean }) => (t === '승인 · 평가 대기' ? r.now : inTab(t, r.st));
  const shown = rows.filter(r => inTabRow(tab, r));
  // 쿼터 첫 주: 주소로 탭을 고르지 않았고 "지금 할 일"이 비어 있으면 "안 씀 · 쓰는 중"으로 연다 (오더 Q, KPI는 쿼터 초 필수)
  const firstOpen = useRef(true);
  useEffect(() => {
    if (!firstOpen.current) return; firstOpen.current = false;
    if (!params.get('tab') && win.firstWeek && period === thisPeriod && !rows.some(r => inTabRow('승인 · 평가 대기', r)) && rows.some(r => inTab('미작성 · 작성 중 · 반려', r.st))) setTab('미작성 · 작성 중 · 반려');
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const isCurrent = period === thisPeriod;
  // 지난 쿼터의 지금 할 일(발표 평가 대기 · 다음 쿼터 첫 주의 돌아보기 확인): 같은 목록에서. 이번 쿼터를 볼 때 한 줄로 알린다 (홈 배지 = 탭 + 이 줄)
  const pastWaiting = nowRows.filter(x => x.period < thisPeriod);
  const pastFirst = [...new Set(pastWaiting.map(x => x.period))].sort().reverse()[0];

  // 반 전체에 예시 초안 넣기: 고른 반에서 장이 없는(미작성) 학생에게만 예시 초안. 이미 쓴 학생은 건너뛴다
  const fillExamples = async () => {
    const targets = rows.filter(r => !r.k).length;
    if (!targets) { toast('넣을 학생이 없습니다 (모두 이미 썼거나 초안이 있습니다)'); return; }
    if (!await ask(askDo(`${cls === '전체' ? '전교생' : cls} 중 미작성 ${targets}명에게 예시 초안을 넣으시겠습니까?`, '넣기', '학생이 고쳐서 제출합니다.'))) return;
    let put = 0, skip = 0;
    for (const { s, k } of rows) {
      if (k) { skip++; continue; }
      const r = staffKpi(undefined, { op: 'draft', items: exampleItems(trackOf(s)) }, ctxFor(s.id));
      if ('error' in r) { skip++; continue; }
      hub.saveQuarterKpi(r); put++;
    }
    toast(`초안을 ${put}명에게 넣었습니다 (${skip}명 제외)`);
  };
  /** 줄을 누르면 전용 화면: 지금 보는 순서(탭 · 반 칩)를 이전 / 다음 학생 순서로, 돌아올 주소와 함께 남긴다 */
  const openReview = (sid: string) => {
    saveKpiQueue({ period, ids: shown.map(r => r.s.id), back: listUrl(tab, cls, period) });
    router.push(`/students/kpi/${encodeURIComponent(sid)}?period=${period}`);
  };
  const ctxFor = (sid: string) => {
    const s = hub.students.find(x => x.id === sid)!;
    return { sid, period, by: myId || auth.me?.id || '', byName: auth.me?.name || hrText('담임', '교사'), now: new Date().toISOString(), calling: trackOf(s) === '고등', finalOpen: win.finalOpen };
  };

  return (
    <div className="page flat">
      <PageHead
        title="쿼터 성장 목표"
        right={isCurrent && !win.ended && (
          // 쿼터 첫 주에 한 번 쓰는 일괄 도구라 "⋯" (I-3)
          <div className="more">
            <button className="btn icon" onClick={() => setMore(!more)} aria-label="더보기" aria-expanded={more}>⋯</button>
            {more && <div className="more-menu" onMouseLeave={() => setMore(false)} onClick={() => setMore(false)}>
              <button onClick={fillExamples}>반 전체에 예시 초안 넣기 <span className="tiny muted">· 미작성 학생에게</span></button>
            </div>}
          </div>
        )}
      />
      <div className="period-bar">
        <Select title="쿼터" value={period} onChange={v => void setPeriod(v)} options={periods.map(p => ({ value: p, label: `${periodLabel(p)}${p === thisPeriod ? ' (현재)' : ''}` }))} />
        {isCurrent && pastFirst && (
        <p className="summary-line">{(() => { const ps = [...new Set(pastWaiting.map(x => x.period))].sort(); const y1 = new Set(ps.map(p => p.slice(0, 4))).size > 1; return ps.map(p => (y1 ? periodLabel(p) : `${Number(p.slice(6))}쿼터`)).join(' · '); })()} {pastWaiting.some(x => x.evaluate) ? '발표 평가' : ''}{pastWaiting.some(x => x.evaluate) && pastWaiting.some(x => x.reflection) ? ' · ' : ''}{pastWaiting.some(x => x.reflection) ? '돌아보기 확인' : ''} 대기 {pastWaiting.length} · <button className="linklike" onClick={async () => { if (await setPeriod(pastFirst)) setTab('승인 · 평가 대기'); }}>{periodLabel(pastFirst)} 보기</button></p>
        )}
      </div>
      {/* 쿼터 공통 목표 (B-63): 학교가 정하는 필수 지표 한 줄, 「수정」은 현재 쿼터만. 실적은 독서록 읽기 완료로 자동 */}
      <CommonGoalLine key={period} period={period} editable={isCurrent} onDirty={d => { goalDirty.current = d; }} />
      <ListTabs value={tab} onChange={setTab} items={TABS.map(t => ({ key: t, short: TAB_SHORT[t] !== t ? TAB_SHORT[t] : undefined, count: rows.filter(r => inTabRow(t, r)).length }))} />
      <FilterBar><FilterChips label="반" options={hasMine ? ['내 담임', ...CLASS_OPTIONS] : (CLASS_OPTIONS as readonly string[])} value={cls} onChange={setCls} /></FilterBar>

      <div className="table-wrap"><table className="t m-rows">
        <thead><tr><th>이름</th><th>상태</th><th>목표</th><th>공통 목표 (자동)</th><th className="num">달성률</th><th /></tr></thead>
        <tbody>
          {shown.map(({ s, k, st, rf }) => {
            const rate = k && ['승인', '마감 제출', '확정'].includes(k.status) ? quarterRate(k) : null;
            return (
              <tr key={s.id} {...rowLink(() => openReview(s.id))}>
                <td><b>{s.name}</b> <span className="tiny muted">{[gradeLabel(s.birthYear), s.classGroup].filter(Boolean).join(' · ')}</span></td>
                <td className="small m-end" style={{ whiteSpace: 'nowrap' }}>{(() => {
                  // 끝난 쿼터에 승인 전으로 남은 장은 실제 상태 그대로 (manager 13:30: "작성 안 함"으로 뭉치지 않는다). 장이 없으면 "작성 안 함"
                  const label = st === '작성 안 함' && k ? STATUS_TEXT[k.status] || k.status : STATUS_TEXT[st] || st;
                  const ch = k?.changeRequest?.status === '대기' ? <span className="caution-text"> · 변경 요청</span> : null;
                  return rf ? <>돌아보기 확인 <span className="muted">· 목표 {label}</span>{ch}</> : st === '미작성' || st === '작성 안 함' ? <span className="muted">{label}</span> : <>{label}{ch}</>;
                })()}</td>
                <td className="small kpi-names">{k?.items.map(x => x.name).join(' · ')}</td>
                <td className="small" data-label="공통 목표">{(() => {
                  // 자동 집계가 되는 항목(언어가 있는 독서 목표)만: 「국 2/3 · 영 1/2」, 다 채우면 ok 점
                  const p = commonProgress(hub.submissions, s.id, countRangeOf(period, hub.calendar || []), goalsForStudent(hub.commonGoals, period, s.classGroup).filter(g => g.lang));
                  return p.length ? <span className={`count-item${allMet(p) ? ' t-ok' : ''}`}>{progressShort(p)}</span> : null;
                })()}</td>
                <td className="num" data-label="달성률">{rate === null ? '' : `${Math.round(rate * 100)}%`}</td>
                <td className="chev" aria-hidden>›</td>
              </tr>
            );
          })}
          {/* 빈 상태는 다음 할 일로 (I-5) */}
          {shown.length === 0 && <tr><td colSpan={6} className="empty-cell">{!rows.length ? '조건에 맞는 학생이 없습니다. 반을 바꿔 주세요.'
            : tab === '승인 · 평가 대기' ? (() => { const left = rows.filter(r => inTab('미작성 · 작성 중 · 반려', r.st)).length; return <>승인 · 평가를 기다리는 목표가 없습니다.{left > 0 && <> <button type="button" className="linklike" onClick={() => setTab('미작성 · 작성 중 · 반려')}>미작성 · 작성 중 · 반려 {left}명 ›</button></>}</>; })()
            : '이 상태의 학생이 없습니다.'}</td></tr>}
        </tbody>
      </table></div>

    </div>
  );
}

export type KpiCtxFor = (sid: string) => { sid: string; period: string; by: string; byName: string; now: string; calling: boolean; finalOpen: boolean };
export type { QuarterKpi };
