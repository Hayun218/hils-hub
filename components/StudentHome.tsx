'use client';
// 학생 계정 화면 (운영 모드): 본인 것만 본다 (/api/me). 학교 방향 — 자기주도 학습·독서·진로 설계 — 을 학생이 직접 쓰고, 담임이 피드백한다.
// 탭: 홈(졸업 지표·이번 주) · 학습 계획(주간 자기주도) · 독서 · 자료(포트폴리오·실적·발표) · 성적 · 진로 설계.
import { useCallback, useEffect, useState } from 'react';
import type React from 'react';
import { useAuth } from '@/lib/auth';
import type { CareerPlan, CareerTerm, PresentType, StudyPlan, Submission, SubmissionKind } from '@/lib/types';
import { toast } from '@/lib/toast';

type Me = {
  student: { id: string; name: string; classGroup: string; enLevel?: string; mathLevel?: string };
  homeroom: string; track: string;
  indicators: { key: string; area: string; label: string; target: string | null; status: '충족' | '진행' | '미충족' | '해당 없음'; detail: string }[];
  reading: { count: number; target: number | null };
  submissions: (Omit<Submission, 'content'> & { hasContent: boolean })[];
  merits: { id: string; date: string; type: string; title: string; points: number }[];
  grades: { id: string; date: string; subject: string; kind: string; title: string; columns: string[]; score: Record<string, string> }[];
  attendance: Record<string, number>;
  studyPlans: StudyPlan[];
  careerPlan: CareerPlan | null;
};
type Tab = '홈' | '계획' | '기록' | '성장';
const monday = (d = new Date()) => { const x = new Date(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x.toISOString().slice(0, 10); };
const uid = () => Math.random().toString(36).slice(2, 10);

export default function StudentHome() {
  const auth = useAuth();
  const [me, setMe] = useState<Me | null>(null);
  const [err, setErr] = useState('');
  const [tab, setTab] = useState<Tab>('홈');
  const call = useCallback(async (init?: RequestInit) => {
    const t = await auth.token();
    return fetch('/api/me', { ...init, headers: { ...(init?.headers || {}), authorization: `Bearer ${t}` } });
  }, [auth]);
  const load = useCallback(async () => {
    const r = await call();
    const j = await r.json().catch(() => ({}));
    if (!r.ok) setErr(j.error || '불러오지 못했습니다'); else { setMe(j); setErr(''); }
  }, [call]);
  useEffect(() => { load(); }, [load]);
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
        <span className="stu-who">{me ? `${me.student.name} · ${me.student.classGroup}` : auth.me?.name}</span>
        <button className="stu-out" onClick={auth.logout}>로그아웃</button>
      </header>
      <main className="stu-main">
        {err && <div className="stu-block stu-err">{err}</div>}
        {!me && !err && <p className="stu-loading">불러오는 중…</p>}
        {me && <>
          {tab === '홈' && <Home me={me} go={setTab} />}
          {tab === '계획' && <Study me={me} save={p => post({ action: 'study', plan: p })} />}
          {tab === '기록' && <Records me={me} upload={upload} remove={id => post({ action: 'removeSubmission', id })} open={openFile} />}
          {tab === '성장' && <Growth me={me} save={p => post({ action: 'career', plan: p })} />}
        </>}
      </main>
      <nav className="stu-nav" aria-label="학생 메뉴">
        <div className="stu-brand"><img src="/hils-emblem.svg" alt="" /><b>HILS Hub</b></div>
        {TABS.map(t => (
          <button key={t.key} className={tab === t.key ? 'on' : ''} aria-current={tab === t.key ? 'page' : undefined} onClick={() => { setTab(t.key); window.scrollTo(0, 0); }}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={t.icon} /></svg><span>{t.key}</span>
          </button>
        ))}
        <div className="stu-foot">
          <span>{me ? `${me.student.name} · ${me.student.classGroup}` : auth.me?.name}</span>
          <button onClick={auth.logout}>로그아웃</button>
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
];

function Home({ me, go }: { me: Me; go: (t: Tab) => void }) {
  const week = monday();
  const plan = me.studyPlans.find(p => p.week === week);
  const inds = me.indicators.filter(i => i.status !== '해당 없음');
  const met = inds.filter(i => i.status === '충족').length;
  const next = inds.filter(i => i.status !== '충족').slice(0, 3);
  const lastFb = [...me.studyPlans].filter(p => p.feedback).sort((a, b) => b.week.localeCompare(a.week))[0];
  const planState = !plan ? '아직 세우지 않았어요' : plan.reflection ? '돌아보기까지 마쳤어요' : '진행 중이에요';
  const att = me.attendance;
  return (
    <>
      <h1 className="stu-title">{me.student.name}님의 이번 주</h1>

      <section className="stu-block">
        <div className="stu-row-head"><h2>이번 주 계획</h2><span className="stu-meta">{week.slice(5).replace('-', '/')} 주</span></div>
        <p className="stu-lead">{planState}</p>
        {plan?.goals && <p className="stu-quote">{plan.goals.split('\n')[0]}</p>}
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

      {lastFb && <section className="stu-block">
        <div className="stu-row-head"><h2>담임 선생님 피드백</h2><span className="stu-meta">{lastFb.week.slice(5).replace('-', '/')} 주</span></div>
        <p className="stu-body">{lastFb.feedback}</p>
      </section>}

      <section className="stu-block">
        <div className="stu-row-head"><h2>올해 출결</h2>{me.homeroom && <span className="stu-meta">담임 {me.homeroom}</span>}</div>
        <dl className="stu-stats">
          {(['출석', '지각', '조퇴', '결석'] as const).map(k => <div key={k}><dt>{k}</dt><dd className={k !== '출석' && att[k] ? 'warn' : ''}>{att[k] || 0}</dd></div>)}
        </dl>
      </section>
    </>
  );
}

/** 자기주도 학습 주간 계획: 월요일에 목표 · 읽을 책 → 금요일에 돌아보기. 담임 피드백은 읽기만 */
function Study({ me, save }: { me: Me; save: (p: StudyPlan) => Promise<boolean> }) {
  const week = monday();
  const cur = me.studyPlans.find(p => p.week === week);
  const [p, setP] = useState<StudyPlan>(cur || { id: uid(), studentId: me.student.id, week, goals: '', reading: '', reflection: '', updatedAt: '' });
  const [saved, setSaved] = useState('');
  const past = me.studyPlans.filter(x => x.week !== week).sort((a, b) => b.week.localeCompare(a.week));
  const set = (k: 'goals' | 'reading' | 'reflection') => (e: React.ChangeEvent<HTMLTextAreaElement>) => { setSaved(''); setP({ ...p, [k]: e.target.value }); };
  return (
    <>
      <h1 className="stu-title">이번 주 계획</h1>
      <section className="stu-block">
        <Field label="이번 주 목표" help="과목마다 분량과 방법을 적어요. 예: 수학 4단원 개념 → 오답 정리">
          <textarea rows={4} value={p.goals} onChange={set('goals')} placeholder={'수학 4단원 개념 정리\n영어 리딩 Unit 3'} /></Field>
        <Field label="읽을 책" help="책 제목과 분량">
          <textarea rows={2} value={p.reading} onChange={set('reading')} placeholder="어린 왕자 1–5장" /></Field>
        <Field label="돌아보기" help="금요일에: 지킨 것, 못 지킨 것과 이유, 다음 주에 바꿀 것">
          <textarea rows={3} value={p.reflection} onChange={set('reflection')} /></Field>
        <button className="stu-cta" onClick={async () => { if (await save(p)) setSaved('저장했어요'); }} disabled={!p.goals.trim()}>{saved || '저장하기'}</button>
      </section>
      {cur?.feedback && <section className="stu-block">
        <div className="stu-row-head"><h2>담임 선생님 피드백</h2></div>
        <p className="stu-body">{cur.feedback}</p>
      </section>}
      {past.length > 0 && <section className="stu-block">
        <div className="stu-row-head"><h2>지난 계획</h2><span className="stu-meta">{past.length}주</span></div>
        <ul className="stu-rows">{past.map(x => (
          <li key={x.id} className="stack"><b>{x.week.slice(5).replace('-', '/')} 주</b>
            <p className="stu-body">{x.goals}</p>
            {x.reflection && <p className="stu-sub">돌아보기 · {x.reflection}</p>}
            {x.feedback && <p className="stu-fb">{x.feedback}</p>}</li>
        ))}</ul>
      </section>}
    </>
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
  const list = me.submissions.filter(x => kinds.includes(x.kind)).sort((a, b) => b.date.localeCompare(a.date));
  const reading = kinds[0] === '독서록';
  const add = async () => {
    const fd = new FormData();
    fd.append('kind', kind); fd.append('title', t); fd.append('url', url); fd.append('date', new Date().toISOString().slice(0, 10));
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
        <div className="stu-row-head"><h2>{reading ? '읽은 책' : '올린 자료'}</h2><span className="stu-meta">{list.length}{reading ? '권' : '개'}</span></div>
        {list.length ? <ul className="stu-rows">{list.map(x => (
          <li key={x.id}>
            <div><b>{reading ? x.title : x.title}</b><small>{x.date.slice(5).replace('-', '/')}{!reading && ` · ${x.kind === '발표' ? x.presentType : x.kind}`}{x.by !== 'student' && ' · 선생님이 올림'}</small></div>
            <span className="stu-acts">
              {x.fileId && <button onClick={() => open(x)}>파일</button>}
              {x.url && <a href={x.url} target="_blank" rel="noreferrer">링크</a>}
              {x.by === 'student' && <button className="del" onClick={() => { if (confirm(`'${x.title}'을 지울까요?`)) remove(x.id); }}>지우기</button>}
            </span>
          </li>
        ))}</ul> : <p className="stu-empty">{reading ? '첫 독서록을 올려 보세요.' : '아직 올린 자료가 없어요.'}</p>}
      </section>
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
        ))}</ul> : <p className="stu-empty">저장하면 담임 선생님이 읽고 피드백을 남겨요.</p>}
      </section>
    </>
  );
}
