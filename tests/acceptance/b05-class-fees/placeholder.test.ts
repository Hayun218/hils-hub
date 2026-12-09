// B-05 1차 범위 추가 14 (개발자 12/9): "항목에 고르기를 두지 마, 선택이라고 하고 들어가면 선택 창은 없으면 되잖아". 매니저만 고친다.
// 아직 고르지 않은 칸의 자리 글자는 「선택」, 펼친 목록에는 그 줄이 나오지 않는다(hidden).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('화면 어디에도 자리 글자 「고르기」가 없다', () => {
  const out = execSync(`grep -rln --include=*.tsx -e '>고르기<' -e "label: '고르기'" app components || true`, { cwd: ROOT }).toString().trim();
  assert.equal(out, '', out);
});

test('학생 수납 상세 · 수납 화면의 자리 줄은 「선택」이고 펼친 목록에서 숨는다', () => {
  // 범위 추가 17로 학생 수납 상세의 고르기 칸이 금액표 펼침(기본값 있음)으로 합쳐졌다: 빈 자리 줄이 있으면 「선택」 · hidden이어야 한다.
  assert.match(read('components/Finance.tsx'), /<option value="" (disabled hidden|hidden disabled)>선택<\/option>/);
  for (const f of ['app/admin/finance/student/[id]/page.tsx', 'components/Finance.tsx', 'components/DepositReview.tsx', 'components/NoticeSend.tsx', 'components/InvoiceEdit.tsx']) {
    const src = read(f);
    // 「분류 필요」처럼 빈 값이 뜻을 가진 선택지는 그대로 둔다. 자리 글자(선택 · 고르기 · — · 빈 글자)만 검사.
    for (const m of src.matchAll(/<option value=""( disabled hidden| hidden disabled)?[^>]*>([^<]*)<\/option>/g)) {
      const label = m[2].trim();
      if (['선택', '고르기', '—', '-', ''].includes(label) && !(m[1] && label === '선택')) {
        assert.fail(`${f}: 자리 줄 「${label}」은 <option value="" disabled hidden>선택</option> 모양이어야 함`);
      }
    }
  }
});
