// 독서록 양식 (별표 2 사고력·독서 졸업 기준의 근거 자료). 웹에서 쓰거나 Word로 내려받아 쓴다.
import { AlignmentType, BorderStyle, Document, HeightRule, Packer, Paragraph, Table, TableCell, TableLayoutType, TableRow, TextRun, WidthType, ShadingType } from 'docx';
import { bodyWidth } from './docxTable.ts';
import type { ReadingChapter } from './types';

// 본문 폭 9906 DXA(여백 1000): 항목 22% · 내용 78%. 너비를 DXA로 적어야 미리보기에서도 칸이 접히지 않는다 (오더 Z)
const W = bodyWidth(1000);
const LABEL_W = Math.round(W * 0.22);

export const READING_FIELDS: { key: string; label: string; long?: boolean; hint?: string }[] = [
  { key: 'title', label: '책 제목' },
  { key: 'author', label: '지은이' },
  { key: 'publisher', label: '출판사' },
  { key: 'period', label: '읽은 기간', hint: '예: 3/2–3/16' },
  { key: 'category', label: '분야', hint: '교과 · 영성 · 진로 · 자유' },
  { key: 'summary', label: '줄거리 · 내용 요약', long: true },
  { key: 'quote', label: '인상 깊은 구절', long: true, hint: '쪽수와 함께' },
  { key: 'thought', label: '생각과 느낀 점', long: true },
  { key: 'apply', label: '삶에 적용할 점', long: true },
  { key: 'question', label: '하브루타 질문', long: true, hint: '함께 나누고 싶은 질문 2개' },
];

// B-61 독서록 서식 (개발자 12/9 「기존 독서록 서식 … 변형해서 고정」): 머리(책 정보) → 챕터별 기록(늘어나는 줄) → 마무리 → 완료.
// 「줄거리 · 내용 요약」은 새 서식에서 빠지고(챕터별 내용 요약으로), 예전 기록에 적힌 값은 그대로 보인다(READING_FIELDS).
export const HEAD_KEYS = ['title', 'author', 'publisher', 'period', 'category'] as const;
export const CLOSE_KEYS = ['quote', 'thought', 'apply', 'question'] as const;
export const HEAD_FIELDS = READING_FIELDS.filter(f => (HEAD_KEYS as readonly string[]).includes(f.key));
export const CLOSE_FIELDS = READING_FIELDS.filter(f => (CLOSE_KEYS as readonly string[]).includes(f.key));
/** 챕터별 기록 한 덩어리의 칸 (학생 화면 · 교직원 A4 · Word가 같이 쓴다): 위 한 줄 챕터 · 읽은 날 + 아래 기록 한 칸(통으로) */
export const CHAPTER_FIELDS: { key: keyof Omit<ReadingChapter, 'id'>; label: string; long?: boolean; hint?: string }[] = [
  { key: 'name', label: '챕터', hint: '1장. 챕터 제목' }, // 챕터 하나 = 덩어리 하나 (자리 글자 번호는 순번, chapterHint)
  { key: 'date', label: '읽은 날', hint: '3/2' },
  { key: 'text', label: '기록', long: true, hint: '읽은 내용과 생각을 자유롭게 적어요' },
];
/** 챕터 이름 칸 자리 글자: 순번 따라 「2장. 챕터 제목」 */
export const chapterHint = (n: number) => `${n}장. 챕터 제목`;
export const CHAPTER_MAX = 200; // 한 권의 챕터 덩어리 수 상한
const TEXT_MAX: Record<string, number> = { name: 40, date: 20, text: 6000 };
export const FIELD_MAX = 4000; // 머리 · 마무리 칸 글자 상한
export const blankChapter = (id: string): ReadingChapter => ({ id, name: '', date: '', text: '' });
const isBlankChapter = (c: ReadingChapter) => !c.name.trim() && !c.date.trim() && !c.text.trim();
/** 기록 글: 예전 칸(내용 요약 · 한 줄 생각)으로 만든 것은 위 요약, 빈 줄, 아래 생각으로 합쳐 보인다 */
export function chapterText(c: Partial<ReadingChapter> & { summary?: unknown; thought?: unknown }): string {
  if (typeof c.text === 'string' && c.text) return c.text;
  return [c.summary, c.thought].map(v => (typeof v === 'string' ? v.trim() : '')).filter(Boolean).join('\n\n');
}

/** 챕터 덩어리 정리 (학생 저장 · 교직원 저장 공통): 모양 맞추기 · 예전 칸 합치기 · 길이 자르기 · 빈 덩어리 빼기 · 상한 */
export function cleanChapters(x: unknown, newId: () => string): ReadingChapter[] {
  if (!Array.isArray(x)) return [];
  const seen = new Set<string>();
  return x.filter(c => c && typeof c === 'object').map(c => {
    const o = c as Record<string, unknown>;
    let id = typeof o.id === 'string' && /^[\w-]{1,40}$/.test(o.id) ? o.id : newId();
    if (seen.has(id)) id = newId();
    seen.add(id);
    const t = (k: string, v: unknown) => String(v ?? '').slice(0, TEXT_MAX[k]);
    return { id, name: t('name', o.name), date: t('date', o.date), text: t('text', chapterText(o as Partial<ReadingChapter>)) };
  }).filter(c => !isBlankChapter(c)).slice(0, CHAPTER_MAX);
}
/** 챕터마다 「기록」 최소 글자 수 (개발자 12/9 「성의 없이 작성하지 않도록」 → 「몇 자 이상으로 간단하게」): 공백 · 줄바꿈을 뺀 글자 수.
 *  「읽기 완료」 때만 막는다(화면 · 서버 같은 검사). 자동 임시 저장 · 교사 등록 · 파일 독서록은 상관없음. 학칙에는 넣지 않는 학교 운영 기준 */
export const READING_MIN_CHARS = 150;
/** 공백 · 줄바꿈을 뺀 글자 수 */
export const countChars = (text: string) => String(text || '').replace(/\s+/gu, '').length;
/** 150자가 안 된 챕터 이름 (이름이 없으면 「N번째 챕터」) */
export function shortChapters(chapters: Pick<ReadingChapter, 'name' | 'text'>[]): string[] {
  return chapters.map((c, i) => ({ c, i })).filter(({ c }) => countChars(c.text) < READING_MIN_CHARS).map(({ c, i }) => c.name.trim() || `${i + 1}번째 챕터`);
}
export const shortMessage = (names: string[]) => `챕터마다 ${READING_MIN_CHARS}자 이상 적어요. (${names.join(' · ')})`;
export const NO_CHAPTER = '챕터를 하나 이상 적어요.';
/** 「읽기 완료」를 막는 까닭 하나 (화면 · 서버 같은 함수): 기록이 있는 챕터가 없으면 NO_CHAPTER, 150자 안 된 챕터가 있으면 그 안내. 파일로 올린 독서록은 막지 않는다 */
export function completionProblem(chapters: Pick<ReadingChapter, 'name' | 'text'>[], o: { file?: boolean } = {}): string | null {
  if (o.file) return null;
  const real = chapters.filter(c => c.name.trim() || c.text.trim());
  if (!real.some(c => c.text.trim())) return NO_CHAPTER;
  const short = shortChapters(real);
  return short.length ? shortMessage(short) : null;
}

/** 브라우저 임시 보관 (학생 독서록 자동 저장이 서버에 닿지 못한 때): 키 = 학생 id + 독서록 id. 서버 저장이 되면 지운다 */
export type ReadingDraft = { content: Record<string, string>; chapters: ReadingChapter[]; total: string };
export type LocalDraft = { at: string; d: ReadingDraft };
export const draftKey = (sid: string, logId: string) => `hils-reading-draft:${sid}:${logId}`;
/** 아직 서버에 없는 새 독서록의 보관 키: 다음에 「새 독서록」을 열 때 복구를 묻는다 */
export const NEW_DRAFT = 'new';
export const draftPrefix = (sid: string) => `hils-reading-draft:${sid}:`;
/** 책 제목 없이 쓴 글이 있는가: 서버에 저장할 수 없어 화면을 떠나지 않고 제목 칸으로 돌려보낸다 */
export function untitledWithText(d: ReadingDraft): boolean {
  if (d.content.title?.trim()) return false;
  return Object.values(d.content).some(v => v?.trim()) || d.chapters.some(c => c.name.trim() || c.date.trim() || c.text.trim()) || !!d.total;
}
export const NEED_TITLE = '책 제목을 적어 주세요.';
/** 학생 로그아웃 순서 (공용 컴퓨터): ① 나가도 되는지(제목 없는 글이면 머묾) ② 남은 글 저장을 기다림 ③ 저장된 뒤에만 보관본을 지움.
 *  저장 실패면 지우지 않고 'ask'(화면이 확인 창을 띄우고, 학생이 고르면 그때 지운다) */
export async function logoutReading(o: { leave?: (() => boolean) | null; flush?: (() => Promise<boolean>) | null; clear: () => void }): Promise<'stay' | 'ask' | 'done'> {
  if (o.leave && !o.leave()) return 'stay';
  const ok = o.flush ? await o.flush().catch(() => false) : true;
  if (!ok) return 'ask';
  o.clear();
  return 'done';
}
const norm = (d: ReadingDraft) => JSON.stringify({ c: Object.fromEntries(Object.entries(d.content).filter(([, v]) => v).sort()), ch: d.chapters.filter(c => c.name || c.date || c.text).map(c => [c.name, c.date, c.text]), t: d.total || '' });
export const sameDraft = (a: ReadingDraft, b: ReadingDraft) => norm(a) === norm(b);
/** 다음에 열 때 「저장하지 않은 글이 있어요」를 띄울지: 보관본이 있고, 서버 것과 다르고, 서버가 마지막으로 바뀐 때(savedAt)보다 새것이면 */
export function offerLocalDraft(local: LocalDraft | null, server: ReadingDraft, savedAt?: string): boolean {
  if (!local || !local.d) return false;
  if (sameDraft(local.d, server)) return false;
  return !savedAt || local.at > savedAt;
}

/** 머리 · 마무리 칸만 받는다 (예전 칸 summary는 학생 저장에서 이전 값을 둔다) */
export function cleanReadingContent(x: unknown, old?: Record<string, string>): Record<string, string> {
  const o = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
  const out: Record<string, string> = {};
  for (const k of [...HEAD_KEYS, ...CLOSE_KEYS]) { const v = String(o[k] ?? '').slice(0, FIELD_MAX); if (v) out[k] = v; }
  if (old?.summary) out.summary = old.summary;
  return out;
}
/** 목록 · 상세의 챕터 수 글자: 「3장」 또는 「3 / 12장」 */
export const chapterCount = (n: number, total?: number) => (total ? `${n} / ${total}장` : `${n}장`);

const F = 'Malgun Gothic';
const border = { style: BorderStyle.SINGLE, size: 6, color: '333333' };
const borders = { top: border, bottom: border, left: border, right: border };
const p = (t: string, o: { bold?: boolean; size?: number; center?: boolean } = {}) =>
  new Paragraph({ alignment: o.center ? AlignmentType.CENTER : AlignmentType.LEFT, children: [new TextRun({ text: t, font: F, bold: o.bold, size: o.size ?? 20 })] });

const EMPTY_CHAPTER_ROWS = 6; // 빈 양식: 손으로 쓸 챕터 덩어리 넉넉히

/** Word 독서록: 머리 → 챕터별 기록 표 → 마무리. 빈 양식(v 없음)이면 챕터 줄을 넉넉히 비워 둔다 */
export async function readingLogDocx(v: Record<string, string> = {}, student = '', chapters: ReadingChapter[] = [], extra: { totalChapters?: number; doneAt?: string } = {}) {
  const fieldRows = (fields: typeof READING_FIELDS) => fields.map(f => new TableRow({
    children: [
      new TableCell({ borders, width: { size: LABEL_W, type: WidthType.DXA }, shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'F2F2F2' }, children: [p(f.label, { bold: true })] }),
      new TableCell({ borders, width: { size: W - LABEL_W, type: WidthType.DXA }, children: (v[f.key] || '').split('\n').map(t => p(t)).concat(f.long && !v[f.key] ? [p(''), p(''), p(''), p('')] : []) }),
    ],
  }));
  const fieldTable = (fields: typeof READING_FIELDS) => new Table({ rows: fieldRows(fields), width: { size: W, type: WidthType.DXA }, layout: TableLayoutType.FIXED, columnWidths: [LABEL_W, W - LABEL_W] });
  // 예전 기록에 「줄거리 · 내용 요약」이 있으면 머리 아래에 그대로 둔다
  const head = v.summary ? [...HEAD_FIELDS, READING_FIELDS.find(f => f.key === 'summary')!] : HEAD_FIELDS;
  // 챕터 덩어리: 위 줄 「챕터 · 읽은 날」 + 아래 큰 칸 하나(통으로 쓰는 기록). 빈 양식은 덩어리를 넉넉히
  const half = Math.round(W / 2);
  const cellW = (w: number, children: Paragraph[], o: { fill?: string; span?: number } = {}) => new TableCell({ borders, width: { size: w, type: WidthType.DXA }, columnSpan: o.span, shading: o.fill ? { type: ShadingType.CLEAR, color: 'auto', fill: o.fill } : undefined, children });
  const block = (c?: ReadingChapter) => [
    new TableRow({ children: [cellW(half, [p(`챕터: ${c?.name || ''}`, { bold: true })], { fill: 'F2F2F2' }), cellW(W - half, [p(`읽은 날: ${c?.date || ''}`, { bold: true })], { fill: 'F2F2F2' })] }),
    new TableRow({ height: { value: c ? 400 : 2200, rule: HeightRule.ATLEAST }, children: [cellW(W, (c ? chapterText(c) : '').split('\n').map(t => p(t)), { span: 2 })] }),
  ];
  const chapterTable = new Table({
    rows: [...chapters.flatMap(c => block(c)), ...Array.from({ length: chapters.length ? 2 : EMPTY_CHAPTER_ROWS }, () => block())].flat(),
    width: { size: W, type: WidthType.DXA }, layout: TableLayoutType.FIXED, columnWidths: [half, W - half],
  });
  const countLine = chapters.length || extra.totalChapters ? `  (${chapterCount(chapters.length, extra.totalChapters)})` : '';
  const doc = new Document({
    sections: [{
      properties: { page: { margin: { top: 1000, bottom: 1000, left: 1000, right: 1000 } } },
      children: [
        p('독 서 록', { bold: true, size: 36, center: true }),
        p(student ? `이름: ${student}` : '이름:                      작성일:', { size: 20 }),
        p(''),
        fieldTable(head),
        p(''),
        p(`챕터별 기록${countLine}`, { bold: true }),
        chapterTable,
        p('모자라면 뒷장에 이어 씀', { size: 16 }),
        p(''),
        fieldTable(CLOSE_FIELDS),
        p(''),
        p(extra.doneAt ? `완료: ${extra.doneAt}` : '완료:          년      월      일', { size: 20 }),
      ],
    }],
  });
  return Packer.toBlob(doc);
}
