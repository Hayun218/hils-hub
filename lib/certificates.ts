// 증명서: 교직원(재직·경력)과 학생(재학·졸업·수료·성적). 모두 학교 원본 양식(HILS 경력증명서, 2026-12)의 모양을 따른다:
// 발급번호 · 기관명 · 제목 · 항목 표 · 증명 문장 · 날짜 · 기관명 직인 · 아래 기관 정보(기관명·주소·연혁).
import type { CalendarEvent, CertKind, CertRequest, CertificateIssue, HubState, SchoolInfo, Student } from './types';
import { gradeLabel, quarterDeadline, today as kstToday } from './rules.ts';
import { trackOf } from './graduation.ts';
import { isRetired, roleLabel } from './staff.ts';
import { toast } from './toast.ts';

export const STAFF_KINDS: CertKind[] = ['재직증명서', '경력증명서'];
export const STUDENT_KINDS: CertKind[] = ['재학증명서', '졸업예정증명서', '졸업증명서', '수료증명서', '성적증명서'];
/** 졸업 예정일 기본값: 학사일정의 그해 4쿼터 끝(없으면 12월 말). 그날이 이미 지났으면(12월 말 발급) 다음 해 */
export function defaultExpectedGrad(today = kstToday(), cal: CalendarEvent[] = []): string {
  const y = Number(today.slice(0, 4));
  const d = quarterDeadline(y, 4, cal);
  return d >= today ? d : quarterDeadline(y + 1, 4, cal);
}
export const isStaffKind = (k: CertKind) => STAFF_KINDS.includes(k);

// ───────── 학생 신청 · 교사 승인 (오더 C, 하윤 2026-12-07) ─────────
/** 한 학생이 승인을 기다리게 둘 수 있는 신청 수 */
export const PENDING_MAX = 3;
/** 학생이 새로 신청할 수 있는지: 같은 종류가 대기 중이면 안 되고, 대기 중 신청은 모두 합쳐 3건까지. 반려 · 발급된 것은 세지 않는다 */
export function studentRequestBlock(reqs: CertRequest[] | undefined, sid: string, kind: CertKind): string | null {
  const waiting = (reqs || []).filter(r => r.studentId === sid && r.status === '신청');
  if (waiting.some(r => r.kind === kind)) return `이미 신청한 ${kind}가 승인을 기다리고 있습니다`;
  if (waiting.length >= PENDING_MAX) return `승인을 기다리는 신청이 ${PENDING_MAX}건입니다. 처리된 뒤에 다시 신청하세요`;
  return null;
}
/** 학생 신청 확인 (서버): 용도 · 제출처 필수 + 신청 제한 */
export function checkStudentRequest(reqs: CertRequest[] | undefined, sid: string, kind: CertKind, purpose?: string, submitTo?: string): string | null {
  if (!purpose?.trim()) return '용도를 적어 주세요';
  if (!submitTo?.trim()) return '제출처를 적어 주세요';
  return studentRequestBlock(reqs, sid, kind);
}
/** 학생 신청 때 빠진 칸 전부 (한 번에 알려 주기, manager 10:55) */
export function missingFields(c: { kind?: string; purpose?: string; submitTo?: string }): { field: 'kind' | 'purpose' | 'submitTo'; msg: string }[] {
  const out: { field: 'kind' | 'purpose' | 'submitTo'; msg: string }[] = [];
  if (!c.kind) out.push({ field: 'kind', msg: '종류를 골라 주세요' });
  if (!c.purpose?.trim()) out.push({ field: 'purpose', msg: '용도를 적어 주세요' });
  if (!c.submitTo?.trim()) out.push({ field: 'submitTo', msg: '제출처를 적어 주세요' });
  return out;
}
/** 성적이 0건인 학년도의 성적증명서는 신청 단계에서 막는다 (교사가 반려만 할 수 있는 신청을 받지 않는다). grades = 이 학생 점수가 있는 성적 */
export function studentGradeBlock(kind: string, grades: { date: string }[], year: number): string | null {
  if (kind !== '성적증명서') return null;
  return grades.some(g => g.date.startsWith(String(year))) ? null : `아직 ${year}학년도 성적이 없어 성적증명서를 신청할 수 없어요`;
}
/** 이 신청을 승인(발급) · 반려할 수 있는 사람: 학생 신청은 교직원 누구나, 교직원 본인 증명서 신청은 관리자만 */
export const canDecide = (r: Pick<CertRequest, 'studentId' | 'teacherId'>, me: { role?: string; admin: boolean }) =>
  r.studentId ? me.role !== 'student' : me.admin;
/** 반려: 사유가 비었거나 공백만이면 거절 */
export function rejectRequest(r: CertRequest, note: string, by: string, at: string): CertRequest | { error: string } {
  if (r.status !== '신청') return { error: '이미 처리된 신청입니다' };
  if (!note.trim()) return { error: '반려 사유를 적어 주세요' };
  return { ...r, status: '반려', note: note.trim(), decidedBy: by, decidedAt: at };
}

export const koDate = (d?: string) => (d ? `${d.slice(0, 4)}년 ${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일` : '');
/** 근무 햇수: 2020-01-06 ~ 2026-12-01 → 6년 10개월 */
export function served(from?: string, to?: string) {
  if (!from) return '';
  const a = new Date(from), b = to ? new Date(to) : new Date();
  let m = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
  if (b.getDate() < a.getDate()) m -= 1;
  if (m < 0) return '';
  return [Math.floor(m / 12) && `${Math.floor(m / 12)}년`, m % 12 && `${m % 12}개월`].filter(Boolean).join(' ') || '1개월 미만';
}

/** 이 사람에게 낼 수 있는 증명서 */
export function kindsFor(hub: HubState, who: { teacherId?: string; studentId?: string }): CertKind[] {
  if (who.teacherId) {
    const t = hub.teachers.find(x => x.id === who.teacherId);
    return t && isRetired(t, kstToday()) ? ['경력증명서'] : STAFF_KINDS; // 예정일 지난 이직 예정도 퇴직 (lib/staff.ts)
  }
  const s = hub.students.find(x => x.id === who.studentId);
  if (!s) return [];
  return STUDENT_KINDS.filter(k => certTargetOk(k, s));
}

/** 학생 증명서 종류별 대상 (manager 14:05 반드시 7, 한 곳에서). 체험입학 · 문의(입학 진행 중)는 어느 증명서도 대상이 아니다.
 *  - 재학증명서: 재학
 *  - 졸업예정증명서: 재학 + 고등 과정(콜링반). 문장이 "전 과정 졸업예정자"라 초등 · 중등(수료 과정, 별표 2)에는 틀린 증명서가 된다 — 다른 반에 열지는 결정 대기
 *  - 수료증명서: 재학 (지금 규칙 그대로)
 *  - 졸업증명서: 졸업
 *  - 성적증명서: 재학 · 졸업 · 퇴교 */
export const CERT_TARGET: Record<string, string> = {
  재학증명서: '재학', 졸업예정증명서: '재학 · 고등 과정(콜링반)', 수료증명서: '재학', 졸업증명서: '졸업', 성적증명서: '재학 · 졸업 · 퇴교',
};
export function certTargetOk(kind: CertKind, s: Pick<Student, 'status' | 'birthYear' | 'classGroup' | 'schoolLevel'>): boolean {
  switch (kind) {
    case '재학증명서': case '수료증명서': return s.status === '재학';
    case '졸업예정증명서': return s.status === '재학' && trackOf(s as Student) === '고등';
    case '졸업증명서': return s.status === '졸업';
    case '성적증명서': return s.status === '재학' || s.status === '졸업' || s.status === '퇴교';
    default: return false;
  }
}

type Row = [string, string] | [string, string, string, string];
/** missing = 비어 있는 칸(채우면 증명서에 들어감), blocked = 이대로는 발급할 수 없는 이유 */
export interface CertBody { title: CertKind; rows: Row[]; sentence: string; table?: { head: string[]; body: string[][] }; missing: string[]; blocked?: string[] }

/** 증명서 내용 (미리보기와 인쇄가 같이 쓴다) */
export function certBody(hub: HubState, c: { kind: CertKind; teacherId?: string; studentId?: string; purpose: string; year?: number; expectedGradDate?: string }, today = kstToday()): CertBody {
  const school = hub.schoolInfo || { name: '대안교육기관 HILS', address: '', phone: '', principal: '' };
  const missing: string[] = [];
  if (!school.address) missing.push('학교 주소');
  if (c.teacherId) {
    const t = hub.teachers.find(x => x.id === c.teacherId)!;
    const retired = isRetired(t, today);
    const until = retired ? t.leaveDate : today;
    if (!t.hireDate) missing.push('입사일');
    if (!t.birthDate) missing.push('생년월일');
    if (!t.duties) missing.push('담당업무');
    const period = t.hireDate ? `${koDate(t.hireDate)} ~ ${retired ? koDate(t.leaveDate) : '현재'} (${served(t.hireDate, until)})` : '';
    return {
      title: c.kind, missing,
      rows: [['성명', t.name, '생년월일', koDate(t.birthDate)], ['소속 / 학교명', school.name, '직위', t.position || roleLabel(t.role)], ['근무기간', period], ['담당업무', t.duties || ''], ['용도', c.purpose]],
      sentence: `위 사람은 본 기관에서 위와 같이 ${retired ? '근무하였음을' : c.kind === '재직증명서' ? '재직하고 있음을' : '근무하고 있음을'} 증명합니다.`,
    };
  }
  const s = hub.students.find(x => x.id === c.studentId)!;
  const track = trackOf(s);
  const course = track === '초등' ? '초등 과정' : track === '중등' ? '중등 과정' : '고등 과정';
  if (!s.admittedAt) missing.push('입학일');
  const birth = `${s.birthYear}년생`;
  const end = s.status === '졸업' || s.status === '퇴교' ? s.statusDate : undefined;
  const period = s.admittedAt ? `${koDate(s.admittedAt)} ~ ${end ? koDate(end) : '현재'}` : '';
  const base: Row[] = [['성명', s.name, '생년', birth], ['소속 / 학교명', school.name, '과정 · 반', `${course} · ${s.classGroup || s.schoolLevel}`]];
  if (c.kind === '성적증명서') {
    const y = String(c.year || today.slice(0, 4));
    const grades = hub.grades.filter(g => g.date.startsWith(y) && g.scores[s.id] && Object.values(g.scores[s.id]).some(v => String(v).trim()))
      .sort((a, b) => a.date.localeCompare(b.date));
    // 성적이 0건인 학년도는 빈 성적증명서가 되므로 발급을 막는다 (check 권장, manager 2026-12-07)
    const blocked = grades.length ? [] : [`${y}학년도 성적이 없습니다 — 반려하거나 성적을 입력한 뒤 발급하세요`];
    return {
      title: c.kind, missing, blocked,
      rows: [...base, ['학년도', `${y}학년도 (${gradeLabel(s.birthYear, Number(y))})`], ['용도', c.purpose]],
      table: { head: ['과목', '평가', '날짜', '결과'], body: grades.map(g => [g.subject, `${g.kind} · ${g.title}`, g.date, g.columns.map(k => `${k} ${g.scores[s.id][k] || '-'}`).join(' / ')]) },
      sentence: '위 학생의 성적이 위와 같음을 증명합니다.',
    };
  }
  if (c.kind === '졸업예정증명서') {
    const blocked: string[] = [];
    if (s.status !== '재학') blocked.push(`재학생만 발급 (현재 ${s.status})`);
    if (track !== '고등') blocked.push(`고등 과정(콜링반)만 발급 (현재 ${course})`);
    if (!c.expectedGradDate) missing.push('졸업 예정일');
    else if (c.expectedGradDate < today) blocked.push('졸업 예정일이 지난 날짜');
    return {
      title: c.kind, missing, blocked,
      rows: [...base, ['재학기간', period], ['졸업예정일', koDate(c.expectedGradDate)], ['용도', c.purpose]],
      // 원본 졸업예정증명서(양식 docx · 2021 · 2022 발급본) 문장 틀 그대로: "위 사람은 (졸업 예정일) 본교 전 과정 졸업예정자임을 증명합니다."
      // "본교"만 이 시스템의 다른 학생 증명서(재학 · 졸업)와 같은 "본 기관"으로 (manager 판단 2026-12-05)
      sentence: `위 사람은 ${koDate(c.expectedGradDate) || '(졸업 예정일)'} 본 기관 전 과정 졸업예정자임을 증명합니다.`,
    };
  }
  if (c.kind === '졸업증명서' && !end) missing.push('졸업일 (학생 상태를 졸업으로)');
  // 대상이 아니면(예: 체험입학 학생의 재학증명서) 발급을 막는다 — 표는 CERT_TARGET
  const notTarget = !certTargetOk(c.kind, s) ? [`${c.kind}는 ${CERT_TARGET[c.kind]} 학생만 발급 (현재 ${s.status})`] : [];
  const label = c.kind === '졸업증명서' ? '재학기간' : c.kind === '수료증명서' ? '수료 과정' : '재학기간';
  return {
    title: c.kind, missing, blocked: notTarget,
    rows: [...base, [label, c.kind === '수료증명서' ? `${course} (${period})` : period], ['용도', c.purpose]],
    sentence: c.kind === '졸업증명서' ? `위 학생은 본 기관의 ${course}을 마치고 졸업하였음을 증명합니다.`
      : c.kind === '수료증명서' ? `위 학생은 본 기관의 ${course}을 수료하였음을 증명합니다.`
        : '위 학생은 본 기관에 재학하고 있음을 증명합니다.',
  };
}

const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const spaced = (t: string) => t.split('').join(' ');

/** 새 창에 A4 한 장으로 그리고 인쇄 (PDF 저장 가능) */
export function printCert(hub: HubState, cert: CertificateIssue, sealDataUrl = '') {
  const school: SchoolInfo = hub.schoolInfo || { name: '대안교육기관 HILS', address: '', phone: '', principal: '' };
  const b = certBody(hub, cert, cert.issuedAt.slice(0, 10));
  const who = cert.teacherId ? hub.teachers.find(t => t.id === cert.teacherId)?.name : hub.students.find(s => s.id === cert.studentId)?.name;
  const w = window.open('', '_blank', 'width=820,height=1100');
  if (!w) { toast('팝업이 막혀 있습니다. 이 사이트의 팝업을 허용해 주세요.', 'error'); return; }
  const row = (r: Row) => r.length === 4
    ? `<tr><th>${r[0]}</th><td>${esc(r[1])}</td><th>${r[2]}</th><td>${esc(r[3])}</td></tr>`
    : `<tr><th>${r[0]}</th><td colspan="3">${esc(r[1])}</td></tr>`;
  w.document.write(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${cert.kind}_${esc(who || '')}_${cert.no}</title>
<style>
@page { size: A4 portrait; margin: 18mm 18mm; }
* { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { font-family: 'Noto Sans KR', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif; color: #111; margin: 0; }
.no { font-size: 12px; color: #333; }
.org { text-align: center; font-size: 15px; margin: 34px 0 6px; letter-spacing: 0.05em; }
h1 { text-align: center; font-size: 32px; font-weight: 700; margin: 0 0 36px; letter-spacing: 0.1em; }
table { width: 100%; border-collapse: collapse; }
.main { font-size: 14.5px; }
.main th { width: 17%; background: #eef1f1; font-weight: 600; text-align: center; }
.main td { width: 33%; }
.main th, .main td { border: 1px solid #333; padding: 13px 14px; }
.grades { font-size: 13px; margin-top: 16px; }
.grades th { background: #eef1f1; font-weight: 600; }
.grades th, .grades td { border: 1px solid #333; padding: 8px 10px; }
.body { text-align: center; font-size: 17px; margin: 52px 0 26px; }
.date { text-align: center; font-size: 16px; margin: 0 0 38px; }
.sign { text-align: center; font-size: 22px; font-weight: 700; letter-spacing: 0.05em; }
.sign .seal { display: inline-block; position: relative; margin-left: 8px; font-size: 14px; font-weight: 400; color: #444; vertical-align: middle; }
.sign img { position: absolute; left: -10px; top: 50%; transform: translateY(-50%); width: 64px; height: 64px; object-fit: contain; opacity: 0.92; }
.foot { font-size: 12.5px; margin-top: 60px; }
.foot th { width: 17%; background: #f5f6f6; font-weight: 600; text-align: center; }
.foot th, .foot td { border: 1px solid #999; padding: 8px 12px; }
</style></head><body>
<div class="no">발급번호: ${esc(cert.no)}</div>
<div class="org">${esc(school.name)}</div>
<h1>${spaced(cert.kind)}</h1>
<table class="main">${b.rows.map(row).join('')}</table>
${b.table ? `<table class="grades"><tr>${b.table.head.map(h => `<th>${h}</th>`).join('')}</tr>${b.table.body.map(r => `<tr>${r.map(v => `<td>${esc(v)}</td>`).join('')}</tr>`).join('')}</table>` : ''}
<p class="body">${b.sentence}</p>
<p class="date">${koDate(cert.issuedAt.slice(0, 10))}</p>
<div class="sign">${esc(school.name)}<span class="seal">직인${sealDataUrl ? `<img src="${sealDataUrl}" alt="">` : ''}</span></div>
<table class="foot">
<tr><th>기관명</th><td>${esc(school.name)}${school.registration ? ` (등록번호 ${esc(school.registration)})` : ''}</td></tr>
<tr><th>주소</th><td>${esc(school.address)}</td></tr>
${school.history ? `<tr><th>연혁</th><td>${esc(school.history)}</td></tr>` : ''}
</table>
<script>window.onload = () => setTimeout(() => window.print(), 200);</script>
</body></html>`);
  w.document.close();
}

/** 증명서 발급일: 번호의 해는 늘 오늘의 해라, 발급일은 올해 1월 1일 ~ 오늘만. 그 밖(앞날 · 다른 해 · 빈 값)은 오늘 */
export function issueDateOf(issuedDate: string | undefined, today: string): string {
  return issuedDate && issuedDate <= today && issuedDate.slice(0, 4) === today.slice(0, 4) && /^\d{4}-\d{2}-\d{2}$/.test(issuedDate) ? issuedDate : today;
}
