import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isCloud, nextQuarter, schoolYear, targetQuarters, today } from './rules.ts';

const KEYS = ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'NEXT_PUBLIC_DEMO_TODAY'] as const;
/** 세 env를 주어진 값으로만 두고 fn을 돌린 뒤 원래대로 */
function withEnv(env: Partial<Record<(typeof KEYS)[number], string>>, fn: () => void) {
  const saved = KEYS.map(k => [k, process.env[k]] as const);
  for (const k of KEYS) { if (k in env) process.env[k] = env[k]; else delete process.env[k]; }
  try { fn(); } finally { for (const [k, v] of saved) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } }
}
const CLOUD_ENV = { NEXT_PUBLIC_SUPABASE_URL: 'x', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'y' };

test('isCloud: 두 값이 다 있어야 운영 모드, 빈 값은 시안', () => {
  withEnv(CLOUD_ENV, () => assert.equal(isCloud(), true));
  withEnv({ NEXT_PUBLIC_SUPABASE_URL: '', NEXT_PUBLIC_SUPABASE_ANON_KEY: '' }, () => assert.equal(isCloud(), false));
  withEnv({ NEXT_PUBLIC_SUPABASE_URL: 'x' }, () => assert.equal(isCloud(), false));
});

test('today: 운영 모드는 한국 날짜 (서버가 UTC여도), 시연 날짜 무시', () => {
  withEnv({ ...CLOUD_ENV, NEXT_PUBLIC_DEMO_TODAY: '2027-03-16' }, () => {
    assert.equal(today(new Date('2027-01-06T15:00:00Z')), '2027-01-07');
    assert.equal(today(new Date('2027-01-06T14:59:00Z')), '2027-01-06');
  });
});

test('today: 시안 모드는 NEXT_PUBLIC_DEMO_TODAY, 없으면 실제 날짜', () => {
  withEnv({ NEXT_PUBLIC_DEMO_TODAY: '2027-02-01' }, () => assert.equal(today(new Date('2026-12-05T03:00:00Z')), '2027-02-01'));
  withEnv({}, () => assert.equal(today(new Date('2026-12-05T03:00:00Z')), '2026-12-05'));
});

test('schoolYear: 달력 해 (12/5 · 1/3 · 1/7)', () => {
  withEnv(CLOUD_ENV, () => {
    assert.equal(schoolYear(new Date('2026-12-05T03:00:00Z')), 2026);
    assert.equal(schoolYear(new Date('2027-01-03T03:00:00Z')), 2027);
    assert.equal(schoolYear(new Date('2027-01-07T03:00:00Z')), 2027);
  });
});

test('nextQuarter', () => {
  assert.deepEqual(nextQuarter(2026, 4), { year: 2027, q: 1 });
  assert.deepEqual(nextQuarter(2027, 1), { year: 2027, q: 2 });
});

test('targetQuarters: 12/5에는 이번 2026 4쿼터 · 다음 2027 1쿼터 (준비 화면 대상 쿼터)', () => {
  withEnv(CLOUD_ENV, () => {
    assert.deepEqual(targetQuarters(new Date('2026-12-05T03:00:00Z')), [{ year: 2026, q: 4 }, { year: 2027, q: 1 }]);
  });
});
