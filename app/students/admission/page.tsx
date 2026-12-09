'use client';
// 입학 (오더 AA 2026-12-08, 제28조 제1항): 문의 → 상담 → 체험 입학 → 합격 여부 → 입학. 단계마다 그 단계에서 쓸 서류가 그 자리에.
// 탭 다섯(수) → 그 단계 학생 줄, 줄마다 "지금"(서류 · 진행 한 줄)과 다음 할 일 단추 하나. 이름을 누르면 그 학생의 입학 절차(학생 상세).
// 불합격 · 보류는 아래 접힌 한 줄. 단계를 바꾸면 알림에 되돌리기, 학적 이력은 자동(lib/admission.ts withHistory). 규칙은 lib/admissionFlow.ts.
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useHub } from '@/lib/store';
import { today, gradeLabel, schoolLevelOf } from '@/lib/rules';
import { stageOf } from '@/lib/admission';
import { STEPS, isClosed, nowLine, stepOf, type Step } from '@/lib/admissionFlow';
import { ArtLink, ListTabs, PageHead, backdropClose } from '@/components/ui';
import { rowLink } from '@/components/ui';
import { AdmissionAction } from '@/components/AdmissionFlow';
import { toast } from '@/lib/toast';
import type { Student } from '@/lib/types';
import { defaultBoarding } from '@/lib/finance';

const md = (d?: string) => (d ? `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}` : '');
const dateOf = (s: Student, step: Step | null) => {
  const a = s.admission;
  const c = a?.consults?.length ? [...a.consults].sort((x, y) => y.date.localeCompare(x.date))[0].date : a?.consultAt;
  return step === '상담' ? (c ? `상담 ${md(c)}` : `문의 ${md(a?.inquiredAt)}`)
    : step === '체험 입학' || step === '합격 여부' ? `${md(a?.trialFrom)} 시작`
      : step === '입학' ? `합격 ${md(a?.decidedAt)}`
        : step === '문의' ? `문의 ${md(a?.inquiredAt)}` : `${stageOf(s)} ${md(a?.decidedAt)}`;
};

export default function AdmissionPage() {
  const hub = useHub();
  const router = useRouter();
  const [view, setView] = useState<Step>('문의');
  const [adding, setAdding] = useState(false);
  // 누른 줄은 자리를 지킨다 (manager 14:05 반드시 1, 패턴 2-2): 탭을 바꾸기 전까지 다른 단계로 옮겨 간 줄도 이 탭에 흐리게 남긴다.
  const [kept, setKept] = useState<Record<string, Step>>({});
  useEffect(() => { setKept({}); }, [view]);
  const rows = hub.students.map(s => ({ s, step: stepOf(s, hub.forms) }));
  const live = rows.filter((r): r is { s: Student; step: Step } => !!r.step);
  const closed = hub.students.filter(isClosed);
  const count = (x: Step) => live.filter(r => r.step === x).length;
  const shown = rows.filter(r => r.step === view || kept[r.s.id] === view)
    .sort((a, b) => (a.s.admission?.inquiredAt || '').localeCompare(b.s.admission?.inquiredAt || ''));
  // 처음 열 때 학생이 있는 첫 탭으로
  const first = useRef(true);
  useEffect(() => { if (!first.current || !live.length) return; first.current = false; if (!count(view)) setView(STEPS.find(x => count(x)) || '문의'); });

  return (
    <div className="page flat">
      <PageHead
        title="입학"
        refs={<ArtLink no={28} />}
        right={<button className="btn primary" onClick={() => setAdding(true)}>+ 문의 받기</button>}
      />
      <ListTabs value={view} onChange={setView} items={STEPS.map(x => ({ key: x, count: count(x) }))} />
      <div className="table-wrap"><table className="t adm-t m-rows">
        {/* 열 너비 고정: 탭을 바꿔도 · 아래 불합격 · 보류 목록도 같은 열 (check AA 2라운드 권장 2) */}
        <colgroup><col className="adm-c-name" /><col /><col className="adm-c-date" /><col className="adm-c-act" /><col className="adm-c-chev" /></colgroup>
        <thead><tr><th>이름</th><th>현재 단계</th><th>날짜</th><th /><th /></tr></thead>
        <tbody>
          {shown.map(({ s, step }) => (
            <tr key={s.id} {...rowLink(() => router.push(`/students/${s.id}`), step !== view ? 'moved' : '')}>
              <td><b>{s.name}</b> <span className="tiny muted">{gradeLabel(s.birthYear)}</span></td>
              <td className="small">{step === view ? nowLine(s, hub.forms, today()) || <span className="muted">-</span> : <span className="muted">{step ? `${step} 탭으로 옮김` : `${stageOf(s)} — 아래 목록으로 옮김`}</span>}</td>
              <td className="small muted date m-end">{dateOf(s, step)}</td>
              <td className="adm-act m-line">{step === view && <AdmissionAction s={s} withHold admitHref={`/students/${s.id}?admit=1&from=admission`} onChanged={() => setKept(k => ({ ...k, [s.id]: view }))} />}</td>
              <td className="chev" aria-hidden>›</td>
            </tr>
          ))}
          {shown.length === 0 && <tr><td colSpan={5} className="empty-cell">{view} 단계인 학생이 없습니다.</td></tr>}
        </tbody>
      </table></div>
      {closed.length > 0 && (
        <details className="adm-closed">
          <summary>불합격 · 보류 {closed.length}명 보기</summary>
          <div className="table-wrap"><table className="t adm-t m-rows"><colgroup><col className="adm-c-name" /><col /><col className="adm-c-date" /><col className="adm-c-act" /><col className="adm-c-chev" /></colgroup><tbody>
            {closed.map(s => (
              <tr key={s.id} {...rowLink(() => router.push(`/students/${s.id}`))}>
                <td><b>{s.name}</b> <span className="tiny muted">{gradeLabel(s.birthYear)}</span></td>
                <td className="small">{stageOf(s)}</td>
                <td className="small muted date m-end">{md(s.admission?.decidedAt)}</td>
                <td className="adm-act m-line"><AdmissionAction s={s} /></td>
                <td className="chev" aria-hidden>›</td>
              </tr>
            ))}
          </tbody></table></div>
        </details>
      )}
      {adding && <InquiryModal onClose={() => setAdding(false)} onSaved={() => { setAdding(false); setView('문의'); }} />}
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
    hub.addStudent({
      name: f.name.trim(), birthYear: by, schoolLevel: schoolLevelOf(by, y), boarding: defaultBoarding(schoolLevelOf(by, y)), status: '문의', homeroom: '',
      guardian: f.guardian.trim(), guardianPhone: f.guardianPhone.trim(), consent: false, devicesSubmitted: false,
      admission: { stage: '문의', inquiredAt: today(), source: f.source.trim() || undefined, note: f.note.trim() || undefined },
    });
    toast(`${f.name.trim()} 문의를 저장했습니다`, 'ok');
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
          <label className="field">메모<input value={f.note} onChange={e => set({ note: e.target.value })} placeholder="궁금해한 것, 상담 가능한 시간 (한 줄)" /></label>
        </div>
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 18 }}>
          <button className="btn" onClick={onClose}>취소</button>
          <button className="btn primary" onClick={save}>남기기</button>
        </div>
      </div>
    </div>
  );
}
