'use client';
// 입학 (기획 2장 · 7장 6번): 문의 → 상담 → 체험 → 합격 → 입학 처리를 한 줄 목록으로. 담당자는 "다음 단계"만 누른다.
// 입학 처리(재학 전환 · 반 · 담임 · 입학금 청구)는 학생 상세의 입학 처리 창에서 한다. 상태가 바뀌면 학적 이력이 자동으로 남는다.
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useHub } from '@/lib/store';
import { today, gradeLabel } from '@/lib/rules';
import { advance, hold, ro, stageOf } from '@/lib/admission';
import { Badge, ConfirmDialog, ListTabs, PageHead, backdropClose } from '@/components/ui';
import { toast, undoToast } from '@/lib/toast';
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
  const router = useRouter();
  const [askPass, setAskPass] = useState<Student | null>(null);
  // 누른 줄은 자리를 지킨다 (manager 14:05 반드시 1, 패턴 2-2): 탭을 바꾸기 전까지 줄 순서를 고정하고, 다른 탭으로 옮겨 간 줄도 이 탭에 흐리게 남긴다.
  // 누른 뒤 잠깐(1.2초) 그 줄 단추를 꺼 같은 자리를 연달아 눌러 다음 단계로 넘어가지 않게.
  const order = useRef<string[]>([]);
  const [kept, setKept] = useState<Record<string, View>>({});
  const [cool, setCool] = useState<string | null>(null);
  useEffect(() => { order.current = []; setKept({}); }, [view]);
  useEffect(() => { if (!cool) return; const t = window.setTimeout(() => setCool(null), 1200); return () => window.clearTimeout(t); }, [cool]);
  const rows = hub.students.map(s => ({ s, st: stageOf(s) })).filter((x): x is { s: Student; st: AdmissionStage } => !!x.st);
  const count = (x: View) => rows.filter(r => VIEW_OF(r.st) === x).length;
  const ORDER: AdmissionStage[] = ['체험', '상담', '문의', '합격', '보류'];
  const sorted = rows.filter(r => VIEW_OF(r.st) === view || kept[r.s.id] === view)
    .sort((a, b) => ORDER.indexOf(a.st) - ORDER.indexOf(b.st) || (a.s.admission?.inquiredAt || '').localeCompare(b.s.admission?.inquiredAt || ''));
  sorted.forEach(r => { if (!order.current.includes(r.s.id)) order.current.push(r.s.id); });
  const shown = [...sorted].sort((a, b) => order.current.indexOf(a.s.id) - order.current.indexOf(b.s.id));
  const dateOf = (s: Student, st: AdmissionStage) => {
    const a = s.admission;
    return st === '상담' ? a?.consultAt : st === '체험' ? a?.trialFrom : st === '합격' ? a?.decidedAt : a?.inquiredAt;
  };
  // 단계 바꾸기 = 묻지 않고 바꾸고 알림에 되돌리기(Ctrl/⌘+Z). 합격만 화면 안 확인 창 (manager 14:05 반드시 1)
  const change = (s: Student, p: Partial<Student>) => {
    const prev: Partial<Student> = { status: s.status, admission: s.admission, history: s.history || [] };
    const to = (p.admission?.stage || stageOf({ ...s, ...p } as Student)) as AdmissionStage;
    hub.updateStudent(s.id, p);
    setKept(k => ({ ...k, [s.id]: view })); setCool(s.id);
    if (to === '합격') toast(`${s.name} 합격으로 바꿨습니다. 다음은 입학 처리입니다`, 'ok', { label: '입학 처리', run: () => router.push(`/students/${s.id}?admit=1&from=admission`) });
    else undoToast(`${s.name}: ${ro(to)} 바꿨습니다`, () => hub.updateStudent(s.id, prev));
  };
  const go = (s: Student) => {
    const p = advance(s, today());
    if (!p) return;
    if (stageOf(s) === '체험') { setAskPass(s); return; }
    change(s, p);
  };

  return (
    <div className="page flat">
      <PageHead
        title="입학"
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
                {VIEW_OF(st) !== view
                  ? <span className="small muted">{VIEW_OF(st)} 탭으로 옮김</span>
                  : <>
                    {st !== '보류' && st !== '합격' && <button className="btn sm ghost" disabled={cool === s.id} onClick={() => change(s, hold(s, today()))}>보류</button>}
                    {st === '합격'
                      ? <Link className="btn sm" href={`/students/${s.id}?admit=1&from=admission`}>입학 처리</Link>
                      : <button className="btn sm" disabled={cool === s.id} onClick={() => go(s)}>{NEXT_LABEL[st]}</button>}
                  </>}
              </td>
            </tr>
          ))}
          {shown.length === 0 && <tr><td colSpan={5} className="empty-cell">{view === '진행 중' ? '진행 중인 문의가 없습니다.' : `${view}인 학생이 없습니다.`}</td></tr>}
        </tbody>
      </table></div>
      {askPass && <ConfirmDialog title={`${askPass.name} 학생을 합격으로 바꿀까요?`} ok="합격" onClose={() => setAskPass(null)} onOk={() => { const s = askPass; setAskPass(null); const p = advance(s, today()); if (p) change(s, p); }}>
        <p>체험 입학 최종 심사(별지 2)를 마쳤을 때 바꿉니다. 다음은 입학 처리입니다.</p>
      </ConfirmDialog>}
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
  const [err, setErr] = useState<{ name?: string; birthYear?: string }>({});
  const nameRef = useRef<HTMLInputElement>(null);
  const byRef = useRef<HTMLInputElement>(null);
  const save = () => {
    // 빠진 칸 = 단추는 늘 눌리고 그 칸 아래 한 줄 + 첫 빈 칸 포커스 (패턴 4-1)
    const e = { ...(!f.name.trim() ? { name: '이름을 적으세요' } : {}), ...(!(by > 1990 && by <= y) ? { birthYear: `출생연도를 1991 ~ ${y} 사이로 적으세요` } : {}) };
    setErr(e);
    if (e.name) { nameRef.current?.focus(); return; }
    if (e.birthYear) { byRef.current?.focus(); return; }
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
            <label className="field">학생 이름<input ref={nameRef} value={f.name} onChange={e => { set({ name: e.target.value }); setErr({ ...err, name: undefined }); }} aria-invalid={!!err.name} autoFocus />{err.name && <span className="field-err" role="alert">{err.name}</span>}</label>
            <label className="field">출생연도<input ref={byRef} inputMode="numeric" value={f.birthYear} onChange={e => { set({ birthYear: e.target.value.replace(/[^\d]/g, '').slice(0, 4) }); setErr({ ...err, birthYear: undefined }); }} aria-invalid={!!err.birthYear} />{err.birthYear && <span className="field-err" role="alert">{err.birthYear}</span>}</label>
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
          <button className="btn primary" onClick={save}>남기기</button>
        </div>
      </div>
    </div>
  );
}
