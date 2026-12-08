import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseForm } from './formTemplate.ts';
import { nextPart, prefillValues, trialForms, trialPart, trialStatus, weeksWritten, trialHref } from './trialForm.ts';
import type { FormRecord } from './types';

const tpl = parseForm(readFileSync(new URL('../content/forms/byeolji-2.md', import.meta.url), 'utf8'));
const keys = tpl.blocks.flatMap(b => (b.t === 'table' ? b.rows.flat().filter(c => c.kind !== 'static').map(c => (c as { key: string }).key) : b.t === 'check' || b.t === 'field' || b.t === 'area' ? [b.key] : []));
const k = (re: RegExp) => { const x = keys.find(y => re.test(y)); assert.ok(x, String(re)); return x!; };

test('별지 2 원문의 모든 칸이 다섯 부분 중 하나에 든다 (구역 번호 · 주차 줄)', () => {
  const none = keys.filter(x => trialPart(x) === null);
  assert.deepEqual(none, []);
  assert.equal(trialPart(k(/\|1주\|학습 태도/)), 'w1');
  assert.equal(trialPart(k(/\|3주\|기록 교사/)), 'w3');
  assert.equal(trialPart(k(/^2\. 역량 진단.*\|영어\|결과/)), 'base');
  assert.equal(trialPart(k(/^6\. 최종 심사.*\|심사일/)), 'final');
  assert.equal(trialPart(k(/^4\. 학부모 확인/)), 'final');
});

test('미리 채운 기본 정보만 있으면 안 씀, 주차 칸을 쓰면 그 주만 씀 + 기록 교사, 다음은 첫 안 쓴 부분', () => {
  const pre = prefillValues(tpl.blocks, { name: '가상 체험', schoolLevel: '중고등', boarding: true, admission: { stage: '체험', inquiredAt: '2026-12-01', trialFrom: '2026-12-08' } });
  assert.equal(Object.keys(pre).length, 4);
  assert.ok(Object.values(pre).includes('가상 체험') && Object.values(pre).includes('기숙') && Object.values(pre).includes('2026. 12. 08 – 2026. 12. 28'));
  let st = trialStatus(pre);
  assert.deepEqual(st.map(p => p.written), [false, false, false, false, false]);
  assert.equal(nextPart(st), 'base');
  st = trialStatus({ ...pre, [k(/^1\. 기본 정보.*\|이전 학교/)]: '가상 학교', [k(/\|1주\|학습 태도/)]: '성실', [k(/\|1주\|기록 교사/)]: '가상 교사' });
  assert.deepEqual(st.map(p => p.written), [true, true, false, false, false]);
  assert.equal(st[1].who, '가상 교사');
  assert.equal(nextPart(st), 'w2');
  assert.equal(weeksWritten(st), 1);
  assert.equal(weeksWritten(st, 5), 3);
  st = trialStatus({ [k(/^6\. 최종 심사.*\|사유/)]: "가상 사유", [k(/\|심사일/)]: '2026-12-29', [k(/\|학교장/)]: '가상 학교장' });
  assert.deepEqual([st[4].written, st[4].date, st[4].who], [true, '2026-12-29', '가상 학교장']);
});

test('학생마다 별지 2 한 장: 가장 최근 것(날짜 → 고친 때), 나머지 수', () => {
  const f = (id: string, date: string, updatedAt: string, studentId = 's1', formNo = 2): FormRecord => ({ id, formNo, title: '', studentId, date, author: '', values: {}, status: '작성중', private: false, updatedAt });
  const r = trialForms([f('a', '2026-12-01', '1'), f('b', '2026-12-03', '1'), f('c', '2026-12-03', '2'), f('d', '2026-12-09', '9', 's2'), f('e', '2026-12-09', '9', 's1', 8)], 's1');
  assert.equal(r.cur?.id, 'c');
  assert.equal(r.others, 2);
  assert.deepEqual(trialForms([], 's1'), { cur: undefined, others: 0 });
  assert.equal(trialHref('s1', 'w2'), '/students/s1?form=trial&part=w2');
});

test('입학 서류 이름 칸: 별지 9 성명 · 10 이름 · 11 학생 (첫 표의 줄 하나)', async () => {
  const { namePrefill } = await import('./trialForm.ts');
  for (const no of [9, 10, 11]) {
    const t = parseForm(readFileSync(new URL(`../content/forms/byeolji-${no}.md`, import.meta.url), 'utf8'));
    const p = namePrefill(t.blocks, '가상 지원');
    assert.equal(Object.keys(p).length, 1, `별지 ${no}`);
    assert.match(Object.keys(p)[0], no === 9 ? /\|성명\|/ : no === 10 ? /\|이름\|/ : /\|학생\|/);
  }
});

test('최종 심사 "씀"은 6. 최종 심사 표 칸으로만 — 교사 의견 한 글자로는 안 씀, 안 쓴 구역은 최종 심사가 맨 앞', async () => {
  const { unwrittenParts } = await import('./trialForm.ts');
  const opinion = keys.find(x => /^5\. 교사 의견/.test(x));
  assert.ok(opinion);
  const st = trialStatus({ [opinion!]: '가' });
  assert.equal(st[4].written, false);
  assert.deepEqual(unwrittenParts({ [opinion!]: '가' }), ['최종 심사', '기본 정보 · 역량 진단', '1주 관찰', '2주 관찰', '3주 관찰']);
  assert.equal(trialStatus({ [k(/^6\. 최종 심사.*\|사유/)]: '가상' })[4].written, true);
});

test('주민번호 칸: 별지 9 "주민번호" 하나만 sensitive, 다른 별지엔 없음 · 가리기는 뒤 7자리', async () => {
  const { maskSensitive } = await import('./formTemplate.ts');
  const found: string[] = [];
  for (let no = 1; no <= 11; no++) {
    const t = parseForm(readFileSync(new URL(`../content/forms/byeolji-${no}.md`, import.meta.url), 'utf8'));
    for (const b of t.blocks) if (b.t === 'table') for (const r of b.rows) for (const c of r) if (c.kind === 'input' && c.sensitive) found.push(`${no}:${c.key}`);
  }
  assert.deepEqual(found, ['9:지원자|표:항목/내용|주민번호|1']);
  assert.equal(maskSensitive('000101-3000000'), '000101-●●●●●●●');
  assert.equal(maskSensitive(''), '');
  assert.equal(maskSensitive('12'), '●●●●');
  const { maskSensitiveValues } = await import('./formTemplate.ts');
  assert.deepEqual(maskSensitiveValues({ '지원자|표:항목/내용|주민번호|1': '000101-3000000', '지원자|표:항목/내용|성명|1': '가상' }),
    { '지원자|표:항목/내용|주민번호|1': '000101-●●●●●●●', '지원자|표:항목/내용|성명|1': '가상' });
});
