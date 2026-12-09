'use client';
// 졸업 요건 (제16조·제30조, 별표 2): 졸업 요건 현황(지표, 기록에서 자동 + 교사 기입) · 기준 설정.
// 학생 자료(독서록 · 발표 · 과제 보관)는 따로 화면 /students/materials (오더 AB 2026-12-08). 현황의 자동 지표 칸을 누르면 그 학생의 학생 자료로.
// 교사 기입(성경 읽기 · 암송 · 말씀 적용 · 공동체 역할 · 초 · 중 수료 확인)은 이 표에서만 고친다: 칸을 누르면 그 학생 줄 아래 한 줄(확인 + 메모), 한 번에 하나.
// ?student=<id>&check=<지표>로 들어오면 그 학생 반을 고르고 그 줄을 연다 (학생 자료 요약에서 오는 길)
import Link from 'next/link';
import { Fragment, Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useHub } from '@/lib/store';
import { today, gradeLabel } from '@/lib/rules';
import { TRACK_CLASS, TRACK_LABEL, checkChanges, gradStatus, gradSummary, itemsOf, reviewedThisSemester, semesterOf, trackOf, type GradStatus } from '@/lib/graduation';
import type { GradTrack, Student } from '@/lib/types';
import { PageHead, ArtLink, Badge, ClassFilter, FilterBar, EmptyState, StudentPicker, PageLoading } from '@/components/ui';
import { TeacherCheck, isTeacherKey } from '@/components/GradRecords';
import GradMark, { GradLegend } from '@/components/GradMark';
import { undoToast } from '@/lib/toast';
const TONE: Record<GradStatus, 'green' | 'gold' | 'red' | 'line'> = { 충족: 'green', 진행: 'gold', 미충족: 'red', '해당 없음': 'line' };
/** 현황 표 칸 값: 점 + 짧은 값 한 줄 (check R1). 교사 확인 칸은 점만, 레벨은 지금 레벨만, 수량은 단위 없이 "0/50". 긴 글은 칸 title로 */
function short(key: string, confirm: boolean, detail: string): string {
  if (confirm) return '';
  if (key === 'english' || key === 'math') return detail.split(' / ')[0];
  const m = detail.match(/^(\d+) \/ (\d+)/);
  if (m) return `${m[1]}/${m[2]}`;
  const n = detail.match(/^(\d+)(권|시간) \(기준 미정\)$/);
  if (n) return n[1];
  return detail.length <= 6 ? detail : '';
}
type Tab = '졸업 요건 현황' | '기준 설정';
/** 열린 교사 기입 줄 (표 전체에서 하나) */
type Open = { sid: string; key: string } | null;

export default function GraduationPage() {
  return <Suspense fallback={<PageLoading />}><Graduation /></Suspense>;
}

function Graduation() {
  const hub = useHub();
  const params = useSearchParams();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>('졸업 요건 현황');
  const [cls, setCls] = useState('콜링반');
  const [open, setOpenRaw] = useState<Open>(null);
  // 넘어온 주소(?student=&check=)는 줄을 닫거나 바꾸면 지운다 — 새로 고쳐도 닫은 줄이 다시 열리지 않게 (check AB 권장 3)
  const setOpen = (o: Open) => { setOpenRaw(o); if (qs && (!o || o.sid !== qs || o.key !== qk)) router.replace('/students/graduation', { scroll: false }); };
  // 학생 자료 요약에서 온 길: 그 학생 반을 고르고 그 줄을 연 뒤 보이게
  const qs = params.get('student'), qk = params.get('check');
  useEffect(() => {
    const s = qs ? hub.students.find(x => x.id === qs) : undefined;
    if (!s) return;
    setTab('졸업 요건 현황');
    setCls(s.classGroup || '전체');
    if (qk) setOpenRaw({ sid: s.id, key: qk });
    const h = setTimeout(() => document.getElementById(`grad-row-${s.id}`)?.scrollIntoView({ block: 'center' }), 50);
    return () => clearTimeout(h);
  }, [qs, qk, hub.students]);
  const students = hub.students.filter(s => s.status === '재학' && (cls === '전체' || s.classGroup === cls)).sort((a, b) => a.birthYear - b.birthYear || a.name.localeCompare(b.name));
  return (
    <div className="page wide flat">
      {/* 탭 둘: 졸업 요건 현황 · 기준 설정 (오더 AB). 학생 자료(독서록 · 발표 · 과제)는 생활 · 기록 > 학생 자료 */}
      <PageHead title="졸업 요건" right={<Link className="btn" href="/students/materials">학생 자료</Link>} />
      <div className="tabs">{(['졸업 요건 현황', '기준 설정'] as Tab[]).map(t => <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t}{t === '기준 설정' ? ' (별표 2)' : ''}</button>)}</div>
      {tab === '졸업 요건 현황' && <FilterBar><ClassFilter value={cls} onChange={c => { setCls(c); setOpen(null); }} /></FilterBar>}
      {tab === '졸업 요건 현황' && <StatusTab students={students} open={open} setOpen={setOpen} />}
      {tab === '기준 설정' && <SettingsTab />}
    </div>
  );
}

function StatusTab({ students, open, setOpen }: { students: Student[]; open: Open; setOpen: (o: Open) => void }) {
  const tracks = (['초등', '중등', '고등'] as GradTrack[]).map(t => ({ t, list: students.filter(s => trackOf(s) === t) })).filter(x => x.list.length);
  if (!tracks.length) return <EmptyState>학생이 없습니다</EmptyState>;
  // 범례는 표 위 한 줄, 표(학교급)와 표 사이는 --section-gap (오더 Y)
  return <div className="grad-status">
    <p className="summary-line grad-legend-line"><GradLegend /> 테두리 있는 칸은 눌러서 교사가 확인합니다(교사 기입은 메모도). 숫자 칸을 누르면 그 학생의 학생 자료.</p>
    {/* 웹: 학교급별 표 그대로. 휴대폰(≤760): 학생 고르기로 한 학생씩, 지표는 한 줄에 하나 */}
    <div className="w-only grad-tables">{tracks.map(x => <TrackTable key={x.t} track={x.t} students={x.list} open={open} setOpen={setOpen} />)}</div>
    <GradOne students={tracks.flatMap(x => x.list)} open={open} setOpen={setOpen} />
  </div>;
}

/** 휴대폰 졸업 요건 현황: 학생 고르기(‹ 이름 ▾ ›) + 그 학생의 지표를 세로로. 칸을 누르는 동작은 표와 같다(교사 기입 = 아래 한 줄, 확인 칸 = 바로, 숫자 칸 = 학생 자료) */
function GradOne({ students, open, setOpen }: { students: Student[]; open: Open; setOpen: (o: Open) => void }) {
  const hub = useHub();
  const [sid, setSid] = useState('');
  const s = students.find(x => x.id === (open?.sid || sid)) || students[0];
  if (!s) return null;
  const track = trackOf(s);
  const st = gradStatus(hub, s);
  const sum = gradSummary(hub, s);
  const openHere = open?.sid === s.id && isTeacherKey(open.key, track) ? open.key : null;
  const pick = (id: string) => { setSid(id); setOpen(null); };
  return (
    <div className="m-only grad-one">
      <StudentPicker students={students} value={s.id} onChange={pick} sub={x => { const m = gradSummary(hub, x); return `${m.met}/${m.total}`; }} />
      <div className="grad-one-head">
        <span>{TRACK_LABEL[track]} <span className="tiny muted">{TRACK_CLASS[track]}</span></span>
        <Badge tone={sum.ready ? 'green' : 'gold'}>충족 {sum.met}/{sum.total}</Badge>
      </div>
      <ul className="grad-one-list">
        {itemsOf(track).map(i => (
          <li key={i.key} className={`g-${st[i.key].status}`}>
            <div className="grad-one-row">
              <span className="grad-one-mark"><GradCell hub={hub} s={s} i={i} track={track} openHere={openHere} setOpen={setOpen} /></span>
              <span className="grad-one-label">{i.label}<span className="grad-one-target">{i.target[track]}</span></span>
              <span className="grad-one-detail">{st[i.key].detail}</span>
            </div>
            {openHere === i.key && <TeacherCheck key={`${s.id}-${openHere}`} student={s} k={openHere} onClose={() => setOpen(null)} />}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** 지표 칸 하나(표 · 휴대폰 공통): 누르면 그 칸이 바뀌는 때만 단추, 기록에서 자동으로 정해진 칸은 점 + 까닭(title) */
function GradCell({ hub, s, i, track, openHere, setOpen, withId }: { hub: ReturnType<typeof useHub>; s: Student; i: ReturnType<typeof itemsOf>[number]; track: GradTrack; openHere: string | null; setOpen: (o: Open) => void; withId?: boolean }) {
  const st = gradStatus(hub, s);
  const toggle = (sid: string, key: string, label: string) => {
    const cur = hub.gradChecks[sid]?.[key] || null;
    hub.setGradCheck(sid, key, cur?.done ? null : { done: true, date: today() });
    undoToast(cur?.done ? `${s.name} ${label} 확인을 풀었습니다` : `${s.name} ${label} 확인했습니다`, () => hub.setGradCheck(sid, key, cur));
  };
  return isTeacherKey(i.key, track)
    // 교사 기입: 누르면 이 학생 줄 아래 한 줄(확인 + 메모). 다시 누르거나 다른 칸을 누르면 바뀜 (오더 AB 안 A)
    ? <button className={`grad-cell${openHere === i.key ? ' on' : ''}`} aria-expanded={openHere === i.key} id={withId ? `gc-${s.id}-${i.key}` : undefined} aria-label={`${i.label} 확인 · 메모`}
      onClick={() => setOpen(openHere === i.key ? null : { sid: s.id, key: i.key })} title={`${st[i.key].detail}${hub.gradChecks[s.id]?.[i.key]?.note ? ` · 메모: ${hub.gradChecks[s.id]?.[i.key]?.note}` : ''} · 눌러서 확인 · 메모`}><GradMark status={st[i.key].status} /></button>
    : i.confirm && checkChanges(hub, s, i.key)
    ? <button className="grad-cell" onClick={() => toggle(s.id, i.key, i.label)} title={`${st[i.key].detail} · 눌러서 확인/취소`} aria-label={`${i.label} 확인`}><GradMark status={st[i.key].status} /></button>
    : i.confirm
      ? <span className="grad-cell" title={`기록에서 자동: ${st[i.key].detail}`}><GradMark status={st[i.key].status} /></span>
    : i.key === 'ged' && st.ged.status !== '충족' && checkChanges(hub, s, 'ged_exempt', 'ged')
      ? <button className="grad-cell" onClick={() => toggle(s.id, 'ged_exempt', '이전 학력')} title="입학 전에 이 학력이 있으면 눌러서 '이전 학력 있음'으로 표시" aria-label="이전 학력 표시"><GradMark status={st[i.key].status} /></button>
      : <Link className="grad-cell grad-link" href={`/students/materials?student=${s.id}`} title={`${i.label}: ${st[i.key].detail} · 눌러서 학생 자료`} aria-label={`${i.label} 학생 자료`}><GradMark status={st[i.key].status} /></Link>;
}

function TrackTable({ track, students, open, setOpen }: { track: GradTrack; students: Student[]; open: Open; setOpen: (o: Open) => void }) {
  const hub = useHub();
  const items = itemsOf(track);
  // 칸 누르기 · 알림 되돌리기는 GradCell 한 곳 (check 학적 R1 반드시: 저장돼도 화면이 안 바뀌던 것)
  // 단추는 "점검", 누른 뒤 그 칸은 상태 글 "점검 완료 (4/21)" + 작은 "풀기" (manager 14:05 반드시 6). 누르면 알림 되돌리기
  const review = (sid: string) => {
    const was = hub.gradChecks[sid]?._review || null;
    const on = !reviewedThisSemester(hub, sid, today());
    hub.setGradCheck(sid, '_review', on ? { done: true, date: today() } : null);
    const name = hub.students.find(x => x.id === sid)?.name || '';
    undoToast(on ? `${name} ${sem} 점검을 남겼습니다` : `${name} ${sem} 점검을 풀었습니다`, () => hub.setGradCheck(sid, '_review', was));
  };
  const sem = semesterOf(today()).replace('-', '년 ') + '학기';
  const areas = items.reduce<{ area: string; n: number }[]>((a, i) => { const l = a[a.length - 1]; if (l && l.area === i.area) l.n++; else a.push({ area: i.area, n: 1 }); return a; }, []);
  // 묶음의 첫 칸: 묶음 사이 여백 한 칸 (선 없이, 오더 Y)
  const gstart = new Set(items.filter((i, k) => k === 0 || items[k - 1].area !== i.area).map(i => i.key));
  const gc = (key: string) => (gstart.has(key) ? 'grad-g0' : undefined);
  return (
    <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
      <div className="spread toolbar">
        <h3 style={{ margin: 0 }}>{TRACK_LABEL[track]} <span className="tiny muted">{TRACK_CLASS[track]} · 별표 2</span></h3>
        <span className="tiny muted">{sem} 점검 {students.filter(s => reviewedThisSemester(hub, s.id, today())).length}/{students.length}명</span>
      </div>
      <table className="t grad">
        <thead>
          {/* 영역은 위 묶음 줄 하나, 기준은 칸 값에 있어 머리에서 뺌 (check B-3 ②). 기준 글은 머리에 마우스를 올리면 */}
          <tr className="grad-areas"><th />{areas.map(a => <th key={a.area} colSpan={a.n} className="grad-g0">{a.area}</th>)}<th colSpan={2} className="grad-g0" /></tr>
          <tr><th>학생</th>{items.map(i => <th key={i.key} className={gc(i.key)} title={`${i.target[track]} · 확인: ${i.source}`}>{i.label}</th>)}<th className="grad-g0">충족</th><th>학기 점검</th></tr>
        </thead>
        <tbody>
          {students.map(s => {
            const st = gradStatus(hub, s);
            const sum = gradSummary(hub, s);
            const openHere = open?.sid === s.id && isTeacherKey(open.key, track) ? open.key : null;
            return (
              <Fragment key={s.id}>
              <tr id={`grad-row-${s.id}`} className={openHere ? 'grad-open' : undefined}>
                <td className="nowrap"><Link href={`/students/${s.id}`}><b>{s.name}</b></Link> <span className="tiny muted">{gradeLabel(s.birthYear)}</span></td>
                {items.map(i => (
                  <td key={i.key} className={`g-${st[i.key].status} ${gc(i.key) || ''}`} title={`${i.label}: ${st[i.key].detail} (기준 ${i.target[track]})`}>
                    {/* 누르면 그 칸이 바뀌는 때만 단추. 기록에서 자동으로 정해진 칸은 점 + 까닭(title) (lib/graduation.ts checkChanges, check 학적 R1 반드시) */}
                    <div className="grad-c">
                    <GradCell hub={hub} s={s} i={i} track={track} openHere={openHere} setOpen={setOpen} withId />
                    <span className="grad-sub">{short(i.key, i.confirm, st[i.key].detail) || ''}</span>
                    </div>
                  </td>
                ))}
                <td className="grad-g0"><Badge tone={sum.ready ? 'green' : 'gold'}>{sum.met}/{sum.total}</Badge></td>
                <td className="nowrap">{reviewedThisSemester(hub, s.id, today())
                  ? <><span className="small">점검 완료 ({(hub.gradChecks[s.id]?._review?.date || '').slice(5).replace('-', '/').replace(/^0/, '').replace('/0', '/')})</span> <button className="linklike tiny" onClick={() => review(s.id)}>풀기</button></>
                  : <button className="btn sm" onClick={() => review(s.id)}>점검</button>}</td>
              </tr>
              {/* 열린 교사 기입 한 줄: 칸 너비를 흔들지 않게 안쪽 상자는 너비 0 · 최소 100%(표 너비 계산에 끼지 않음) */}
              {openHere && <tr className="grad-check-row"><td colSpan={items.length + 3}>
                <div className="grad-check-box"><TeacherCheck key={`${s.id}-${openHere}`} student={s} k={openHere}
                  onClose={() => { const k = openHere; setOpen(null); requestAnimationFrame(() => document.getElementById(`gc-${s.id}-${k}`)?.focus()); }} /></div>
              </td></tr>}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function SettingsTab() {
  const hub = useHub();
  const g = hub.gradSettings;
  const set = (t: GradTrack, patch: Partial<typeof g[GradTrack]>) => hub.setGradSettings({ ...g, [t]: { ...g[t], ...patch } });
  return (
    <div className="card" style={{ maxWidth: 1080 }}>
      <p className="small muted" style={{ marginTop: 0 }}>&ldquo;(안)&rdquo;은 확정 전 초안입니다. <ArtLink no={16} /> <ArtLink no={30} /> <Link className="ref" href="/hakchik#bp2">별표 2</Link></p>
      <h3>학교급별 기준 (수량·레벨)</h3>
      <table className="t small m-rows">
        <thead><tr><th>과정</th><th>독서 권수</th><th>영어 최소 레벨</th><th>수학 최소 수준</th><th>봉사 시간</th></tr></thead>
        <tbody>
          {(['초등', '중등', '고등'] as GradTrack[]).map(t => (
            <tr key={t}>
              <td><b>{TRACK_LABEL[t]}</b></td>
              <td data-label="독서"><input className="input compact" type="number" min={0} style={{ width: 80 }} value={g[t].readingCount ?? ''} placeholder="미정" onChange={e => set(t, { readingCount: e.target.value === '' ? null : Number(e.target.value) })} aria-label="독서 권수" /> 권</td>
              <td data-label="영어"><select className="input compact" value={g[t].enMin} onChange={e => set(t, { enMin: e.target.value })} aria-label="영어">{['EN-E', 'EN-MH', 'EN-B', 'EN-A'].map(l => <option key={l}>{l}</option>)}</select></td>
              <td data-label="수학"><select className="input compact" value={g[t].mathMin} onChange={e => set(t, { mathMin: e.target.value })} aria-label="수학">{['초등', 'M-C', 'M-B', 'M-A'].map(l => <option key={l}>{l}</option>)}</select></td>
              <td data-label="봉사">{t === '초등' ? <span className="tiny muted">해당 없음</span> : <><input className="input compact" type="number" min={0} style={{ width: 70 }} value={g[t].volunteerHours ?? ''} placeholder="미정" onChange={e => set(t, { volunteerHours: e.target.value === '' ? null : Number(e.target.value) })} aria-label="봉사 시간" /> 시간</>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3 style={{ marginTop: 18 }}>지표 전체 (별표 2)</h3>
      <table className="t small m-rows">
        <thead><tr><th>영역</th><th>지표</th>{(['초등', '중등', '고등'] as GradTrack[]).map(t => <th key={t}>{TRACK_LABEL[t]}</th>)}<th>확인</th></tr></thead>
        <tbody>{itemsOf('고등').concat(itemsOf('중등').filter(i => !itemsOf('고등').includes(i))).map(i => (
          <tr key={i.key}><td className="muted m-end">{i.area}</td><td className="m-main"><b>{i.label}</b></td>{(['초등', '중등', '고등'] as GradTrack[]).map(t => <td key={t} data-label={TRACK_LABEL[t]}>{i.target[t] ?? <span className="muted">-</span>}</td>)}<td className="tiny muted" data-label="확인">{i.source}</td></tr>
        ))}</tbody>
      </table>
      <p className="small muted">현재 값은 학교장이 확정하기 전의 별표 2 초안입니다. 수량 지표는 학교장이 정해 별표 2에 적고, 바꿀 때는 제5조의 개정 절차를 거쳐 다음 입학생부터 적용합니다 (제16조 제2항, 제6조).</p>
    </div>
  );
}
