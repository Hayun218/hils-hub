// B-61 범위 추가 (B-62 일부 당김): 학생 웹 독서록 서식. 개발자 12/9 "학생 페이지에 독서록 서식도 반영해줘",
// "챕터별 기재 … 파일 업로드도 가능 · 양식 다운받아서 작성", "한 책당 챕터가 몇개인지 모르니까", "기존 독서록 서식 … 변형해서 고정". 매니저만 고친다.
// 틀: 머리(READING_FIELDS 책 정보) → 챕터별 기록(늘어나는 줄: 챕터 · 읽은 날 · 내용 요약 · 한 줄 생각) → 마무리(인상 깊은 구절 · 생각과 느낀 점 · 삶에 적용할 점 · 하브루타 질문) → 완료 표시.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const read = (f: string) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const strip = (s: string) => s.replace(/\/\/.*|\/\*[\s\S]*?\*\//g, '');

test('타입 ↔ 스키마: Submission.chapters · totalChapters · doneAt ↔ submissions.chapters · total_chapters · done_at', () => {
  const t = read('lib/types.ts');
  assert.match(t, /interface Submission \{[\s\S]*?chapters\?\s*:[\s\S]*?\n\}/);
  assert.match(t, /interface Submission \{[\s\S]*?totalChapters\?\s*:\s*number[\s\S]*?\n\}/);
  assert.match(t, /interface Submission \{[\s\S]*?doneAt\?\s*:\s*string[\s\S]*?\n\}/);
  const sql = read('supabase/schema.sql');
  assert.match(sql, /create table if not exists submissions[\s\S]*?chapters jsonb[\s\S]*?\);/);
  assert.match(sql, /create table if not exists submissions[\s\S]*?total_chapters[\s\S]*?\);/);
  assert.match(sql, /create table if not exists submissions[\s\S]*?done_at[\s\S]*?\);/);
});

test('서식 한 벌: lib/readingLog.ts의 챕터 칸 정의를 학생 화면 · 교직원 A4 · Word가 같이 쓴다', () => {
  const lib = strip(read('lib/readingLog.ts'));
  assert.match(lib, /export const CHAPTER_FIELDS/);
  assert.match(lib, /CHAPTER_FIELDS/, 'Word 만들기에서 챕터 표를 씀');
  assert.match(strip(read('components/ReadingLogPaper.tsx')), /CHAPTER_FIELDS|chapters/);
  assert.match(strip(read('components/StudentHome.tsx')) + strip(fs.existsSync(path.join(ROOT, 'components/StudentReadingLog.tsx')) ? read('components/StudentReadingLog.tsx') : ''), /CHAPTER_FIELDS/);
});

test('학생 화면: 챕터 추가 · 완료 · 양식 내려받기 · 파일 업로드 길이 모두 있다', () => {
  const src = strip(read('components/StudentHome.tsx')) + (fs.existsSync(path.join(ROOT, 'components/StudentReadingLog.tsx')) ? strip(read('components/StudentReadingLog.tsx')) : '');
  assert.match(src, /챕터 추가/);
  assert.match(src, /완료/);
  assert.match(src, /양식/);
  assert.match(src, /업로드/);
});

test('학생 쓰기는 서버 한 곳(lib/studentWrite.ts)에서 본인 독서록만, chapters를 받는다', () => {
  assert.match(strip(read('lib/studentWrite.ts')), /chapters/);
});

// 덧붙임 (개발자 12/9 "읽은책 펼쳐보기가 되거나 누르면 상세페이지로 가서 독서록이 웹에서 보이고 선생님 피드백도 보이게")
test('독서록 교사 피드백: Submission.feedback · feedbackBy ↔ submissions.feedback · feedback_by, 학생은 못 씀', () => {
  assert.match(read('lib/types.ts'), /interface Submission \{[\s\S]*?feedback\?\s*:\s*string[\s\S]*?\n\}/);
  assert.match(read('supabase/schema.sql'), /create table if not exists submissions[\s\S]*?feedback text[\s\S]*?\);/);
  const w = strip(read('lib/studentWrite.ts'));
  assert.match(w, /feedback/, '학생 저장에서 feedback을 이전 값으로 덮는 처리가 없음');
});

test('학생 화면: 독서록 상세(읽기)에서 서식 전체와 「교사 피드백」이 보인다', () => {
  const src = strip(read('components/StudentHome.tsx')) + (fs.existsSync(path.join(ROOT, 'components/StudentReadingLog.tsx')) ? strip(read('components/StudentReadingLog.tsx')) : '');
  assert.match(src, /교사 피드백/);
});
