// 첫 관리자 계정 만들기 (한 번만). .env.local의 Supabase 서버 키로 Auth 사용자 + profiles(관리자)를 만든다.
// 사용: ADMIN_ID=아이디 ADMIN_PASSWORD=첫비밀번호 node scripts/create-admin.mjs
// 만든 계정은 첫 로그인 때 비밀번호를 바꾸게 된다 (must_change_password). 비밀번호를 이 저장소에 적지 않는다.
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';

const env = Object.fromEntries(readFileSync(new URL('../.env.local', import.meta.url), 'utf8').split('\n')
  .map(l => l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)).filter(Boolean).map(m => [m[1], m[2].replace(/^['"]|['"]$/g, '')]));
const url = env.NEXT_PUBLIC_SUPABASE_URL, key = env.SUPABASE_SERVICE_ROLE_KEY;
const id = (process.env.ADMIN_ID || '').trim().toLowerCase(), password = process.env.ADMIN_PASSWORD || '';
if (!url || !key) { console.error('.env.local에 NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY가 필요합니다'); process.exit(1); }
if (!id || password.length < 8) { console.error('ADMIN_ID와 8자 이상 ADMIN_PASSWORD를 주세요'); process.exit(1); }

const sb = createClient(url, key, { auth: { persistSession: false } });
const email = id.includes('@') ? id : `${id}@hils-hub.local`;
let uid;
const { data, error } = await sb.auth.admin.createUser({ email, password, email_confirm: true });
if (error) {
  if (!/already/i.test(error.message)) { console.error(error.message); process.exit(1); }
  const { data: list } = await sb.auth.admin.listUsers({ perPage: 1000 });
  uid = list.users.find(u => u.email === email)?.id;
  await sb.auth.admin.updateUserById(uid, { password });
  console.log('이미 있는 계정: 비밀번호를 다시 정했습니다');
} else uid = data.user.id;
const { error: e2 } = await sb.from('profiles').upsert({ id: uid, login_id: id, name: '관리자', role: 'staff', status: '승인', permissions: ['admin'], must_change_password: true });
if (e2) { console.error(e2.message); process.exit(1); }
console.log(`관리자 계정 준비: ${id} (첫 로그인 때 비밀번호를 바꿉니다)`);
