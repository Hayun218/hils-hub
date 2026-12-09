// 은행 거래내역 파일 읽기: 인터넷뱅킹에서 내려받은 CSV · XLSX → 행 → BankTx.
// 은행마다 머리 줄 이름이 달라서 이름으로 열을 찾는다 (거래일시 · 입금액 · 출금액 · 적요 · 잔액 …).
// 예전 .xls(엑셀 97)는 못 읽는다: 엑셀에서 .xlsx 또는 CSV로 저장해 올린다.
import JSZip from 'jszip';
import type { BankTx } from './types';

/** CSV 한 덩어리 → 행 (따옴표 · 쉼표 · 줄바꿈 처리) */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

/** UTF-8로 읽고, 깨지면 EUC-KR (국내 은행 CSV는 대부분 EUC-KR) */
export function decodeBankBytes(buf: ArrayBuffer): string {
  let text: string;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf); }
  catch { text = new TextDecoder('euc-kr').decode(buf); }
  return text.replace(/^﻿/, '');
}

const colIndex = (ref: string) => {
  const letters = ref.replace(/\d+/g, '');
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
};
const unxml = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const texts = (xml: string) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m => unxml(m[1])).join('');

/** XLSX 첫 시트 → 행 */
export async function readXlsxRows(buf: ArrayBuffer): Promise<string[][]> {
  const zip = await JSZip.loadAsync(buf);
  const shared = zip.file('xl/sharedStrings.xml');
  const strings = shared ? [...(await shared.async('string')).matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => texts(m[1])) : [];
  const sheets = Object.keys(zip.files).filter(f => /^xl\/worksheets\/sheet\d+\.xml$/.test(f)).sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0]));
  if (!sheets.length) throw new Error('엑셀 파일에서 시트를 찾지 못했습니다');
  const xml = await zip.file(sheets[0])!.async('string');
  const rows: string[][] = [];
  for (const rm of xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const row: string[] = [];
    for (const cm of rm[1].matchAll(/<c([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cm[1];
      const ref = attrs.match(/r="([A-Z]+\d+)"/)?.[1];
      const t = attrs.match(/t="(\w+)"/)?.[1];
      const body = cm[2] || '';
      const v = body.match(/<v>([\s\S]*?)<\/v>/)?.[1];
      const val = t === 's' ? strings[Number(v)] ?? '' : t === 'inlineStr' ? texts(body) : unxml(v ?? '');
      const idx = ref ? colIndex(ref) : row.length;
      while (row.length < idx) row.push('');
      row[idx] = val;
    }
    rows.push(row);
  }
  return rows;
}

const clean = (h: string) => h.replace(/\s|\(.*?\)|\[.*?\]/g, '');
const amountOf = (s: string) => {
  const n = Number(String(s ?? '').replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? Math.round(n) : 0;
};

/** 여러 모양의 날짜 → YYYY-MM-DD. 엑셀 날짜 숫자(1900 기준 일수)도 */
/** 거래일시 칸의 시각 'HH:MM' 또는 'HH:MM:SS' (없으면 undefined). 엑셀 날짜 숫자는 소수 부분 */
export function timeOf(s: string): string | undefined {
  const v = String(s ?? '').trim();
  const pad = (n: number) => String(n).padStart(2, '0');
  if (/^\d{5}\.\d+$/.test(v)) {
    const sec = Math.round((Number(v) % 1) * 86400);
    return sec ? `${pad(Math.floor(sec / 3600))}:${pad(Math.floor(sec / 60) % 60)}:${pad(sec % 60)}` : undefined;
  }
  const m = v.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  return m ? `${pad(Number(m[1]))}:${m[2]}${m[3] ? `:${m[3]}` : ''}` : undefined;
}

function dateOf(s: string): string | null {
  const v = String(s ?? '').trim();
  if (/^\d{5}(\.\d+)?$/.test(v)) {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(v)) * 86400000);
    return d.toISOString().slice(0, 10);
  }
  const m = v.match(/(\d{4})[.\-/년\s]*(\d{1,2})[.\-/월\s]*(\d{1,2})/) || v.match(/^(\d{4})(\d{2})(\d{2})/);
  if (!m) return null;
  return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
}

interface Cols { date: number; inc: number; out: number; amount: number; kind: number; balance: number; memo: number[] }

function findHeader(rows: string[][]): { at: number; cols: Cols } | null {
  for (let at = 0; at < Math.min(rows.length, 40); at++) {
    const h = rows[at].map(x => clean(String(x ?? '')));
    const find = (f: (x: string) => boolean) => h.findIndex(f);
    const date = find(x => /거래일|일자|날짜|일시/.test(x) && !/기산/.test(x));
    const inc = find(x => /맡기신/.test(x) || (/입금/.test(x) && !/입금자|입금처|구분/.test(x)));
    const out = find(x => /찾으신/.test(x) || (/출금/.test(x) && !/출금처|구분/.test(x)));
    const amount = find(x => /^(거래)?금액/.test(x));
    const kind = find(x => /구분/.test(x));
    // 입금 · 출금 칸, 금액 + 구분 칸, 또는 입금 칸만(수납용 입금 내역: 거래일자 · 입금자명 · 입금액, 출금은 0)
    if (date < 0 || !((inc >= 0 && out >= 0) || (amount >= 0 && kind >= 0) || inc >= 0)) continue;
    const balance = find(x => /잔액/.test(x));
    const used = new Set([date, inc, out, amount, kind, balance]);
    const memo = h.map((x, i) => (!used.has(i) && /적요|내용|입금자|입금처|출금처|보낸|받는|기재|메모|상대|거래처|의뢰인|수취인|예금주|통장표시/.test(x) ? i : -1)).filter(i => i >= 0);
    return { at, cols: { date, inc, out, amount, kind, balance, memo } };
  }
  return null;
}

/** 같은 내용이면 같은 id (같은 파일을 두 번 올려도 겹치지 않게) */
export function txId(t: Pick<BankTx, 'account' | 'date' | 'inAmount' | 'outAmount' | 'memo' | 'balance'>): string {
  const s = [t.account, t.date, t.inAmount, t.outAmount, t.memo, t.balance ?? ''].join('|');
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return `tx-${t.date}-${h.toString(36)}`;
}

/** 행 → 거래. 머리 줄 위의 안내 줄은 건너뛴다 */
export function rowsToTx(rows: string[][], account: string, uploadedAt: string): BankTx[] {
  const head = findHeader(rows);
  if (!head) throw new Error('거래일 · 입금 · 출금 머리 줄을 찾지 못했습니다. 은행 거래내역 파일인지 확인하세요');
  const { cols } = head;
  const out: BankTx[] = [];
  for (const r of rows.slice(head.at + 1)) {
    const date = dateOf(r[cols.date]);
    if (!date) continue;
    let inAmount = 0;
    let outAmount = 0;
    if (cols.inc >= 0 && cols.out >= 0) { inAmount = Math.abs(amountOf(r[cols.inc])); outAmount = Math.abs(amountOf(r[cols.out])); }
    else if (cols.amount < 0 || cols.kind < 0) inAmount = Math.abs(amountOf(r[cols.inc])); // 입금 칸만 있는 파일
    else {
      const n = Math.abs(amountOf(r[cols.amount]));
      if (/입/.test(r[cols.kind] || '')) inAmount = n; else outAmount = n;
    }
    if (!inAmount && !outAmount) continue;
    const memo = cols.memo.map(i => String(r[i] ?? '').trim()).filter(Boolean).join(' ');
    const balance = cols.balance >= 0 && String(r[cols.balance] ?? '').trim() ? amountOf(r[cols.balance]) : undefined;
    const t = { account, date, inAmount, outAmount, memo, ...(balance !== undefined ? { balance } : {}) };
    const time = timeOf(r[cols.date]);
    // 시각은 id에 넣지 않는다(저장된 id 규칙 그대로). 같은 입금 판정에만 쓴다 (lib/finance.ts suggestMatch)
    out.push({ id: txId(t), ...t, ...(time ? { time } : {}), uploadedAt });
  }
  return out;
}

/** 이미 있는 거래에 새 거래를 더한다 (같은 id는 건너뜀) */
export function mergeTx(existing: BankTx[], incoming: BankTx[]): { all: BankTx[]; added: number } {
  const have = new Set(existing.map(t => t.id));
  const fresh = incoming.filter(t => !have.has(t.id) && (have.add(t.id), true));
  return { all: [...existing, ...fresh], added: fresh.length };
}

/** 파일 하나 → 행 (확장자로 CSV · XLSX 판단) */
export async function readBankFile(name: string, buf: ArrayBuffer): Promise<string[][]> {
  if (/\.xlsx$/i.test(name)) return readXlsxRows(buf);
  if (/\.xls$/i.test(name)) throw new Error('예전 엑셀(.xls)은 읽지 못합니다. 엑셀에서 "다른 이름으로 저장 → .xlsx 또는 CSV"로 바꿔 올리세요');
  return parseCsv(decodeBankBytes(buf));
}
