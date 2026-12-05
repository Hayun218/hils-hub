import { test } from 'node:test';
import assert from 'node:assert/strict';
import { previewAllowed } from './preview.ts';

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
