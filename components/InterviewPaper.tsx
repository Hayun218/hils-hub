'use client';
// 면담 일지 (별지 8)를 A4 한 장처럼 쓴다. 제목·지도 단계는 자동, 지도 면담은 비공개 (제38조).
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useHub } from '@/lib/store';
import { useAuth } from '@/lib/auth';
import { today, guidanceCount, interviewTitle, stageFor } from '@/lib/rules';
import type { InterviewKind, InterviewTopic, StudentRecord } from '@/lib/types';
import { INTERVIEW_KINDS, TOPICS, defaultTopics, interviewData, readInterview, type Requester } from '@/lib/interviewKind';
import { ArtLink } from './ui';
import CellInput from './CellInput';
import { defaultTeacher, optionLabel, pickable } from '@/lib/staff';
import { today as todayKst } from '@/lib/rules';
import { homeroomAuthors, hrText } from '@/lib/homeroom';

const SUBJECTS = ['국어', '영어', '수학', '사고력·독서', '영성', '기초교과'];

interface Draft { studentId: string; kind: InterviewKind; topics: InterviewTopic[]; requester: Requester; subject: string; date: string; author: string; place: string; story: string; guidance: string; promise: string; follow: string }

// 예전 "학습" 기록은 신청 + 주제 교과로 읽어 연다 (저장하면 새 값으로, lib/interviewKind.ts)
const fromRecord = (r: StudentRecord): Draft => { const m = readInterview(r.data); return {
  studentId: r.studentId, kind: m.kind, topics: m.topics, requester: m.requester || '교사', subject: m.subject || '', date: r.date, author: r.author,
  place: String(r.data.place || ''), story: String(r.data.story || ''), guidance: String(r.data.guidance || r.data.summary || ''), promise: String(r.data.promise || ''), follow: String(r.data.follow || ''),
}; };

export default function InterviewPaper({ record, studentId, initialKind, initialRequester, fromRequest, onSaved, onDirty }: { record?: StudentRecord; studentId?: string; initialKind?: InterviewKind; initialRequester?: Requester; fromRequest?: Record<string, string>; onDirty?: (dirty: boolean) => void; onSaved: (msg: string, id: string) => void }) {
  const hub = useHub();
  const auth = useAuth();
  const blank = (): Draft => ({ studentId: studentId || '', kind: initialKind || '정기', topics: defaultTopics(initialKind || '정기'), requester: initialRequester || '교사', subject: '', date: today(), author: defaultTeacher(hub.teachers, todayKst(), auth.me?.teacherId, ...homeroomAuthors(hub.students.find(x => x.id === studentId), hub.teachers)), place: '', story: '', guidance: '', promise: '', follow: '' });
  const [d, setD] = useState<Draft>(record ? fromRecord(record) : blank());
  const base = useRef<Draft>(d); // 연 때(또는 저장한 때)의 글: 이것과 다르면 "적어 둔 글이 있음"
  useEffect(() => { const x = record ? fromRecord(record) : blank(); base.current = x; setD(x); }, [record?.id, studentId]); // eslint-disable-line react-hooks/exhaustive-deps
  // 적어 둔 글이 있는지 알린다 (목록으로 · 새로 고침 · 창 닫기 때 묻는다 — check 오더 U 학생 8: 묻지 않고 사라짐)
  const dirty = (['story', 'guidance', 'promise', 'follow', 'place'] as const).some(k => d[k] !== base.current[k]);
  useEffect(() => { onDirty?.(dirty); }, [dirty]); // eslint-disable-line react-hooks/exhaustive-deps
  // 양식을 열면 첫 칸으로 포커스 (check 1차 (10), 패턴 3-1): 학생이 정해져 있으면 "학생의 이야기", 아니면 학생 고르기
  useEffect(() => {
    const t = window.setTimeout(() => (studentId || record ? storyRef.current : studentRef.current)?.focus({ preventScroll: true }), 0);
    return () => window.clearTimeout(t);
  }, [record?.id, studentId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);
  const set = (p: Partial<Draft>) => setD(x => ({ ...x, ...p }));

  const s = hub.students.find(x => x.id === d.studentId);
  const count = s ? guidanceCount(hub.records, s.id) : 0;
  const st = stageFor(count);
  const lastInc = s && hub.records.filter(r => r.studentId === s.id && r.type === 'incident').sort((a, z) => z.date.localeCompare(a.date))[0];
  const step = record?.data.step ? Number(record.data.step) : st?.step || 1;
  const reason = String(record?.data.reason || lastInc?.data.reason || '사유');
  const title = s ? interviewTitle(d.kind, s.name, d.date, { step, reason, topics: d.topics }) : `${d.kind} 면담 일지`; // 학생 전에는 명사 제목 — "학생을 고르세요"는 칸 아래 한 곳만 (check U1 권장 6, 패턴 4-2)
  const lockedGuidance = !!record && readInterview(record.data).kind === '지도'; // 저장된 지도 면담: 종류 고정 (비공개가 풀리는 길을 막는다)
  const pickKind = (k: InterviewKind) => set({ kind: k, topics: k === d.kind ? d.topics : defaultTopics(k) }); // 정기로 바꾸면 주제 셋 다 다시 체크
  // 주제는 누른 순서와 상관없이 늘 교과 · 생활 · 진로 순 (제목 · 목록 · Word 같은 순서, 패턴 6-2)
  const toggleTopic = (t: InterviewTopic) => set({ topics: TOPICS.filter(x => (x === t ? !d.topics.includes(t) : d.topics.includes(x))) });
  const students = hub.students.filter(x => x.status === '재학' || x.status === '체험입학').sort((a, b) => a.name.localeCompare(b.name));
  const auto = (el: HTMLTextAreaElement | null) => { if (el) { el.style.height = 'auto'; el.style.height = `${Math.max(el.scrollHeight, 120)}px`; } };
  // 지도 면담은 지도 사유(별지 4)가 생긴 뒤 그 단계에 맞춰 한다 (제33조 제2항·제3항)
  const noReason = d.kind === '지도' && !st && !record;
  // 막힘 규칙 (오더 U 패턴 4, check 1차 (9)): 빠진 칸(학생 · 이야기나 권면)이면 단추는 늘 눌리고 그 칸 아래 한 줄 + 첫 빈 칸 포커스.
  // 할 수 없는 일(지도 사유 없는 지도 면담)만 단추를 끄고, 까닭은 양식 안 "지도 단계" 줄이 말한다
  const [errs, setErrs] = useState<{ field: 'student' | 'body'; msg: string }[]>([]);
  const studentRef = useRef<HTMLSelectElement>(null);
  const storyRef = useRef<HTMLTextAreaElement | null>(null);
  const errFor = (f: 'student' | 'body') => errs.filter(x => x.field === f).map(x => <p key={f} className="field-err no-print" role="alert">{x.msg}</p>);
  const clearErr = (f: 'student' | 'body') => setErrs(e => e.filter(x => x.field !== f));

  const save = () => {
    if (noReason) return;
    const miss: { field: 'student' | 'body'; msg: string }[] = [];
    if (!s) miss.push({ field: 'student', msg: '학생을 골라 주세요.' });
    if (!d.story.trim() && !d.guidance.trim()) miss.push({ field: 'body', msg: '학생의 이야기나 교사의 권면과 지도를 적어 주세요.' });
    if (miss.length || !s) { setErrs(miss); (miss[0].field === 'student' ? studentRef.current : storyRef.current)?.focus(); return; }
    setErrs([]);
    const data = { ...interviewData(d), ...(d.kind === '지도' ? { step, reason } : {}), place: d.place, story: d.story, guidance: d.guidance, promise: d.promise, follow: d.follow };
    if (record) {
      hub.updateRecord(record.id, { studentId: s.id, date: d.date, title, author: d.author, private: d.kind === '지도', data });
      base.current = d;
      onSaved(`저장했습니다: ${title}`, record.id);
    } else {
      // 학생이 보낸 자기 평가 · 면담 신청에서 시작했으면 그 글을 기록에 같이 남긴다 (오더 Q, 나중에 학생이 고쳐도 면담 때 본 글이 남게)
      const [r] = hub.addRecord({ studentId: s.id, type: 'interview', date: d.date, title, author: d.author, private: d.kind === '지도', data: fromRequest && d.kind !== '지도' ? { ...data, fromRequest: JSON.stringify(fromRequest) } : data });
      onSaved(`면담 일지를 저장했습니다: ${title}${d.kind === '지도' ? ' (비공개)' : ''}`, r.id);
      const x = blank(); base.current = x; setD(x);
    }
  };

  return (
    <div className="paper">
      <div className="paper-no">별지 8</div>
      <h1 className="paper-title">면 담 일 지</h1>
      <div className="paper-sub">{title}</div>

      <table className="paper-table">
        <tbody>
          <tr>
            <th>학생</th>
            <td>
              <select ref={studentRef} value={d.studentId} onChange={e => { set({ studentId: e.target.value }); clearErr('student'); }} aria-label="학생" aria-invalid={errs.some(x => x.field === 'student')}>
                <option value="">선택</option>
                {students.map(x => <option key={x.id} value={x.id}>{x.name}{guidanceCount(hub.records, x.id) ? ` · 지도 ${guidanceCount(hub.records, x.id)}건` : ''}</option>)}
              </select>
              {errFor('student')}
            </td>
            <th>구분</th>
            <td>
              <div className="paper-choices">
                {lockedGuidance ? <span className="small">지도 <span className="muted no-print">· 지도 면담은 종류를 바꿀 수 없습니다. 잘못 적었으면 지우고 다시 적어 주세요.</span></span> : INTERVIEW_KINDS.map(k => (
                  <button key={k} type="button" className={d.kind === k ? 'on' : ''} onClick={() => pickKind(k)} title={k === '지도' ? '지도 사유(별지 4)가 있을 때 그 단계에 맞춰 하는 면담 (제33조)' : k === '신청' ? '학생이나 교사가 따로 청한 면담' : hrText('쿼터마다 하는 담임 개별 면담 (제35조)', '쿼터마다 하는 개별 면담 (제35조)')}>{k}</button>
                ))}
                {d.kind === '신청' && <select value={d.requester} onChange={e => set({ requester: e.target.value as Requester })} aria-label="신청한 사람">
                  <option value="학생">학생이 신청</option><option value="교사">교사가 신청</option>
                </select>}
              </div>
            </td>
          </tr>
          {d.kind !== '지도' && (
            <tr>
              <th>주제</th>
              <td colSpan={3}>
                <div className="paper-choices">
                  {TOPICS.map(t => <label key={t} className={`chip${d.topics.includes(t) ? ' on' : ''}`}><input type="checkbox" className="sr-only" checked={d.topics.includes(t)} onChange={() => toggleTopic(t)} />{t}</label>)}
                  {d.topics.includes('교과') && <select value={d.subject} onChange={e => set({ subject: e.target.value })} aria-label="과목"><option value="">과목 (선택)</option>{SUBJECTS.map(x => <option key={x}>{x}</option>)}</select>}
                </div>
              </td>
            </tr>
          )}
          <tr>
            <th>날짜</th>
            <td><input type="date" value={d.date} onChange={e => set({ date: e.target.value })} aria-label="날짜" /></td>
            <th>면담자</th>
            <td>
              <select value={d.author} onChange={e => set({ author: e.target.value })} aria-label="면담자">
                <option value="">선택</option>
                {pickable(hub.teachers, todayKst(), d.author).map(t => <option key={t.id} value={t.id}>{optionLabel(t, todayKst())}</option>)}
              </select>
            </td>
          </tr>
          <tr>
            <th>장소</th>
            <td colSpan={3}><CellInput value={d.place} onChange={e => set({ place: e.target.value })} placeholder="예: 3층 상담실" aria-label="장소" /></td>
          </tr>
          {noReason && s && (
            <tr className="no-print">
              <th>지도 단계</th>
              <td colSpan={3}>
                <div className="callout gold small" style={{ margin: 0 }}>
                  {s.name} 학생은 이번 학년도 지도 사유가 없습니다. 지도 면담은 지도 사유가 생겼을 때 그 단계(1단계 교사 → 2단계 학교장 → 3단계 학부모·학교장)에 맞춰 합니다 <ArtLink no={33} />.
                  <div style={{ marginTop: 6 }}><Link className="btn sm primary" href={`/records/life?sheet=incident&student=${s.id}`}>생활지도 기록(별지 4)에 지도 사유 쓰기 →</Link></div>
                  <div className="tiny muted" style={{ marginTop: 4 }}>지도 사유 없이 생활·학습 이야기를 나눈 것이면 정기 면담이나 신청 면담으로 남겨 주세요.</div>
                </div>
              </td>
            </tr>
          )}
          {d.kind === '지도' && st && (
            <tr>
              <th>지도 단계</th>
              <td colSpan={3}>{st.label} · 면담 담당 {st.who} · 사유 {reason} · 학년도 누적 {count}건 <ArtLink no={33} /></td>
            </tr>
          )}
        </tbody>
      </table>

      <section className="paper-sec">
        <h2>학생의 이야기</h2>
        <textarea ref={el => { auto(el); storyRef.current = el; }} value={d.story} onChange={e => { auto(e.target); set({ story: e.target.value }); clearErr('body'); }} placeholder="학생이 한 말을 가능한 그대로 적습니다" aria-label="학생의 이야기" />
        {errFor('body')}
      </section>
      <section className="paper-sec">
        <h2>교사의 권면과 지도</h2>
        <textarea ref={auto} value={d.guidance} onChange={e => { auto(e.target); set({ guidance: e.target.value }); clearErr('body'); }} placeholder="감정이 아닌 말씀을 기준으로 한 권면, 칭찬할 점과 바로잡을 점" aria-label="교사의 권면과 지도" />
      </section>
      <section className="paper-sec">
        <h2>합의한 내용과 다음 약속</h2>
        <textarea ref={auto} value={d.promise} onChange={e => { auto(e.target); set({ promise: e.target.value }); }} placeholder="학생이 스스로 정한 약속, 확인 방법과 날짜" aria-label="합의한 내용과 다음 약속" />
      </section>
      <table className="paper-table">
        <tbody><tr><th>후속 조치</th><td><CellInput value={d.follow} onChange={e => set({ follow: e.target.value })} placeholder="담당 · 확인 예정일 · 결과" aria-label="후속 조치" /></td></tr></tbody>
      </table>

      <div className="paper-actions no-print">
        {d.kind === '지도' && <span className="tiny muted">지도 면담은 비공개 기록입니다 (제38조 제2항)</span>}
        <button className="btn" onClick={() => window.print()}>인쇄</button>
        {noReason && <span className="tiny muted">지도 사유가 없어 지도 면담을 저장할 수 없습니다</span>}
        <button className="btn primary" onClick={save} disabled={noReason}>{record ? '고친 내용 저장' : '면담 일지 저장'}</button>
      </div>
    </div>
  );
}
