'use client';
// 쿼터 성장 목표 검토 화면 (오더 AE 다, 하윤 A안 12/8): /students/kpi/[학생]?period=YYYY-Qn
// 목록 줄 · 면담 일지 "학생 신청" · 학생 상세에서 이 화면으로 온다. 이전 / 다음 학생 순서와 돌아갈 목록 주소는 lib/kpiQueue(목록에서 남김).
// 규칙은 전부 lib/quarterKpi.ts(staffKpi)이고, 화면 본문은 components/KpiReview.tsx.
import { Suspense, useMemo } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useHub } from '@/lib/store';
import { useAuth } from '@/lib/auth';
import { today } from '@/lib/rules';
import { periodOf } from '@/lib/reports';
import { trackOf } from '@/lib/graduation';
import { kpiId, kpiWindow } from '@/lib/quarterKpi';
import { loadKpiQueue } from '@/lib/kpiQueue';
import { hrText } from '@/lib/homeroom';
import { allMet, commonProgress, countRangeOf, goalsForStudent, progressShort } from '@/lib/commonGoal';
import KpiReview from '@/components/KpiReview';
import { PageLoading } from '@/components/ui';

export default function Page() {
  return <Suspense fallback={<PageLoading />}><KpiStudentPage /></Suspense>;
}

function KpiStudentPage() {
  const { id } = useParams<{ id: string }>();
  const sid = decodeURIComponent(id);
  const params = useSearchParams();
  const router = useRouter();
  const hub = useHub();
  const auth = useAuth();
  const now = today();
  const period = params.get('period') || periodOf(now);
  const win = kpiWindow(hub.calendar || [], period, now);
  // 목록에서 온 순서가 이 쿼터 · 이 학생을 담고 있으면 그 순서, 아니면(학생 신청 · 학생 상세에서 옴) 이 학생 하나
  const q = useMemo(() => loadKpiQueue(), []);
  const queue = q && q.period === period && q.ids.includes(sid) ? q.ids : [sid];
  const back = q && q.period === period ? q.back : `/students/kpi${period !== periodOf(now) ? `?period=${period}` : ''}`;
  const s = hub.students.find(x => x.id === sid);
  if (!hub.loaded) return <PageLoading />;
  if (!s) return <div className="page flat"><p className="muted">학생을 찾을 수 없습니다.</p></div>;
  const common = commonProgress(hub.submissions, sid, countRangeOf(period, hub.calendar || []), goalsForStudent(hub.commonGoals, period, s.classGroup).filter(g => g.lang));
  const ctxFor = (x: string) => {
    const st = hub.students.find(y => y.id === x)!;
    return { sid: x, period, by: auth.me?.teacherId || auth.me?.id || '', byName: auth.me?.name || hrText('담임', '교사'), now: new Date().toISOString(), calling: trackOf(st) === '고등', finalOpen: win.finalOpen };
  };
  return (
    <KpiReview
      key={`${sid}-${period}`}
      sid={sid}
      period={period}
      queue={queue}
      ctxFor={ctxFor}
      onGo={x => router.push(`/students/kpi/${encodeURIComponent(x)}?period=${period}`)}
      onBack={() => router.push(back)}
      top={<>
        <p className="kpi-goal-line"><span className="muted">나의 목표</span> <b>{(hub.quarterKpis || []).find(x => x.id === kpiId(sid, period))?.sentence || '–'}</b></p>
        {/* 공통 목표 (B-63): 읽기만, 독서록 읽기 완료로 자동 */}
        {common.length > 0 && <p className="kpi-goal-line"><span className="muted">공통 목표</span> <span className={`count-item${allMet(common) ? ' t-ok' : ''}`}>{progressShort(common)}</span> <span className="muted">{common.flatMap(x => x.books).map(b => `「${b}」`).join(' · ')}</span></p>}
      </>}
    />
  );
}
