'use client';
import Link from 'next/link';
import { Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useHub } from '@/lib/store';
import { useAuth } from '@/lib/auth';
import { can } from '@/lib/permissions';
import { today, guidanceCount, quarterOf, stageFor } from '@/lib/rules';
import InterviewPaper from '@/components/InterviewPaper';
import { fromRequestData, openRequests, readFromRequest } from '@/lib/interviewRequest';
import { useSearchParams } from 'next/navigation';
import { PageHead, Badge, FilterChips, Select, ConfirmDialog } from '@/components/ui';
import { toast } from '@/lib/toast';
import { TOPICS, matchInterview, readInterview } from '@/lib/interviewKind';
import type { InterviewTopic } from '@/lib/types';

type Kind = '전체' | '정기' | '신청' | '지도';
type Topic = '전체' | InterviewTopic;

export default function InterviewsPage() {
  return <Suspense><Interviews /></Suspense>;
}

function Interviews() {
  const hub = useHub();
  const auth = useAuth();
  const [kind, setKind] = useState<Kind>('전체');
  const [topic, setTopic] = useState<Topic>('전체');
  const dirty = useRef(false); // 쓰는 중인 면담 일지에 적어 둔 글이 있는가
  const [askLeave, setAskLeave] = useState(false);
  const leave = () => { dirty.current = false; setWriting(false); setOpenId(null); setFromReq(null); }; // 주제로 거르기 (진로 상담만 모아 보기)
  const params = useSearchParams();
  const [sid, setSid] = useState(params.get('student') || '');
  const [newKind, setNewKind] = useState<'지도' | undefined>(params.get('kind') === '지도' ? '지도' : undefined);
  const [flash, setFlash] = useState('');
  const [fromReq, setFromReq] = useState<string | null>(null); // 학생 자기 평가 · 면담 신청에서 시작한 면담
  const [openId, setOpenId] = useState<string | null>(null);
  const [writing, setWriting] = useState(params.get('new') === '1' || !!params.get('student'));
  const [more, setMore] = useState(false);
  const [pick, setPick] = useState<null | '정기' | '지도'>(null); // 요약 줄에서 누른 "남은 학생" 목록 (check 목록 3 H-2 · 3)
  // 면담 일지는 종이 서식 한 장 = 화면 전환 양식 (오더 U 패턴 1-4, 묶음 2): 열면 주소에 ?form=1 이 붙고,
  // 브라우저 뒤로 = 목록으로. 적어 둔 글이 있으면 그 자리에 머물고 묻는다. 화면의 "목록으로"로 나가면 붙인 주소 한 칸을 되돌린다.
  const pushed = useRef(false);
  const writingRef = useRef(false);
  useEffect(() => {
    writingRef.current = writing;
    const inForm = () => new URLSearchParams(window.location.search).has('form');
    const withForm = () => { const u = new URL(window.location.href); u.searchParams.set('form', '1'); return u.pathname + u.search; };
    if (writing && !inForm()) { window.history.pushState(window.history.state, '', withForm()); pushed.current = true; }
    if (!writing && inForm()) {
      if (pushed.current) { pushed.current = false; window.history.back(); }
      else { const u = new URL(window.location.href); u.searchParams.delete('form'); window.history.replaceState(window.history.state, '', u.pathname + u.search); }
    }
  }, [writing]);
  useEffect(() => {
    const onPop = () => {
      const inForm = new URLSearchParams(window.location.search).has('form');
      // 앞으로 가기로 양식 주소에 돌아오면 양식을 다시 연다(새 양식, check U3 권장 2)
      if (inForm && !writingRef.current) { pushed.current = true; setOpenId(null); setFromReq(null); setWriting(true); return; }
      if (!writingRef.current || inForm) return;
      if (dirty.current) { // 머물고 묻는다: 주소를 다시 양식으로
        const u = new URL(window.location.href); u.searchParams.set('form', '1');
        window.history.pushState(window.history.state, '', u.pathname + u.search); pushed.current = true;
        setAskLeave(true); return;
      }
      pushed.current = false; leave();
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // 목록 ↔ 쓰기: 열면 맨 위, 목록으로 돌아오면 보던 자리 (생기부와 같은 규칙)
  const listY = useRef(0);
  const prevW = useRef(writing);
  useLayoutEffect(() => {
    if (prevW.current === writing) return;
    if (writing) { listY.current = window.scrollY; window.scrollTo(0, 0); } else window.scrollTo(0, listY.current);
    prevW.current = writing;
  }, [writing]);
  const active = hub.students.filter(s => s.status === '재학' || s.status === '체험입학').sort((a, b) => a.name.localeCompare(b.name));
  const q = quarterOf(today());
  const seePrivate = can(auth.me, 'private');
  const mine = auth.me?.teacherId;

  const all = hub.records.filter(r => r.type === 'interview')
    .filter(r => !r.private || seePrivate || (mine && r.author === mine))
    .filter(r => matchInterview(r.data, kind, topic))
    .sort((a, b) => b.date.localeCompare(a.date));
  const openRec = openId ? hub.records.find(r => r.id === openId) : undefined;

  // 담임 계정이면 정기 면담 남음은 내 담임 학생만 (check 권장: 전교생 칩이 두 줄을 채움)
  const myHome = mine && hub.students.some(s => s.homeroom === mine && s.status === '재학');
  const noRegular = hub.students.filter(s => s.status === '재학' && (!myHome || s.homeroom === mine) && !hub.records.some(r => r.studentId === s.id && r.type === 'interview' && r.data.kind === '정기' && quarterOf(r.date) === q && r.date.startsWith(today().slice(0, 4))));
  const pendingGuidance = hub.students.filter(s => s.status === '재학').flatMap(s => {
    const n = guidanceCount(hub.records, s.id);
    if (!n) return [];
    const st = stageFor(n)!;
    const done = hub.records.some(r => r.studentId === s.id && r.type === 'interview' && r.data.kind === '지도' && Number(r.data.step) === st.step);
    return done ? [] : [{ s, st }];
  });

  // 학생이 보낸 자기 평가 · 면담 신청 (아직 면담 전). 담임이면 내 담임 학생 것만
  const myStudents = mine && hub.students.some(s => s.homeroom === mine) ? new Set(hub.students.filter(s => s.homeroom === mine).map(s => s.id)) : null;
  const requests = openRequests(hub.interviewRequests).filter(r => !myStudents || myStudents.has(r.studentId));
  const req = fromReq ? (hub.interviewRequests || []).find(r => r.id === fromReq) : undefined;
  const nameOf = (id: string) => hub.students.find(s => s.id === id)?.name || '';

  return (
    <div className="page flat">
      <PageHead
        title="면담 일지"
        desc="정기 · 신청 · 지도 면담을 남깁니다. 지도 면담은 비공개입니다."
        right={<>
          {!writing && <button className="btn primary" onClick={() => { setOpenId(null); setFlash(''); setWriting(true); }}>+ 새 면담 일지</button>}
          {/* 빈 별지 8 양식은 "⋯" (오더 M 2단계) */}
          <div className="more">
            <button className="btn icon" onClick={() => setMore(!more)} aria-label="더보기" aria-expanded={more}>⋯</button>
            {more && <div className="more-menu" onMouseLeave={() => setMore(false)} onClick={() => setMore(false)}><Link href="/forms/8">빈 양식 (별지 8) · Word</Link></div>}
          </div>
        </>}
      />

      {/* 4차 검수: 큰 숫자 칸 3개 → 요약 한 줄 (목록이 첫 화면 안에 보이게) */}
      {/* 요약과 할 일을 한 줄로 (check 목록 3 H-2 · 3): 수를 누르면 남은 학생, 학생을 누르면 바로 쓰기. 기록 건수는 표가 바로 아래라 뺌 */}
      {!writing && <p className="summary-line iv-summary">
        <span>{myHome ? '내 담임 ' : ''}이번 쿼터 정기 면담 남음 {noRegular.length
          ? <button type="button" className="linklike" aria-expanded={pick === '정기'} onClick={() => setPick(pick === '정기' ? null : '정기')}><b>{noRegular.length}</b>명 {pick === '정기' ? '▴' : '▾'}</button>
          : <b>0</b>}</span>
        <span className={pendingGuidance.length ? 'over' : ''}>지도 면담 대기 {pendingGuidance.length
          ? <button type="button" className="linklike" onClick={() => {
              if (pendingGuidance.length === 1) { setOpenId(null); setFlash(''); setSid(pendingGuidance[0].s.id); setNewKind('지도'); setWriting(true); return; }
              setPick(pick === '지도' ? null : '지도');
            }}><b>{pendingGuidance.length}</b>명{pendingGuidance.length === 1 ? ` · ${pendingGuidance[0].s.name} ${pendingGuidance[0].st.step}단계 쓰기 ›` : pick === '지도' ? ' ▴' : ' ▾'}</button>
          : <b>0</b>}</span>
      </p>}
      {!writing && pick && (
        <div className="row iv-guidance">
          {pick === '정기'
            ? noRegular.map(s => <button key={s.id} className="chip" onClick={() => { setOpenId(null); setFlash(''); setSid(s.id); setNewKind(undefined); setPick(null); setWriting(true); }}>{s.name} 쓰기</button>)
            : pendingGuidance.map(({ s, st }) => <button key={s.id} className="chip" onClick={() => { setOpenId(null); setFlash(''); setSid(s.id); setNewKind('지도'); setPick(null); setWriting(true); }}>{s.name} · 지도 면담 {st.step}단계 쓰기</button>)}
        </div>
      )}
      {requests.length > 0 && !writing && (
        <section className="iv-requests">
          <h2>학생이 보낸 자기 평가 · 면담 신청 <span className="sd-count">{requests.length}</span></h2>
          <ul>{requests.map(r => (
            <li key={r.id}>
              {/* 자기 평가 장은 쿼터 이름으로 ("1쿼터 정기 면담 질문"): 지난 쿼터 것이 남아 있어도 지금 쿼터 것과 구분, 학생 신청 내역의 "면담 신청(정기 · 1쿼터)"와 같은 사실 (manager 13:45) */}
              <div><b>{nameOf(r.studentId)}</b> <span className="tiny muted">{r.kind === '면담 신청' ? '면담 신청(별도)' : `${r.period.slice(0, 4) === today().slice(0, 4) ? '' : `${r.period.slice(0, 4)}학년도 `}${Number(r.period.slice(6))}쿼터 ${r.ask || r.wantDiagnosis ? '정기 면담 질문' : '돌아보기'}`} · {r.createdAt.slice(5, 10).replace('-', '/')}{r.wantDiagnosis ? ` · 추가 진단평가(${r.wantDiagnosis}) 신청` : ''}</span>
                <p className="small clamp-2">{r.kind === '면담 신청' ? r.ask : [r.ask && `질문: ${r.ask}`, r.good && `잘한 것: ${r.good}`, r.hard && `어려운 것: ${r.hard}`].filter(Boolean).join(' / ')}</p></div>
              <button className="btn sm" onClick={() => { setOpenId(null); setSid(r.studentId); setNewKind(undefined); setFromReq(r.id); setWriting(true); }}>면담 쓰기</button>
            </li>
          ))}</ul>
        </section>
      )}

      {writing ? (
        <div className="paper-wrap">
          <div className="paper-top no-print">
            <button className="btn sm" onClick={() => (dirty.current ? setAskLeave(true) : leave())}>← 목록</button>
            {askLeave && <ConfirmDialog title="적어 둔 글이 사라집니다. 목록으로 갈까요?" ok="목록으로" danger onOk={leave} onClose={() => setAskLeave(false)}><p className="small">저장하려면 취소하고 아래 저장 버튼을 누르세요.</p></ConfirmDialog>}
            {flash && <span className="callout gold small">{flash}</span>}
          </div>
          {req && !openRec && <div className="callout small iv-from-req">
            <b>{nameOf(req.studentId)}의 {req.kind}</b>{req.wantDiagnosis ? ` · 추가 진단평가(${req.wantDiagnosis}) 신청` : ''}
            {/* 저장할 때 data.fromRequest로 남는 것과 같은 글만 (쓰는 중 돌아보기는 아직 보낸 것이 아니라 뺀다) */}
            {(() => { const f = fromRequestData(req); return <>
              {f.good && <p>잘한 것: {f.good}</p>}
              {f.hard && <p>어려웠던 것: {f.hard}</p>}
              {f.next && <p>다음 쿼터에 바꿀 것: {f.next}</p>}
              {f.ask && <p>{req.kind === '면담 신청' ? '이야기하고 싶은 것' : '묻고 싶은 것'}: {f.ask}</p>}
            </>; })()}
          </div>}
          {/* 저장된 면담: 그때 학생이 보낸 글 (data.fromRequest) */}
          {openRec && (() => { const f = readFromRequest(openRec.data); return f && <div className="callout small iv-from-req">
            <b>면담 때 학생이 보낸 {f.kind || '글'}</b>{f.wantDiagnosis ? ` · 추가 진단평가(${f.wantDiagnosis}) 신청` : ''}
            {f.good && <p>잘한 것: {f.good}</p>}
            {f.hard && <p>어려웠던 것: {f.hard}</p>}
            {f.next && <p>다음 쿼터에 바꿀 것: {f.next}</p>}
            {f.ask && <p>{f.kind === '면담 신청' ? '이야기하고 싶은 것' : '묻고 싶은 것'}: {f.ask}</p>}
          </div>; })()}
          <InterviewPaper record={openRec} studentId={sid || undefined} key={`${sid}-${newKind || ''}-${fromReq || ''}`} initialKind={req ? (req.kind === '면담 신청' ? '신청' : '정기') : newKind} initialRequester={req?.kind === '면담 신청' ? '학생' : undefined} fromRequest={req && !openRec ? fromRequestData(req) : undefined} onDirty={v => { dirty.current = v; }} onSaved={(m, id) => {
            setFlash(m); setOpenId(id); toast(m, 'ok');
            // 자기 평가 · 면담 신청에서 시작했으면 그 신청을 "면담 완료"로 (학생 화면에 보인다)
            if (req && req.status === '신청') hub.saveInterviewRequest({ ...req, status: '면담 완료', interviewId: id });
          }} />
        </div>
      ) : (
        <div className="table-wrap">
          <div className="toolbar">
            <FilterChips label="종류" options={['전체', '정기', '신청', '지도'] as Kind[]} value={kind} onChange={setKind} />
            <Select label="주제" value={topic} onChange={setTopic} options={[{ value: '전체', label: '전체' }, ...TOPICS.map(t => ({ value: t as Topic, label: t }))]} />
          </div>
          <table className="t">
            <thead><tr><th>날짜</th><th>학생</th><th>구분</th><th>면담자</th><th /></tr></thead>
            <tbody>
              {all.map(r => (
                <tr key={r.id} className="row-link" onClick={() => { setOpenId(r.id); setFlash(''); setWriting(true); }}>
                  <td className="small date">{r.date}</td>
                  <td><b>{hub.students.find(x => x.id === r.studentId)?.name}</b></td>
                  {/* 배지 사이 4 · 배지와 글자 사이 8을 띄어쓰기 대신 한 줄 틀로 (manager 면담 목록, 패턴 6-1) */}
                  <td>{(() => { const m = readInterview(r.data); return <span className="cell-badges"><Badge tone={m.kind === '지도' ? 'red' : m.kind === '신청' ? 'gold' : 'line'}>{m.kind}</Badge>{r.private && <Badge tone="line">비공개</Badge>}{m.kind === '신청' && <span className="small muted">{m.requester || '신청자 미상'}</span>}{m.topics.length > 0 && m.topics.length < 3 && <span className="small muted">{m.kind === '신청' ? '· ' : ''}{m.topics.join(' · ')}</span>}</span>; })()}</td>
                  <td className="small">{hub.teacherName(r.author)}</td>
                  <td className="chev">›</td>
                </tr>
              ))}
              {all.length === 0 && <tr><td colSpan={5} className="empty-cell">아직 면담 일지가 없습니다. 위 오른쪽 “+ 새 면담 일지”로 첫 기록을 남기세요.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
