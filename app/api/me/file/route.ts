// 학생 계정: 본인 자료 파일만 내려받는다 (Storage는 교직원만 열 수 있어서 서버가 확인 후 전달)
import { admin, caller } from '@/lib/supabaseAdmin';
import { FILE_BUCKET } from '@/lib/supabase';
import type { Submission } from '@/lib/types';

export async function GET(req: Request) {
  if (!admin) return new Response('Supabase 서버 키가 없습니다', { status: 500 });
  const p = await caller(req);
  if (!p || p.role !== 'student' || p.status !== '승인' || !p.student_id) return new Response('학생 계정만', { status: 403 });
  const id = new URL(req.url).searchParams.get('id') || '';
  const { data } = await admin.from('hub_kv').select('value').eq('key', 'submissions').maybeSingle();
  const sub = ((data?.value || []) as Submission[]).find(x => x.fileId === id && x.studentId === p.student_id);
  if (!sub) return new Response('본인 자료가 아닙니다', { status: 403 });
  const { data: blob, error } = await admin.storage.from(FILE_BUCKET).download(id);
  if (error || !blob) return new Response('파일이 없습니다', { status: 404 });
  return new Response(blob, { headers: { 'content-type': blob.type || 'application/octet-stream', 'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(sub.fileName || 'file')}` } });
}
