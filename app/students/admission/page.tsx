'use client';
// 입학 (기획 2장 · 7장 6번): 문의 → 상담 → 체험 → 합격 → 입학 처리를 한 줄 목록으로. 담당자는 "다음 단계"만 누른다.
// 입학 처리(재학 전환 · 반 · 담임 · 입학금 청구)는 학생 상세의 입학 처리 창에서 한다. 상태가 바뀌면 학적 이력이 자동으로 남는다.
import { useState } from 'react';
import Link from 'next/link';
import { useHub } from '@/lib/store';
import { today, gradeLabel } from '@/lib/rules';
import { advance, hold, stageOf } from '@/lib/admission';
import { Badge, ListTabs, PageHead, backdropClose } from '@/components/ui';
import { toast } from '@/lib/toast';
import type { AdmissionStage, Student } from '@/lib/types';

const NEXT_LABEL: Partial<Record<AdmissionStage, string>> = { 문의: '상담 잡음', 상담: '체험 시작', 체험: '합격', 보류: '다시 진행' };
// 탭은 셋 (오더 M 2단계, check 목록 2 C-1): 문의 · 상담 · 체험은 한 학생이 지나가는 단계라 "진행 중" 하나에 단계 배지로
type View = '진행 중' | '합격' | '보류';
const VIEW_OF = (st: AdmissionStage): View => (st === '합격' || st === '보류' ? st : '진행 중');
const md = (d?: string) => (d ? `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}` : '');

export default function AdmissionPage() {
  const hub = useHub();
  const [view, setView] = useState<View>('진행 중');
  const [adding, setAdding] = useState(false);
  const rows = hub.students.map(s => ({ s, st: stageOf(s) })).filter((x): x is { s: Student; st: AdmissionStage } => !!x.st);
  const count = (x: View) => rows.filter(r => VIEW_OF(r.st) === x).length;
  const ORDER: AdmissionStage[] = ['체험', '상담', '문의', '합격', '보류'];
  const shown = rows.filter(r => VIEW_OF(r.st) === view)
    .sort((a, b) => ORDER.indexOf(a.st) - ORDER.indexOf(b.st) || (a.s.admission?.inquiredAt || '').localeCompare(b.s.admission?.inquiredAt || ''));
  const dateOf = (s: Student, st: AdmissionStage) => {
    const a = s.admission;
    return st === '상담' ? a?.consultAt : st === '체험' ? a?.trialFrom : st === '합격' ? a?.decidedAt : a?.inquiredAt;
  };
  const go = (s: Student) => {
    const p = advance(s, today());
    if (!p) return;
    hub.updateStudent(s.id, p);
    toast(`${s.name}: ${NEXT_LABEL[stageOf(s)!]}`, 'ok');
  };

  return (
    <div className="page flat">
      <PageHead
        title="입학"
        desc="문의부터 입학 처리까지. 줄마다 다음 할 일을 누릅니다."
        right={<button className="btn primary" onClick={() => setAdding(true)}>+ 문의 받기</button>}
      />
      <ListTabs value={view} onChange={setView} items={(['진행 중', '합격', '보류'] as View[]).map(x => ({ key: x, count: count(x) }))} />
      <div className="table-wrap"><table className="t">
        <thead><tr><th>이름</th><th>단계</th><th>보호자 · 연락처</th><th>메모</th><th /></tr></thead>
        <tbody>
          {shown.map(({ s, st }) => (
            <tr key={s.id}>
              <td><Link href={`/students/${s.id}`}><b>{s.name}</b></Link> <span className="tiny muted">{gradeLabel(s.birthYear)}{s.admission?.source ? ` · ${s.admission.source}` : ''}</span></td>
              <td className="small"><Badge tone={st === '합격' ? 'green' : st === '보류' ? 'line' : 'gold'}>{st}</Badge> <span className="muted date">{md(dateOf(s, st))}</span></td>
              <td className="small">{[s.guardian, s.guardianPhone].filter(Boolean).join(' ') || <span className="muted">-</span>}</td>
              <td className="small">{s.admission?.note || s.note || <span className="muted">-</span>}</td>
              <td className="adm-act">
                {st !== '보류' && st !== '합격' && <button className="btn sm ghost" onClick={() => { hub.updateStudent(s.id, hold(s, today())); toast(`${s.name}: 보류`, 'ok'); }}>보류</button>}
                {st === '합격'
                  ? <Link className="btn sm" href={`/students/${s.id}?admit=1`}>입학 처리</Link>
                  : <button className="btn sm" onClick={() => go(s)}>{NEXT_LABEL[st]}</button>}
              </td>
            </tr>
          ))}
          {shown.length === 0 && <tr><td colSpan={5} className="empty-cell">{view === '진행 중' ? '진행 중인 문의가 없습니다. 전화 · 방문 문의가 오면 "+ 문의 받기"로 남기세요.' : `${view}인 학생이 없습니다.`}</td></tr>}
        </tbody>
      </table></div>
      {adding && <InquiryModal onClose={() => setAdding(false)} onSaved={() => { setAdding(false); setView('진행 중'); }} />}
    </div>
  );
}

function InquiryModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const hub = useHub();
  const y = Number(today().slice(0, 4));
  const [f, setF] = useState({ name: '', birthYear: String(y - 10), guardian: '', guardianPhone: '', source: '', note: '' });
  const set = (p: Partial<typeof f>) => setF({ ...f, ...p });
  const by = Number(f.birthYear);
  const ok = f.name.trim() && by > 1990 && by <= y;
  const save = () => {
    const age = y - by;
    hub.addStudent({
      name: f.name.trim(), birthYear: by, schoolLevel: age <= 13 ? '초등' : '중고등', boarding: false, status: '문의', homeroom: '',
      guardian: f.guardian.trim(), guardianPhone: f.guardianPhone.trim(), consent: false, devicesSubmitted: false,
      admission: { stage: '문의', inquiredAt: today(), source: f.source.trim() || undefined, note: f.note.trim() || undefined },
    });
    toast(`${f.name.trim()} 문의를 남겼습니다`, 'ok');
    onSaved();
  };
  return (
    <div className="modal-bg" onClick={backdropClose(onClose)}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <h2>입학 문의 받기</h2>
        <div className="stack">
          <div className="grid g2">
            <label className="field">학생 이름<input value={f.name} onChange={e => set({ name: e.target.value })} autoFocus /></label>
            <label className="field">출생연도<input inputMode="numeric" value={f.birthYear} onChange={e => set({ birthYear: e.target.value.replace(/[^\d]/g, '').slice(0, 4) })} /></label>
          </div>
          <div className="grid g2">
            <label className="field">보호자<input value={f.guardian} onChange={e => set({ guardian: e.target.value })} /></label>
            <label className="field">연락처<input value={f.guardianPhone} onChange={e => set({ guardianPhone: e.target.value })} placeholder="010-" /></label>
          </div>
          <label className="field">알게 된 경로<input value={f.source} onChange={e => set({ source: e.target.value })} placeholder="예: 교회 소개, 홈페이지, 지인" /></label>
          <label className="field">메모<textarea rows={3} value={f.note} onChange={e => set({ note: e.target.value })} placeholder="궁금해한 것, 상담 가능한 시간" /></label>
        </div>
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 18 }}>
          <button className="btn" onClick={onClose}>취소</button>
          <button className="btn primary" disabled={!ok} onClick={save}>남기기</button>
        </div>
      </div>
    </div>
  );
}
