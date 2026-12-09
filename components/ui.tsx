'use client';
import Link from 'next/link';
import { DATE_NAV, LOADING, PICKER, type AskSpec } from '@/lib/messages';
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type ReactNode, type RefObject } from 'react';
import { gradeLabel, today as todayStr } from '@/lib/rules';
import { DOW_KO, addMonth, dateLabel, monthCells, popPlace, shiftDate } from '@/lib/dateNav';
import { createPortal } from 'react-dom';
export { dateLabel, monthCells, shiftDate } from '@/lib/dateNav';
import type { Student } from '@/lib/types';
import { fieldChanged, isWritingField, rebase } from '@/lib/discard';

// 화면 머리 = 제목 한 줄 + (있으면) 오른쪽 단추. 설명 줄은 두지 않는다 (오더 Y, 하윤 2026-12-07).
// refs = 제목 오른쪽 옆 작은 글자 링크(조문 · 별표, 칩 모양 없음). desc는 상태를 보이는 몇 곳(학생 상세 · 지난 학년도 원본 · 별지 근거)만
// badge = 제목 바로 옆 상태 배지 (학생 상세의 "재학" 등: 표시는 이름 옆, 머리 오른쪽에는 단추만 — 하윤 2026-12-08)
export function PageHead({ title, desc, right, back, refs, badge }: { title: string; desc?: ReactNode; right?: ReactNode; back?: { href: string; label: string }; refs?: ReactNode; badge?: ReactNode }) {
  return (
    <div className="page-head">
      <div>
        {back && <Link className="page-back" href={back.href}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 7l-5 5 5 5" /></svg>{back.label}</Link>}
        <h1>{title}{badge && <span className="page-badge">{badge}</span>}{refs && <span className="page-refs">{refs}</span>}</h1>
        {desc && <p>{desc}</p>}
      </div>
      {right && <div className="row">{right}</div>}
    </div>
  );
}

/** 데이터가 오기 전 화면 자리: 제목 줄 + 본문 줄 뼈대(.page-loading, 토큰만) + 읽기용 「불러오는 중…」. 빈 화면 · "찾을 수 없습니다" 깜빡임 대신. Suspense fallback · hub.loaded 전 · 학생 화면 첫 불러오기 공통 */
export function PageLoading() {
  return (
    <div className="page flat page-loading" aria-busy="true">
      <span className="sr-only" role="status">{LOADING}</span>
      <i className="page-loading-bar title" aria-hidden />
      <i className="page-loading-bar" aria-hidden /><i className="page-loading-bar" aria-hidden /><i className="page-loading-bar" aria-hidden />
    </div>
  );
}

export function Stat({ k, v, s }: { k: string; v: ReactNode; s?: ReactNode }) {
  return (
    <div className="card stat">
      <div className="k">{k}</div>
      <div className="v">{v}</div>
      {s && <div className="s">{s}</div>}
    </div>
  );
}

/* ── 공통 카드 (B-61): 흰 바탕 · 1px 선 · 카드 모서리 토큰 · 그림자 없음. 머리 줄 = 카테고리(점) · 제목 · 오른쪽 actions.
   tone = 카테고리 색 1 · 2 · 3(tokens --cat-1/2/3, BI 세 색): 카드 위 띠 + 카테고리 점. editing = 테두리 deep(제자리 편집 중).
   학생 화면 카드(미션 · 홈 · 요청 고르기 · 졸업 요건 요약)가 이것을 쓰고, 교직원 화면도 쓸 수 있다 ── */
export type CardTone = 1 | 2 | 3;
export function Card({ tone, cat, title, meta, actions, editing, as: Tag = 'div', className, children, ...rest }: {
  tone?: CardTone; cat?: ReactNode; title?: ReactNode; meta?: ReactNode; actions?: ReactNode; editing?: boolean;
  as?: 'div' | 'li' | 'section'; className?: string; children?: ReactNode; 'aria-label'?: string;
}) {
  const head = cat || title || meta || actions;
  return (
    <Tag className={['ui-card', tone ? `cat-${tone}` : '', editing ? 'editing' : '', className || ''].filter(Boolean).join(' ')} {...rest}>
      {head && <div className="ui-card-head">
        {cat && <span className="ui-card-cat">{tone && <i aria-hidden />}{cat}</span>}
        {title && <h2 className="ui-card-title">{title}</h2>}
        {meta && <span className="ui-card-meta">{meta}</span>}
        {actions && <span className="ui-card-actions">{actions}</span>}
      </div>}
      {children}
    </Tag>
  );
}

export function Badge({ children, tone }: { children: ReactNode; tone?: 'green' | 'gold' | 'orange' | 'red' | 'deep' | 'line' }) {
  return <span className={`badge ${tone || ''}`}>{children}</span>;
}

/** 과목 구분 배지 (별표 3): 코어는 학칙 제17조로 가는 링크(화면에서 바꾸지 않음), 기초교과·특강은 표시만 */
export function SubjectKindBadge({ kind }: { kind: '코어' | '기초교과' | '특강' }) {
  return kind === '코어'
    ? <Link href="/hakchik#art17" className="badge kind-core" title="코어 과목은 학칙 제17조가 정합니다">코어</Link>
    : <span className={`badge kind-${kind === '특강' ? 'special' : 'basic'}`}>{kind}</span>;
}

/** 조문 링크 칩: 제33조 → /hakchik#art33 */
export function ArtLink({ no, label }: { no: number; label?: string }) {
  return <Link className="chip art-ref" href={`/hakchik#art${no}`}>{label || `제${no}조`}</Link>;
}

export function FormLink({ no, label }: { no: number; label?: string }) {
  return <Link className="chip sys form-ref" href={`/forms/${no}`}>{label || `별지 ${no}`}</Link>;
}

const STATUS_TONE: Record<string, 'green' | 'gold' | 'orange' | 'red' | 'deep' | 'line'> = {
  재학: 'green', 체험입학: 'gold', 문의: 'line', 졸업: 'deep', 퇴교: 'red',
  신청: 'gold', 승인: 'green', 반려: 'red', 구매완료: 'orange', 전표등록: 'deep',
};
export function StatusBadge({ s }: { s: string }) {
  return <Badge tone={STATUS_TONE[s]}>{s}</Badge>;
}

/* ── 목록 거르기 (공통 부품) ──
   규칙: 무엇을 볼지(상태·화면 전환)는 밑줄 탭(ListTabs), 좁히기(반 등)는 옅은 칩(FilterChips), 2~3개 모드 전환만 세그먼트(.seg).
   한 줄에 세그먼트 두 개를 나란히 두지 않는다 — 같은 모양이 붙어 있으면 다른 조건인지 알기 어렵다. */
export const CLASS_OPTIONS = ['전체', '어니스트반', '드림반', '콜링반'] as const;

/** 밑줄 탭: 목록의 상태를 고른다. 수가 0인 탭은 흐리게 (없애지는 않는다) */
/** short: 휴대폰(≤760)에서만 쓰는 짧은 이름 (360 폭에서 탭 줄이 한 줄에 들어가게). 읽기용 이름(aria-label)은 늘 긴 이름 */
export function ListTabs<T extends string>({ items, value, onChange }: { items: { key: T; label?: string; short?: string; count?: number }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="tabs list-tabs" role="tablist">
      {items.map(i => (
        <button key={i.key} role="tab" aria-selected={value === i.key} aria-label={i.short ? `${i.label || i.key}${i.count !== undefined ? ` ${i.count}` : ''}` : undefined} className={value === i.key ? 'on' : ''} onClick={() => onChange(i.key)}>
          {i.short ? <><span className="w-only">{i.label || i.key}</span><span className="m-only" aria-hidden>{i.short}</span></> : i.label || i.key}{i.count !== undefined && <span className="tab-count">{i.count}</span>}
        </button>
      ))}
    </div>
  );
}

/** 칩 고르기: 옅은 알약 (선택은 브랜드 옅은 바탕). label은 화면에 그리지 않고 읽기용 이름(aria-label)으로만 — 칩 줄은 첫 칩 "전체"부터 (하윤 2026-12-08) */
export function FilterChips<T extends string>({ label, options, value, onChange, counts }: { label?: string; options: readonly T[]; value: T; onChange: (v: T) => void; counts?: Partial<Record<T, number>> }) {
  return (
    <div className="filter-chips" role="group" aria-label={label}>
      {options.map(o => {
        const n = counts?.[o];
        return <button key={o} type="button" aria-pressed={value === o} className={`${value === o ? 'on' : ''}${n === 0 ? ' empty' : ''}`} onClick={() => onChange(o)}>{o}{n !== undefined && <span className="chip-n">{n}</span>}</button>;
      })}
    </div>
  );
}

/** 반 거르기 (학생 명단·출석·생기부·진도 보고서·졸업 요건 공통) */
export function ClassFilter({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return <FilterChips label="반" options={CLASS_OPTIONS as readonly string[]} value={value} onChange={onChange} />;
}

/** 거르기 줄: 왼쪽 거르기들, 오른쪽 검색 등 */
export function FilterBar({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return <div className="filter-bar"><div className="filter-bar-left">{children}</div>{right && <div className="filter-bar-right">{right}</div>}</div>;
}

/** 빈 화면 (표 밖): 제목(선택) · 안내 문장 한 줄 · 다음 동작(선택). 상자 · 선 없이 시작선 왼쪽 정렬. 표 안 빈 줄은 td.empty-cell */
/** size="sm" = 구역 안 작은 빈 줄(제목 없이 안내 한 줄, 위아래 여백만 작게) */
export function EmptyState({ title, children, action, size }: { title?: ReactNode; children?: ReactNode; action?: ReactNode; size?: 'sm' }) {
  return (
    <div className={`empty-state${size === 'sm' ? ' sm' : ''}`}>
      {title && <p className="empty-state-title">{title}</p>}
      {children && <p className="empty-state-desc">{children}</p>}
      {action && <div className="empty-state-action">{action}</div>}
    </div>
  );
}

/** 아이콘 단추: 글자 없이 기호 하나(← → ⋯). 회색 상자 없이, 누르는 영역 40(sm 32) 정사각 고정, hover 때만 옅은 바탕. label = 접근성 이름 + 마우스 설명 */
export function IconButton({ label, onClick, children, size, disabled, expanded }: { label: string; onClick: () => void; children: ReactNode; size?: 'sm'; disabled?: boolean; expanded?: boolean }) {
  return <button type="button" className={`btn icon${size === 'sm' ? ' sm' : ''}`} aria-label={label} title={label} onClick={onClick} disabled={disabled} aria-expanded={expanded}>{children}</button>;
}

/* ── 상태 색 (app/tokens.css --tone-*) ── */
export type Tone = 'ok' | 'caution' | 'danger' | 'neutral';

/** 수 요약 한 줄: "출석 18 · 지각 1 · 결석 0 …". 수가 0이 아닐 때만 그 상태의 색 점과 숫자 색을 쓴다 (상자·알약 없음) */
/** text = 숫자 대신 보일 글(금액 등, 예: 1,000원). 색 · 0 흐림은 n으로 정한다 */
export function CountStrip({ items }: { items: { label: string; n: number; tone?: Tone; text?: string }[] }) {
  return (
    <div className="count-strip">
      {items.map(i => (
        <span key={i.label} className={`count-item ${i.n ? `t-${i.tone || 'neutral'}` : 'zero'}`}>
          <span className="count-label">{i.label}</span><b>{i.text ?? i.n}</b>
        </span>
      ))}
    </div>
  );
}

/* ── 펼침 목록 (Select) ──
   여러 값 중 하나를 고르는 "기간·버전·대상" (학년도, 쿼터, 회차, 학생)은 가로 토글이 아니라 펼침 목록으로 고른다.
   값이 늘어나도 자리가 그대로이고, 지금 고른 값 하나만 보여서 화면이 조용하다. */
/** placeholder: 아직 고르지 않았을 때(value가 options에 없을 때, 보통 '') 닫힌 칸에만 보이는 자리 글자 — 펼친 목록에는 나오지 않는다("선택", 개발자 12/9) */
export function Select<T extends string | number>({ value, onChange, options, label, title, placeholder }: {
  value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; label?: string; title?: string; placeholder?: string;
}) {
  return (
    <label className="pick" title={title}>
      {label && <span className="pick-label">{label}</span>}
      <select value={String(value)} aria-label={label || title}
        onChange={e => { const o = options.find(x => String(x.value) === e.target.value); if (o) onChange(o.value); }}>
        {placeholder && <option value="" disabled hidden>{placeholder}</option>}
        {options.map(o => <option key={String(o.value)} value={String(o.value)}>{o.label}</option>)}
      </select>
    </label>
  );
}

/** 학년도 고르기: 최근 학년도가 위로 */
export function YearSelect({ value, onChange, years, suffix }: { value: number; onChange: (y: number) => void; years: number[]; suffix?: (y: number) => string }) {
  const list = [...new Set([...years, value])].sort((a, b) => b - a);
  return <Select value={value} onChange={onChange} title="학년도" options={list.map(y => ({ value: y, label: `${y}학년도${suffix ? suffix(y) : ''}` }))} />;
}

/** 창 바깥(어두운 배경)을 눌렀을 때: 창 안에 적어 둔 글이 있으면 한 번 묻고 닫는다 (실수로 눌러 입력이 사라지지 않게, 기능 점검 2026-12-03) */
export const DISCARD_EVENT = 'hils-discard-ask';
export type DiscardAsk = { go: () => void; editing?: boolean };
/** 창 안 글 칸 중 연 뒤 고친 것이 있는가 (규칙 lib/discard.ts, 처음 포커스 때 값은 components/DiscardAsk.tsx가 data-open-value에 적는다) */
export function typedSinceOpen(root: HTMLElement) {
  if (root.closest('[data-autosave]') || root.querySelector('[data-autosave]')) return false; // 칸을 고치는 순간 저장하는 창
  return [...root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('textarea, input')]
    .some(i => isWritingField(i.tagName, i.getAttribute('type')) && fieldChanged(i.value, i.dataset.openValue));
}
/** 창을 닫지 않고 저장한 뒤 부른다: 창 안 글 칸의 기준 값을 지금 값으로 (el = 창 안 아무 요소) */
export function rebaseOpenValues(el: Element | null | undefined) {
  const root = el?.closest('.modal-bg');
  if (root) rebase([...root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('textarea, input')]);
}
/** 창을 떠나는 다른 길(예: 저장 뒤 다음 학생으로)에서 같은 묻는 창을 띄운다. 받는 부품이 없을 때만 기본 confirm */
/** editing = 저장된 기록을 고치던 중("저장 안 함"), 아니면 새로 쓰던 것("삭제") — 문구는 lib/messages leaveSpec */
export function askDiscard(go: () => void, editing = false) {
  const ev = new CustomEvent<DiscardAsk>(DISCARD_EVENT, { detail: { go, editing }, cancelable: true });
  if (window.dispatchEvent(ev)) go(); // 받는 부품(DiscardAskHost)이 없는 화면은 없다: 없으면 묻지 않고 진행
}
/** 브라우저 confirm 대신 화면 안 확인 창 (문구는 lib/messages.ts 한 벌): if (await ask(askRemove('이 기록'))) … */
export const ASK_EVENT = 'hils-ask';
export type AskRequest = { spec: AskSpec; resolve: (ok: boolean) => void };
export function ask(spec: AskSpec): Promise<boolean> {
  return new Promise(resolve => {
    const ev = new CustomEvent<AskRequest>(ASK_EVENT, { detail: { spec, resolve }, cancelable: true });
    if (window.dispatchEvent(ev)) resolve(false); // 받는 부품이 없으면 실행하지 않는다
  });
}
/** 창 바깥 누르기(Esc도 Shell이 이것으로 보낸다): 고친 글이 있으면 화면 안 창으로 묻고 닫는다 */
export function backdropClose(onClose: () => void) {
  return (e: React.MouseEvent<HTMLElement>) => {
    if (e.target !== e.currentTarget) return;
    if (!typedSinceOpen(e.currentTarget)) { onClose(); return; }
    askDiscard(onClose); // DiscardAskHost(app/layout)가 받아 묻는다
  };
}

/** 화면 안 확인 창 (브라우저 기본 confirm 대신). 본문은 긴 미리보기도 담는다. Esc · 바깥 누르기 = 취소, 포커스는 "취소"(Enter로 되돌릴 수 없는 일이 일어나지 않게) */
export function ConfirmDialog({ title, children, ok, cancel = '취소', danger, onOk, onClose, extra }: { title: string; children?: ReactNode; ok: string; cancel?: string; danger?: boolean; onOk: () => void; onClose: () => void; extra?: ReactNode /* 버튼 줄 왼쪽 끝 글자 링크 (예: 고친 것 버리고 나가기) */ }) {
  return (
    <div className="modal-bg" onClick={e => { if (e.target === e.currentTarget) onClose(); }} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}>
      <div className="modal confirm-dialog" role="alertdialog" aria-modal="true" aria-label={title}>
        <h2>{title}</h2>
        {children && <div className="confirm-body">{children}</div>}
        <div className="row confirm-acts">
          {extra && <span className="confirm-extra">{extra}</span>}
          {/* 단추는 두 벌뿐 (하윤 12/8): 사라지는 일 = 취소 / 삭제(빨강), 그 밖 = 취소 / 확인(deep). ok · cancel 글자는 받지만 쓰지 않는다 — 무엇을 하는지는 제목이 말한다 */}
          <button className="btn" onClick={onClose} autoFocus aria-label={cancel !== '취소' ? `취소 (${cancel})` : undefined}>취소</button>
          <button className={`btn ${danger ? 'warn' : 'primary'}`} onClick={() => { onOk(); onClose(); }} aria-label={ok !== (danger ? '삭제' : '확인') ? `${danger ? '삭제' : '확인'} (${ok})` : undefined}>{danger ? '삭제' : '확인'}</button>
        </div>
      </div>
    </div>
  );
}

/* ── 목록 줄 전체 누르기 (공통, 하윤 2026-12-08: 학생 명단처럼 줄 어디를 눌러도 열린다) ──
   <tr {...rowLink(() => open(x))}> 한 줄로: hover 면 · 커서(.row-link) · Tab으로 줄에 오기 · Enter/Space로 열기 · 포커스 표시가 모든 목록에서 같다.
   줄 안의 단추 · 링크 · 체크 · 고르기 · 입력을 누르면 그것만 동작하고 줄은 열리지 않는다(따로 stopPropagation 하지 않아도 된다).
   줄 끝에는 늘 <td className="chev" aria-hidden>›</td> (휴대폰 두 줄 모양에서는 숨김). */
const IN_ROW_CONTROL = 'a, button, input, select, textarea, label, summary, [role="button"], [contenteditable="true"]';
export function rowLink(open: () => void, className = '') {
  return {
    className: `row-link${className ? ` ${className}` : ''}`,
    tabIndex: 0,
    onClick: (e: ReactMouseEvent<HTMLElement>) => {
      const t = e.target as HTMLElement;
      if (!e.currentTarget.contains(t) || t.closest('.modal-bg, .modal, .picker-sheet')) return; // 줄 안에서 연 창 · 포털에서 올라온 누르기
      const hit = t.closest(IN_ROW_CONTROL);
      if (hit && hit !== e.currentTarget && e.currentTarget.contains(hit)) return;
      if (window.getSelection()?.toString()) return; // 글자를 끌어 고른 것은 열기가 아니다
      open();
    },
    onKeyDown: (e: ReactKeyboardEvent<HTMLElement>) => {
      if (e.target !== e.currentTarget) return;
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
    },
  };
}

/* ── 휴대폰 목록 표(.m-rows) 빈 칸 표시: 글자가 없거나 "-" · "–"뿐인 칸에 data-blank를 단다 (단추 · 입력 · 그림이 있는 칸은 빼고).
   system.css가 휴대폰 2줄에서 그 칸을 이름표와 함께 숨긴다. 화면마다 손대지 않게 Shell 한 곳에서 부른다 */
const BLANK_TEXT = new Set(['', '-', '–', '—']);
export function markBlankCells(root: ParentNode = document) {
  root.querySelectorAll<HTMLTableCellElement>('table.m-rows td').forEach(td => {
    const blank = BLANK_TEXT.has((td.textContent || '').trim()) && !td.querySelector('button, input, select, textarea, img, svg, a');
    if (blank !== td.hasAttribute('data-blank')) td.toggleAttribute('data-blank', blank);
  });
}
export function useBlankCells() {
  useEffect(() => {
    let raf = 0;
    const run = () => { raf = 0; markBlankCells(); };
    run();
    const mo = new MutationObserver(() => { if (!raf) raf = requestAnimationFrame(run); });
    mo.observe(document.body, { childList: true, subtree: true, characterData: true });
    return () => { mo.disconnect(); if (raf) cancelAnimationFrame(raf); };
  }, []);
}

/* ── 줄 아래 펼침 목록 (공통 부품: 성적 · 교직원, 하윤 2026-12-08 "바로 밑에 열리는 식") ──
   줄을 누르면 그 줄 바로 아래에 내용이 펼쳐진다. 하나만 열리고, 다른 줄을 열면 열린 것은 닫힌다.
   위쪽 줄이 닫혀 누른 줄이 밀려 올라가면 같은 화면 위치에 남도록 스크롤을 보정한다. 열린 줄 = 옅은 바탕 + ▾ 회전 */
export function useExpand(onClose?: (id: string) => void) {
  const [open, setOpenRaw] = useState<string | null>(null);
  const anchor = useRef<{ id: string; top: number } | null>(null);
  const setOpen = (id: string | null) => { if (open && open !== id) onClose?.(open); setOpenRaw(id); };
  const toggle = (id: string, el: HTMLElement) => {
    anchor.current = { id, top: el.getBoundingClientRect().top };
    setOpen(open === id ? null : id);
  };
  useLayoutEffect(() => {
    const a = anchor.current;
    anchor.current = null;
    if (!a) return;
    const el = document.querySelector<HTMLElement>(`[data-expand="${CSS.escape(a.id)}"]`);
    if (!el) return;
    const d = el.getBoundingClientRect().top - a.top;
    if (Math.abs(d) >= 1) scrollParent(el).scrollBy(0, d);
  }, [open]);
  return { open, setOpen, toggle };
}
/** 세로로 스크롤되는 가장 가까운 조상 (없으면 문서) */
function scrollParent(el: HTMLElement): { scrollBy: (x: number, y: number) => void } {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight) return p;
  }
  return window;
}
/** 펼침 목록 한 줄: <ul className="x-list"> 안에. title(굵게) · meta(작게) · end(오른쪽, 배지 등) + ▾ */
export function ExpandItem({ id, open, onToggle, title, meta, end, children }: {
  id: string; open: boolean; onToggle: (id: string, el: HTMLElement) => void; title: ReactNode; meta?: ReactNode; end?: ReactNode; children?: ReactNode;
}) {
  return (
    <li className={open ? 'on' : ''}>
      <button type="button" className="x-row" data-expand={id} aria-expanded={open} onClick={e => onToggle(id, e.currentTarget)}>
        <span className="x-row-title">{title}</span>
        {meta && <span className="x-row-meta">{meta}</span>}
        {end && <span className="x-row-end">{end}</span>}
        <Chevron dir="down" size="sm" />
      </button>
      {open && <div className="x-open">{children}</div>}
    </li>
  );
}

/* ── 휴대폰 학생 고르기 (공통 부품, 카드 "휴대폰 화면 전체 검수") ──
   막대: ‹ [학생 이름 ▾] › — 가운데 단추를 누르면 아래에서 올라오는 목록(반 칩 + 이름 검색 + 학생 줄), 고르면 닫힘, 바깥 · Esc로 닫힘.
   bar={false}면 막대 없이 목록만(아래 탭 "학생 찾기"): open · onOpenChange로 연다.
   웹(>760)에서는 쓰는 화면이 막대를 숨기고(.m-only) 지금 목록 · 표를 그대로 보인다. */
export function StudentPicker({ students, value, onChange, sub, bar = true, open, onOpenChange, title = PICKER.title }: {
  students: Student[]; value?: string; onChange: (id: string) => void; sub?: (s: Student) => ReactNode;
  bar?: boolean; open?: boolean; onOpenChange?: (open: boolean) => void; title?: string;
}) {
  const [selfOpen, setSelfOpen] = useState(false);
  const isOpen = open ?? selfOpen;
  const setOpen = (o: boolean) => { if (open === undefined) setSelfOpen(o); onOpenChange?.(o); };
  const i = students.findIndex(s => s.id === value);
  const cur = i >= 0 ? students[i] : undefined;
  const go = (d: number) => { const n = students[i + d]; if (n) onChange(n.id); };
  return (
    <>
      {bar && (
        <div className="stu-picker m-only">
          <IconButton label={PICKER.prev} onClick={() => go(-1)} disabled={i <= 0}><Chevron dir="left" /></IconButton>
          <button type="button" className="stu-picker-btn" aria-haspopup="dialog" aria-expanded={isOpen} onClick={() => setOpen(true)}>
            <span className="stu-picker-name">{cur?.name || PICKER.title}</span>
            {cur && <span className="stu-picker-meta">{[cur.classGroup, gradeLabel(cur.birthYear)].filter(Boolean).join(' · ')}</span>}
            <Chevron dir="down" size="sm" />
          </button>
          <IconButton label={PICKER.next} onClick={() => go(1)} disabled={i < 0 || i >= students.length - 1}><Chevron dir="right" /></IconButton>
        </div>
      )}
      {isOpen && <StudentSheet title={title} students={students} value={value} sub={sub} onClose={() => setOpen(false)} onPick={id => { setOpen(false); onChange(id); }} />}
    </>
  );
}

/** 아래에서 올라오는 학생 목록 (StudentPicker 안에서만 쓴다) */
function StudentSheet({ title, students, value, sub, onPick, onClose }: { title: string; students: Student[]; value?: string; sub?: (s: Student) => ReactNode; onPick: (id: string) => void; onClose: () => void }) {
  const [cls, setCls] = useState('전체');
  const [q, setQ] = useState('');
  const listRef = useRef<HTMLUListElement>(null);
  useEffect(() => {
    document.body.style.overflow = 'hidden';
    listRef.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: 'center' });
    return () => { document.body.style.overflow = ''; };
  }, []);
  const shown = students.filter(s => (cls === '전체' || s.classGroup === cls) && (!q.trim() || s.name.includes(q.trim())));
  return (
    <div className="modal-bg picker-bg" onClick={backdropClose(onClose)}>
      <div className="picker-sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="picker-head">
          <h2>{title}</h2>
          <IconButton label={PICKER.close} onClick={onClose}><CloseIcon /></IconButton>
        </div>
        <ClassFilter value={cls} onChange={setCls} />
        <input className="input picker-search" type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={PICKER.search} aria-label={PICKER.search} />
        <ul className="picker-list" ref={listRef} role="listbox" aria-label={title}>
          {shown.map(s => (
            <li key={s.id}>
              <button type="button" role="option" aria-selected={s.id === value} className={s.id === value ? 'on' : ''} onClick={() => onPick(s.id)}>
                <span className="picker-name">{s.name}</span>
                <span className="picker-meta">{[s.classGroup, gradeLabel(s.birthYear)].filter(Boolean).join(' · ')}</span>
                {sub && <span className="picker-sub">{sub(s)}</span>}
                <svg className="icon-line sm picker-check" viewBox="0 0 24 24" aria-hidden><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
              </button>
            </li>
          ))}
          {!shown.length && <li className="picker-empty">{PICKER.empty}</li>}
        </ul>
      </div>
    </div>
  );
}

/* ── 선 아이콘: 화살표 (chevron) · 닫기 ── 글자 화살표(← → ‹ › ▾) 대신. 선 굵기 · 끝 모양은 Shell 아이콘과 같다(1.8 · 둥근 끝).
   크기는 토큰 --icon-md(20) · --icon-sm(16). 방향은 path로 그려 회전 없이 자리가 그대로 (메뉴 서랍만 열림 때 회전) */
const CHEVRON: Record<'left' | 'right' | 'down' | 'up', string> = { left: 'M15 6l-6 6 6 6', right: 'M9 6l6 6-6 6', down: 'M6 9l6 6 6-6', up: 'M6 15l6-6 6 6' };
export function Chevron({ dir, size = 'md' }: { dir: 'left' | 'right' | 'down' | 'up'; size?: 'sm' | 'md' }) {
  return <svg className={`icon-line ${size}`} viewBox="0 0 24 24" aria-hidden="true"><path d={CHEVRON[dir]} /></svg>;
}
export function CloseIcon() {
  return <svg className="icon-line md" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>;
}

/* ── 날짜 고르기 (공통 부품, 하윤 2026-12-08 · 12-09 화살표 모으기): ‹ › [4월 21일 (수) 오늘 ▾] ──
   날짜 글자는 상자 없는 글자 단추(hover · 포커스 때만 같은 크기 옅은 바탕). 폭은 --date-label-w로 고정("12월 30일 (수) 오늘" 기준)이라
   ‹ › 와 같은 줄의 요약이 날짜에 따라 움직이지 않고, 안에서는 글자 바로 뒤에 "오늘" · ▾ 가 붙는다(왼쪽 맞춤). 다른 해는 "26. 12. 30 (화)" 짧은 꼴. 누르면 직접 만든 달력(데스크톱 = 아래 작은 판, 아래 공간이 모자라고 위가 더 넉넉하면 위로 · 휴대폰 = 아래 시트).
   포커스 이동은 모두 preventScroll — 달력을 열고 닫아도 화면이 밀리지 않는다(B-14).
   max를 주면 그 뒤 날짜는 고를 수 없고 › 도 막힌다. isOff = 수업 없는 날(흐리게, lib/weeks.ts isNoClassDay를 화면이 넘긴다) */

export function DateNav({ value, onChange, max, isOff, label = DATE_NAV.open }: { value: string; onChange: (d: string) => void; max?: string; isOff?: (d: string) => boolean; label?: string }) {
  const wrap = useRef<HTMLSpanElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const dp = useDatePop(wrap, btn);
  const now = todayStr();
  const nextOk = !max || shiftDate(value, 1) <= max;
  const pick = (d: string) => { onChange(d); dp.close(); };
  return (
    <span className="date-nav" ref={wrap}>
      <IconButton label={DATE_NAV.prev} onClick={() => onChange(shiftDate(value, -1))}><Chevron dir="left" /></IconButton>
      <IconButton label={DATE_NAV.next} onClick={() => onChange(shiftDate(value, 1))} disabled={!nextOk}><Chevron dir="right" /></IconButton>
      <button ref={btn} type="button" className="date-nav-btn" aria-haspopup="dialog" aria-expanded={dp.open} aria-label={`${label}: ${dateLabel(value, now)}`}
        onClick={dp.toggle}>
        <span className="date-nav-text">{dateLabel(value, now)}</span>
        {value === now && <span className="date-nav-today">{DATE_NAV.today}</span>}
        <Chevron dir="down" size="sm" />
      </button>
      {dp.layer(`date-pop${dp.up ? ' up' : ''}`, label, <Calendar value={value} max={max} isOff={isOff} onPick={pick} onClose={dp.close} />)}
    </span>
  );
}

/** 날짜 입력 칸 (양식용, B-05): 입력 칸 모양 + 짧은 글자 "2027. 4. 21.", 비면 흐린 "날짜 고르기". 누르면 DateNav와 같은 달력 판(useDatePop · Calendar)이
 *  열리고, 머리에서 해 · 달을 바로 고른다(생년월일처럼 먼 해). 판 안 「지우기」로 비운다(onChange('')). disabled면 열리지 않는다 */
export function DateField({ value, onChange, disabled, min, max, placeholder = DATE_NAV.open, 'aria-label': ariaLabel, title }: {
  value: string; onChange: (d: string) => void; disabled?: boolean; min?: string; max?: string; placeholder?: string; 'aria-label'?: string; title?: string;
}) {
  const wrap = useRef<HTMLSpanElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const dp = useDatePop(wrap, btn);
  const pick = (d: string) => { onChange(d); dp.close(); };
  const text = value ? `${Number(value.slice(0, 4))}. ${Number(value.slice(5, 7))}. ${Number(value.slice(8, 10))}.` : '';
  const label = ariaLabel || placeholder;
  return (
    <span className="date-field" ref={wrap}>
      <button ref={btn} type="button" className="input date-field-btn" disabled={disabled} title={title} aria-haspopup="dialog" aria-expanded={dp.open}
        aria-label={`${label}: ${text || '비어 있음'}`} onClick={() => { if (!disabled) dp.toggle(); }}>
        {text ? <span>{text}</span> : <span className="muted">{placeholder}</span>}
      </button>
      {!disabled && dp.layer(`date-pop${dp.up ? ' up' : ''}`, label, <Calendar value={value} min={min} max={max} jump onPick={pick} onClose={dp.close} onClear={value ? () => pick('') : undefined} />)}
    </span>
  );
}

/** 달력 판 열기 · 자리 · 닫기 (DateNav · DateField 공통). 데스크톱 판은 document.body에 position: fixed로 그려 잘라내는 조상(.table-wrap 등)에
 *  잘리거나 그 상자를 스크롤시키지 않는다. 열린 뒤(그리기 전) 재서 아래 공간이 모자라고 위가 더 넉넉하면 위로, 가로는 창 안으로 맞춘다 (popPlace).
 *  재기 전 한 번은 opacity 0(visibility hidden이면 달력 첫 칸 포커스가 안 걸림). 판은 body 끝에 있어 Tab · Shift+Tab은 닫고 여는 단추로 돌린다 */
function useDatePop(wrap: RefObject<HTMLElement | null>, btn: RefObject<HTMLButtonElement | null>) {
  const [open, setOpen] = useState(false);
  const [sheet, setSheet] = useState(false);
  const pop = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<ReturnType<typeof popPlace> | null>(null);
  const close = () => { setOpen(false); btn.current?.focus({ preventScroll: true }); };
  const toggle = () => { setSheet(window.matchMedia('(max-width: 760px)').matches); setOpen(o => !o); };
  useLayoutEffect(() => {
    if (!open || sheet) { setPlace(null); return; }
    const w = wrap.current?.getBoundingClientRect(), el = pop.current;
    if (!w || !el) return;
    const gap = parseFloat(getComputedStyle(el).getPropertyValue('--s-1')) || 0;
    setPlace(popPlace(w, el.offsetWidth, el.offsetHeight, document.documentElement.clientWidth, window.innerHeight, gap));
  }, [open, sheet, wrap]);
  // 데스크톱 판: 바깥을 누르면 닫힘(판은 body에 있어 함께 검사) · 바깥이 스크롤되거나 창 크기가 바뀌면 닫힘(자리를 따라가며 흔들리지 않게)
  useEffect(() => {
    if (!open || sheet) return;
    const inside = (t: EventTarget | null) => !!t && (wrap.current?.contains(t as Node) || pop.current?.contains(t as Node));
    const down = (e: MouseEvent) => { if (!inside(e.target)) setOpen(false); };
    const scroll = (e: Event) => { if (!inside(e.target)) setOpen(false); };
    const resize = () => setOpen(false);
    document.addEventListener('mousedown', down);
    document.addEventListener('scroll', scroll, true);
    window.addEventListener('resize', resize);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('scroll', scroll, true); window.removeEventListener('resize', resize); };
  }, [open, sheet, wrap]);
  /** 판 그리기: 데스크톱 = body에 fixed 판, 휴대폰 = 아래 시트 */
  const layer = (className: string, label: string, cal: ReactNode) => <>
    {open && !sheet && createPortal(
      <div ref={pop} className={className} role="dialog" aria-label={label}
        onKeyDown={e => { if (e.key === 'Tab') { e.preventDefault(); close(); } }}
        style={place ? { left: place.left, top: place.top, bottom: place.bottom } : { opacity: 0, pointerEvents: 'none' }}>{cal}</div>, document.body)}
    {open && sheet && (
      <div className="modal-bg picker-bg" onClick={backdropClose(close)}>
        <div className="picker-sheet date-sheet" role="dialog" aria-modal="true" aria-label={label}>{cal}</div>
      </div>
    )}
  </>;
  return { open, up: !!place?.up, toggle, close, layer };
}

/** 월 달력 (DateNav 안): 머리 "2027년 4월" + ‹ ›, 요일 줄, 6주 칸. 화살표 키로 날짜 이동 · Enter 고르기 · Esc 닫기 */
function Calendar({ value, min, max, isOff, jump, onPick, onClose, onClear }: {
  value: string; min?: string; max?: string; isOff?: (d: string) => boolean; onPick: (d: string) => void; onClose: () => void;
  jump?: boolean; // 머리에서 해 · 달 바로 고르기 (DateField)
  onClear?: () => void; // 값 지우기 (DateField, 값 있을 때만)
}) {
  const now = todayStr();
  const start = value || (max && now > max ? max : min && now < min ? min : now);
  const [month, setMonth] = useState(start.slice(0, 7));
  const [focus, setFocus] = useState(start);
  const grid = useRef<HTMLDivElement>(null);
  const moved = useRef(false);
  const keepFocus = useRef(false); // 해 · 달 고르기 뒤에는 포커스를 고르기 칸에 둔다
  useEffect(() => {
    if (keepFocus.current) { keepFocus.current = false; return; }
    if (!moved.current) { moved.current = true; grid.current?.querySelector<HTMLElement>(`[data-d="${focus}"]`)?.focus({ preventScroll: true }); return; }
    grid.current?.querySelector<HTMLElement>(`[data-d="${focus}"]`)?.focus({ preventScroll: true });
  }, [focus, month]);
  const blocked = (d: string) => (!!max && d > max) || (!!min && d < min);
  const nextMonthOk = !max || `${addMonth(month, 1)}-01` <= max;
  const prevMonthOk = !min || `${month}-31` >= min;
  // 해 · 달 고르기: 고른 달로 넘기고 포커스도 그 달 같은 날(없으면 말일)로
  const jumpTo = (ym: string) => {
    keepFocus.current = true;
    setMonth(ym);
    const last = monthCells(ym).filter(Boolean).pop()!;
    const d = `${ym}-${focus.slice(8)}`;
    setFocus(d > last ? last : d);
  };
  const yearNow = Number(now.slice(0, 4));
  const years = jump ? Array.from({ length: (max ? Number(max.slice(0, 4)) : yearNow + 10) - (min ? Number(min.slice(0, 4)) : 1940) + 1 }, (_, i) => (max ? Number(max.slice(0, 4)) : yearNow + 10) - i) : [];
  const onKey = (e: ReactKeyboardEvent) => {
    const step: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); return; }
    if ((e.target as HTMLElement).tagName === 'SELECT') return; // 해 · 달 고르기 칸의 화살표는 그 칸 몫
    if (!(e.key in step)) return;
    e.preventDefault();
    const d = shiftDate(focus, step[e.key]);
    if (blocked(d)) return;
    setFocus(d); if (d.slice(0, 7) !== month) setMonth(d.slice(0, 7));
  };
  const [y, m] = month.split('-').map(Number);
  return (
    <div className="cal" onKeyDown={onKey}>
      <div className="cal-head">
        <IconButton label={DATE_NAV.prevMonth} onClick={() => setMonth(addMonth(month, -1))} disabled={!prevMonthOk}><Chevron dir="left" /></IconButton>
        {jump ? (
          <span className="cal-title cal-jump">
            <select className="input compact" aria-label={DATE_NAV.year} value={y} onChange={e => jumpTo(`${e.target.value}-${String(m).padStart(2, '0')}`)}>{(years.includes(y) ? years : [y, ...years]).map(n => <option key={n} value={n}>{n}년</option>)}</select>
            <select className="input compact" aria-label={DATE_NAV.month} value={m} onChange={e => jumpTo(`${y}-${String(e.target.value).padStart(2, '0')}`)}>{Array.from({ length: 12 }, (_, i) => i + 1).map(n => <option key={n} value={n}>{n}월</option>)}</select>
          </span>
        ) : <b className="cal-title" aria-live="polite">{y}년 {m}월</b>}
        <IconButton label={DATE_NAV.nextMonth} onClick={() => setMonth(addMonth(month, 1))} disabled={!nextMonthOk}><Chevron dir="right" /></IconButton>
      </div>
      <div className="cal-grid" role="grid" ref={grid}>
        {DOW_KO.map((d, i) => <span key={d} className={`cal-dow${i === 0 || i === 6 ? ' weekend' : ''}`} role="columnheader">{d}</span>)}
        {monthCells(month).map((d, i) => d
          ? <button key={d} type="button" role="gridcell" data-d={d} tabIndex={d === focus ? 0 : -1}
              className={`cal-day${d === value ? ' on' : ''}${d === now ? ' today' : ''}${isOff?.(d) ? ' off' : ''}`}
              aria-selected={d === value} aria-current={d === now ? 'date' : undefined} aria-label={dateLabel(d, '')} disabled={blocked(d)}
              onClick={() => onPick(d)}>{Number(d.slice(8))}</button>
          : <span key={`e${i}`} className="cal-day empty" aria-hidden />)}
      </div>
      <div className="cal-foot">
        <button type="button" className="linklike cal-today" onClick={() => onPick(max && now > max ? max : now)}>{DATE_NAV.today}</button>
        {onClear && <button type="button" className="linklike cal-clear" onClick={onClear}>{DATE_NAV.clear}</button>}
      </div>
    </div>
  );
}
