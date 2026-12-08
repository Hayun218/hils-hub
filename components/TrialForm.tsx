'use client';
// 체험 입학 진단 (별지 2)을 학생 상세 안에서 (오더 AA 2026-12-08, lib/trialForm.ts).
//  - TrialSection: 학생 상세의 한 구역, 다섯 줄(기본 정보 · 역량 진단 / 1 · 2 · 3주 관찰 / 최종 심사)이 씀 / 안 씀. 안 쓴 줄 중 다음 하나만 눈에 띄게.
//    체험입학이 아니면(재학 등) 쓴 별지 2가 있을 때만 보기용으로 남는다(학적 이력의 일부).
//  - TrialFormScreen: /students/[id]?form=trial&part=… 학생 상세 안의 화면 전환. 별지 2 원문 그대로(.form-doc 고정 서식),
//    기본 정보의 학생 칸은 미리 채움, 자동 저장(그 학생의 별지 2 한 장을 이어 씀, 처음 입력할 때 만든다).
import Link from 'next/link';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useHub } from '@/lib/store';
import { useAuth } from '@/lib/auth';
import { today } from '@/lib/rules';
import { parseForm, type FormValues } from '@/lib/formTemplate';
import { downloadBlob, formToDocx } from '@/lib/formDocx';
import { nextPart, prefillValues, trialForms, trialHref, trialStatus, type TrialPart } from '@/lib/trialForm';
import type { FormRecord, FormValue, Student } from '@/lib/types';
import FormView from './FormView';
import { PageHead, FormRef } from './ui';

/** 별지 2 원문 (서버 /api/forms/2, 한 번 읽어 둔다) */
let mdCache: string | null = null;
function useTrialTemplate() {
  const [md, setMd] = useState<string | null>(mdCache);
  useEffect(() => {
    if (mdCache) return;
    let live = true;
    fetch('/api/forms/2').then(r => r.text()).then(t => { mdCache = t; if (live) setMd(t); }).catch(() => {});
    return () => { live = false; };
  }, []);
  return useMemo(() => (md ? parseForm(md) : null), [md]);
}

export function TrialSection({ s }: { s: Student }) {
  const hub = useHub();
  const { cur } = trialForms(hub.forms, s.id);
  const trial = s.status === '체험입학';
  if (!trial && !cur) return null;
  const st = trialStatus(cur?.values);
  const next = trial ? nextPart(st) : null;
  return (
    <section className="trial-sec">
      <div className="sd-head">
        <h2>체험 입학 진단 <FormRef no={2} /></h2>
        {cur?.status === '완료' && <span className="trial-done">심사 완료</span>}
      </div>
      <ul className="trial-parts">
        {st.map(p => {
          const isNext = p.id === next;
          const tone = p.written ? 'ok' : isNext ? 'caution' : 'neutral';
          return (
            <li key={p.id}>
              <Link href={trialHref(s.id, p.id)} className={`trial-part t-${tone}${isNext ? ' next' : ''}`}>
                <span className="trial-dot" aria-hidden />
                <span className="trial-label">{p.label}</span>
                <span className="trial-state">{p.written ? ['씀', p.who, p.date].filter(Boolean).join(' · ') : isNext ? '다음에 쓸 것' : '안 씀'}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function TrialFormScreen({ s, part }: { s: Student; part: TrialPart | null }) {
  const hub = useHub();
  const auth = useAuth();
  const tpl = useTrialTemplate();
  const { cur: stored, others } = trialForms(hub.forms, s.id);
  const editable = s.status === '체험입학';
  const [cur, setCur] = useState<FormRecord | null>(stored || null);
  const [saved, setSaved] = useState(true);
  const docRef = useRef<HTMLElement>(null);

  // 저장된 한 장이 바뀌면(다른 화면 · 실시간) 손대지 않은 동안만 따라간다
  useEffect(() => { if (saved) setCur(stored || null); }, [stored, saved]);

  const pre = useMemo(() => (tpl ? prefillValues(tpl.blocks, s) : {}), [tpl, s]);
  // 보이는 값: 미리 채울 칸이 비어 있으면 학생 정보로 (저장은 첫 입력 때 함께)
  const values: FormValues = useMemo(() => {
    const v: FormValues = { ...(cur?.values || {}) };
    for (const [k, x] of Object.entries(pre)) if (v[k] === undefined || v[k] === '') v[k] = x;
    return v;
  }, [cur, pre]);

  const setValue = (k: string, v: FormValue) => {
    setSaved(false);
    setCur(c => {
      const base: FormRecord = c || {
        id: hub.newId('f'), formNo: 2, title: `체험 입학 진단·심사표 · ${s.name} · ${today()}`, studentId: s.id, date: today(),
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
  // 화면을 떠날 때 남은 입력을 저장한다 (뒤로 가기에 묻지 않는다)
  const latest = useRef({ cur, saved, hub });
  latest.current = { cur, saved, hub };
  useEffect(() => () => { const l = latest.current; if (l.cur && !l.saved) l.hub.saveForm(l.cur); }, []);

  // part 구역으로: 그 제목(또는 주차 줄)이 머리 아래로 보이게 + 잠깐 강조
  useLayoutEffect(() => {
    if (!tpl || !docRef.current) return;
    const doc = docRef.current;
    const hs = [...doc.querySelectorAll('h2, h3')] as HTMLElement[];
    const head = (n: number) => hs.find(h => h.textContent?.trim().startsWith(`${n}.`));
    let el: HTMLElement | undefined;
    if (part === 'base') el = head(1);
    else if (part === 'final') el = head(4);
    else if (part) el = ([...doc.querySelectorAll('tr')] as HTMLElement[]).find(tr => tr.firstElementChild?.textContent?.trim() === `${part.slice(1)}주`);
    if (!el) return;
    el.classList.add('trial-focus');
    el.scrollIntoView({ block: 'start' });
    const first = el.tagName === 'TR' ? (el.querySelector('input, textarea, select') as HTMLElement | null) : null;
    first?.focus({ preventScroll: true });
    const t = setTimeout(() => el!.classList.remove('trial-focus'), 1800);
    return () => clearTimeout(t);
  }, [tpl, part]);

  const word = async () => {
    if (!tpl) return;
    const blob = await formToDocx({ no: 2, title: tpl.title, meta: tpl.meta, blocks: tpl.blocks, values, studentName: id => hub.students.find(x => x.id === id)?.name || '' });
    downloadBlob(blob, `별지2_체험입학진단_${s.name}.docx`);
  };
  const done = cur?.status === '완료';
  const setDone = (on: boolean) => { if (!cur) return; const next = { ...cur, values, status: on ? '완료' as const : '작성중' as const, updatedAt: new Date().toISOString() }; setCur(next); hub.saveForm(next); setSaved(true); };

  return (
    <div className="page flat trial-screen" data-autosave>
      <PageHead
        back={{ href: `/students/${s.id}`, label: s.name }}
        title="체험 입학 진단"
        desc={<><FormRef no={2} /> · {editable ? (cur ? (saved ? '저장됨' : '저장 중…') : '쓰면 바로 저장됩니다') : '보기 (체험 입학이 끝난 학생)'}</>}
        right={<button className="btn" onClick={word} disabled={!tpl}>Word</button>}
      />
      {others > 0 && <p className="summary-line">이 학생의 다른 별지 2 {others}장 — <Link href="/forms/2">서식 탭에서 보기</Link></p>}
      {tpl?.guide && <div className="callout small no-print trial-guide">{tpl.guide}</div>}
      {!tpl ? <p className="muted">양식을 불러오는 중…</p> : (
        <article ref={docRef} className="doc form-doc">
          <div className="form-no">별지 2</div>
          <h1 className="form-title">{tpl.title}</h1>
          <FormView blocks={tpl.blocks} values={values} onChange={editable ? setValue : undefined} students={hub.students} />
        </article>
      )}
      {editable && tpl && (
        <div className="trial-finish no-print">
          {done
            ? <><span>최종 심사를 완료로 표시했습니다.</span><button className="btn sm" onClick={() => setDone(false)}>작성 중으로</button></>
            : <><span>최종 심사(교사 의견 · 심사 결과)를 마쳤으면</span><button className="btn sm" disabled={!cur} onClick={() => setDone(true)}>완료로 표시</button></>}
        </div>
      )}
    </div>
  );
}
