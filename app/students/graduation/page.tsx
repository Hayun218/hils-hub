'use client';
// 졸업 요건 (제16조·제30조, 별표 2): 학생 기록(독서록·발표·과제 보관) → 졸업 요건 현황(지표, 기록에서 자동) · 기준 설정
import Link from 'next/link';
import { useState } from 'react';
import { useHub } from '@/lib/store';
import { today, gradeLabel } from '@/lib/rules';
import { TRACK_CLASS, TRACK_LABEL, checkChanges, gradStatus, gradSummary, itemsOf, reviewedThisSemester, semesterOf, trackOf, type GradStatus } from '@/lib/graduation';
import { putFile } from '@/lib/fileStore';
import type { GradTrack, Student, SubmissionKind } from '@/lib/types';
import { PageHead, ArtLink, Badge, ClassFilter, FilterBar } from '@/components/ui';
import GradRecords from '@/components/GradRecords';
import GradMark, { GradLegend } from '@/components/GradMark';
import { readingLogDocx } from '@/lib/readingLog';
import { downloadBlob } from '@/lib/formDocx';
import CellInput from '@/components/CellInput';
import { toast, undoToast } from '@/lib/toast';

const isPdf = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
const KINDS: SubmissionKind[] = ['독서록', '독서 보고서', '포트폴리오', '발표', '진로 탐색 보고서', '진로 계획서', '말씀·기도 노트', '프로젝트 결과물', '실적', '기타'];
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
type Tab = '학생 기록' | '졸업 요건 현황' | '기준 설정'; // 기준 설정은 탭이 아니라 "⋯"에서 연다 (오더 M 2단계)

export default function GraduationPage() {
  const hub = useHub();
  const [tab, setTab] = useState<Tab>('학생 기록');
  const [cls, setCls] = useState('콜링반');
  const [bulk, setBulk] = useState(false); // 여러 학생 파일 한 번에 올리기 (⋯)
  const [more, setMore] = useState(false);
  const students = hub.students.filter(s => s.status === '재학' && (cls === '전체' || s.classGroup === cls)).sort((a, b) => a.birthYear - b.birthYear || a.name.localeCompare(b.name));
  return (
    <div className="page wide flat">
      {/* 단순화 (오더 M 2단계, check 목록 1 B): 설명 한 줄, 탭 둘, 기준 설정 · 여러 파일 올리기는 "⋯" */}
      <PageHead
        title="졸업 요건"
        right={tab === '기준 설정'
          ? <button className="btn" onClick={() => setTab('학생 기록')}>← 돌아가기</button>
          : <div className="more">
            <button className="btn icon" onClick={() => setMore(!more)} aria-label="더보기" aria-expanded={more}>⋯</button>
            {more && <div className="more-menu" onMouseLeave={() => setMore(false)} onClick={() => setMore(false)}>
              <button onClick={() => { setTab('학생 기록'); setBulk(true); }}>여러 파일 한 번에 올리기</button>
              <button onClick={async () => downloadBlob(await readingLogDocx(), 'HILS_독서록_양식.docx')}>빈 독서록 양식 Word</button>
              <hr />
              <button onClick={() => setTab('기준 설정')}>기준 설정 (별표 2)</button>
            </div>}
          </div>}
      />
      {tab !== '기준 설정' && <div className="tabs">{(['학생 기록', '졸업 요건 현황'] as Tab[]).map(t => <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>)}</div>}
      {tab !== '기준 설정' && <FilterBar><ClassFilter value={cls} onChange={setCls} /></FilterBar>}
      {tab === '학생 기록' && bulk && <BulkUpload onClose={() => setBulk(false)} />}
      {tab === '학생 기록' && <GradRecords students={students} />}
      {tab === '졸업 요건 현황' && <StatusTab students={students} />}
      {tab === '기준 설정' && <SettingsTab />}
    </div>
  );
}

function StatusTab({ students }: { students: Student[] }) {
  const tracks = (['초등', '중등', '고등'] as GradTrack[]).map(t => ({ t, list: students.filter(s => trackOf(s) === t) })).filter(x => x.list.length);
  if (!tracks.length) return <div className="card muted">학생이 없습니다</div>;
  // 범례는 표 위 한 줄, 표(학교급)와 표 사이는 --section-gap (오더 Y)
  return <div className="grad-status">
    <p className="summary-line grad-legend-line"><GradLegend /> 테두리 있는 칸은 눌러서 교사가 확인합니다.</p>
    {tracks.map(x => <TrackTable key={x.t} track={x.t} students={x.list} />)}
  </div>;
}

function TrackTable({ track, students }: { track: GradTrack; students: Student[] }) {
  const hub = useHub();
  const items = itemsOf(track);
  // 누를 때마다 알림 되돌리기 (check 학적 R1 반드시: 저장돼도 화면이 안 바뀌던 것)
  const toggle = (sid: string, key: string, label: string) => {
    const cur = hub.gradChecks[sid]?.[key] || null;
    hub.setGradCheck(sid, key, cur?.done ? null : { done: true, date: today() });
    const name = hub.students.find(x => x.id === sid)?.name || '';
    undoToast(cur?.done ? `${name} ${label} 확인을 풀었습니다` : `${name} ${label} 확인했습니다`, () => hub.setGradCheck(sid, key, cur));
  };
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
            return (
              <tr key={s.id}>
                <td className="nowrap"><Link href={`/students/${s.id}`}><b>{s.name}</b></Link> <span className="tiny muted">{gradeLabel(s.birthYear)}</span></td>
                {items.map(i => (
                  <td key={i.key} className={`g-${st[i.key].status} ${gc(i.key) || ''}`} title={`${i.label}: ${st[i.key].detail} (기준 ${i.target[track]})`}>
                    {/* 누르면 그 칸이 바뀌는 때만 단추. 기록에서 자동으로 정해진 칸은 점 + 까닭(title) (lib/graduation.ts checkChanges, check 학적 R1 반드시) */}
                    <div className="grad-c">
                    {i.confirm && checkChanges(hub, s, i.key)
                      ? <button className="grad-cell" onClick={() => toggle(s.id, i.key, i.label)} title={`${st[i.key].detail} · 눌러서 확인/취소`}><GradMark status={st[i.key].status} /></button>
                      : i.confirm
                        ? <span className="grad-cell" title={`기록에서 자동: ${st[i.key].detail}`}><GradMark status={st[i.key].status} /></span>
                      : i.key === 'ged' && st.ged.status !== '충족' && checkChanges(hub, s, 'ged_exempt', 'ged')
                        ? <button className="grad-cell" onClick={() => toggle(s.id, 'ged_exempt', '이전 학력')} title="입학 전에 이 학력이 있으면 눌러서 '이전 학력 있음'으로 표시"><GradMark status={st[i.key].status} /></button>
                        : <span className="grad-cell"><GradMark status={st[i.key].status} /></span>}
                    <span className="grad-sub">{short(i.key, i.confirm, st[i.key].detail) || ''}</span>
                    </div>
                  </td>
                ))}
                <td className="grad-g0"><Badge tone={sum.ready ? 'green' : 'gold'}>{sum.met}/{sum.total}</Badge></td>
                <td className="nowrap">{reviewedThisSemester(hub, s.id, today())
                  ? <><span className="small">점검 완료 ({(hub.gradChecks[s.id]?._review?.date || '').slice(5).replace('-', '/').replace(/^0/, '').replace('/0', '/')})</span> <button className="linklike tiny" onClick={() => review(s.id)}>풀기</button></>
                  : <button className="btn sm" onClick={() => review(s.id)}>점검</button>}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

interface Pending { file: File; studentId: string; kind: SubmissionKind; title: string }

/** 여러 학생 파일 한 번에 올리기: 파일 이름의 학생 이름으로 자동 연결 (예: 홍길동_어린왕자.pdf) */
function BulkUpload({ onClose }: { onClose: () => void }) {
  const hub = useHub();
  const [kind, setKind] = useState<SubmissionKind>('독서록');
  const [pending, setPending] = useState<Pending[]>([]);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState('');
  const all = hub.students.filter(s => s.status === '재학');

  const onFiles = (files: FileList | null) => {
    if (!files) return;
    const next: Pending[] = [...files].map(file => {
      const base = file.name.replace(/\.[^.]+$/, '');
      const s = [...all].sort((a, b) => b.name.length - a.name.length).find(x => base.includes(x.name));
      const title = (s ? base.replace(s.name, '') : base).replace(/^[\s_\-·.]+|[\s_\-·.]+$/g, '').replace(/[_]+/g, ' ') || base;
      return { file, studentId: s?.id || '', kind, title };
    });
    setPending(p => [...p, ...next]);
  };
  const save = async () => {
    setBusy(true);
    const bad = pending.filter(x => x.studentId && x.kind === '포트폴리오' && !isPdf(x.file));
    if (bad.length) { toast(`졸업 포트폴리오는 PDF로 올립니다: ${bad.map(b => b.file.name).join(', ')}`, 'error'); setBusy(false); return; }
    const ok = pending.filter(x => x.studentId);
    for (const p of ok) {
      const fileId = await putFile(p.file);
      hub.saveSubmission({ id: hub.newId('sub'), studentId: p.studentId, kind: p.kind, title: p.title, date: today(), fileId, fileName: p.file.name, ...(p.kind === '발표' ? { presentType: '기타 발표' as const } : {}) });
    }
    setPending(p => p.filter(x => !x.studentId));
    setDone(`${ok.length}개를 학생 기록에 넣었습니다`);
    setBusy(false);
  };

  return (
    <div className="card bulk-card">
      <div className="row">
        <select className="input" value={kind} onChange={e => setKind(e.target.value as SubmissionKind)} aria-label="종류">{KINDS.map(k => <option key={k}>{k}</option>)}</select>
        <label className="btn" style={{ cursor: 'pointer' }}>파일 고르기 (여러 개)<input type="file" multiple hidden onChange={e => { onFiles(e.target.files); e.target.value = ''; }} /></label>
        <span className="tiny muted" style={{ flex: 1 }}>파일 이름에 학생 이름을 넣으면 자동으로 맞춥니다 (예: 홍길동_어린왕자.pdf → 홍길동, 「어린왕자」)</span>
        <button className="btn sm" onClick={onClose}>닫기</button>
      </div>
      {done && <p className="small" style={{ color: 'var(--brand)', margin: '8px 0 0' }}>{done}</p>}
      {pending.length > 0 && (
        <>
          <table className="t small" style={{ marginTop: 10 }}>
            <thead><tr><th>파일</th><th>학생</th><th>종류</th><th>제목 (독서록은 책 제목)</th><th /></tr></thead>
            <tbody>
              {pending.map((p, i) => (
                <tr key={i}>
                  <td className="tiny">{p.file.name}{p.kind === '포트폴리오' && !isPdf(p.file) && <div style={{ color: 'var(--red)' }}>PDF만 올릴 수 있습니다</div>}</td>
                  <td><select className={`input compact${p.studentId ? '' : ' empty'}`} value={p.studentId} onChange={e => setPending(pending.map((x, j) => (j === i ? { ...x, studentId: e.target.value } : x)))} aria-label="학생"><option value="">학생 선택</option>{all.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></td>
                  <td><select className="input compact" value={p.kind} onChange={e => setPending(pending.map((x, j) => (j === i ? { ...x, kind: e.target.value as SubmissionKind } : x)))} aria-label="종류">{KINDS.map(k => <option key={k}>{k}</option>)}</select></td>
                  <td><CellInput className="input compact" style={{ width: '100%' }} value={p.title} onChange={e => setPending(pending.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))} aria-label="제목" /></td>
                  <td><button className="btn sm" onClick={() => setPending(pending.filter((_, j) => j !== i))}>빼기</button></td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="row" style={{ justifyContent: 'flex-end', marginTop: 8 }}>
            {pending.some(p => !p.studentId) && <span className="tiny muted">학생을 고르지 않은 파일은 남겨 둡니다</span>}
            <button className="btn primary" onClick={save} disabled={busy || !pending.some(p => p.studentId)}>{busy ? '올리는 중…' : `${pending.filter(p => p.studentId).length}개 저장`}</button>
          </div>
        </>
      )}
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
      <table className="t small">
        <thead><tr><th>과정</th><th>독서 권수</th><th>영어 최소 레벨</th><th>수학 최소 수준</th><th>봉사 시간</th></tr></thead>
        <tbody>
          {(['초등', '중등', '고등'] as GradTrack[]).map(t => (
            <tr key={t}>
              <td><b>{TRACK_LABEL[t]}</b></td>
              <td><input className="input compact" type="number" min={0} style={{ width: 80 }} value={g[t].readingCount ?? ''} placeholder="미정" onChange={e => set(t, { readingCount: e.target.value === '' ? null : Number(e.target.value) })} aria-label="독서 권수" /> 권</td>
              <td><select className="input compact" value={g[t].enMin} onChange={e => set(t, { enMin: e.target.value })} aria-label="영어">{['EN-E', 'EN-MH', 'EN-B', 'EN-A'].map(l => <option key={l}>{l}</option>)}</select></td>
              <td><select className="input compact" value={g[t].mathMin} onChange={e => set(t, { mathMin: e.target.value })} aria-label="수학">{['초등', 'M-C', 'M-B', 'M-A'].map(l => <option key={l}>{l}</option>)}</select></td>
              <td>{t === '초등' ? <span className="tiny muted">해당 없음</span> : <><input className="input compact" type="number" min={0} style={{ width: 70 }} value={g[t].volunteerHours ?? ''} placeholder="미정" onChange={e => set(t, { volunteerHours: e.target.value === '' ? null : Number(e.target.value) })} aria-label="봉사 시간" /> 시간</>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3 style={{ marginTop: 18 }}>지표 전체 (별표 2)</h3>
      <table className="t small">
        <thead><tr><th>영역</th><th>지표</th>{(['초등', '중등', '고등'] as GradTrack[]).map(t => <th key={t}>{TRACK_LABEL[t]}</th>)}<th>확인</th></tr></thead>
        <tbody>{itemsOf('고등').concat(itemsOf('중등').filter(i => !itemsOf('고등').includes(i))).map(i => (
          <tr key={i.key}><td className="muted">{i.area}</td><td><b>{i.label}</b></td>{(['초등', '중등', '고등'] as GradTrack[]).map(t => <td key={t}>{i.target[t] ?? <span className="muted">-</span>}</td>)}<td className="tiny muted">{i.source}</td></tr>
        ))}</tbody>
      </table>
      <p className="small muted">지금 값은 학교장이 확정하기 전의 별표 2 초안입니다. 수량 지표는 학교장이 정해 별표 2에 적고, 바꿀 때는 제5조의 개정 절차를 거쳐 다음 입학생부터 적용합니다 (제16조 제2항, 제6조).</p>
    </div>
  );
}
