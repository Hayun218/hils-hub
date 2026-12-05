// Supabase 연결. .env.local에 NEXT_PUBLIC_SUPABASE_URL·NEXT_PUBLIC_SUPABASE_ANON_KEY가 있으면 운영 모드(CLOUD),
// 없으면 예전처럼 이 브라우저(localStorage·IndexedDB)에만 저장하는 시안 모드로 돈다.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { isCloud } from './rules';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const CLOUD = isCloud(); // 운영 모드 판별 규칙은 lib/rules.ts isCloud 한 곳 (today()도 같은 규칙)
export const supabase: SupabaseClient | null = CLOUD ? createClient(url!, anon!, { auth: { persistSession: true, autoRefreshToken: true } }) : null;

/** 아이디로 로그인: Supabase Auth는 이메일이 필요해서 아이디에 학교 내부 도메인을 붙인다 (메일은 보내지 않는다) */
export const LOGIN_DOMAIN = 'hils-hub.local';
export const toEmail = (id: string) => {
  const v = id.trim().toLowerCase();
  return v.includes('@') ? v : `${v}@${LOGIN_DOMAIN}`;
};
export const toLoginId = (email: string) => (email.endsWith(`@${LOGIN_DOMAIN}`) ? email.slice(0, -LOGIN_DOMAIN.length - 1) : email);

export const FILE_BUCKET = 'hub-files';
