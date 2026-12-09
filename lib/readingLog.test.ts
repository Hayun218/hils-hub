// 학생 웹 독서록 (B-61): 글자 수 기준 · 챕터 정리 · 브라우저 보관 복구 · 학생 저장 규칙(자동 임시 저장, 읽기 완료, 피드백 위조 차단)
import test from 'node:test';
import assert from 'node:assert/strict';
import { NEED_TITLE, NEW_DRAFT, NO_CHAPTER, READING_MIN_CHARS, chapterText, cleanChapters, completionProblem, countChars, draftKey, offerLocalDraft, shortChapters, shortMessage, untitledWithText, logoutReading, type ReadingDraft } from './readingLog.ts';
import { applyStudentWrite } from './studentWrite.ts';
import type { HubState, Submission } from './types.ts';

const long = '가'.repeat(READING_MIN_CHARS);
const ctx = { sid: 's01', name: '가상', now: '2027-04-21T09:00:00Z', today: '2027-04-21', newId: (p: string) => `${p}-new` };
const run = (subs: Submission[], log: Record<string, unknown>) => applyStudentWrite({ submissions: subs } as Partial<HubState>, { action: 'readingLog', log }, ctx);
const base: Submission = {
  id: 'sub-a', studentId: 's01', kind: '독서록', title: '작은 씨앗', date: '2027-04-01', by: 'student',
  content: { title: '작은 씨앗' }, chapters: [{ id: 'c1', name: '1장', date: '4/1', text: long }],
  doneAt: '2027-04-10', feedback: '잘 읽었어요', feedbackBy: 't1', feedbackAt: '2027-04-12',
};

test('countChars: 공백 · 줄바꿈을 빼고 센다', () => {
  assert.equal(countChars(''), 0);
  assert.equal(countChars('가 나\n다\t라  '), 4);
  assert.equal(countChars(long), READING_MIN_CHARS);
});

test('shortChapters: 150자가 안 된 챕터 이름(없으면 N번째 챕터)과 안내 문장', () => {
  const short = shortChapters([{ name: '1장', text: long }, { name: '', text: '짧은 글' }, { name: '4장', text: '가 '.repeat(149) }]);
  assert.deepEqual(short, ['2번째 챕터', '4장']);
  assert.equal(shortMessage(['2장', '4장']), '챕터마다 150자 이상 적어요. (2장 · 4장)');
});

test('cleanChapters: 빈 덩어리 빼기 · 길이 자르기 · 겹친 id 새로 · 예전 칸(내용 요약 · 한 줄 생각)은 기록으로 합침', () => {
  let n = 0;
  const out = cleanChapters([
    { id: 'c1', name: '1장', date: '3/2', text: '본문' },
    { id: 'c1', name: '', date: '', text: '' },
    { id: 'c1', name: '2장', summary: '요약', thought: '생각' },
    'x', null,
  ], () => `n${n++}`);
  assert.equal(out.length, 2);
  assert.notEqual(out[1].id, 'c1', '겹친 id는 새 id');
  assert.equal(out[1].text, '요약\n\n생각');
  assert.equal(chapterText({ summary: '위', thought: '' }), '위');
  assert.equal(cleanChapters('x', () => 'z').length, 0);
});

test('브라우저 보관 복구 분기: 없음 · 서버와 같음 → 안 띄움, 다름 → 띄움, 서버가 더 새것 → 안 띄움', () => {
  const server: ReadingDraft = { content: { title: '책' }, chapters: [{ id: 'c1', name: '1장', date: '', text: '글' }], total: '' };
  assert.equal(offerLocalDraft(null, server), false);
  assert.equal(offerLocalDraft({ at: '2027-04-21T10:00:00Z', d: { ...server, chapters: [...server.chapters, { id: 'c2', name: '', date: '', text: '' }] } }, server), false, '빈 덩어리만 더한 것은 같은 글');
  const changed = { ...server, chapters: [{ ...server.chapters[0], text: '글 더' }] };
  assert.equal(offerLocalDraft({ at: '2027-04-21T10:00:00Z', d: changed }, server), true);
  assert.equal(offerLocalDraft({ at: '2027-04-21T10:00:00Z', d: changed }, server, '2027-04-21T11:00:00Z'), false);
});

test('자동 임시 저장(done 없음)은 doneAt · 피드백을 바꾸지 않고, 학생이 보낸 피드백은 버린다', () => {
  const r = run([base], { id: 'sub-a', content: { title: '작은 씨앗' }, chapters: [{ id: 'c1', name: '1장', text: '짧게 고침' }], feedback: '위조', feedbackBy: 's01' });
  assert.ok(!('error' in r));
  const x = (r.value as Submission[])[0];
  assert.equal(x.doneAt, '2027-04-10');
  assert.equal(x.feedback, '잘 읽었어요');
  assert.equal(x.feedbackBy, 't1');
  assert.equal(x.feedbackAt, '2027-04-12');
  assert.equal(x.chapters?.[0].text, '짧게 고침');
  assert.equal(x.date, '2027-04-01');
});

test('읽기 완료(done true): 챕터마다 150자 안 되면 서버도 막고, 되면 오늘 날짜로 완료', () => {
  const reading: Submission = { ...base, doneAt: undefined };
  const no = run([reading], { id: 'sub-a', content: { title: '작은 씨앗' }, chapters: [{ id: 'c1', name: '1장', text: long }, { id: 'c2', name: '2장', text: '짧음' }], done: true });
  assert.ok('error' in no && no.error === '챕터마다 150자 이상 적어요. (2장)');
  const ok = run([reading], { id: 'sub-a', content: { title: '작은 씨앗' }, chapters: [{ id: 'c1', name: '1장', text: long }], done: true });
  assert.ok(!('error' in ok));
  assert.equal((ok.value as Submission[])[0].doneAt, '2027-04-21');
  // 파일로 올린 독서록은 글자 수와 상관없이 완료
  const file = run([{ ...reading, fileId: 'f1' }], { id: 'sub-a', content: { title: '작은 씨앗' }, chapters: [], done: true });
  assert.ok(!('error' in file));
});

test('본인 독서록만: 다른 학생 · 교사가 올린 것은 거절, 새 id(sub…)면 그 id로 새로 만든다', () => {
  assert.ok('error' in run([{ ...base, studentId: 's02' }], { id: 'sub-a', content: { title: 'x' } }));
  assert.ok('error' in run([{ ...base, by: 'teacher' }], { id: 'sub-a', content: { title: 'x' } }));
  assert.ok('error' in run([], { id: 'subnew1', content: { title: ' ' } }), '책 제목 없으면 거절');
  const r = run([], { id: 'subabcd123', content: { title: '새 책', author: '지은이' }, chapters: [{ name: '1장', text: '글' }] });
  assert.ok(!('error' in r));
  const x = (r.value as Submission[])[0];
  assert.deepEqual([x.id, x.studentId, x.by, x.kind, x.date, x.doneAt, x.feedback], ['subabcd123', 's01', 'student', '독서록', '2027-04-21', undefined, undefined]);
  const bad = run([], { id: '../x', content: { title: '새 책' } });
  assert.equal(((bad as { value: Submission[] }).value)[0].id, 'sub-new', '모양이 안 맞는 id는 버리고 서버가 만든다');
});

test('읽기 완료 막는 까닭(completionProblem): 챕터 0개 · 기록이 모두 빈 챕터 → 「챕터를 하나 이상 적어요.」, 파일 독서록은 예외', () => {
  assert.equal(NO_CHAPTER, '챕터를 하나 이상 적어요.');
  assert.equal(completionProblem([]), NO_CHAPTER);
  assert.equal(completionProblem([{ name: '1장', text: '  ' }, { name: '', text: '' }]), NO_CHAPTER);
  assert.equal(completionProblem([], { file: true }), null);
  assert.equal(completionProblem([{ name: '1장', text: long }]), null);
  assert.equal(completionProblem([{ name: '1장', text: long }, { name: '2장', text: '짧음' }]), shortMessage(['2장']));
  // 서버도 같은 함수: 챕터 없이 읽기 완료 거절, 파일 독서록은 허용
  const reading: Submission = { ...base, doneAt: undefined, chapters: [] };
  const no = run([reading], { id: 'sub-a', content: { title: '작은 씨앗' }, chapters: [], done: true });
  assert.ok('error' in no && no.error === NO_CHAPTER);
});

test('책 제목 없이 쓴 글(untitledWithText) · 새 독서록 보관 키: 떠나지 않고 제목 칸으로, 다음 새 독서록에서 복구', () => {
  const blank: ReadingDraft = { content: {}, chapters: [{ id: 'c', name: '', date: '', text: '' }], total: '' };
  assert.equal(untitledWithText(blank), false, '쓴 글이 없으면 그냥 나감');
  assert.equal(untitledWithText({ ...blank, chapters: [{ id: 'c', name: '', date: '', text: '첫 줄' }] }), true);
  assert.equal(untitledWithText({ ...blank, content: { author: '지은이' } }), true);
  assert.equal(untitledWithText({ content: { title: '책' }, chapters: [{ id: 'c', name: '', date: '', text: '글' }], total: '' }), false);
  assert.equal(NEED_TITLE, '책 제목을 적어 주세요.');
  assert.equal(draftKey('s01', NEW_DRAFT), 'hils-reading-draft:s01:new');
});

test('로그아웃: 저장 실패면 보관본을 지우지 않고 확인 창(ask), 성공 · 남은 글 없으면 지움, 제목 없는 글이면 머묾', async () => {
  let cleared = 0;
  const clear = () => { cleared++; };
  assert.equal(await logoutReading({ flush: async () => false, clear }), 'ask');
  assert.equal(await logoutReading({ flush: async () => { throw new Error('오프라인'); }, clear }), 'ask');
  assert.equal(cleared, 0, '저장 실패면 보관본을 지우지 않음');
  assert.equal(await logoutReading({ leave: () => false, flush: async () => true, clear }), 'stay');
  assert.equal(cleared, 0);
  assert.equal(await logoutReading({ leave: () => true, flush: async () => true, clear }), 'done');
  assert.equal(await logoutReading({ clear }), 'done', '열린 독서록이 없음');
  assert.equal(cleared, 2);
});
