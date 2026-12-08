import Link from 'next/link';
import type { AskSpec } from '@/lib/messages';
import type { ReactNode } from 'react';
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

export function Stat({ k, v, s }: { k: string; v: ReactNode; s?: ReactNode }) {
  return (
    <div className="card stat">
      <div className="k">{k}</div>
      <div className="v">{v}</div>
      {s && <div className="s">{s}</div>}
    </div>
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
export function ListTabs<T extends string>({ items, value, onChange }: { items: { key: T; label?: string; count?: number }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="tabs list-tabs" role="tablist">
      {items.map(i => (
        <button key={i.key} role="tab" aria-selected={value === i.key} className={`${value === i.key ? 'on' : ''}${i.count === 0 ? ' empty' : ''}`} onClick={() => onChange(i.key)}>
          {i.label || i.key}{i.count !== undefined && <span className="tab-count">{i.count}</span>}
        </button>
      ))}
    </div>
  );
}

/** 칩 고르기: 이름표 + 옅은 알약 (선택은 브랜드 옅은 바탕) */
export function FilterChips<T extends string>({ label, options, value, onChange }: { label?: string; options: readonly T[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="filter-chips" role="group" aria-label={label}>
      {label && <span className="filter-label">{label}</span>}
      {options.map(o => <button key={o} type="button" aria-pressed={value === o} className={value === o ? 'on' : ''} onClick={() => onChange(o)}>{o}</button>)}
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
export function CountStrip({ items }: { items: { label: string; n: number; tone?: Tone }[] }) {
  return (
    <div className="count-strip">
      {items.map(i => (
        <span key={i.label} className={`count-item ${i.n ? `t-${i.tone || 'neutral'}` : 'zero'}`}>
          <span className="count-label">{i.label}</span><b>{i.n}</b>
        </span>
      ))}
    </div>
  );
}

/* ── 펼침 목록 (Select) ──
   여러 값 중 하나를 고르는 "기간·버전·대상" (학년도, 쿼터, 회차, 학생)은 가로 토글이 아니라 펼침 목록으로 고른다.
   값이 늘어나도 자리가 그대로이고, 지금 고른 값 하나만 보여서 화면이 조용하다. */
export function Select<T extends string | number>({ value, onChange, options, label, title }: {
  value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; label?: string; title?: string;
}) {
  return (
    <label className="pick" title={title}>
      {label && <span className="pick-label">{label}</span>}
      <select value={String(value)} aria-label={label || title}
        onChange={e => { const o = options.find(x => String(x.value) === e.target.value); if (o) onChange(o.value); }}>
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
