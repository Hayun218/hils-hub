'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { useHub } from '@/lib/store';
import type { RecordType, Student } from '@/lib/types';
import {
  DEMO_TODAY, QUARTER_LABEL, age, demeritsInQuarter, gradeLabel,
  guidanceCount, meritsInQuarter, quarterOf, stageFor,
} from '@/lib/rules';
import { PageHead, Badge, StatusBadge, ArtLink } from '@/components/ui';
import StudentEdit from '@/components/StudentEdit';
import StudentTop, { AdmissionDocs } from '@/components/StudentFlow';
import GedPanel from '@/components/GedPanel';
import { TYPE_LABEL, RecordItem } from '@/components/RecordForms';
import { useOpenReport } from '@/components/useOpenReport';
import { periodOf, gradesFor, periodLabel } from '@/lib/reports';
import { currentItems } from '@/lib/roadmaps';


export default function StudentPage() {
  const { id } = useParams<{ id: string }>();
  const hub = useHub();
  const s = hub.students.find(x => x.id === id);
  const [filter, setFilter] = useState<RecordType | '전체'>('전체');
  const [admitting, setAdmitting] = useState(false);
  const [editing, setEditing] = useState(false);

  const openReport = useOpenReport(periodOf(DEMO_TODAY));
  const records = useMemo(() => hub.records.filter(r => r.studentId === id).sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)), [hub.records, id]);
  if (!s) return <div className="page flat"><PageHead back={{ href: '/students', label: '학생 명단' }} title="학생을 찾을 수 없습니다" desc="명단에서 빠졌거나 주소가 바뀌었습니다. 학생 명단에서 다시 찾아 주세요." /></div>;

  const q = quarterOf(DEMO_TODAY);
  const merits = meritsInQuarter(hub.records, s.id, q);
  const demerits = demeritsInQuarter(hub.records, s.id, q);
  const gCount = guidanceCount(hub.records, s.id);
  const stage = stageFor(gCount);
  const readings = records.filter(r => r.type === 'reading').length;
  const shown = filter === '전체' ? records : records.filter(r => r.type === filter);


  // 학생 상세 (4차 검수 2026-12-03): 머리 → 여정 → 요약 한 줄 → [왼쪽 학생 기록 | 오른쪽 이번 쿼터 · 바로 가기 · 학적 · 검정고시].
  // 기록이 먼저 보이게 왼쪽 넓은 칸에 두고, 입학 서류는 학적 안의 줄로 옮겼다. 주요(deep) 버튼은 입학 처리 하나뿐.
  const links: [string, string][] = s.status === '체험입학'
    ? [[`/forms/2?new=1&student=${s.id}`, '체험 입학 진단 (별지 2)']]
    : [[`/records/interviews?new=1&student=${s.id}`, '면담 일지 쓰기'], [`/records/life?student=${s.id}`, '상점 · 벌점'],
       [`/records/life?sheet=incident&student=${s.id}`, '생활 · 훈육 기록지'], ['/records/grades', '성적'], ['/records/attendance', '출석']];
  return (
    <div className="page flat">
      <PageHead
        back={{ href: '/students', label: '학생 명단' }}
        title={s.name}
        desc={<>{gradeLabel(s.birthYear)}{gradeLabel(s.birthYear).startsWith('만') ? '' : ` · ${age(s.birthYear)}세`} · {s.schoolLevel} · {s.boarding ? '기숙' : '통학'} · 담임 {hub.teacherName(s.homeroom)}</>}
        right={<>
          <StatusBadge s={s.status} />
          {s.status === '문의' && <button className="btn" onClick={() => hub.updateStudent(s.id, { status: '체험입학' })}>체험 입학 시작</button>}
          {s.status === '체험입학' && <button className="btn primary" onClick={() => setAdmitting(true)}>입학 처리</button>}
          <button className="btn" onClick={() => setEditing(true)}>정보 수정</button>
        </>}
      />

      <StudentTop s={s} />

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
            <select className="input" value={filter} onChange={e => setFilter(e.target.value as RecordType | '전체')} aria-label="기록 종류">
              <option value="전체">전체</option>
              {(Object.keys(TYPE_LABEL) as RecordType[]).map(t => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
            </select>
          </div>
          <ul className="timeline">
            {shown.map(r => <RecordItem key={r.id} r={r} />)}
          </ul>
          {shown.length === 0 && <p className="sd-empty">아직 기록이 없습니다. 면담 · 상점 · 벌점 · 독서 기록이 여기에 날짜순으로 모입니다.</p>}
        </section>

        <aside className="sd-side">
          {s.status !== '문의' && <QuarterSummary s={s} />}

          <section>
            <h2>바로 가기</h2>
            <nav className="sd-links">
              {links.map(([href, label]) => <Link key={label} href={href}>{label}<span aria-hidden="true">›</span></Link>)}
              {s.status === '재학' && <button type="button" onClick={() => openReport(s)}>{q}쿼터 진도 보고서<span aria-hidden="true">›</span></button>}
            </nav>
          </section>

          <section>
            <h2>학적</h2>
            <AdmissionDocs s={s} />
            <dl className="sd-dl">
              <dt>보호자</dt><dd>{[s.guardian, s.guardianPhone].filter(Boolean).join(' · ') || <span className="muted">-</span>}</dd>
              <dt>레벨</dt><dd>영어 {s.enLevel || '-'} · 수학 {s.mathLevel || '-'}</dd>
              <dt>기록 동의</dt><dd>{s.consent ? <Badge tone="green">동의</Badge> : <Badge tone="red">미동의</Badge>} <ArtLink no={28} /></dd>
              <dt>전자기기</dt><dd>{s.devicesSubmitted ? <Badge tone="green">제출</Badge> : <Badge tone="line">미제출</Badge>} <ArtLink no={31} /></dd>
              {s.admittedAt && <><dt>입학일</dt><dd>{s.admittedAt}</dd></>}
              {s.status === '퇴교' && <><dt>퇴교</dt><dd>{s.leaveType || '-'} · {s.statusDate || ''} · {s.statusReason || ''}</dd></>}
              {s.note && <><dt>비고</dt><dd style={{ whiteSpace: 'pre-wrap' }}>{s.note}</dd></>}
            </dl>
          </section>

          <GedPanel s={s} />
        </aside>
      </div>

      {admitting && <AdmitModal s={s} onClose={() => setAdmitting(false)} />}
      {editing && <StudentEdit s={s} onClose={() => setEditing(false)} />}
    </div>
  );
}

const LEVELS: Record<string, string[]> = { 영어: ['EN-E', 'EN-MH', 'EN-B', 'EN-A'], 수학: ['초등', 'M-C', 'M-B', 'M-A'] };

function AdmitModal({ s, onClose }: { s: Student; onClose: () => void }) {
  const hub = useHub();
  const [consent, setConsent] = useState(false);
  const [devices, setDevices] = useState(false);
  const [en, setEn] = useState(s.schoolLevel === '초등' ? 'EN-E' : 'EN-MH');
  const [math, setMath] = useState(s.schoolLevel === '초등' ? '초등' : 'M-C');
  const ok = consent && devices;
  const admit = () => {
    hub.updateStudent(s.id, { status: '재학', consent, devicesSubmitted: devices, enLevel: en, mathLevel: math, admittedAt: DEMO_TODAY });
    hub.addRecord({ studentId: s.id, type: 'level', date: DEMO_TODAY, title: `입학 레벨 확정 영어 ${en} · 수학 ${math}`, author: s.homeroom, private: false, data: { subject: '영어·수학', from: '', to: `${en} / ${math}` } });
    onClose();
  };
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <h2>{s.name} 입학 처리</h2>
        <p className="small muted" style={{ marginTop: 0 }}>교사회 심사(별지 2)를 마친 뒤 진행합니다. <ArtLink no={28} /></p>
        <div className="stack">
          <label className="check"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} /> 학생 기록 수집·이용 동의서를 받았다 (제28조 제4항)</label>
          <label className="check"><input type="checkbox" checked={devices} onChange={e => setDevices(e.target.checked)} /> 전자기기를 제출받아 잠금 보관했다 (제31조 제2항)</label>
          <div className="grid g2">
            <label className="field">영어 레벨<select value={en} onChange={e => setEn(e.target.value)}>{LEVELS.영어.map(l => <option key={l}>{l}</option>)}</select></label>
            <label className="field">수학 레벨<select value={math} onChange={e => setMath(e.target.value)}>{LEVELS.수학.map(l => <option key={l}>{l}</option>)}</select></label>
          </div>
        </div>
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 18 }}>
          <button className="btn" onClick={onClose}>취소</button>
          <button className="btn primary" onClick={admit} disabled={!ok}>재학으로 전환</button>
        </div>
      </div>
    </div>
  );
}

/** 이번 쿼터 요약: 출결, 진도 보고서, 로드맵에서 지금 배우는 것, 성적 */
function QuarterSummary({ s }: { s: Student }) {
  const hub = useHub();
  const period = periodOf(DEMO_TODAY);
  const q = quarterOf(DEMO_TODAY);
  const days = Object.entries(hub.attendance).filter(([d, v]) => v[s.id] && quarterOf(d) === q && d.startsWith(DEMO_TODAY.slice(0, 4)));
  const cnt = (st: string) => days.filter(([, v]) => v[s.id].status === st).length;
  const rep = hub.reports.find(r => r.studentId === s.id && r.period === period);
  const now = hub.roadmaps.flatMap(rm => currentItems(rm, hub.progress[s.id]).map(x => `${rm.subject} · ${x}`));
  const { ged, month } = gradesFor(s.id, period, hub.grades);
  return (
    <section>
      <h2>{periodLabel(period)}</h2>
      <dl className="sd-dl">
        <dt>출결</dt><dd>{days.length ? `${days.length}일 기록 · 지각 ${cnt('지각')} · 결석 ${cnt('결석')} · 조퇴 ${cnt('조퇴')}` : <span className="muted">기록 없음</span>}</dd>
        <dt>진도 보고서</dt><dd>{rep ? `${rep.status} · 과목 평가 ${rep.comments.filter(c => c.text.trim()).length}/${rep.comments.length}` : <span className="muted">아직 없음</span>}</dd>
        <dt>배우는 것</dt><dd>{now.length ? now.join(', ') : <span className="muted">교과 로드맵 진도 없음</span>}</dd>
        <dt>평가</dt><dd>{month.length ? month.map(g => `${g.subject} ${g.title} ${g.columns.map(c => g.scores[s.id]?.[c]).filter(Boolean).join('/')}`).join(' · ') : <span className="muted">이번 쿼터 성적 없음</span>}{ged.length ? ` · 검정고시 진단 ${ged.length}회` : ''}</dd>
      </dl>
    </section>
  );
}
