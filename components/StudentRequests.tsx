'use client';
// 면담 일지 둘째 탭 "학생 신청" (오더 AD 나 3, 하윤 12/8): 학생이 보낸 것이 모이는 곳.
// 자기 평가 → 피드백 작성(학생에게 보임, 확정은 쿼터 KPI 화면), 면담 신청 → 만난 뒤 면담 기록, 추가 진단 → 승인 / 반려(반려 사유 필수),
// 증명서 신청 → 증명서 화면에서 처리. 줄을 누르면 학생이 쓴 글 전체 (오더 AD 가 7).
import Link from 'next/link';
import { useState } from 'react';
import { useHub } from '@/lib/store';
import { useAuth } from '@/lib/auth';
import { toast } from '@/lib/toast';
import { saveFeedback, reflectionSubmitted } from '@/lib/quarterReflection';
import type { CertRequest, InterviewRequest, QuarterKpi } from '@/lib/types';
import { CHANGE_LABEL, staffKpi } from '@/lib/quarterKpi';
import KpiChangeDecide from './KpiChangeDecide';
import { Badge, FilterChips } from './ui';
import { rowLink } from './ui';

export type ReqKind = '자기 평가' | '면담 요청' | '진단평가 재응시 요청' | '증명서 요청' | '성장 목표 변경 요청'; // 화면 글자(줄 종류). 저장 값(InterviewRequest.kind '면담 신청' 등)은 그대로
export type ReqStatus = '대기' | '확인' | '면담 완료' | '승인' | '반려' | '발급';
export interface ReqRow { key: string; kind: ReqKind; sid: string; at: string; status: ReqStatus; r?: InterviewRequest; c?: CertRequest; k?: QuarterKpi }

/** 학생 신청 줄: 한 자기 평가 장에서 추가 진단 신청은 따로 한 줄 (처리하는 사람 · 결정이 달라서) */
export function requestRows(reqs: InterviewRequest[] = [], certs: CertRequest[] = [], kpis: QuarterKpi[] = []): ReqRow[] {
  const rows: ReqRow[] = [];
  for (const r of reqs) {
    if (r.kind === '면담 신청') rows.push({ key: r.id, kind: '면담 요청', sid: r.studentId, at: r.createdAt, status: r.status === '면담 완료' ? '면담 완료' : '대기', r });
    else {
      if (reflectionSubmitted(r) || r.ask) rows.push({ key: r.id, kind: '자기 평가', sid: r.studentId, at: r.submittedAt || r.createdAt, status: r.status === '면담 완료' ? '면담 완료' : r.feedback || r.confirmedAt ? '확인' : '대기', r });
      if (r.wantDiagnosis) rows.push({ key: `${r.id}-d`, kind: '진단평가 재응시 요청', sid: r.studentId, at: r.createdAt, status: r.diagnosisDecision || (r.status === '면담 완료' ? '면담 완료' : '대기'), r });
    }
  }
  for (const k of kpis) if (k.changeRequest) rows.push({ key: `kpi-${k.id}-${k.changeRequest.at}`, kind: '성장 목표 변경 요청', sid: k.studentId, at: k.changeRequest.at, status: k.changeRequest.status, k });
  for (const c of certs) if (c.studentId) rows.push({ key: c.id, kind: '증명서 요청', sid: c.studentId, at: c.requestedAt, status: c.status === '신청' ? '대기' : c.status === '발급' ? '발급' : '반려', c });
  return rows.sort((a, b) => (a.status === '대기' ? 0 : 1) - (b.status === '대기' ? 0 : 1) || b.at.localeCompare(a.at));
}

const TONE: Record<ReqStatus, 'gold' | 'green' | 'red' | 'line'> = { 대기: 'gold', 확인: 'line', '면담 완료': 'green', 승인: 'green', 발급: 'green', 반려: 'red' };
const md = (iso: string) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;

export default function StudentRequests({ onInterview }: { onInterview: (r: InterviewRequest) => void }) {
  const hub = useHub();
  const [filter, setFilter] = useState<'대기' | '전체'>('대기');
  const [open, setOpen] = useState<string | null>(null);
  const all = requestRows(hub.interviewRequests, hub.certRequests, hub.quarterKpis).filter(x => hub.students.some(s => s.id === x.sid));
  const list = filter === '대기' ? all.filter(x => x.status === '대기') : all;
  const name = (id: string) => hub.students.find(s => s.id === id)?.name || '';
  const row = open ? all.find(x => x.key === open) : undefined;
  if (row) return <RequestView row={row} name={name(row.sid)} onBack={() => setOpen(null)} onInterview={onInterview} />;
  return (
    <div className="table-wrap">
      <div className="toolbar"><FilterChips label="상태" options={['대기', '전체'] as const} value={filter} onChange={setFilter} /></div>
      <table className="t t-fixed req-table m-rows">
        <colgroup><col className="c-date" /><col className="c-student" /><col /><col className="c-status" /><col className="c-chev" /></colgroup>
        <thead><tr><th>받은 날</th><th>학생</th><th>종류</th><th>상태</th><th /></tr></thead>
        <tbody>
          {list.map(x => (
            <tr key={x.key} {...rowLink(() => setOpen(x.key))}>
              <td className="small date">{md(x.at)}</td>
              <td className="m-main"><b>{name(x.sid)}</b></td>
              <td className="small">{x.kind}{x.k ? <span className="muted"> · {Number(x.k.period.slice(6))}쿼터</span> : ''}{x.r && x.kind !== '면담 요청' ? <span className="muted"> · {Number(x.r.period.slice(6))}쿼터</span> : ''}{x.c ? <span className="muted"> · {x.c.kind}</span> : ''}</td>
              <td className="m-end"><Badge tone={TONE[x.status]}>{x.status}</Badge></td>
              <td className="chev" aria-hidden>›</td>
            </tr>
          ))}
          {list.length === 0 && <tr><td colSpan={5} className="empty-cell">{filter === '대기' ? '기다리는 요청이 없습니다.' : '받은 요청이 없습니다.'}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

function RequestView({ row, name, onBack, onInterview }: { row: ReqRow; name: string; onBack: () => void; onInterview: (r: InterviewRequest) => void }) {
  const hub = useHub();
  const auth = useAuth();
  const by = auth.me?.teacherId || auth.me?.id || '';
  const r = row.r;
  const [fb, setFb] = useState(r?.feedback || '');
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const now = () => new Date().toISOString();
  const lines: [string, string | undefined][] = r ? (row.kind === '진단평가 재응시 요청'
    ? [['과목', r.wantDiagnosis], ['함께 보낸 질문', r.ask]]
    : row.kind === '면담 요청' ? [['이야기하고 싶은 것', r.ask]]
    : [['잘한 것', r.good], ['어려웠던 것', r.hard], ['다음 쿼터에 바꿀 것', r.next], ['정기 면담 때 나눌 이야기', r.ask], ['진단평가 재응시 요청', r.wantDiagnosis]])
    : row.c ? [['증명서', row.c.kind], ['용도', row.c.purpose], ['제출처', row.c.submitTo]]
    : row.k?.changeRequest ? (() => { const c = row.k!.changeRequest!; const it = row.k!.items.find(x => x.id === c.itemId); return [['목표', it?.name], ['바꿀 것', CHANGE_LABEL[c.field]], ['현재', c.from], ['바꿀 값', c.to], ['까닭', c.why], ['반려 사유', c.note]] as [string, string | undefined][]; })() : [];
  const decide = (d: '승인' | '반려') => {
    if (!r) return;
    if (d === '반려' && !note.trim()) { setErr('반려 사유를 적어 주세요'); return; }
    hub.saveInterviewRequest({ ...r, diagnosisDecision: d, diagnosisNote: d === '반려' ? note.trim() : undefined, diagnosisBy: by, diagnosisAt: now() });
    toast(`${name} 진단평가 재응시 요청을 ${d}했습니다`, 'ok'); onBack();
  };
  return (
    <div className="req-view">
      <div className="paper-top no-print"><button className="btn sm" onClick={onBack}>← 목록</button></div>
      <h2 className="req-title">{name} · {row.kind} <Badge tone={TONE[row.status]}>{row.status}</Badge></h2>
      <p className="small muted" style={{ marginTop: 0 }}>{r || row.k ? `${(r || row.k)!.period.slice(0, 4)}학년도 ${Number((r || row.k)!.period.slice(6))}쿼터 · ` : ''}{row.at.slice(0, 10)} 받음</p>
      <dl className="req-body">
        {lines.filter(([, v]) => v && String(v).trim()).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        {r?.diagnosisNote && <div><dt>반려 사유</dt><dd>{r.diagnosisNote}</dd></div>}
        {row.c?.note && <div><dt>처리 메모</dt><dd>{row.c.note}</dd></div>}
      </dl>

      {row.kind === '자기 평가' && r && <div className="req-act">
        <label className="field-label" htmlFor="req-fb">피드백 <span className="tiny muted">학생 화면에 보임</span></label>
        <textarea id="req-fb" className="input" rows={3} value={fb} disabled={!!r.confirmedAt} onChange={e => setFb(e.target.value)} />
        {r.confirmedAt && <p className="tiny muted">확정했습니다. 고치려면 쿼터 성장 목표 화면에서 확정을 풀어 주세요.</p>}
        {/* 쿼터 성장 목표 검토 화면으로 (오더 AE 다): 목표 · 발표 평가 · 확정은 그 화면 */}
        <Link className="small" href={`/students/kpi/${encodeURIComponent(row.sid)}?period=${r.period}`}>쿼터 성장 목표 화면 ›</Link>
        <div className="row">
          {!r.confirmedAt && <button className="btn primary" disabled={fb.trim() === (r.feedback || '')} onClick={() => { hub.saveInterviewRequest(saveFeedback(r, fb, by, now())); toast(`${name} 피드백을 저장했습니다`, 'ok'); onBack(); }}>피드백 저장</button>}
          {r.status !== '면담 완료' && <button className="btn" onClick={() => onInterview(r)}>면담 기록</button>}
        </div>
      </div>}
      {row.kind === '면담 요청' && r && r.status !== '면담 완료' && <div className="req-act row"><button className="btn primary" onClick={() => onInterview(r)}>면담 기록</button><span className="tiny muted">만난 뒤 기록해 주세요.</span></div>}
      {row.kind === '진단평가 재응시 요청' && r && !r.diagnosisDecision && <div className="req-act">
        {rejecting && <><label className="field-label" htmlFor="req-note">반려 사유</label><input id="req-note" className="input" value={note} onChange={e => { setNote(e.target.value); setErr(''); }} autoFocus aria-invalid={!!err}
          onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); decide('반려'); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setRejecting(false); setErr(''); } }} />{err && <p className="field-err" role="alert">{err}</p>}</>}
        <div className="row">
          {!rejecting && <button className="btn primary" onClick={() => decide('승인')}>승인</button>}
          <button className="btn" onClick={() => (rejecting ? decide('반려') : setRejecting(true))}>{rejecting ? '반려 확인' : '반려'}</button>
          {rejecting && <button className="btn ghost" onClick={() => { setRejecting(false); setErr(''); }}>취소</button>}
        </div>
        <p className="tiny muted">시행은 면담 교사와 과목 교사가 함께 정해 주세요. 레벨 이동은 다음 쿼터 첫 주입니다. (제20조)</p>
      </div>}
      {row.kind === '성장 목표 변경 요청' && row.k && <Link className="small" href={`/students/kpi/${encodeURIComponent(row.sid)}?period=${row.k.period}`}>쿼터 성장 목표 화면 ›</Link>}
      {row.kind === '성장 목표 변경 요청' && row.k && <KpiChangeDecide bare k={row.k} onDecide={op => {
        const cur = (hub.quarterKpis || []).find(x => x.id === row.k!.id);
        const out = staffKpi(cur, op, { sid: row.sid, period: row.k!.period, by, byName: auth.me?.name || '교사', now: now(), calling: false });
        if ('error' in out) { toast(out.error, 'error'); return; }
        hub.saveQuarterKpi(out); toast(`${name} 변경 요청을 ${op.op === 'approveChange' ? '승인' : '반려'}했습니다`, 'ok'); onBack();
      }} />}
      {row.kind === '증명서 요청' && <div className="req-act"><Link className="btn" href="/admin/certificates">증명서 화면에서 처리 ›</Link></div>}
      {r?.diagnosisDecision && row.kind === '진단평가 재응시 요청' && <p className="small muted">{r.diagnosisDecision} · {hub.teacherName(r.diagnosisBy || '') || ''} {r.diagnosisAt ? md(r.diagnosisAt) : ''}</p>}
    </div>
  );
}
