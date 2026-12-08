import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ASK_DISCARD_EDIT, ASK_DISCARD_NEW, askDo, askRemove, eul, ro, done } from './messages.ts';

test('확인 창 · 알림 문구 한 벌 (오더 AE 추가): 조사 · 제목 · 단추', () => {
  assert.equal(eul('기록'), '기록을');
  assert.equal(eul('이 운영안'), '이 운영안을');
  assert.equal(eul('보관한 판'), '보관한 판을');
  assert.equal(eul('제안'), '제안을');
  assert.equal(eul('당번표'), '당번표를');
  assert.equal(eul("'가상 회차'"), "'가상 회차'를");
  assert.equal(ro('발송'), '발송으로');
  assert.equal(ro('검토 완료'), '검토 완료로');
  assert.equal(ro('서울'), '서울로');
  assert.deepEqual(ASK_DISCARD_NEW, { title: '작성 중인 내용을 삭제하시겠습니까?', body: '저장하지 않은 내용은 복구할 수 없습니다.', cancel: '취소', ok: '삭제', danger: true });
  assert.deepEqual(ASK_DISCARD_EDIT, { title: '변경 사항을 삭제하시겠습니까?', body: '저장된 기록은 그대로 유지됩니다.', cancel: '취소', ok: '삭제', danger: true });
  // 단추는 두 벌뿐: 취소 / 삭제, 취소 / 확인
  for (const a of [askDo('x', '빼기'), askDo('x', '채택')]) assert.deepEqual([a.cancel, a.ok, a.danger], ['취소', '확인', undefined]);
  assert.deepEqual(askRemove('이 기록'), { title: '이 기록을 삭제하시겠습니까?', body: '삭제한 뒤에는 복구할 수 없습니다.', cancel: '취소', ok: '삭제', danger: true });
  // 빨강은 글자가 "삭제"인 단추에만
  assert.equal(askDo('x', '빼기').danger, undefined);
  assert.equal(askDo('x', '삭제').danger, true);
  assert.equal(askRemove('이 줄', { undoable: true }).body, undefined);
  assert.equal(done.removed('기록'), '기록을 삭제했습니다');
  // 금지 말투가 없다
  for (const s of [ASK_DISCARD_NEW, ASK_DISCARD_EDIT, askRemove('x')]) assert.ok(!/버리고|그만|닫을까요|할까요|정말/.test(JSON.stringify(s)));
});
