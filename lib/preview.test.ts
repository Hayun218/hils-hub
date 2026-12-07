import { test } from 'node:test';
import assert from 'node:assert/strict';
import { previewAllowed, previewFill, reviewStoreOpen, rosterOff } from './preview.ts';

const KEYS = ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY'] as const;
function withEnv(v: Partial<Record<(typeof KEYS)[number], string>>, fn: () => void) {
  const old = Object.fromEntries(KEYS.map(k => [k, process.env[k]]));
  for (const k of KEYS) { if (v[k] === undefined) delete process.env[k]; else process.env[k] = v[k]; }
  try { fn(); } finally { for (const k of KEYS) { if (old[k] === undefined) delete process.env[k]; else process.env[k] = old[k]!; } }
}

test('학생 화면 미리보기: 운영 모드(Supabase 키 있음)에서는 닫힌다', () => {
  withEnv({ NEXT_PUBLIC_SUPABASE_URL: 'https://example.invalid', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'x' }, () => assert.equal(previewAllowed(), false));
});

test('학생 화면 미리보기: 로컬 모드(키 없음 · 빈 값)에서만 열린다', () => {
  withEnv({}, () => assert.equal(previewAllowed(), true));
  withEnv({ NEXT_PUBLIC_SUPABASE_URL: '', NEXT_PUBLIC_SUPABASE_ANON_KEY: '' }, () => assert.equal(previewAllowed(), true));
});

// 검수 저장소 (manager 12:16): 학생 미리보기가 저장소에 쓰는 것은 로컬 모드 + 저장소 학생이 모두 가상일 때만
const SEED = [{ id: 's01', name: '가상하나' }, { id: 's02', name: '가상둘' }];
test('검수 저장소: 저장소 학생이 모두 가상(id · 이름 같음)일 때만 열린다', () => {
  withEnv({}, () => {
    assert.equal(reviewStoreOpen(SEED, SEED), true);
    assert.equal(reviewStoreOpen([SEED[0]], SEED), true);
    assert.equal(reviewStoreOpen([...SEED, { id: 'r01', name: '명단 학생' }], SEED), false); // 실제 명단이 하나라도
    assert.equal(reviewStoreOpen([{ id: 's01', name: '다른 이름' }], SEED), false);        // id만 같아도 안 됨
    assert.equal(reviewStoreOpen([], SEED), false);
  });
});
test('검수 저장소: 운영 모드에서는 절대 열리지 않는다', () => {
  withEnv({ NEXT_PUBLIC_SUPABASE_URL: 'https://example.invalid', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'x' }, () => assert.equal(reviewStoreOpen(SEED, SEED), false));
});
test('HILS_NO_ROSTER: 서버 환경 변수 "1"일 때만 명단을 읽지 않는다', () => {
  const old = process.env.HILS_NO_ROSTER;
  try {
    delete process.env.HILS_NO_ROSTER; assert.equal(rosterOff(), false);
    process.env.HILS_NO_ROSTER = '0'; assert.equal(rosterOff(), false);
    process.env.HILS_NO_ROSTER = '1'; assert.equal(rosterOff(), true);
  } finally { if (old === undefined) delete process.env.HILS_NO_ROSTER; else process.env.HILS_NO_ROSTER = old; }
});
test('가상 기록 채우기: 없는 것만 더하고 있는 것은 그대로', () => {
  const h = { studyPlans: [{ id: 'pv-a', goals: '고친 것' }], attendance: { '2027-03-02': { s01: { status: '지각' } } }, careerPlans: { s01: { mine: true } } } as never;
  const fx = { studyPlans: [{ id: 'pv-a', goals: '원래' }, { id: 'pv-b', goals: '새것' }], attendance: { '2027-03-02': { s01: { status: '출석' }, s02: { status: '출석' } } }, careerPlans: { s01: { mine: false }, s02: {} } } as never;
  const out = previewFill(h, fx) as never as { studyPlans: { id: string; goals: string }[]; attendance: Record<string, Record<string, { status: string }>>; careerPlans: Record<string, { mine?: boolean }> };
  assert.deepEqual(out.studyPlans.map(p => p.goals), ['고친 것', '새것']);
  assert.equal(out.attendance['2027-03-02'].s01.status, '지각');
  assert.equal(out.attendance['2027-03-02'].s02.status, '출석');
  assert.equal(out.careerPlans.s01.mine, true);
  assert.ok(out.careerPlans.s02);
});
test('HILS_NO_ROSTER: 운영 모드에서는 무시한다', () => {
  const old = process.env.HILS_NO_ROSTER;
  try {
    process.env.HILS_NO_ROSTER = '1';
    withEnv({ NEXT_PUBLIC_SUPABASE_URL: 'https://example.invalid', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'x' }, () => assert.equal(rosterOff(), false));
  } finally { if (old === undefined) delete process.env.HILS_NO_ROSTER; else process.env.HILS_NO_ROSTER = old; }
});
