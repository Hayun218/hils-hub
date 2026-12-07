import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { RoadmapDef } from './types';
import { addBookRow, joinBooks, joinedBooks, lessonLabel, removeBookRow, visibleTracks, addLevel, addTrack, booksFor, deriveTracks, fillDown, inBand, isBlank, levelsIn, materialize, memoOf, mergeLoses, mergeTrack, removeLevel, setLevel, setTrack, splitTrack, stageInfoFor, toggleTarget, tracksOf } from './roadmapSheet.ts';
import { bookOptions } from './studyPlan.ts';

// 가상 과목 · 가상 교재만
const base = (): RoadmapDef => ({
  id: 'rm-eng', subject: '영어', title: 'ENGLISH', level: '전체',
  cols: ['초5', '초6', '중1', '중2', '중3'], rowLabels: [{ label: '영역', r: [0, 0] }], rows: 1,
  items: [{ id: 'i1', label: '가상 단원', r: [0, 0], c: [2, 3] }] as RoadmapDef['items'],
  stages: { 중1: { books: '가상 교재 A', method: '함께 읽기', evaluation: '' }, 중2: { books: '', method: '', evaluation: '단어 시험' } },
});

test('옮기기: 예전 stages → 학교급마다 갈래 하나(이름 = 과목, 대상 = 그 반, 학년 단계 줄), 값 손실 없음', () => {
  const t = deriveTracks(base());
  assert.deepEqual(t.map(x => [x.name, x.target, x.levels!.map(l => l.name)]), [['영어', ['어니스트반'], ['초5', '초6']], ['영어', ['드림반'], ['중1', '중2', '중3']]]);
  assert.equal(t[1].levels![0].books, '가상 교재 A');
  assert.equal(t[1].levels![1].evaluation, '단어 시험');
  assert.equal(t[1].levels![2].pass, '');
  assert.equal(base().tracks, undefined); // 보기만으로는 저장하지 않는다
});

test('옮길 때 모든 단계 줄에서 같은 방식 · 평가는 갈래 줄로 한 번만, stageInfoFor · booksFor 결과는 그대로', () => {
  const rm: RoadmapDef = { ...base(), stages: { 중1: { books: '가상 A', method: '같은 방식', evaluation: '같은 평가' }, 중2: { books: '가상 B', method: '같은 방식', evaluation: '같은 평가' }, 중3: { books: '', method: '같은 방식', evaluation: '다른 평가' } } };
  const t = deriveTracks(rm)[1];
  assert.equal(t.method, '같은 방식');
  assert.deepEqual(t.levels!.map(l => l.method), ['', '', '']);
  assert.equal(t.evaluation, ''); // 하나라도 다르면 올리지 않는다
  assert.deepEqual(t.levels!.map(l => l.evaluation), ['같은 평가', '같은 평가', '다른 평가']);
  const m = materialize(rm);
  for (const col of rm.cols) { assert.deepEqual(stageInfoFor(m, col), stageInfoFor(rm, col), col); assert.deepEqual(booksFor(m, col), booksFor(rm, col), col); }
});

test('처음 고칠 때만 tracks가 생기고 stages · cols · items는 그대로', () => {
  const before = base();
  const rm = setLevel(before, 't-중등', 0, { books: '바뀐 교재' });
  assert.equal(rm.tracks!.length, 2);
  assert.equal(rm.tracks![1].levels![0].books, '바뀐 교재');
  assert.deepEqual(rm.stages, before.stages);
  assert.deepEqual(rm.cols, before.cols);
  assert.deepEqual(rm.items, before.items);
  assert.equal(materialize(rm), rm);
});

test('갈래가 생긴 뒤 다른 화면은 tracks를 읽는다: 예전 stages 값이 새 값처럼 나가지 않는다', () => {
  let rm: RoadmapDef = setLevel(base(), 't-중등', 0, { name: '레벨 1', books: '레벨 교재' });
  // 중1 줄이 레벨로 바뀌었으면 중1 학년 값은 비고(예전 "가상 교재 A"가 나가지 않음), 교재 목록에는 그 갈래의 레벨 줄 교재
  assert.equal(stageInfoFor(rm, '중1').books, '');
  assert.deepEqual(booksFor(rm, '중1'), ['레벨 교재']);
  // 공통 갈래(대상 드림반)를 더하면 중1 · 중2 모두에 보인다
  rm = addTrack(rm, '중등', 'tx');
  rm = setTrack(rm, 'tx', { name: '가상 공통 수업', books: '가상 공통 책', method: '가상 토론' });
  assert.deepEqual(booksFor(rm, '중2'), ['가상 공통 책']); // 중2 줄이 있으면 그 줄(빈 교재) + 공통
  assert.match(stageInfoFor(rm, '중2').method, /가상 토론/);
  assert.deepEqual(booksFor(rm, '초5'), []); // 초등 대상이 아님
});

test('주간 계획 교재 목록: 갈래가 없을 때는 예전과 같다 (전 · 후 비교)', () => {
  assert.deepEqual(bookOptions([base()], '중1'), [{ subject: '영어', book: '가상 교재 A' }]);
  assert.deepEqual(bookOptions([base()], '중2'), []);
  // 아무것도 안 바꾸고 옮기기만 해도 목록이 같다
  assert.deepEqual(bookOptions([materialize(base())], '중1'), [{ subject: '영어', book: '가상 교재 A' }]);
  assert.deepEqual(stageInfoFor(materialize(base()), '중2'), stageInfoFor(base(), '중2'));
});

test('레벨별로 나누기 · 한 줄로 합치기 · 단계 줄 더하기 · 빼기, 단계 줄 빈 칸은 갈래 줄 공통 값', () => {
  let rm: RoadmapDef = addTrack(base(), '중등', 'tx');
  rm = setTrack(rm, 'tx', { books: '가상 책', method: '공통 방식' });
  rm = splitTrack(rm, 'tx');
  let t = tracksOf(rm).find(x => x.id === 'tx')!;
  assert.equal(t.books, '');
  assert.deepEqual(t.levels!.map(l => l.books), ['가상 책', '']);
  rm = addLevel(rm, 'tx');
  rm = setLevel(rm, 'tx', 2, { name: '가상 레벨 C' });
  rm = removeLevel(rm, 'tx', 1);
  t = tracksOf(rm).find(x => x.id === 'tx')!;
  assert.deepEqual(t.levels!.map(l => l.name), ['', '가상 레벨 C']);
  assert.equal(mergeLoses(t), true); // 레벨 이름이 사라진다 → 묻는다
  rm = mergeTrack(rm, 'tx');
  t = tracksOf(rm).find(x => x.id === 'tx')!;
  assert.equal(t.levels, undefined);
  assert.equal(t.books, '가상 책');
  assert.equal(mergeLoses(tracksOf(splitTrack(rm, 'tx')).find(x => x.id === 'tx')!), false); // 막 나눈 것은 잃을 것 없음
});

test('대상: 전체 ↔ 반, 비울 수 없음, 학교급 탭 거르기 · 학년 줄은 그 학교급만', () => {
  let rm: RoadmapDef = addTrack(base(), '고등', 'tx');
  assert.equal(inBand(tracksOf(rm).find(x => x.id === 'tx')!, '고등'), true);
  rm = toggleTarget(rm, 'tx', '콜링반'); // 하나뿐이면 못 뺀다
  assert.deepEqual(tracksOf(rm).find(x => x.id === 'tx')!.target, ['콜링반']);
  rm = toggleTarget(rm, 'tx', '전체');
  const t = tracksOf(rm).find(x => x.id === 'tx')!;
  assert.deepEqual(t.target, ['전체']);
  assert.equal(inBand(t, '초등'), true);
  const mixed = { id: 'm', name: '', target: ['전체' as const], books: '', method: '', evaluation: '', pass: '', levels: [{ name: '초5', books: '', method: '', evaluation: '', pass: '' }, { name: '레벨 A', books: '', method: '', evaluation: '', pass: '' }] };
  assert.deepEqual(levelsIn(mixed, '중등').map(x => x.l.name), ['레벨 A']);
  assert.deepEqual(levelsIn(mixed, '초등').map(x => x.l.name), ['초5', '레벨 A']);
});

test('지도: 예전 데이터의 빈 학년 갈래는 숨기고, 글이 있거나 손으로 만든 수업은 보인다', () => {
  const empty: RoadmapDef = { ...base(), stages: {} };
  assert.deepEqual(visibleTracks(empty), []);
  assert.deepEqual(visibleTracks(base()).map(t => t.id), ['t-중등']); // 중등만 글이 있다
  const added = addTrack(empty, '중등', 'tx'); // 이름 없는 새 수업은 보인다
  assert.deepEqual(visibleTracks(added).map(t => t.id), ['tx']);
});

test('아래 빈 칸 채우기 · isBlank · memoOf', () => {
  const rm = fillDown(base(), 't-중등', 0, 'method');
  assert.deepEqual(tracksOf(rm)[1].levels!.map(l => l.method), ['함께 읽기', '함께 읽기', '함께 읽기']);
  const b = base();
  assert.equal(fillDown(b, 't-중등', 1, 'books'), b);
  assert.equal(isBlank(base(), '초등'), true);
  assert.equal(isBlank(base(), '중등'), false);
  const g = { ...base(), guides: { 초등: { goal: '', method: '가상 방법', operation: '', evaluation: '' } } };
  assert.equal(isBlank(g, '초등'), false);
  assert.deepEqual(memoOf(g, '초등'), [{ k: 'method', label: '학습 방법', v: '가상 방법' }]);
});

test('교재 줄 목록: 한 칸 → 더하기 → 줄마다 단계 이름(선택) → 빼서 하나 남으면 다시 한 칸, 한 줄로 합치기', () => {
  let rm: RoadmapDef = addTrack(base(), '초등', 'tx');
  rm = setTrack(rm, 'tx', { name: '가상 기초', time: '매일 50분', books: '가상 책 1' });
  rm = addBookRow(rm, 'tx');
  let t = tracksOf(rm).find(x => x.id === 'tx')!;
  assert.deepEqual(t.levels!.map(l => [l.name, l.books]), [['', '가상 책 1'], ['', '']]);
  assert.equal(t.books, '');
  rm = setLevel(rm, 'tx', 1, { books: '가상 책 2' });
  rm = removeBookRow(rm, 'tx', 0); // 이름 없는 한 줄만 남으면 한 칸으로
  t = tracksOf(rm).find(x => x.id === 'tx')!;
  assert.equal(t.levels, undefined);
  assert.equal(t.books, '가상 책 2');
  assert.equal(t.time, '매일 50분');
  rm = addBookRow(rm, 'tx'); rm = setLevel(rm, 'tx', 0, { name: '가상 L1' }); rm = setLevel(rm, 'tx', 1, { name: '가상 L2', books: '가상 책 3' });
  t = tracksOf(rm).find(x => x.id === 'tx')!;
  assert.equal(joinedBooks(t), '가상 L1: 가상 책 2\n가상 L2: 가상 책 3');
  t = tracksOf(joinBooks(rm, 'tx')).find(x => x.id === 'tx')!;
  assert.equal(t.levels, undefined);
  assert.equal(t.books, '가상 L1: 가상 책 2\n가상 L2: 가상 책 3');
});

test('주간 계획 교재 목록: 내 학년 이름 줄이 있으면 그 줄, 없으면(이름 없음 · 레벨 · 다른 학년) 그 수업의 줄 전부', () => {
  let rm: RoadmapDef = addTrack({ ...base(), stages: {} }, '중등', 'tx');
  rm = setTrack(rm, 'tx', { books: '가상 A' }); rm = addBookRow(rm, 'tx'); rm = setLevel(rm, 'tx', 1, { books: '가상 B' });
  assert.deepEqual(booksFor(rm, '중2'), ['가상 A', '가상 B']); // 단계 이름 없음 → 전부
  rm = setLevel(rm, 'tx', 0, { name: '중2' });
  assert.deepEqual(booksFor(rm, '중2'), ['가상 A']); // 내 학년 줄
  assert.deepEqual(booksFor(rm, '중3'), ['가상 A', '가상 B']); // 맞는 줄 없음 → 전부
});

test('지도 이름: 과목 이름 그대로인 학년 수업은 학년 범위로, 레벨 줄은 n단계, 시간 · 횟수는 옆에', () => {
  const rm = base();
  const t = tracksOf(rm).find(x => x.id === 't-중등')!;
  assert.deepEqual(lessonLabel(rm, t), { name: '중1 – 중3', sub: '' });
  // 과목 이름 그대로인 수업: 레벨 단계면 "n단계"만, 단계가 없으면 "공통" — 과목 이름을 되풀이하지 않는다 (manager 후속 1)
  const lv = (n: string) => ({ name: n, books: '', method: '', evaluation: '', pass: '' });
  assert.deepEqual(lessonLabel(rm, { ...t, levels: [lv('가상 A'), lv('가상 B'), lv('가상 C'), lv('가상 D')] }), { name: '4단계', sub: '' });
  assert.deepEqual(lessonLabel(rm, { ...t, levels: undefined, time: '주 2회' }), { name: '공통', sub: '주 2회' });
  assert.deepEqual(lessonLabel(rm, { ...t, name: '' }).name, '이름 없는 수업');
  const own = { ...t, name: '가상 수업', time: '매일 50분', levels: [{ name: '가상 A', books: '', method: '', evaluation: '', pass: '' }, { name: '가상 B', books: '', method: '', evaluation: '', pass: '' }] };
  assert.deepEqual(lessonLabel(rm, own), { name: '가상 수업', sub: '2단계 · 매일 50분' });
  assert.deepEqual(lessonLabel(rm, { ...own, levels: undefined }), { name: '가상 수업', sub: '매일 50분' });
  // 이름 붙은 단계가 하나뿐이면(이름 없는 줄 포함 2줄) "n단계"를 붙이지 않는다 (check 권장 1)
  assert.deepEqual(lessonLabel(rm, { ...own, levels: [own.levels[0], { ...own.levels[1], name: '' }] }), { name: '가상 수업', sub: '매일 50분' });
});
