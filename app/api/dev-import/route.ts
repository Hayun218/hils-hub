// 이관 전용 (개발 서버에서만): 이 컴퓨터 Chrome의 localhost:3000 기록(localStorage·IndexedDB 파일)을 Supabase로 한 번에 올린다.
// 배포(Vercel)에서는 없는 주소(404). localhost에서 온 요청만 받고, Supabase가 이미 채워져 있으면 덮어쓰지 않는다.
import { NextResponse } from 'next/server';
import { admin } from '@/lib/supabaseAdmin';
import { FILE_BUCKET } from '@/lib/supabase';
import { toStored } from '@/lib/kv';
import type { HubState } from '@/lib/types';

export async function POST(req: Request) {
  if (process.env.NODE_ENV !== 'development') return new Response('Not found', { status: 404 });
  const host = new URL(req.url).hostname;
  if (!['localhost', '127.0.0.1'].includes(host)) return new Response('localhost only', { status: 403 });
  if (!admin) return NextResponse.json({ error: 'Supabase 서버 키가 없습니다' }, { status: 500 });
  const { count } = await admin.from('hub_kv').select('key', { count: 'exact', head: true });
  if (count) return NextResponse.json({ error: `Supabase에 이미 기록이 있습니다 (${count}개 모음). 덮어쓰지 않습니다.` }, { status: 409 });

  const fd = await req.formData();
  const hub = JSON.parse(String(fd.get('hub') || '{}')) as Record<string, unknown>;
  delete hub.source;
  // 비공개 기록(제38조)은 records에서 빼서 한 건씩 private:<id> 줄로 (lib/kv.ts)
  const rows = Object.entries(toStored(hub as unknown as HubState)).map(([key, value]) => ({ key, value: value ?? null, updated_at: new Date().toISOString() }));
  if (!rows.length || !Array.isArray(hub.students)) return NextResponse.json({ error: '올릴 기록이 없습니다' }, { status: 400 });
  const { error } = await admin.from('hub_kv').upsert(rows);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  let files = 0;
  const failed: string[] = [];
  for (const [k, v] of fd.entries()) {
    if (!k.startsWith('file:') || typeof v === 'string') continue;
    const id = k.slice(5);
    const { error: e } = await admin.storage.from(FILE_BUCKET).upload(id, v, { upsert: true, contentType: v.type || 'application/octet-stream' });
    if (e) failed.push(id); else files++;
  }
  const students = hub.students as { status?: string }[];
  return NextResponse.json({ ok: true, keys: rows.length, students: students.length, active: students.filter(s => s.status === '재학').length, files, failed });
}
