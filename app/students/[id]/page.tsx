'use client';
import { kpiId, quarterRate } from '@/lib/quarterKpi';
const KPI_WORD: Record<string, string> = { '작성 중': '작성 중', '검토 대기': '승인 대기', 돌려받음: '반려', 승인: '진행 중', '마감 제출': '평가 대기', 확정: '확정' };
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { financeOf, useHub } from '@/lib/store';
import { useAuth } from '@/lib/auth';
import { can } from '@/lib/permissions';
import { entrySeason, invoiceFor, needsCommuteReason, pickEntryFee } from '@/lib/finance';
import { COMMUTE } from '@/lib/messages';
import type { RecordType, Student } from '@/lib/types';
import { today, QUARTER_LABEL, age, demeritsInQuarter, gradeLabel, guidanceCount, meritsInQuarter, quarterOf, stageFor } from '@/lib/rules';
import { backdropClose, PageHead, Badge, StatusBadge, ArtLink, EmptyState, PageLoading } from '@/components/ui';
import StudentEdit from '@/components/StudentEdit';
import { toast } from '@/lib/toast';
import StudentTop from '@/components/StudentFlow';
import { AdmissionDocsFold, AdmissionFlowSection } from '@/components/AdmissionFlow';
import { StudentFormScreen, formParam } from '@/components/StudentForm';
import { isTrialPart } from '@/lib/trialForm';
import GedPanel from '@/components/GedPanel';
import { TYPE_LABEL, RecordItem } from '@/components/RecordForms';
import { useOpenReport } from '@/components/useOpenReport';
import { periodOf, gradesFor, periodLabel } from '@/lib/reports';
import { gradeRows } from '@/lib/schoolRecordFill';
import { currentItems } from '@/lib/roadmaps';
import { defaultTeacher, optionLabel } from '@/lib/staff';
import { today as todayKst } from '@/lib/rules';
import { HOMEROOM_ON, homeroomCandidates } from '@/lib/homeroom';
import { historyLabel, stageOf } from '@/lib/admission';


export default function StudentPageWrap() {
  return <Suspense fallback={<PageLoading />}><StudentPage /></Suspense>;
}

function StudentPage() {
  const { id } = useParams<{ id: string }>();
  const params = useSearchParams();
  // 학생 안 양식 (오더 AA): ?form=trial|9|10|11(&part=) — 학생 상세 안의 화면 전환
  const formNo = formParam(params.get('form'));
  const part = params.get('part');
  const hub = useHub();
  const router = useRouter();
  const s = hub.students.find(x => x.id === id);
  const [filter, setFilter] = useState<RecordType | '전체'>('전체');
  const [admitting, setAdmitting] = useState(false);
  // 입학 목록의 "입학 처리"에서 오면 바로 창을 연다 (?admit=1)
  useEffect(() => { if (new URLSearchParams(window.location.search).get('admit') === '1') setAdmitting(true); }, []);
  const [editing, setEditing] = useState(false);
  const [more, setMore] = useState(false);
  const [write, setWrite] = useState(false); // "기록 쓰기" 고르기
  const [gedOpen, setGedOpen] = useState(false);

  const openReport = useOpenReport(periodOf(today()));
  const records = useMemo(() => hub.records.filter(r => r.studentId === id).sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)), [hub.records, id]);
  if (!hub.loaded) return <PageLoading />;
  if (!s) return <div className="page flat"><PageHead back={{ href: '/students', label: '학생 명단' }} title="학생을 찾을 수 없습니다" desc="명단에서 빠졌거나 주소가 바뀌었습니다. 학생 명단에서 다시 찾아 주세요." /></div>;
  if (formNo) return <StudentFormScreen key={`${s.id}-${formNo}`} s={s} no={formNo} part={isTrialPart(part) ? part : null} />;
  const applying = !!stageOf(s); // 입학 절차 중(보류 · 불합격 포함): 입학 절차 구역이 머리 · 여정 · 입학 서류를 대신한다

  const q = quarterOf(today());
  const merits = meritsInQuarter(hub.records, s.id, q);
  const demerits = demeritsInQuarter(hub.records, s.id, q);
  const gCount = guidanceCount(hub.records, s.id);
  const stage = stageFor(gCount);
  const readings = records.filter(r => r.type === 'reading').length;
  const shown = filter === '전체' ? records : records.filter(r => r.type === filter);


  // 학생 상세 (오더 M 2단계, check 목록 2 E): 머리(주요 버튼 하나: 재학 = 기록 쓰기, 체험 = 입학 처리) → 재학 한 줄 → 요약 한 줄
  // → [왼쪽 학생 기록 | 오른쪽 이번 쿼터(줄을 누르면 그 화면) · 학적]. 바로 가기 구역은 없앴고, 검정고시는 응시 대상이 있을 때만 펼친다.
  const writeLinks: [string, string][] = [[`/records/interviews?new=1&student=${s.id}`, '면담 일지 쓰기'], [`/records/life?student=${s.id}`, '상점 · 벌점'],
    [`/records/life?sheet=incident&student=${s.id}`, '생활지도 기록']];
  const hasGed = (s.gedLevels || []).length > 0 || hub.gedExams.some(g => g.studentId === s.id);
  const showGed = hasGed || gedOpen;
  return (
    <div className="page flat">
      <PageHead
        back={{ href: '/students', label: '학생 명단' }}
        title={s.name}
        desc={<>{gradeLabel(s.birthYear)}{gradeLabel(s.birthYear).startsWith('만') ? '' : ` · ${age(s.birthYear)}세`} · {s.schoolLevel} · {s.boarding ? '기숙' : s.commuteReason?.reason ? `통학 (${s.commuteReason.reason})` : '통학'}
          {needsCommuteReason(s) && <> · <button type="button" className="linklike" onClick={() => setEditing(true)}>{COMMUTE.need}</button></>}{HOMEROOM_ON && ` · 담임 ${hub.teacherName(s.homeroom)}`}</>}
        /* 입학 절차 중이면 단계 낱말(상담 · 합격 …), 아니면 학적 상태. 표시는 이름 바로 옆, 머리 오른쪽에는 단추만 (하윤 2026-12-08). 입학 절차의 주요 단추는 아래 "입학 절차" 구역 하나 (오더 AA) */
        badge={stageOf(s) ? <Badge tone={stageOf(s) === '합격' ? 'green' : stageOf(s) === '보류' || stageOf(s) === '불합격' ? 'line' : 'gold'}>{stageOf(s)}</Badge> : <StatusBadge s={s.status} />}
        right={<>
          {s.status === '재학' && <div className="more">
            <button className="btn primary" onClick={() => { setWrite(!write); setMore(false); }} aria-expanded={write}>기록 쓰기 ▾</button>
            {write && <div className="more-menu" onMouseLeave={() => setWrite(false)} onClick={() => setWrite(false)}>
              {writeLinks.map(([href, label]) => <Link key={label} href={href}>{label}</Link>)}
            </div>}
          </div>}
          <div className="more">
            <button className="btn icon" onClick={() => { setMore(!more); setWrite(false); }} aria-label="더보기" aria-expanded={more}>⋯</button>
            {more && <div className="more-menu" onMouseLeave={() => setMore(false)} onClick={() => setMore(false)}>
              <button onClick={() => setEditing(true)}>정보 수정</button>
              {!hasGed && <button onClick={() => setGedOpen(!gedOpen)}>{gedOpen ? '검정고시 접기' : '검정고시'}</button>}
            </div>}
          </div>
        </>}
      />

      {applying ? <AdmissionFlowSection s={s} onAdmit={() => setAdmitting(true)} /> : <StudentTop s={s} />}

      {s.status === '재학' && (
        <p className="summary-line sd-summary">
          <span><span className="summary-label">{QUARTER_LABEL[q]}</span></span>
          <span>상점 <b>{merits}</b></span>
          <span className={demerits >= 5 ? 'over' : ''}>벌점 <b>{demerits}</b> <span className="muted">(다음 지도 사유까지 {5 - (demerits % 5)}점)</span></span>
          <span>지도 사유 <b>{gCount}</b>{stage ? ` · ${stage.label}` : ''}</span>
          <span>독서 <b>{readings}</b>권</span>
        </p>
      )}

      <div className="sd-grid">
        <section className="sd-main">
          <div className="sd-head">
            <h2>학생 기록 <span className="sd-count">{records.length}건</span></h2>
            {/* 종류 고르기는 기록이 5건 넘을 때만 (E-6) */}
            {records.length > 5 && <select className="input" value={filter} onChange={e => setFilter(e.target.value as RecordType | '전체')} aria-label="기록 종류">
              <option value="전체">전체</option>
              {(Object.keys(TYPE_LABEL) as RecordType[]).map(t => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
            </select>}
          </div>
          <ul className="timeline">
            {shown.map(r => <RecordItem key={r.id} r={r} />)}
          </ul>
          {shown.length === 0 && <EmptyState>아직 기록이 없습니다. 면담 · 상점 · 벌점 · 독서 기록이 여기에 날짜순으로 모입니다.</EmptyState>}
          {/* 검정고시는 학생 기록 아래 (오른쪽 칸만 길어져 왼쪽 아래가 비던 것) */}
          {showGed && <div className="sd-main-more"><GedPanel s={s} /></div>}
        </section>

        <aside className="sd-side">
          {s.status !== '문의' && <QuarterSummary s={s} onReport={() => openReport(s)} />}

          <section>
            <h2>학적</h2>
            {!applying && <AdmissionDocsFold s={s} />}
            <dl className="sd-dl">
              <dt>보호자</dt><dd>{[s.guardian, s.guardianPhone].filter(Boolean).join(' · ') || <span className="muted">-</span>}</dd>
              <dt>비상 연락</dt><dd>{s.emergencyContact || <span className="muted">-</span>}</dd>
              {(s.allergy || s.medication) && <><dt>건강</dt><dd className="sd-health">{[s.allergy && `알레르기: ${s.allergy}`, s.medication].filter(Boolean).join(' · ')}</dd></>}
              {(s.enLevel || s.mathLevel) && <><dt>레벨</dt><dd>{[s.enLevel && `영어 ${s.enLevel}`, s.mathLevel && `수학 ${s.mathLevel}`].filter(Boolean).join(' · ')}</dd></>}
              <dt>기록 동의</dt><dd>{s.consent ? <Badge tone="green">동의</Badge> : <Badge tone="red">미동의</Badge>}</dd>
              <dt>전자기기</dt><dd>{s.devicesSubmitted ? <Badge tone="green">제출</Badge> : <Badge tone="line">미제출</Badge>}</dd>
              {s.admittedAt && <><dt>입학일</dt><dd>{s.admittedAt}</dd></>}
              {s.status === '퇴교' && <><dt>퇴교</dt><dd>{s.leaveType || '-'} · {s.statusDate || ''} · {s.statusReason || ''}</dd></>}
              {s.note && <><dt>비고</dt><dd style={{ whiteSpace: 'pre-wrap' }}>{s.note}</dd></>}
              {(s.history || []).length > 0 && <><dt>학적 이력</dt><dd><ul className="sd-history">{[...(s.history || [])].reverse().map((h, i) => <li key={i}><span className="tiny muted">{h.date}</span> {historyLabel(h)}</li>)}</ul></dd></>}
            </dl>
          </section>

        </aside>
      </div>

      {admitting && <AdmitModal s={s} onClose={(done) => {
        // 입학 목록에서 왔으면 취소 · 완료 뒤 입학 목록으로, 아니면 주소의 ?admit=1만 지운다 (check 학적 권장)
        setAdmitting(false);
        const q = new URLSearchParams(window.location.search);
        if (q.get('from') === 'admission') { router.push('/students/admission'); return; }
        if (q.has('admit')) window.history.replaceState(window.history.state, '', window.location.pathname);
        void done;
      }} />}
      {editing && <StudentEdit s={s} onClose={() => setEditing(false)} />}
    </div>
  );
}

const LEVELS: Record<string, string[]> = { 영어: ['EN-E', 'EN-MH', 'EN-B', 'EN-A'], 수학: ['초등', 'M-C', 'M-B', 'M-A'] };

function AdmitModal({ s, onClose }: { s: Student; onClose: (done?: boolean) => void }) {
  const hub = useHub();
  const [consent, setConsent] = useState(false);
  const [devices, setDevices] = useState(false);
  const [en, setEn] = useState(s.schoolLevel === '초등' ? 'EN-E' : 'EN-MH');
  const [math, setMath] = useState(s.schoolLevel === '초등' ? '초등' : 'M-C');
  // 반 · 담임도 입학 때 정한다 (기능 점검: 입학한 학생이 "반 없음"으로 남던 문제). 담임은 맡은 학생이 적은 교사를 먼저 권한다
  const [cls, setCls] = useState(s.classGroup || (s.schoolLevel === '초등' ? '어니스트반' : gradeLabel(s.birthYear).startsWith('중') ? '드림반' : '콜링반'));
  // 퇴직자는 빼고(지금 담임이면 남김) 이직 예정은 "(이직 예정)" — 담임 목록은 homeroomCandidates 하나로 (check S R1)
  const homerooms = homeroomCandidates(hub.teachers, s.homeroom, todayKst()).map(t => ({ t, n: hub.students.filter(x => x.status === '재학' && x.homeroom === t.id).length })).sort((a, b) => a.n - b.n);
  // 기본 담임: 지금 담임(퇴직이 아니면) → 맡은 학생이 적은 담임 교사. 퇴직자는 목록에 남아도 기본값이 되지 않는다
  const [hr, setHr] = useState(() => (HOMEROOM_ON ? defaultTeacher(hub.teachers, todayKst(), s.homeroom, ...homerooms.map(h => h.t.id)) : ''));
  // 빠진 칸 = 단추는 늘 눌리고 그 칸 아래 한 줄 + 첫 빈 칸 포커스 (패턴 4-1, check 학적 권장)
  const [errs, setErrs] = useState<{ consent?: boolean; devices?: boolean; hr?: boolean }>({});
  const winRef = useRef<HTMLDivElement>(null);
  // 입학금: 입학 처리는 청구를 직접 쓰지 않는다. 회계 담당이 수납 화면을 열 때 입학일의 시기에 맞는 항목으로 자동 기록(entryInvoices, 기한 입학일 + 30일, 학칙 제28조 제7항).
  // 창에는 안내 한 줄만(회계 권한이 없어도 보임, 금액은 항목을 읽을 수 있을 때만)
  const auth = useAuth();
  const fin = financeOf(hub);
  const season = entrySeason(today(), hub.calendar || []);
  const entryFee = fin.feeItems.find(f => f.id === pickEntryFee(fin.feeItems, today(), hub.calendar || []).selected);
  const entryAmount = entryFee ? invoiceFor({ ...s, status: '재학', classGroup: cls }, entryFee, today().slice(0, 7), fin.discounts).amount : undefined;
  const admit = () => {
    const e = { consent: !consent, devices: !devices, hr: HOMEROOM_ON && !hr }; // 담임 스위치가 꺼져 있으면 담임은 고르지 않는다 (오더 Z)
    setErrs(e);
    const first = e.consent ? 'consent' : e.devices ? 'devices' : e.hr ? 'hr' : '';
    if (first) { winRef.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus(); return; }
    hub.updateStudent(s.id, { status: '재학', consent, devicesSubmitted: devices, enLevel: en, mathLevel: math, admittedAt: today(), classGroup: cls, ...(HOMEROOM_ON ? { homeroom: hr } : {}) });
    hub.addRecord({ studentId: s.id, type: 'level', date: today(), title: `입학 레벨 확정 영어 ${en} · 수학 ${math}`, author: hr || defaultTeacher(hub.teachers, todayKst(), auth.me?.teacherId), private: false, data: { subject: '영어·수학', from: '', to: `${en} / ${math}` } });
    toast(`${s.name} 학생을 재학으로 전환했습니다`, 'ok');
    onClose(true);
  };
  return (
    <div className="modal-bg" onClick={backdropClose(() => onClose())}>
      <div className="modal" ref={winRef} onClick={e => e.stopPropagation()}>
        <h2>{s.name} 입학 처리</h2>
        <p className="small muted" style={{ marginTop: 0 }}>교사회 심사(별지 2)를 마친 뒤 진행합니다. <ArtLink no={28} /></p>
        <div className="stack">
          <div><label className="check"><input type="checkbox" name="consent" checked={consent} onChange={e => { setConsent(e.target.checked); setErrs({ ...errs, consent: false }); }} aria-invalid={!!errs.consent} /> 학생 기록 수집·이용 동의서를 받았다 (제28조 제4항)</label>
            {errs.consent && <p className="field-err" role="alert">동의서를 받았는지 확인하세요</p>}</div>
          <div><label className="check"><input type="checkbox" name="devices" checked={devices} onChange={e => { setDevices(e.target.checked); setErrs({ ...errs, devices: false }); }} aria-invalid={!!errs.devices} /> 전자기기를 제출받아 잠금 보관했다 (제31조 제2항)</label>
            {errs.devices && <p className="field-err" role="alert">전자기기를 제출받았는지 확인하세요</p>}</div>
          <div className="grid g2">
            <label className="field">영어 레벨<select value={en} onChange={e => setEn(e.target.value)}>{LEVELS.영어.map(l => <option key={l}>{l}</option>)}</select></label>
            <label className="field">수학 레벨<select value={math} onChange={e => setMath(e.target.value)}>{LEVELS.수학.map(l => <option key={l}>{l}</option>)}</select></label>
          </div>
          <div className="grid g2">
            <label className="field">반<select value={cls} onChange={e => setCls(e.target.value)}>{['어니스트반', '드림반', '콜링반'].map(c => <option key={c}>{c}</option>)}</select></label>
            {HOMEROOM_ON && <label className="field">담임<select name="hr" value={hr} aria-invalid={!!errs.hr} onChange={e => { setHr(e.target.value); setErrs({ ...errs, hr: false }); }}><option value="">고르세요</option>{homerooms.map(({ t, n }) => <option key={t.id} value={t.id}>{optionLabel(t, todayKst())} (담임 학생 {n}명)</option>)}</select>{errs.hr && <span className="field-err" role="alert">담임을 고르세요</span>}</label>}
          </div>
          <p className="small muted">{entryAmount !== undefined ? `입학금 ${entryAmount.toLocaleString('ko-KR')}원(${season === '시즌' ? '입학 시즌' : '시즌 밖'})은` : '입학금은'} 입학일부터 30일 이내에 납부합니다.</p>
        </div>
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 18 }}>
          <button className="btn" onClick={() => onClose()}>취소</button>
          <button className="btn primary" onClick={admit}>재학으로 전환</button>
        </div>
      </div>
    </div>
  );
}

/** 이번 쿼터 요약: 출결, 진도 보고서, 로드맵에서 지금 배우는 것, 성적. 값이 있는 줄만, 줄을 누르면 그 화면 (E-2 · E-4) */
function QuarterSummary({ s, onReport }: { s: Student; onReport: () => void }) {
  const hub = useHub();
  const period = periodOf(today());
  const q = quarterOf(today());
  const days = Object.entries(hub.attendance).filter(([d, v]) => v[s.id] && quarterOf(d) === q && d.startsWith(today().slice(0, 4)));
  const cnt = (st: string) => days.filter(([, v]) => v[s.id].status === st).length;
  const rep = hub.reports.find(r => r.studentId === s.id && r.period === period);
  const kpiSheet = (hub.quarterKpis || []).find(x => x.id === kpiId(s.id, period));
  const now = hub.roadmaps.flatMap(rm => currentItems(rm, hub.progress[s.id]).map(x => `${rm.subject} · ${x}`));
  const { ged, month } = gradesFor(s.id, period, hub.grades);
  // 과목별 평균: 학기가 둘이면 같은 과목을 합쳐 한 값
  const yearRows = Object.values(gradeRows(hub.grades, s.id, Number(today().slice(0, 4)), []).reduce<Record<string, { subject: string; xs: number[] }>>((a, r) => {
    (a[r.subject] ||= { subject: r.subject, xs: [] }).xs.push(Number(r.score)); return a;
  }, {})).map(x => ({ subject: x.subject, score: Math.round(x.xs.reduce((a, b) => a + b, 0) / x.xs.length) }));
  return (
    <section>
      <h2>{periodLabel(period)}</h2>
      {!(days.length || rep || now.length || month.length || ged.length || yearRows.length)
        ? <EmptyState size="sm">{q}쿼터 기록이 아직 없습니다.</EmptyState>
        : <nav className="sd-links sd-quarter">
          {days.length > 0 && <Link href="/records/attendance"><span className="sd-q-k">출결</span><span className="sd-q-v">{days.length}일 · 지각 {cnt('지각')} · 결석 {cnt('결석')} · 조퇴 {cnt('조퇴')}</span><span aria-hidden="true">›</span></Link>}
          {rep && <button type="button" onClick={onReport}><span className="sd-q-k">진도 보고서</span><span className="sd-q-v">{rep.status} · 과목 평가 {rep.comments.filter(c => c.text.trim()).length}/{rep.comments.length}</span><span aria-hidden="true">›</span></button>}
          {now.length > 0 && <Link href="/subjects/roadmap"><span className="sd-q-k">배우는 것</span><span className="sd-q-v">{now.join(', ')}</span><span aria-hidden="true">›</span></Link>}
          {/* 쿼터 성장 목표 (오더 AE 다): 이번 쿼터 장의 상태, 누르면 그 학생의 검토 화면 */}
          {kpiSheet && <Link href={`/students/kpi/${encodeURIComponent(s.id)}?period=${period}`}><span className="sd-q-k">성장 목표</span><span className="sd-q-v">{KPI_WORD[kpiSheet.status] || kpiSheet.status}{['승인', '마감 제출', '확정'].includes(kpiSheet.status) ? ` · 달성 ${Math.round((quarterRate(kpiSheet) ?? 0) * 100)}%` : ''}{kpiSheet.changeRequest?.status === '대기' ? ' · 변경 요청' : ''}</span><span aria-hidden="true">›</span></Link>}
          {/* 성적 (오더 AD 가 8): 읽기 전용 요약 — 이 학년도 과목별 평균(100점 환산, 생기부와 같은 식) + 이번 쿼터 평가 수, 누르면 성적 화면 */}
          {(yearRows.length > 0 || month.length > 0 || ged.length > 0) && <Link href="/records/grades"><span className="sd-q-k">성적</span><span className="sd-q-v">{yearRows.length ? yearRows.map(r => `${r.subject} ${r.score}`).join(' · ') : '과목 평균 없음'}{month.length ? ` · 이번 쿼터 평가 ${month.length}건` : ''}{ged.length ? ` · 검정고시 진단 ${ged.length}건` : ''}</span><span aria-hidden="true">›</span></Link>}
        </nav>}
      {/* 진도 보고서가 아직 없으면 쓰러 가는 줄 하나 (재학) */}
      {s.status === '재학' && !rep && <button type="button" className="linklike small" style={{ marginTop: 8 }} onClick={onReport}>{q}쿼터 학습 진도 보고서 열기 ›</button>}
    </section>
  );
}
