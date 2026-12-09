// 관리자 전용 계정 만들기·지우기 (Supabase Auth admin). 교직원·학생 계정을 아이디 + 첫 비밀번호로 만들고,
// 첫 로그인 때 비밀번호를 바꾸게 한다 (profiles.must_change_password).
import { NextResponse } from 'next/server';
import { admin, caller, isAdmin, isStaff } from '@/lib/supabaseAdmin';
import { toEmail, toLoginId } from '@/lib/supabase';
import { isStaffRole } from '@/lib/permissions';

/** 계정 만들기 · 비밀번호 초기화: 관리자 또는 계정 관리 권한(accounts). 관리자 계정 · 관리자 표시 · 지우기는 관리자만 */
const canManage = (p: Awaited<ReturnType<typeof caller>>) => isAdmin(p) || (isStaff(p) && p!.permissions.includes('accounts'));

export async function POST(req: Request) {
  if (!admin) return NextResponse.json({ error: 'Supabase 서버 키(SUPABASE_SERVICE_ROLE_KEY)가 없습니다' }, { status: 500 });
  const me = await caller(req);
  if (!canManage(me)) return NextResponse.json({ error: '계정 관리 권한이 있어야 계정을 만들 수 있습니다' }, { status: 403 });
  const b = await req.json() as { loginId: string; name: string; password: string; role: 'staff' | 'student'; permissions?: string[]; staffRole?: string; teacherId?: string; studentId?: string };
  if (!b.loginId?.trim() || !b.name?.trim()) return NextResponse.json({ error: '아이디와 이름을 입력하세요' }, { status: 400 });
  if (!b.password || b.password.length < 8) return NextResponse.json({ error: '첫 비밀번호는 8자 이상' }, { status: 400 });
  if (!isAdmin(me) && (b.permissions?.includes('admin') || b.staffRole === '관리자')) return NextResponse.json({ error: '관리자 표시 · 관리자 역할은 관리자만 줄 수 있습니다' }, { status: 400 });
  const email = toEmail(b.loginId);
  const { data, error } = await admin.auth.admin.createUser({ email, password: b.password, email_confirm: true });
  if (error || !data.user) return NextResponse.json({ error: error?.message.includes('already') ? '이미 있는 아이디입니다' : error?.message || '만들지 못했습니다' }, { status: 400 });
  const { error: e2 } = await admin.from('profiles').insert({
    id: data.user.id, login_id: toLoginId(email), name: b.name.trim(), role: b.role, status: '승인',
    permissions: b.role === 'staff' ? b.permissions || [] : [], teacher_id: b.teacherId || null, student_id: b.studentId || null, must_change_password: true,
  });
  if (e2) { await admin.auth.admin.deleteUser(data.user.id); return NextResponse.json({ error: e2.message }, { status: 400 }); }
  // 교직원 역할은 따로 저장한다: staff_role 칸이 아직 없으면(supabase/changes/2026-12-09-staff-role.sql 적용 전) 계정은 만들고 알림만
  const staffRole = b.role === 'staff' && isStaffRole(b.staffRole) ? b.staffRole : null;
  if (staffRole) {
    const { error: e3 } = await admin.from('profiles').update({ staff_role: staffRole }).eq('id', data.user.id);
    if (e3) return NextResponse.json({ ok: true, id: data.user.id, warning: `역할을 저장하지 못했습니다: ${e3.message}` });
  }
  return NextResponse.json({ ok: true, id: data.user.id });
}

export async function DELETE(req: Request) {
  if (!admin) return NextResponse.json({ error: 'Supabase 서버 키가 없습니다' }, { status: 500 });
  const me = await caller(req);
  if (!isAdmin(me)) return NextResponse.json({ error: '관리자만 계정을 지울 수 있습니다' }, { status: 403 });
  const { id } = await req.json() as { id: string };
  if (id === me!.id) return NextResponse.json({ error: '본인 계정은 지울 수 없습니다' }, { status: 400 });
  const { error } = await admin.auth.admin.deleteUser(id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}

/** 비밀번호 초기화: 관리자가 새 첫 비밀번호를 정하고, 다음 로그인 때 바꾸게 한다 */
export async function PATCH(req: Request) {
  if (!admin) return NextResponse.json({ error: 'Supabase 서버 키가 없습니다' }, { status: 500 });
  const me = await caller(req);
  if (!canManage(me)) return NextResponse.json({ error: '계정 관리 권한이 있어야 합니다' }, { status: 403 });
  const { id, password } = await req.json() as { id: string; password: string };
  if (!password || password.length < 8) return NextResponse.json({ error: '비밀번호는 8자 이상' }, { status: 400 });
  if (!isAdmin(me)) {
    const { data: target } = await admin.from('profiles').select('permissions').eq('id', id).maybeSingle();
    if (!target || (target.permissions as string[]).includes('admin')) return NextResponse.json({ error: '관리자 계정은 관리자만 고칠 수 있습니다' }, { status: 403 });
  }
  const { error } = await admin.auth.admin.updateUserById(id, { password });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  await admin.from('profiles').update({ must_change_password: true }).eq('id', id);
  return NextResponse.json({ ok: true });
}
