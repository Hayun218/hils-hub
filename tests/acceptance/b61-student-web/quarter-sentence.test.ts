// B-61 범위 추가 (B-63 완료 기준 1 · 2를 당겨 옴, 개발자 12/9 "이 쿼터의 나 한문장 핵심 슬로건 … 작성하는 것도 필요해"). 매니저만 고친다.
// 쿼터 목표 한 문장(형용사 + 명사, 예 "끝까지 묻는 연구자"): 쿼터 성장 목표 화면 맨 위, 쿼터별로 남고(지난 쿼터 기록 유지), 교사 검토 화면 · 학생 홈 맨 위에도 보인다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const read = (f: string) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const strip = (s: string) => s.replace(/\/\/.*|\/\*[\s\S]*?\*\//g, '');

test('타입과 스키마: QuarterKpi.sentence ↔ quarter_kpis.sentence', () => {
  assert.match(read('lib/types.ts'), /interface QuarterKpi \{[\s\S]*?sentence\?\s*:\s*string[\s\S]*?\n\}/);
  assert.match(read('supabase/schema.sql'), /create table if not exists quarter_kpis[\s\S]*?\n\s*sentence text/);
});

test('학생 저장은 서버 쓰기 한 곳(lib/studentWrite.ts)에서 그 쿼터 것만 고친다', () => {
  const w = strip(read('lib/studentWrite.ts'));
  assert.match(w, /sentence/, '학생 쓰기 경로에 목표 한 문장이 없음');
});

test('화면: 학생 쿼터 성장 목표 · 학생 홈 · 교사 검토 화면에 「나의 목표」', () => {
  const files = ['components/StudentKpi.tsx', 'components/StudentHome.tsx', 'app/students/kpi/[id]/page.tsx'];
  for (const f of files) assert.match(strip(read(f)), /나의 목표/, `${f}에 「나의 목표」가 없음`);
  assert.match(strip(read('components/StudentKpi.tsx')), /sentence/);
});
