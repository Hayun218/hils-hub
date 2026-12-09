// B-05 1차 범위 추가 20 (개발자 12/9 "차라리 알림 보내기를 하던지"). 매니저만 고친다. 이름 · 금액은 가짜.
// 실제 발송(알림톡)은 후속 카드. 이번에는 가정별 안내문 초안 → 복사 → 「보냄 표시」 기록.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { noticeDrafts } from '../../../lib/finance.ts';
import type { Invoice, Student } from '../../../lib/types.ts';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const st = (id: string, name: string, guardianPhone: string) => ({ id, name, guardian: '가상보호', guardianPhone, status: '재학', classGroup: '드림반', boarding: true }) as unknown as Student;
const inv = (id: string, studentId: string, period: string, amount: number, paid = 0): Invoice =>
  ({ id, studentId, feeId: 'f', feeName: '수업료', period, amount, paid, due: `${period}-10`, status: paid >= amount ? '납부' : paid ? '일부' : '청구', txIds: [] });

const students = [st('a', '가상하나', '010-0000-0001'), st('b', '가상둘', '010-0000-0001'), st('c', '가상셋', '010-0000-0002')];
const invoices = [inv('1', 'a', '2027-04', 500), inv('2', 'b', '2027-04', 300), inv('3', 'c', '2027-04', 700, 700), inv('4', 'a', '2027-03', 200)];

test('가정(같은 연락처)마다 한 통: 형제는 묶고, 그달 청구 · 기한 · 누적 미납이 들어간다', () => {
  const d = noticeDrafts({ students, invoices, ym: '2027-04', today: '2027-04-21', account: '가상은행 000' });
  const fam = d.find(x => x.studentIds.includes('a'))!;
  assert.deepEqual([...fam.studentIds].sort(), ['a', 'b']);
  assert.match(fam.text, /가상하나/);
  assert.match(fam.text, /가상둘/);
  assert.match(fam.text, /800/, '그달 청구 합계');
  assert.match(fam.text, /200/, '지난달 미납');
  assert.match(fam.text, /가상은행 000/, '납부 계좌');
  assert.doesNotMatch(fam.text, /가상셋/, '다른 가정 이름 없음');
});

test('그달 다 낸 가정은 기본으로 빠진다', () => {
  const d = noticeDrafts({ students, invoices, ym: '2027-04', today: '2027-04-21', account: '' });
  assert.ok(!d.some(x => x.studentIds.includes('c')));
});

test('보냄 표시는 청구에 남고(재무 데이터 안, 새 RLS 없음), 화면에 「알림 보내기」 · 복사 · 보냄 표시', () => {
  assert.match(read('lib/types.ts'), /notices\?:/);
  const fin = read('components/Finance.tsx') + (fs.existsSync(path.join(ROOT, 'components/NoticeSend.tsx')) ? read('components/NoticeSend.tsx') : '');
  assert.match(fin, /알림 보내기/);
  assert.match(fin, /복사/);
  assert.match(fin, /보냄 표시/);
  assert.doesNotMatch(fin, /private|incident|interview/, '비공개 기록 · 면담은 안내문에 쓰지 않음');
});
