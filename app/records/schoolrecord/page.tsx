'use client';
// 학교생활기록부: 학교가 쓰던 학교생활세부사항기록부(학교생활기록부 Ⅱ)의 구성과 문체를 따른다. 모든 학교급에서 쓴다.
// 작성 요령 · 가상 학생 예시는 항목 제목 옆 "?"(기본 접힘). 출결은 늘, 독서 · 교과 성적 · 검정고시는 기록을 처음 만들 때 학생 기록에서 채우고,
// 서술 항목은 AI 초안(OpenAI GPT)으로 시작할 수 있다.
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useHub } from '@/lib/store';
import { schoolYear, gradeLabel, today as todayKst } from '@/lib/rules';
import { pickable } from '@/lib/staff';
import { downloadBlob } from '@/lib/formDocx';
import { EXAMPLE, EXAMPLE_STUDENT, GUIDE, LIMITS, SUBJECT_KINDS, attendanceOf, blankRecord, blankSubject, filledOf, isEmptyRecord, recordTeacher, type Attendance } from '@/lib/schoolRecordModel';
import { useAuth } from '@/lib/auth';
import type { HubState, SchoolRecordDoc, SchoolRecordSubject, SrActivity, SrSubjectKind, Student } from '@/lib/types';
import { PageHead, Badge, ClassFilter, ConfirmDialog, FilterBar, YearSelect } from '@/components/ui';
import { rowLink } from '@/components/ui';
import { toast } from '@/lib/toast';
import { applySync, gedLine, gradeRows, readingRows, syncPlan, takenSubjects, type SyncConflict, type SyncFresh } from '@/lib/schoolRecordFill';
import CellInput from '@/components/CellInput';
import { useFormRoute } from '@/lib/useFormRoute';

const TONE = { 작성중: 'gold', 검토: 'orange', 확정: 'green' } as const;

export default function SchoolRecordPage() {
  const hub = useHub();
  const auth = useAuth();
  const [year, setYear] = useState(schoolYear());
  const [openId, setOpenId] = useState<string | null>(null);
  // 아직 저장하지 않은 초안: 열기만 해서는 저장하지 않고, 처음 고칠 때(RecordSheet up · 기록 반영) 저장된다 (B-08)
  const [draftDoc, setDraftDoc] = useState<SchoolRecordDoc | null>(null);
  const close = () => { setOpenId(null); setDraftDoc(null); };
  const [example, setExample] = useState(false);
  const [cls, setCls] = useState('전체');
  // 목록 ↔ 편집 · 예시: 열 때는 문서 맨 위에서, 목록으로 돌아오면 보던 자리로 (manager 2026-12-07)
  const listY = useRef(0);
  const view = example ? 'example' : openId ? `doc-${openId}` : 'list';
  const prevView = useRef(view);
  useLayoutEffect(() => {
    if (prevView.current === view) return;
    if (prevView.current === 'list') listY.current = window.scrollY;
    window.scrollTo(0, view === 'list' ? listY.current : 0);
    prevView.current = view;
  }, [view]);
  const students = hub.students.filter(s => s.status === '재학' && (cls === '전체' || s.classGroup === cls)).sort((a, b) => b.birthYear - a.birthYear || a.name.localeCompare(b.name)); // 명단 · 출석과 같은 순서(어린 학년부터)
  const docOf = (sid: string, y = year) => hub.schoolRecords.find(r => r.studentId === sid && r.year === y);
  // 처음 만들 때(초안) 한 번만 성적 · 독서록 · 검정고시 합격을 채운다. 그 뒤 지운 줄은 다시 생기지 않고, 다시 넣으려면 "⋯ 다시 가져오기" (check R1)
  const open = (s: Student, y = year) => {
    const cur = docOf(s.id, y);
    if (cur) { setDraftDoc(null); setOpenId(cur.id); return; }
    const d = blankRecord(s.id, y, hub.newId('sr'));
    // 작성 교사 = 처음 연 교직원과 연결된 교사 (머리 표 "담당 교사", 오더 Z)
    const filled: SchoolRecordDoc = { ...d, ...(auth.me?.teacherId ? { writer: auth.me.teacherId } : {}), subjects: gradeRows(hub.grades, s.id, y, []), reading: readingRows(hub.submissions, s.id, y), special: gedLine(hub.gedExams, s.id, y) };
    setDraftDoc(filled);
    setOpenId(filled.id);
  };
  // 저장된 뒤에는 hub의 문서를 본다
  const doc = hub.schoolRecords.find(r => r.id === openId) || (draftDoc && draftDoc.id === openId ? draftDoc : undefined);
  // 한 부 = 화면 전환 양식: 주소에 학생 · 학년도, 브라우저 뒤로 = 목록 (면담 일지와 같은 부품, manager 14:05 반드시 3). 자동 저장이라 묻지 않는다
  useFormRoute({
    open: !!doc && !example, params: doc ? { student: doc.studentId, year: String(doc.year) } : { student: '', year: '' },
    onBack: close,
    onOpen: q => { const s = hub.students.find(x => x.id === q.get('student')); const y = Number(q.get('year')) || year; if (!s) return; setYear(y); open(s, y); },
  });
  if (example) return <ExampleSheet onBack={() => setExample(false)} />;
  if (doc) return <RecordSheet doc={doc} onBack={close} onExample={() => setExample(true)} />;
  // 열어 보기만 해서 생긴 빈 기록(작성중 · 0개 항목)은 미작성으로 센다
  const stateOf = (d?: SchoolRecordDoc) => (!d || isEmptyRecord(d) ? '미작성' : d.status);
  const st = (x: SchoolRecordDoc['status']) => students.filter(s => stateOf(docOf(s.id)) === x).length;

  return (
    <div className="page flat">
      {/* 작성 예시는 편집 화면 "⋯"로, 표는 상태 한 칸 + 줄 누르기. 화면 설명 한 줄은 뺐다 (manager 14:05) */}
      <PageHead title="학교생활기록부" />
      <div className="report-bar">
        <YearSelect value={year} onChange={setYear} years={[schoolYear() + 1, schoolYear(), schoolYear() - 1]} />
        <p className="summary-line"><span>작성중 <b>{st('작성중')}</b></span><span>검토 <b>{st('검토')}</b></span><span>확정 <b>{st('확정')}</b> / {students.length}</span></p>
      </div>
      <FilterBar><ClassFilter value={cls} onChange={setCls} /></FilterBar>
      <div className="table-wrap">
        <table className="t m-rows">
          <thead><tr><th>이름</th><th>반</th><th>학년</th><th>상태</th><th /></tr></thead>
          <tbody>
            {students.map(s => {
              const d = docOf(s.id);
              return (
                <tr key={s.id} {...rowLink(() => open(s))}>
                  <td><b>{s.name}</b></td><td className="small">{s.classGroup}</td><td className="small">{gradeLabel(s.birthYear, year)}</td>
                  <td className="m-end">{d && stateOf(d) !== '미작성' ? <><Badge tone={TONE[d.status]}>{d.status}</Badge>{d.status === '작성중' && <span className="tiny muted"> {filledOf(d)}개 항목</span>}</> : <span className="small muted">미작성</span>}</td>
                  <td className="chev" aria-hidden>›</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** AI에 보낼 자료: 실명은 '학생'으로, 비공개 기록(지도 사유·지도 면담, 제38조)은 넣지 않는다 */
function contextOf(hub: HubState, s: Student, year: number) {
  const y = String(year);
  const anon = (t: string) => t.split(s.name).join('학생');
  const grades = hub.grades.filter(g => g.date.startsWith(y) && g.scores[s.id]).map(g => `- ${g.subject} ${g.kind} ${g.title}: ${g.columns.map(c => `${c} ${g.scores[s.id][c] || ''}`).join(' / ')}`);
  const comments = hub.reports.filter(r => r.studentId === s.id && r.period.startsWith(y)).flatMap(r => r.comments.filter(c => c.text.trim()).map(c => `- [${r.period}] ${c.subject}: ${anon(c.text)}`));
  const talks = hub.records.filter(r => r.studentId === s.id && r.date.startsWith(y) && !r.private && r.type === 'interview').map(r => `- 면담: ${anon(String(r.data.promise || r.data.guidance || ''))}`);
  const merits = hub.records.filter(r => r.studentId === s.id && r.date.startsWith(y) && r.type === 'merit').map(r => `- 상점: ${r.title}`);
  const books = hub.submissions.filter(x => x.studentId === s.id && x.kind === '독서록').map(x => `- 독서: 「${x.title}」${x.author ? `(${x.author})` : ''}${x.content?.thought ? ` — ${anon(x.content.thought).slice(0, 160)}` : ''}`);
  const works = hub.submissions.filter(x => x.studentId === s.id && x.kind !== '독서록').map(x => `- ${x.kind}: ${x.title}`);
  return [`학년: ${gradeLabel(s.birthYear, year)} (${s.classGroup || s.schoolLevel})`, ...grades, ...comments, ...talks, ...merits, ...books, ...works].join('\n') || '기록 없음';
}

type Draft = (section: string, limit: number, existing: string, apply: (t: string) => void) => void;
interface Head { name: string; gender: string; grade: string; classGroup: string; admittedAt: string; teacher: string }

function RecordSheet({ doc: d, onBack, onExample }: { doc: SchoolRecordDoc; onBack: () => void; onExample: () => void }) {
  const hub = useHub();
  const s = hub.students.find(x => x.id === d.studentId)!;
  const auth = useAuth();
  // 작성 교사가 비어 있으면 고치는 교사로 채운다(확정본은 고칠 수 없어 그대로)
  const up = (p: Partial<SchoolRecordDoc>) => hub.saveSchoolRecord({ ...d, ...(!d.writer && auth.me?.teacherId ? { writer: auth.me.teacherId } : {}), ...p, updatedAt: new Date().toISOString() });
  // 출결: "기록 반영"을 누른 때 저장한 값. 예전 기록(저장 값 없음)은 열 때 출석 기록에서 계산 (오더 AD 나 5)
  const liveAtt = attendanceOf(hub, s.id, d.year);
  const att = d.attendance || liveAtt;
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [more, setMore] = useState(false);
  const [guideAll, setGuideAll] = useState(false); // 작성 요령 · 예시는 기본으로 끈다. 항목 제목 옆 "?" 또는 ⋯ 메뉴

  const ctx = useMemo(() => contextOf(hub, s, d.year), [hub, s, d.year]);
  const head: Head = {
    name: s.name, gender: s.gender || '', grade: gradeLabel(s.birthYear, d.year), classGroup: s.classGroup || s.schoolLevel,
    admittedAt: s.admittedAt || '', teacher: recordTeacher(d, s.homeroom, id => hub.teachers.find(t => t.id === id)?.name || ''),
  };

  const draft: Draft = async (section, limit, existing, apply) => {
    setBusy(section); setErr('');
    try {
      const r = await fetch('/api/ai/draft', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ section, limit, context: ctx, existing }) });
      const j = await r.json();
      // 실패하면 위 줄 + 알림(눌렀는데 아무 일도 없어 보이지 않게, check 학적 권장)
      if (!r.ok) { const m = j.error || '초안을 만들지 못했습니다'; setErr(m); toast(`AI 초안: ${m}`, 'error'); } else apply(j.text);
    } catch { setErr('AI 서버에 연결하지 못했습니다'); toast('AI 초안: AI 서버에 연결하지 못했습니다', 'error'); }
    setBusy(null);
  };
  const importGrades = async (file?: File) => {
    if (!file) return;
    setBusy('성적표'); setErr('');
    const fd = new FormData(); fd.append('file', file);
    try {
      const r = await fetch('/api/ai/grades', { method: 'POST', body: fd });
      const j = await r.json();
      if (!r.ok) setErr(j.error);
      else up({ subjects: [...d.subjects, ...(j.rows as { subject: string; score: string; achievement: string; note: string }[]).map(x => ({ ...blankSubject('일반'), subject: x.subject, score: x.score, achievement: x.achievement, note: x.note }))] });
    } catch { setErr('AI 서버에 연결하지 못했습니다'); }
    setBusy(null);
  };
  // 성적 · 독서록 · 검정고시는 기록을 처음 만들 때 채운다(목록의 open). 다시 가져오기는 "⋯" (check 목록 1 A-2 ④)
  // 기록 반영 (오더 AD 나 5): 출결 · 성적 · 독서록 · 검정고시 · 듣는 수업을 한 번에. 바뀌는 것을 먼저 보이고, 손으로 고친 칸은 골라서 덮는다
  const fresh = (): SyncFresh => ({
    attendance: liveAtt, subjects: gradeRows(hub.grades, s.id, d.year, []), reading: readingRows(hub.submissions, s.id, d.year),
    special: gedLine(hub.gedExams, s.id, d.year), taken: takenSubjects(hub.timetable, hub.archives || [], s.id, d.year, todayKst()),
  });
  const [sync, setSync] = useState<null | { f: SyncFresh; summary: string[]; conflicts: SyncConflict[]; chosen: Set<string> }>(null);
  const openSync = () => { const f = fresh(); const pl = syncPlan(d, f); setSync({ f, ...pl, chosen: new Set() }); };
  const [askFinal, setAskFinal] = useState(0); // 빈 서술 항목 수 (확정 확인 창)
  const [noWriter, setNoWriter] = useState(false); // 담당 교사 없이 확정을 누름

  const download = async () => {
    const { schoolRecordDocx } = await import('@/lib/schoolRecord');
    downloadBlob(await schoolRecordDocx(d, head, att), `학교생활기록부_${s.name}_${d.year}.docx`);
  };

  return (
    <div className="page flat">
      <div className="paper-wrap">
        <div className="paper-top sr-top no-print">
          <button className="btn sm" onClick={onBack}>← 목록</button>
          {/* 누구 것인지 위 줄에 (check A-2 ①) */}
          <span className="sr-who"><b>{s.name}</b> · {head.grade} · {d.year}학년도{d.syncedAt && <span className="small muted"> · 기록 반영 {Number(d.syncedAt.slice(5, 7))}/{Number(d.syncedAt.slice(8, 10))}</span>}</span>
          <span style={{ flex: 1 }} />
          {/* 칸에 적으면 바로 저장된다: 머리 오른쪽에 "저장됨" 한 줄 (check 학적 권장) */}
          {d.updatedAt && <span className="small muted sr-saved" aria-live="polite">저장됨 {new Date(d.updatedAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false })}</span>}
          <div className="seg">{(['작성중', '검토', '확정'] as const).map(x => <button key={x} className={d.status === x ? 'on' : ''} onClick={() => {
            // 확정은 Word 발급 기준이라 빈 서술 항목이 있으면 한 번 묻는다 (check 권장)
            const empty = [d.activities.autonomy.text, d.activities.club.text, d.activities.career.text, d.behavior].filter(t => !t.trim()).length;
            // 브라우저 confirm 대신 화면 안 확인 창 (패턴 5-2)
            // 담당 교사가 비어 있으면 확정하지 않고 그 칸 아래 한 줄 + 포커스 (패턴 4-1, check 오더 Z 반드시 2)
            if (x === '확정' && d.status !== '확정' && !d.writer && !head.teacher) { setNoWriter(true); document.querySelector<HTMLSelectElement>('select[name="sr-writer"]')?.focus(); return; }
            if (x === '확정' && d.status !== '확정' && empty) { setAskFinal(empty); return; }
            up({ status: x });
          }}>{x}</button>)}</div>
          {/* 확정하면 다음 할 일은 내려받기: 그때만 주요 버튼으로 꺼낸다 (manager 권장) */}
          {d.status === '확정' && <button className="btn sm primary" onClick={download}>Word 내려받기</button>}
          {askFinal > 0 && <ConfirmDialog title="빈 칸이 있는 채로 확정하시겠습니까?" ok="확정" onClose={() => setAskFinal(0)} onOk={() => { setAskFinal(0); up({ status: '확정' }); }}>
            <p>서술 항목 {askFinal}개가 비어 있습니다. 확정 후에는 수정할 수 없습니다.</p>
          </ConfirmDialog>}
          {/* 기록 반영 (오더 AD 나 5): 확정이면 꺼지고 까닭 한 줄 */}
          <button className="btn sm" onClick={openSync} disabled={d.status === '확정'}>기록 반영</button>
          {d.status === '확정' && <span className="tiny muted">확정을 풀면 반영할 수 있습니다.</span>}
          {sync && (sync.summary.length === 0 && sync.conflicts.length === 0
            ? <ConfirmDialog title="새로 반영할 기록이 없습니다." ok="확인" onOk={() => { up({ syncedAt: new Date().toISOString(), attendance: sync.f.attendance }); setSync(null); }} onClose={() => setSync(null)}>
                <p>출결 · 성적 · 독서록 · 검정고시 · 듣는 수업이 이미 반영되어 있습니다.</p>
              </ConfirmDialog>
            : <ConfirmDialog title="기록을 반영하시겠습니까?" ok="반영" onClose={() => setSync(null)} onOk={() => {
                hub.saveSchoolRecord({ ...applySync(d, sync.f, sync.chosen, new Date().toISOString()), ...(!d.writer && auth.me?.teacherId ? { writer: auth.me.teacherId } : {}), updatedAt: new Date().toISOString() });
                setSync(null); toast('기록을 반영했습니다', 'ok');
              }}>
                {sync.summary.length > 0 && <ul className="sr-sync-list">{sync.summary.map(x => <li key={x}>{x}</li>)}</ul>}
                {sync.conflicts.length > 0 && <>
                  <p className="small">손으로 고친 칸입니다. 새 값으로 바꿀 칸만 골라 주세요.</p>
                  <ul className="sr-sync-list picks">{sync.conflicts.map(c => (
                    <li key={c.key}><label className="check small"><input type="checkbox" checked={sync.chosen.has(c.key)} onChange={e => setSync(v => { if (!v) return v; const n = new Set(v.chosen); if (e.target.checked) n.add(c.key); else n.delete(c.key); return { ...v, chosen: n }; })} /> {c.label}: <span className="muted">{c.from}</span> → <b>{c.to}</b></label></li>
                  ))}</ul>
                </>}
              </ConfirmDialog>)}
          {/* Word · 인쇄 · 요령 · 예시는 "⋯" 하나 (check A-2 ②③④) */}
          <div className="more">
            <button className="btn sm icon" onClick={() => setMore(!more)} aria-label="더보기" aria-expanded={more}>⋯</button>
            {more && (
              <div className="more-menu" onMouseLeave={() => setMore(false)} onClick={() => setMore(false)}>
                <button onClick={download}>Word로 내려받기</button>
                <button onClick={() => window.print()}>인쇄</button>
                <hr />
                <button onClick={() => setGuideAll(!guideAll)}>{guideAll ? '작성 요령 모두 접기' : '작성 요령 · 예시 모두 보기'}</button>
                <button onClick={onExample}>작성 예시 보기 (가상 학생)</button>
                {d.status !== '확정' && <>
                  <hr />
                  <label style={{ cursor: 'pointer' }}>{busy === '성적표' ? '읽는 중…' : '성적표 파일에서 읽기 (AI)'}<input type="file" accept="image/*,application/pdf" hidden onChange={e => { importGrades(e.target.files?.[0]); e.target.value = ''; }} /></label>
                </>}
              </div>
            )}
          </div>
        </div>
        {/* 1 ~ 8 항목 바로가기 (종이 밖 · 인쇄 안 됨, check 학적 권장) */}
        <nav className="sr-jump no-print" aria-label="항목 바로가기">
          {SEC_SHORT.map((t, i) => <a key={t} href={`#sr-sec-${i + 1}`} onClick={e => { e.preventDefault(); document.getElementById(`sr-sec-${i + 1}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}>{i + 1}. {t}</a>)}
        </nav>
        {err && <div className="callout red small no-print" style={{ width: '100%', maxWidth: 900, marginBottom: 8 }}>{err}</div>}
        <Sheet d={d} head={head} att={att} up={p => { if (p.writer) setNoWriter(false); up(p); }} ro={d.status === '확정'} busy={busy} draft={draft} guideAll={guideAll}
          teachers={pickable(hub.teachers, todayKst(), d.writer)} writerErr={noWriter} />
      </div>
    </div>
  );
}

function ExampleSheet({ onBack }: { onBack: () => void }) {
  const zero = { 질병: 0, 미인정: 0, 기타: 0 };
  const att: Attendance = { days: 190, perfect: true, grid: { 결석: zero, 지각: zero, 조퇴: zero, 결과: zero } };
  return (
    <div className="page flat">
      <div className="paper-wrap">
        <div className="paper-top sr-top no-print">
          <button className="btn sm" onClick={onBack}>← 돌아가기</button>
          <div className="callout gold small">가상 학생으로 쓴 작성 예시입니다. 실제 학생 기록이 아닙니다.</div>
        </div>
        <Sheet d={EXAMPLE} head={EXAMPLE_STUDENT} att={att} up={() => {}} ro busy={null} draft={() => {}} example />
      </div>
    </div>
  );
}

/** 기록부 본문. 편집과 예시(읽기 전용)를 같이 그린다 */
function Sheet({ d, head, att, up, ro, busy, draft, guideAll = false, example = false, teachers, writerErr = false }: {
  d: SchoolRecordDoc; head: Head; att: Attendance; up: (p: Partial<SchoolRecordDoc>) => void; ro: boolean;
  busy: string | null; draft: Draft; guideAll?: boolean; example?: boolean;
  teachers?: { id: string; name: string }[]; writerErr?: boolean; // 담당 교사 고르기 (편집할 때만)
}) {
  const a = d.activities;
  const setAct = (k: keyof typeof a, p: Partial<SrActivity>) => up({ activities: { ...a, [k]: { ...a[k], ...p } } });
  // 작성 요령 · 예시: 기본은 접고, 항목 제목 옆 "?"로 그 항목 것만 (예시 화면에는 없다)
  const hint = (k: keyof typeof GUIDE, ex?: ReactNode) => (example ? null : <Hint text={GUIDE[k]} ex={ex} />);
  const sec = { all: guideAll };
  let acc = 0;
  return (
    <div className="paper sr-paper">
      <h1 className="paper-title sr-title">학교생활세부사항기록부</h1>
      <div className="paper-sub">(학교생활기록부 Ⅱ) · {d.year}학년도 · HILS</div>
      <table className="paper-table center sr-head"><thead><tr><th>학년도</th><th>학년</th><th>반</th><th>담당 교사</th></tr></thead>
        <tbody><tr><td>{d.year}</td><td>{head.grade}</td><td>{head.classGroup}</td><td>{!ro && teachers
          ? <><select name="sr-writer" className="input compact no-print" aria-label="담당 교사" aria-invalid={writerErr} value={d.writer || ''} onChange={e => up({ writer: e.target.value || undefined })}>
              <option value="">고르세요</option>{teachers.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
            <span className="only-print">{head.teacher}</span>
            {writerErr && <span className="field-err no-print" role="alert">담당 교사를 고르세요</span>}</>
          : head.teacher}</td></tr></tbody></table>

      <Sec n={1} title="인적·학적사항" {...sec} help={hint('special')}>
        <table className="paper-table"><tbody>
          <tr><th>성명</th><td>{head.name}</td><th>성별</th><td>{head.gender}</td></tr>
          <tr><th>학적사항</th><td colSpan={3}>{head.admittedAt ? `${head.admittedAt.replace(/-/g, '.')}. 입학` : '입학일 없음 (학생 명단에서 입력)'}</td></tr>
          <tr><th>특기사항</th><td colSpan={3}><AutoText value={d.special} onChange={v => up({ special: v })} ro={ro} ph="예) 2027.05.15. 고등학교 졸업학력 검정고시 합격" /></td></tr>
        </tbody></table>
      </Sec>

      <Sec n={2} title="출결상황" note={d.attendance ? "기록 반영 때 출석 기록에서 가져옴" : "출석 기록에서 계산 · 기록 반영을 누르면 저장"}>
        <table className="paper-table center sr-att">
          <thead>
            <tr><th rowSpan={2}>수업일수</th><th colSpan={3}>결석일수</th><th colSpan={3}>지각</th><th colSpan={3}>조퇴</th><th colSpan={3}>결과</th><th rowSpan={2}>특기사항</th></tr>
            <tr>{['결석', '지각', '조퇴', '결과'].flatMap(k => ['질병', '미인정', '기타'].map(c => <th key={k + c}>{c}</th>))}</tr>
          </thead>
          <tbody><tr>
            <td>{att.days}</td>
            {(['결석', '지각', '조퇴', '결과'] as const).flatMap(k => (['질병', '미인정', '기타'] as const).map(c => <td key={k + c}>{att.grid[k][c] || '.'}</td>))}
            <td><CellInput value={d.attendanceNote} onChange={e => up({ attendanceNote: e.target.value })} disabled={ro} placeholder={att.perfect ? '개근' : ''} aria-label="출결 특기사항" /></td>
          </tr></tbody>
        </table>
      </Sec>

      <Sec n={3} title="수상경력" {...sec} help={hint('awards', <Mini rows={EXAMPLE.awards.map(x => `${x.semester}학기 · ${x.name} · ${x.grade} · ${x.date} · ${x.target}`)} />)}>
        <Rows ro={ro} rows={d.awards} onChange={awards => up({ awards })} blank={() => ({ semester: '1', name: '', grade: '', date: '', org: 'HILS', target: '' })}
          cols={[{ k: 'semester', label: '학기', w: 48 }, { k: 'name', label: '수상명' }, { k: 'grade', label: '등급(위)', w: 90 }, { k: 'date', label: '수상연월일', w: 100, ph: '2027.06.18.' }, { k: 'org', label: '수여기관', w: 80 }, { k: 'target', label: '참가대상(참가인원)', w: 130, ph: '중고등학생 (14)' }]} />
      </Sec>

      <Sec n={4} title="자격증 및 인증 취득상황" {...sec} help={hint('certificates')}>
        <Rows ro={ro} rows={d.certificates} onChange={certificates => up({ certificates })} blank={() => ({ kind: '', name: '', number: '', date: '', issuer: '' })}
          cols={[{ k: 'kind', label: '구분', w: 110 }, { k: 'name', label: '명칭 또는 종류' }, { k: 'number', label: '번호 또는 내용', w: 120 }, { k: 'date', label: '취득연월일', w: 100 }, { k: 'issuer', label: '발급기관', w: 110 }]} />
      </Sec>

      <Sec n={5} title="창의적 체험활동상황" {...sec} help={example ? null : <>{hint('activities', <><b>자율활동</b><p>{EXAMPLE.activities.autonomy.text}</p><b>동아리활동</b><p>{EXAMPLE.activities.club.text}</p><b>진로활동</b> (희망분야: {EXAMPLE.activities.career.hope})<p>{EXAMPLE.activities.career.text}</p></>)}{hint('volunteer', <Mini rows={EXAMPLE.volunteer.map(v => `${v.period} · ${v.place} · ${v.content} · ${v.hours}시간`)} />)}</>}>
        <table className="paper-table sr-act">
          <thead><tr><th style={{ width: 92 }}>영역</th><th style={{ width: 56 }}>시간</th><th>특기사항</th></tr></thead>
          <tbody>
            <ActRow label="자율활동" act={a.autonomy} onChange={p => setAct('autonomy', p)} limit={LIMITS.autonomy} ro={ro} busy={busy} draft={draft} section="창의적 체험활동 - 자율활동" />
            <ActRow label="동아리활동" act={a.club} onChange={p => setAct('club', p)} limit={LIMITS.club} ro={ro} busy={busy} draft={draft} section="창의적 체험활동 - 동아리활동"
              top={<label className="sr-inline">동아리 <CellInput value={a.club.club || ''} onChange={e => setAct('club', { club: e.target.value })} disabled={ro} placeholder="예) 독서토론반" /></label>} />
            <ActRow label="진로활동" act={a.career} onChange={p => setAct('career', p)} limit={LIMITS.career} ro={ro} busy={busy} draft={draft} section="창의적 체험활동 - 진로활동"
              top={<label className="sr-inline">희망분야 <CellInput value={a.career.hope || ''} onChange={e => setAct('career', { hope: e.target.value })} disabled={ro} placeholder="예) 교육학" /></label>} />
          </tbody>
        </table>
        <h3 className="sr-sub">&lt;봉사활동 실적&gt;</h3>
        <Rows ro={ro} rows={d.volunteer} onChange={volunteer => up({ volunteer })} blank={() => ({ period: '', place: '(학교)', content: '', hours: '' })}
          cols={[{ k: 'period', label: '일자 또는 기간', w: 190, ph: '2027.03.06. – 2027.06.26.' }, { k: 'place', label: '장소 또는 주관기관명', w: 150, ph: '(학교) / (개인) 기관명' }, { k: 'content', label: '활동내용' }, { k: 'hours', label: '시간', w: 50 }]}
          extra={{ label: '누계시간', w: 60, value: r => { acc += Number(r.hours) || 0; return String(acc); } }} />
      </Sec>

      <Sec n={6} title="교과학습발달상태" {...sec} help={example ? null : <>{hint('subjects')}{hint('detail', <>{EXAMPLE.subjects.filter(x => x.kind === '일반' && x.detail).map((x, i) => <p key={i}>({x.semester}학기) {x.subject}: {x.detail}</p>)}</>)}</>}>
        {SUBJECT_KINDS.map(kind => <SubjectBlock key={kind} kind={kind} d={d} up={up} ro={ro} busy={busy} draft={draft} />)}
      </Sec>

      <Sec n={7} title="독서활동상황" note="처음 만들 때 · 기록 반영 때 독서록에서 가져옴" {...sec} help={hint('reading', <Mini rows={EXAMPLE.reading.map(r => `${r.area} (${r.semester}학기) ${r.books}`)} />)}>
        <Rows ro={ro} rows={d.reading} onChange={reading => up({ reading })} blank={() => ({ area: '공통', semester: '1', books: '' })}
          cols={[{ k: 'area', label: '과목 또는 영역', w: 110, ph: '공통·문학·신앙' }, { k: 'semester', label: '학기', w: 48 }, { k: 'books', label: '독서 활동 상황 (책 제목(지은이), …)', area: true }]} />
      </Sec>

      <Sec n={8} title="행동특성 및 종합의견" {...sec} help={hint('behavior', <p>{EXAMPLE.behavior}</p>)}>
        <TextBox value={d.behavior} onChange={v => up({ behavior: v })} limit={LIMITS.behavior} ro={ro} busy={busy} draft={draft} section="행동특성 및 종합의견" />
      </Sec>
      {!example && <p className="tiny muted no-print">AI 초안은 학생 이름을 &apos;학생&apos;으로 바꾸고 비공개 기록(지도 사유·지도 면담)은 빼고 보냅니다. 초안은 반드시 교사가 사실과 맞는지 확인하고 고칩니다. 글자 수 한도는 해당 학년도 기재요령으로 확인해 주세요.</p>}
    </div>
  );
}

const SEC_SHORT = ['인적·학적', '출결', '수상', '자격증', '창의적 체험', '교과학습', '독서', '행동특성'];

function Sec({ n, title, note, children, help, all }: { n: number; title: string; note?: string; children: ReactNode; help?: ReactNode; all?: boolean }) {
  const [open, setOpen] = useState(false);
  const show = !!help && (open || all);
  return (
    <section className="paper-sec sr-sec" id={`sr-sec-${n}`}>
      <h2>{n}. {title}{note && <span className="tiny muted" style={{ fontWeight: 400, marginLeft: 8 }}>{note}</span>}
        {help && <button type="button" className={`sr-q no-print${show ? ' on' : ''}`} aria-expanded={show} title="작성 요령 · 예시" aria-label={`${title} 작성 요령`} onClick={() => setOpen(!show)}>?</button>}
      </h2>
      {show && help}
      {children}
    </section>
  );
}

/** 작성 요령 + 예시 펼치기 */
function Hint({ text, ex }: { text: string; ex?: ReactNode }) {
  return (
    <div className="sr-hint no-print">
      <span className="sr-hint-tag">작성 요령</span> {text}
      {ex && <details><summary>예시 보기</summary><div className="sr-ex">{ex}</div></details>}
    </div>
  );
}
const Mini = ({ rows }: { rows: string[] }) => <ul>{rows.map((r, i) => <li key={i}>{r}</li>)}</ul>;

/** 줄이 늘면 칸이 따라 커지는 글 칸 */
function AutoText({ value, onChange, ro, ph }: { value: string; onChange: (v: string) => void; ro: boolean; ph?: string }) {
  return <textarea className="sr-auto" rows={Math.max(1, value.split('\n').length)} value={value} onChange={e => onChange(e.target.value)} disabled={ro} placeholder={ph} />;
}

/** 서술 칸: 글자 수, AI 초안 */
function TextBox({ value, onChange, limit, ro, busy, draft, section }: { value: string; onChange: (v: string) => void; limit: number; ro: boolean; busy: string | null; draft: Draft; section: string }) {
  if (ro) return <div className="sr-text">{value || ' '}</div>;
  // 글 길이에 맞춰 칸 높이를 늘린다 (한 줄 약 48자)
  const rows = Math.max(4, value.split('\n').reduce((n, line) => n + Math.max(1, Math.ceil(line.length / 48)), 0) + 1);
  return (
    <>
      <textarea className="paper-area sr" rows={rows} value={value} onChange={e => onChange(e.target.value)} aria-label={section} />
      <div className="sr-foot no-print">
        <span className={value.length > limit ? 'over' : ''}>{value.length} / {limit}자</span>
        {/* AI 초안은 빈 칸일 때만 (check A-2 ⑤) */}
        {!ro && !value.trim() && <button className="btn sm" disabled={!!busy} onClick={() => draft(section, limit, value, onChange)}>{busy === section ? '쓰는 중…' : 'AI 초안'}</button>}
      </div>
    </>
  );
}

function ActRow({ label, act, onChange, limit, ro, busy, draft, section, top }: {
  label: string; act: SrActivity; onChange: (p: Partial<SrActivity>) => void; limit: number; ro: boolean; busy: string | null; draft: Draft; section: string; top?: ReactNode;
}) {
  return (
    <tr>
      <th>{label}</th>
      <td><input className="center" value={act.hours} onChange={e => onChange({ hours: e.target.value })} disabled={ro} inputMode="numeric" aria-label={`${label} 시간`} /></td>
      <td>
        {top}
        <TextBox value={act.text} onChange={v => onChange({ text: v })} limit={limit} ro={ro} busy={busy} draft={draft} section={section} />
      </td>
    </tr>
  );
}

interface Col<T> { k: keyof T & string; label: string; w?: number; ph?: string; area?: boolean }
/** 행을 더하고 빼는 표 (수상·자격증·봉사·독서) */
function Rows<T extends object>({ cols, rows, onChange, ro, blank, extra }: {
  cols: Col<T>[]; rows: T[]; onChange: (rows: T[]) => void; ro: boolean; blank: () => T;
  extra?: { label: string; w?: number; value: (r: T, i: number) => string };
}) {
  const set = (i: number, k: keyof T, v: string) => onChange(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const span = cols.length + (extra ? 1 : 0) + (ro ? 0 : 1);
  return (
    <table className="paper-table sr-rows">
      <thead><tr>{cols.map(c => <th key={c.k} style={c.w ? { width: c.w } : undefined}>{c.label}</th>)}{extra && <th style={{ width: extra.w }}>{extra.label}</th>}{!ro && <th className="no-print" style={{ width: 28 }} />}</tr></thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>
            {cols.map(c => (
              <td key={c.k}>{c.area
                ? <AutoText value={String(r[c.k] ?? '')} onChange={v => set(i, c.k, v)} ro={ro} ph={c.ph} />
                : <CellInput value={String(r[c.k] ?? '')} onChange={e => set(i, c.k, e.target.value)} disabled={ro} placeholder={c.ph} aria-label={c.label} />}</td>
            ))}
            {extra && <td className="center">{extra.value(r, i)}</td>}
            {!ro && <td className="no-print center"><button className="sr-del" title="행 삭제" onClick={() => onChange(rows.filter((_, j) => j !== i))}>×</button></td>}
          </tr>
        ))}
        {rows.length === 0 && <tr><td colSpan={span} className="center muted small">해당 사항 없음</td></tr>}
        {!ro && <tr className="no-print"><td colSpan={span}><button className="linklike small" onClick={() => onChange([...rows, blank()])}>+ 행 추가</button></td></tr>}
      </tbody>
    </table>
  );
}

function SubjectBlock({ kind, d, up, ro, busy, draft }: { kind: SrSubjectKind; d: SchoolRecordDoc; up: (p: Partial<SchoolRecordDoc>) => void; ro: boolean; busy: string | null; draft: Draft }) {
  const idx = d.subjects.map((x, i) => [x, i] as const).filter(([x]) => x.kind === kind);
  if (ro && !idx.length) return null;
  const set = (i: number, p: Partial<SchoolRecordSubject>) => up({ subjects: d.subjects.map((y, j) => (j === i ? { ...y, ...p } : y)) });
  const art = kind === '체육·예술';
  const units = idx.reduce((s, [x]) => s + (Number(x.units) || 0), 0);
  const cols: [keyof SchoolRecordSubject, string, number?][] = art
    ? [['semester', '학기', 44], ['area', '교과', 70], ['subject', '과목'], ['units', '단위수', 54], ['achievement', '성취도', 70], ['note', '비고', 80]]
    : [['semester', '학기', 44], ['area', '교과', 64], ['subject', '과목'], ['units', '단위수', 50], ['score', '원점수/과목평균 (표준편차)', 130], ['achievement', '성취도 (수강자수)', 80], ['rank', kind === '진로 선택' ? '성취도별 분포비율' : '석차등급', kind === '진로 선택' ? 150 : 64], ['note', '비고', 56]];
  const editCol = ro ? 0 : 1;
  return (
    <div className="sr-block">
      <h3 className="sr-sub">&lt;{kind === '일반' ? '일반 과목' : kind === '진로 선택' ? '진로 선택 과목' : '체육·예술'}&gt;</h3>
      <table className="paper-table center sr-rows sr-subj">
        <thead><tr>{cols.map(([k, l, w]) => <th key={k} style={w ? { width: w } : undefined}>{l}</th>)}{!ro && <th className="no-print" style={{ width: 28 }} />}</tr></thead>
        <tbody>
          {idx.map(([x, i]) => (
            <tr key={i}>
              {cols.map(([k]) => <td key={k}><CellInput value={String(x[k] ?? '')} onChange={e => set(i, { [k]: e.target.value })} disabled={ro} aria-label={String(k)} /></td>)}
              {!ro && <td className="no-print"><button className="sr-del" title="과목 삭제" onClick={() => up({ subjects: d.subjects.filter((_, j) => j !== i) })}>×</button></td>}
            </tr>
          ))}
          {!ro && <tr className="no-print"><td colSpan={cols.length + 1} style={{ textAlign: 'left' }}><button className="linklike small" onClick={() => up({ subjects: [...d.subjects, blankSubject(kind)] })}>+ 과목 추가</button></td></tr>}
          {idx.length > 0 && <tr><th colSpan={3}>이수단위 합계</th><td colSpan={cols.length - 3 + editCol}>{units}</td></tr>}
        </tbody>
      </table>
      {idx.length > 0 && (!ro || idx.some(([x]) => x.detail.trim())) && (
        <table className="paper-table sr-detail"><thead><tr><th>세부능력 및 특기사항</th></tr></thead>
          <tbody><tr><td>
            {idx.filter(([x]) => !ro || x.detail.trim()).map(([x, i]) => (
              <div key={i} className="sr-det">
                <div className="sr-det-head">({x.semester || '?'}학기) {x.subject || '과목 이름'}:</div>
                <TextBox value={x.detail} onChange={v => set(i, { detail: v })} limit={LIMITS.detail} ro={ro} busy={busy} draft={draft} section={`교과 세부능력 및 특기사항 - ${x.subject}`} />
              </div>
            ))}
          </td></tr></tbody>
        </table>
      )}
    </div>
  );
}
