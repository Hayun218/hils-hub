// 서버 전용 Supabase (service role): 계정 만들기·지우기, 학생 본인 데이터 골라 주기. 브라우저 코드에서 가져오지 않는다.
import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const service = process.env.SUPABASE_SERVICE_ROLE_KEY;

export const admin: SupabaseClient | null = url && service ? createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } }) : null;

/** 요청의 Bearer 토큰으로 사용자와 프로필을 찾는다 */
export async function caller(req: Request) {
  if (!admin) return null;
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const { data } = await admin.auth.getUser(token);
  if (!data.user) return null;
  const { data: p } = await admin.from('profiles').select('*').eq('id', data.user.id).maybeSingle();
  return p as null | { id: string; role: 'staff' | 'student'; status: string; permissions: string[]; student_id: string | null; teacher_id: string | null; name: string };
}
export const isAdmin = (p: Awaited<ReturnType<typeof caller>>) => !!p && p.role === 'staff' && p.status === '승인' && p.permissions.includes('admin');
export const isStaff = (p: Awaited<ReturnType<typeof caller>>) => !!p && p.role === 'staff' && p.status === '승인';

/**
 * hub_kv 한 모음을 읽고 고쳐 쓴다. 그 사이 다른 사람이 저장했으면(updated_at이 바뀜) 다시 읽어 처음부터 한다.
 * 교사 화면이 같은 모음을 동시에 저장해도 학생이 올린 것이 사라지지 않게 한다.
 */
export async function mutateKey<T>(key: string, fn: (cur: T | undefined) => T): Promise<T> {
  for (let i = 0; i < 5; i++) {
    const { data: cur, error } = await admin!.from('hub_kv').select('value, updated_at').eq('key', key).maybeSingle();
    if (error) throw error;
    const value = fn(cur?.value as T | undefined);
    const ts = new Date().toISOString();
    if (cur) {
      const { data, error: e } = await admin!.from('hub_kv').update({ value, updated_at: ts }).eq('key', key).eq('updated_at', cur.updated_at).select('key');
      if (e) throw e;
      if (data?.length) return value;
    } else {
      const { error: e } = await admin!.from('hub_kv').insert({ key, value, updated_at: ts });
      if (!e) return value;
      if (e.code !== '23505') throw e;
    }
  }
  throw new Error('다른 사람과 동시에 저장이 겹쳤습니다. 다시 저장해 주세요');
}
