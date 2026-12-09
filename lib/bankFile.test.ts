import { test } from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { decodeBankBytes, mergeTx, parseCsv, readXlsxRows, rowsToTx } from './bankFile.ts';

const AT = '2027-03-31T00:00:00Z';

test('parseCsv: 따옴표 · 쉼표 · 줄바꿈', () => {
  assert.deepEqual(parseCsv('a,"1,200",c\r\n"x ""y""",2,\n'), [['a', '1,200', 'c'], ['x "y"', '2', '']]);
});

test('rowsToTx: 안내 줄 · 머리 줄 찾기 · 금액 쉼표 · 날짜', () => {
  const rows = [
    ['거래내역조회'], ['계좌번호', '123-456'], [],
    ['거래일시', '적요', '보낸분/받는분', '출금액(원)', '입금액(원)', '거래후잔액(원)'],
    ['2027.03.05 10:21:33', '타행이체', '김하윤3월', '0', '1,200,000', '5,000,000'],
    ['2027-03-06', '자동이체', '한국전력', '84,500', '0', '4,915,500'],
    ['', '', '', '', '', ''],
  ];
  const tx = rowsToTx(rows, '운영', AT);
  assert.equal(tx.length, 2);
  assert.deepEqual([tx[0].date, tx[0].inAmount, tx[0].outAmount, tx[0].balance], ['2027-03-05', 1200000, 0, 5000000]);
  assert.match(tx[0].memo, /김하윤3월/);
  assert.equal(tx[1].outAmount, 84500);
});

test('rowsToTx: 금액 한 칸 + 구분 칸, 엑셀 날짜 숫자', () => {
  const rows = [['거래일자', '구분', '거래금액', '내용', '잔액'], ['46086', '입금', '300000', '이도윤', '1'], ['20270307', '출금', '-50,000', '문구점', '0']];
  const tx = rowsToTx(rows, '운영', AT);
  assert.deepEqual(tx.map(t => [t.date, t.inAmount, t.outAmount]), [['2026-03-05', 300000, 0], ['2027-03-07', 0, 50000]]);
});

test('rowsToTx: 머리 줄이 없으면 오류', () => {
  assert.throws(() => rowsToTx([['a', 'b'], ['1', '2']], '운영', AT), /머리 줄/);
});

test('mergeTx: 같은 파일 두 번 → 겹치지 않음', () => {
  const rows = [['거래일자', '적요', '입금', '출금', '잔액'], ['2027-03-05', '김하윤', '300000', '0', '300000']];
  const a = rowsToTx(rows, '운영', AT);
  const once = mergeTx([], a);
  assert.equal(once.added, 1);
  const twice = mergeTx(once.all, rowsToTx(rows, '운영', '2027-04-01T00:00:00Z'));
  assert.equal(twice.added, 0);
  assert.equal(twice.all.length, 1);
});

test('decodeBankBytes: EUC-KR CSV', () => {
  const euc = new Uint8Array([0xc0, 0xd4, 0xb1, 0xdd]); // "입금"
  assert.equal(decodeBankBytes(euc.buffer), '입금');
  assert.equal(decodeBankBytes(new TextEncoder().encode('﻿입금').buffer as ArrayBuffer), '입금');
});

test('readXlsxRows: 첫 시트 · 공유 문자열', async () => {
  const zip = new JSZip();
  zip.file('xl/sharedStrings.xml', '<sst><si><t>거래일자</t></si><si><t>입금</t></si><si><r><t>김하</t></r><r><t>윤</t></r></si></sst>');
  zip.file('xl/worksheets/sheet1.xml', '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>2027-03-05</t></is></c><c r="B2" t="s"><v>2</v></c><c r="C2"><v>300000</v></c></row></sheetData></worksheet>');
  const buf = await zip.generateAsync({ type: 'arraybuffer' });
  assert.deepEqual(await readXlsxRows(buf), [['거래일자', '', '입금'], ['2027-03-05', '김하윤', '300000']]);
});

test('입금 칸만 있는 입금 내역: 다시 올리면 새 입금 0건, 금액 + 구분 파일은 예전처럼 (B-05 범위 추가 16)', () => {
  const rows = [['거래일자', '입금자명', '입금액'], ['2027-02-10', '가상보호자', '100,000'], ['2027-02-11', '가상둘', '50000']];
  const first = rowsToTx(rows, '운영 계좌', 'a');
  assert.equal(first.length, 2);
  assert.ok(first.every(t => t.outAmount === 0));
  const again = mergeTx(first, rowsToTx(rows, '운영 계좌', 'b'));
  assert.equal(again.added, 0);
  const kind = rowsToTx([['거래일', '구분', '거래금액', '적요'], ['2027-02-10', '출금', '3000', '가상'], ['2027-02-11', '입금', '7000', '가상']], '운영 계좌', 'x');
  assert.deepEqual(kind.map(t => [t.inAmount, t.outAmount]), [[0, 3000], [7000, 0]]);
});
