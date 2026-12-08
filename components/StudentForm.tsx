'use client';
// 학생 상세 안에서 쓰는 입학 서류 (오더 AA 2026-12-08): /students/[id]?form=trial|9|10|11(&part=…)
//  - 별지 2 체험 입학 진단 · 별지 9 입학원서 · 학부모 질문지 · 별지 10 자기소개서 · 별지 11 학부모 서약서 및 동의서
//  - 원문 그대로(.form-doc 고정 서식), 학생 칸은 미리 채움(보이기만, 저장은 처음 입력할 때 함께)
//  - 학생마다 한 장(가장 최근 것)을 이어 쓴다, 자동 저장(data-autosave라 떠날 때 묻지 않음), 열기만 하면 저장하지 않는다
//  - 별지 2는 ⋯ Word, 별지 9 · 10 · 11은 원본 HWP(학교 원본 양식, Word를 만들지 않는다)
import Link from 'next/link';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useHub } from '@/lib/store';
import { useAuth } from '@/lib/auth';
import { today } from '@/lib/rules';
import { parseForm, type FormValues } from '@/lib/formTemplate';
import { downloadBlob, formToDocx } from '@/lib/formDocx';
import { FORMS } from '@/lib/forms';
import { namePrefill, prefillValues, studentForms, unwrittenParts, type TrialPart } from '@/lib/trialForm';
import { stageOf } from '@/lib/admission';
import type { FormRecord, FormValue, Student } from '@/lib/types';
import FormView from './FormView';
import { PageHead, FormLink, ConfirmDialog } from './ui';

export type StudentFormNo = 2 | 9 | 10 | 11;
export const STUDENT_FORM_NOS: StudentFormNo[] = [2, 9, 10, 11];
/** 주소의 form= 값 → 별지 번호 (trial = 2) */
export const formParam = (x: string | null): StudentFormNo | null => (x === 'trial' ? 2 : STUDENT_FORM_NOS.find(n => String(n) === x) ?? null);
const SCREEN_TITLE: Record<StudentFormNo, string> = { 2: '체험 입학 진단', 9: '입학원서 · 학부모 질문지', 10: '자기소개서', 11: '학부모 서약서 및 동의서' };

const mdCache: Partial<Record<number, string>> = {};
function useTemplate(no: number) {
  const [md, setMd] = useState<string | null>(mdCache[no] ?? null);
  useEffect(() => {
    if (mdCache[no]) { setMd(mdCache[no]!); return; }
    let live = true;
    fetch(`/api/forms/${no}`).then(r => r.text()).then(t => { mdCache[no] = t; if (live) setMd(t); }).catch(() => {});
    return () => { live = false; };
  }, [no]);
  return useMemo(() => (md ? parseForm(md) : null), [md]);
}

/** 쓰지 못할 때 머리 글: 단계에 맞게 (manager AA 직접 확인 2차) */
export function readOnlyNote(s: Student, no: StudentFormNo): string {
  const st = stageOf(s);
  if (st === '보류' || st === '불합격') return `보기만 (${st} — 다시 진행하면 쓸 수 있습니다)`;
  if (no === 2 && (st === '문의' || st === '상담')) return '체험 입학을 시작하면 쓸 수 있습니다';
  return '보기만 (입학 절차가 끝난 학생)';
}

/** 쓸 수 있는가: 별지 2는 체험입학 중, 입학 서류는 입학 절차 중(문의 ~ 합격). 재학 이후 · 보류 · 불합격은 보기만 */
export function formEditable(s: Student, no: StudentFormNo) {
  if (no === 2) return s.status === '체험입학';
  const st = stageOf(s);
  return !!st && st !== '보류' && st !== '불합격';
}

export function StudentFormScreen({ s, no, part }: { s: Student; no: StudentFormNo; part: TrialPart | null }) {
  const hub = useHub();
  const auth = useAuth();
  const tpl = useTemplate(no);
  const { cur: stored, others } = studentForms(hub.forms, s.id, no);
  const editable = formEditable(s, no);
  const [cur, setCur] = useState<FormRecord | null>(stored || null);
  const [saved, setSaved] = useState(true);
  const [more, setMore] = useState(false);
  const [ask, setAsk] = useState<string[] | null>(null); // 별지 2 "완료로 표시" 되묻기: 안 쓴 구역
  const docRef = useRef<HTMLElement>(null);
  const meta = FORMS.find(f => f.no === no);

  // 저장된 장이 바뀌면(다른 화면 · 실시간) 손대지 않은 동안만 따라간다
  useEffect(() => { if (saved) setCur(stored || null); }, [stored, saved]);

  const pre = useMemo(() => (!tpl ? {} : no === 2 ? prefillValues(tpl.blocks, s) : namePrefill(tpl.blocks, s.name)), [tpl, s, no]);
  const values: FormValues = useMemo(() => {
    const v: FormValues = { ...(cur?.values || {}) };
    for (const [k, x] of Object.entries(pre)) if (v[k] === undefined || v[k] === '') v[k] = x;
    return v;
  }, [cur, pre]);

  const setValue = (k: string, v: FormValue) => {
    setSaved(false);
    setCur(c => {
      const base: FormRecord = c || {
        id: hub.newId('f'), formNo: no, title: `${meta?.title || SCREEN_TITLE[no]} · ${s.name} · ${today()}`, studentId: s.id, date: today(),
        author: auth.me?.name || '', values: {}, status: '작성중', private: false, updatedAt: new Date().toISOString(),
      };
      return { ...base, values: { ...values, ...base.values, [k]: v }, updatedAt: new Date().toISOString() };
    });
  };
  useEffect(() => {
    if (!cur || saved) return;
    const t = setTimeout(() => { hub.saveForm(cur); setSaved(true); }, 400);
    return () => clearTimeout(t);
  }, [cur, saved, hub]);
  // 떠날 때 남은 입력 저장 (뒤로 가기에 묻지 않는다)
  const latest = useRef({ cur, saved, hub });
  latest.current = { cur, saved, hub };
  useEffect(() => () => { const l = latest.current; if (l.cur && !l.saved) l.hub.saveForm(l.cur); }, []);

  // 별지 2의 part 구역으로: 머리("← 학생 이름")가 가려지지 않게 scroll-margin, 잠깐 강조
  useLayoutEffect(() => {
    if (no !== 2 || !tpl || !docRef.current || !part) return;
    const doc = docRef.current;
    const hs = [...doc.querySelectorAll('h2, h3')] as HTMLElement[];
    const head = (n: number) => hs.find(h => h.textContent?.trim().startsWith(`${n}.`));
    // final은 "6. 최종 심사"로 (check AA 2라운드 권장 4), 그 구역 첫 칸에 포커스
    const el = part === 'base' ? head(1) : part === 'final' ? head(6)
      : ([...doc.querySelectorAll('tr')] as HTMLElement[]).find(tr => tr.firstElementChild?.textContent?.trim() === `${part.slice(1)}주`);
    if (!el) return;
    el.classList.add('sf-focus');
    el.scrollIntoView({ block: 'start' });
    if (editable) {
      let first: HTMLElement | null = el.tagName === 'TR' ? el.querySelector('input, textarea, select') : null;
      for (let n = el.nextElementSibling; !first && n && !/^H[123]$/.test(n.tagName); n = n.nextElementSibling) first = n.querySelector('input:not([type=checkbox]):not([type=radio]), textarea, select');
      first?.focus({ preventScroll: true });
    }
    const t = setTimeout(() => el.classList.remove('sf-focus'), 1800);
    return () => clearTimeout(t);
  }, [tpl, part, no, editable]);

  const word = async () => {
    if (!tpl) return;
    const blob = await formToDocx({ no, title: tpl.title, meta: tpl.meta, blocks: tpl.blocks, values, studentName: id => hub.students.find(x => x.id === id)?.name || '' });
    downloadBlob(blob, `별지${no}_${SCREEN_TITLE[no].replace(/ · | /g, '')}_${s.name}.docx`);
  };
  const done = cur?.status === '완료';
  const setDone = (on: boolean) => {
    if (!cur) return;
    const next = { ...cur, values, status: on ? '완료' as const : '작성중' as const, updatedAt: new Date().toISOString() };
    setCur(next); hub.saveForm(next); setSaved(true);
  };
  const state = !editable ? readOnlyNote(s, no) : !cur ? '쓰면 바로 저장됩니다' : saved ? '저장됨' : '저장 중';
  // 별지 2: 안 쓴 구역이 있으면 막지 않고 되묻는다(종이로 받은 경우, manager 결정 1)
  const markDone = () => { const miss = no === 2 ? unwrittenParts(values) : []; if (miss.length) setAsk(miss); else setDone(true); };

  return (
    <div className="page flat sf-screen" data-autosave>
      <PageHead
        back={{ href: `/students/${s.id}`, label: s.name }}
        title={SCREEN_TITLE[no]}
        desc={<><FormLink no={no} /> <span className="sf-state">{state}</span></>}
        right={<div className="more">
          <button className="btn icon" onClick={() => setMore(!more)} aria-label="더보기" aria-expanded={more}>⋯</button>
          {more && <div className="more-menu" onMouseLeave={() => setMore(false)} onClick={() => setMore(false)}>
            {no === 2
              ? <button onClick={word} disabled={!tpl}>Word 내려받기</button>
              : (meta?.original || []).map(o => <a key={o.href} href={o.href} download>{o.label} 내려받기</a>)}
            <Link href={`/forms/${no}`}>서식 탭에서 보기</Link>
          </div>}
        </div>}
      />
      {others > 0 && <p className="summary-line">이 학생의 다른 별지 {no} {others}장 — <Link href={`/forms/${no}`}>서식 탭에서 보기</Link></p>}
      {!tpl ? <p className="muted">양식을 불러오는 중</p> : (
        <article ref={docRef} className="doc form-doc">
          <div className="form-no">별지 {no}</div>
          <h1 className="form-title">{tpl.title}</h1>
          <FormView blocks={tpl.blocks} values={values} onChange={editable ? setValue : undefined} students={hub.students} />
        </article>
      )}
      {editable && tpl && (
        <div className="sf-finish no-print">
          {done
            ? <><span>완료로 표시했습니다.</span><button className="btn sm" onClick={() => setDone(false)}>작성 중으로</button></>
            : <><span>{no === 2 ? '교사 의견 · 최종 심사까지 마쳤으면' : '다 받았으면'}</span><button className="btn sm" disabled={!cur} title={cur ? undefined : '아직 쓴 칸이 없습니다'} onClick={markDone}>완료로 표시</button></>}
        </div>
      )}
      {ask && <ConfirmDialog title="빈 구역이 있는 채로 완료하시겠습니까?" ok="완료" onClose={() => setAsk(null)} onOk={() => { setAsk(null); setDone(true); }}>
        {ask[0] === '최종 심사' && <p><b>최종 심사(6. 최종 심사) 구역이 비어 있습니다.</b></p>}
        <p>안 쓴 구역: {ask.join(', ')}. 종이로 받았다면 그대로 완료할 수 있습니다. 완료하면 합격 여부를 고를 수 있게 됩니다.</p>
      </ConfirmDialog>}
    </div>
  );
}
