import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyKeyProposal, KEY_PROPOSAL } from './curriculumPresets.ts';
import { newSubjectRoadmap } from './curriculum.ts';

test('키출판사 안은 초 · 중 · 고 단계를 채우고 블록은 건드리지 않는다', () => {
  const en = { ...newSubjectRoadmap('rm1', '영어'), blocks: { 어니스트반: [4, 4, 2, 2] } } as any;
  let n = 0;
  const out = applyKeyProposal([en], () => `new${n++}`);
  const e = out.find(r => r.subject === '영어')!;
  assert.match(e.stages!['초1'].books, /Preschool Starter/);
  assert.match(e.stages!['중1'].books, /문법이 쓰기다 1학년/);
  assert.match(e.stages!['고3'].books, /매3영/);
  assert.deepEqual((e as any).blocks, { 어니스트반: [4, 4, 2, 2] });
  assert.ok(e.guides?.중등?.goal);
  // 없는 과목은 새로 만든다
  assert.equal(out.length, KEY_PROPOSAL.length);
});

test('키출판사에 없는 칸은 타 교재 확인으로 남긴다', () => {
  const out = applyKeyProposal([], () => 'x' + Math.random());
  const math = out.find(r => r.subject === '수학')!;
  assert.match(math.stages!['고1'].books, /타 교재 확인/);
});
