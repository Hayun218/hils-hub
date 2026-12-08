'use client';
// 교직원 탭 펼침 「인사 기록」(StaffHrFields) · 증명서 탭(StaffCerts: 교직원 증명서 발급 · 발급 대장).
// 교직원 > 학교 정보 · 발급 대장: 증명서에 들어가는 기관명·주소·연혁·직인, 지금까지 낸 증명서.
import { useState } from 'react';
import { schoolYear, today as kstToday } from '@/lib/rules';
import { useHub } from '@/lib/store';
import { putFile, openFile } from '@/lib/fileStore';
import type { EmployStatus, SchoolInfo, Teacher } from '@/lib/types';
import { Badge, EmptyState } from './ui';
import CellInput from './CellInput';
import CertIssue, { reprintCert } from './CertIssue';
import { koDate, served } from '@/lib/certificates';
import { effectiveStatus, isRetired, remainingWarning, roleLabel, statusLabel } from '@/lib/staff';

const STATUS: EmployStatus[] = ['재직', '휴직', '이직 예정', '퇴직'];

/** 고르는 재직 상태 값: 저장된 상태(예전 leaving 표시 포함). 수 · 배지 · 증명서는 계산된 상태(lib/staff.ts effectiveStatus) */
export const storedStatus = (t: Teacher): EmployStatus => (t.employStatus && t.employStatus !== '재직' ? t.employStatus : t.leaving ? '이직 예정' : t.employStatus || '재직');

/** 교직원 펼침 구역 "인사 기록": 이름표 위 · 입력 아래 격자(웹 3~4열, 휴대폰 2열), 고치는 순간 저장. 근속은 자동(읽기 전용) */
export function StaffHrFields({ t }: { t: Teacher }) {
  const hub = useHub();
  const today = kstToday();
  const up = (p: Partial<Teacher>) => hub.updateTeacher(t.id, p);
  const st = storedStatus(t);
  const label = statusLabel(t, today);
  return (
    <div className="hr-grid">
      <label className="field">재직 상태<select className="input" value={st} onChange={e => up({ employStatus: e.target.value as EmployStatus, leaving: undefined, leaveDate: e.target.value === '퇴직' ? t.leaveDate || today : t.leaveDate })}>{STATUS.map(x => <option key={x}>{x}</option>)}</select>
        {label !== st && <span className="tiny muted">{label}</span>}</label>
      <label className="field">입사일<input className="input" type="date" value={t.hireDate || ''} onChange={e => up({ hireDate: e.target.value || undefined })} /></label>
      <label className="field">퇴직(예정)일<input className="input" type="date" value={t.leaveDate || ''} disabled={st !== '퇴직' && st !== '이직 예정'} onChange={e => up({ leaveDate: e.target.value || undefined })} title={st === '이직 예정' ? '비우면 미정. 이 날이 지나면 퇴직으로 봅니다' : undefined} /></label>
      <div className="field"><span>근속 <span className="tiny muted">자동</span></span><span className="hr-auto">{served(t.hireDate, effectiveStatus(t, today) === '퇴직' ? t.leaveDate : undefined) || '–'}</span></div>
      <label className="field">직위<input className="input" defaultValue={t.position || ''} onBlur={e => up({ position: e.target.value.trim() || undefined })} placeholder={roleLabel(t.role)} /></label>
      <label className="field">담당업무<input className="input" defaultValue={t.duties || ''} onBlur={e => up({ duties: e.target.value.trim() || undefined })} placeholder="예: 영어 교과, 생활교육" /></label>
      <label className="field">생년월일<input className="input" type="date" value={t.birthDate || ''} onChange={e => up({ birthDate: e.target.value || undefined })} /></label>
      <label className="field hr-wide">주소<input className="input" defaultValue={t.address || ''} onBlur={e => up({ address: e.target.value.trim() || undefined })} /></label>
      <p className="tiny muted hr-wide" style={{ margin: 0 }}>생년월일 · 주소는 증명서에만 쓰는 개인정보입니다. 학교 밖으로 내보내지 않습니다.</p>
    </div>
  );
}

/** 교직원 > 증명서 탭: 교직원 증명서 발급(재직 · 경력, 발급일 기본 오늘) + 교직원 발급 대장. 인사 기록은 교직원 탭에서 고친다 */
export function StaffCerts() {
  const hub = useHub();
  const [issuing, setIssuing] = useState(false);
  const today = kstToday();
  const certs = [...(hub.certificates || [])].filter(c => c.teacherId).sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));
  const warn = hub.teachers.map(t => remainingWarning(t, hub, today)).filter(Boolean);
  return (
    <>
      {warn.map(w => <div key={w} className="callout gold small" style={{ margin: '0 0 6px' }}>{w}</div>)}
      <div className="spread">
        <p className="summary-line" style={{ margin: 0 }}><span>발급 <b>{certs.length}</b>건</span></p>
        <button className="btn" onClick={() => setIssuing(true)}>증명서 발급</button>
      </div>
      {certs.length ? (
        <table className="t m-rows" style={{ marginTop: 12 }}>
          <thead><tr><th>발급번호</th><th>종류</th><th>교직원</th><th>용도</th><th>발급일</th><th>발급자</th><th /></tr></thead>
          <tbody>{certs.map(c => (
            <tr key={c.id}><td className="m-end">{c.no}</td><td>{c.kind}</td><td className="m-main"><b>{hub.teacherName(c.teacherId!)}</b></td><td>{c.purpose}</td><td>{koDate(c.issuedAt.slice(0, 10))}</td><td data-label="발급">{c.issuedBy || ''}</td>
              <td className="m-line" style={{ textAlign: 'right' }}><button className="btn sm" onClick={() => reprintCert(hub, c)}>다시 인쇄</button></td></tr>
          ))}</tbody>
        </table>
      ) : <EmptyState>아직 발급한 교직원 증명서가 없습니다. "증명서 발급"으로 재직 · 경력증명서를 발급해 주세요.</EmptyState>}
      {issuing && <CertIssue init={{ teacherId: hub.teachers.find(t => !isRetired(t, today))?.id || hub.teachers[0]?.id }} onClose={() => setIssuing(false)} />}
    </>
  );
}

export function SchoolInfoPanel() {
  const hub = useHub();
  const info: SchoolInfo = hub.schoolInfo || { name: '대안교육기관 HILS', address: '', phone: '', principal: '' };
  const set = (p: Partial<SchoolInfo>) => hub.setSchoolInfo({ ...info, ...p });
  const certs = [...(hub.certificates || [])].sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));
  const year = schoolYear();
  const before = typeof info.certIssuedBefore === 'object' && info.certIssuedBefore ? info.certIssuedBefore : {};
  const prefix = `HILS-${year}-`;
  const next = Math.max(before[String(year)] || 0, ...certs.filter(c => c.no.startsWith(prefix)).map(c => Number(c.no.slice(prefix.length)) || 0)) + 1;
  const field = (k: keyof SchoolInfo, label: string, ph = '') => (
    <label className="field">{label}<input defaultValue={String(info[k] ?? '')} onBlur={e => set({ [k]: e.target.value.trim() })} placeholder={ph} /></label>
  );
  return (
    <>
      <div className="card">
        <h3>학교 정보 <span className="tiny muted">증명서 머리·아래 기관 정보에 들어갑니다</span></h3>
        <div className="grid g2">
          {field('name', '기관명', '대안교육기관 HILS')}
          {field('principal', '학교장')}
          {field('address', '주소')}
          {field('phone', '전화')}
          {field('registration', '등록번호', '예: 제2025-1호')}
          <label className="field">{year}년 이 시스템 전에 낸 마지막 발급번호<input type="number" min={0} value={before[String(year)] || 0} onChange={e => set({ certIssuedBefore: { ...before, [String(year)]: Number(e.target.value) || 0 } })} /></label>
        </div>
        <label className="field" style={{ marginTop: 12 }}>연혁<CellInput defaultValue={info.history || ''} onBlur={e => set({ history: e.target.value.trim() })} placeholder="예: 2020년 1월 6일 개교 / 2025년 5월 8일 대안교육기관 등록" /></label>
        <div className="row" style={{ marginTop: 12 }}>
          <span className="filter-label">직인 이미지</span>
          {info.sealFileId ? <button className="linklike small" onClick={() => openFile(info.sealFileId!, '직인.png')}>올린 직인 보기</button> : <span className="small muted">없음</span>}
          <label className="btn sm">{info.sealFileId ? '바꾸기' : '올리기'}<input type="file" accept="image/png,image/jpeg" hidden onChange={async e => { const f = e.target.files?.[0]; if (f) set({ sealFileId: await putFile(f) }); }} /></label>
          <span className="tiny muted">배경이 투명한 PNG. 직인은 이 시스템의 파일 저장소에만 두고 코드 저장소에는 올리지 않습니다.</span>
        </div>
      </div>
      <div className="card">
        <h3>발급 대장 <span className="tiny muted">{certs.length}건 · 다음 번호 {prefix}{String(next).padStart(4, '0')} (해가 바뀌면 0001부터)</span></h3>
        {certs.length ? <table className="t small m-rows"><thead><tr><th>발급번호</th><th>종류</th><th>대상</th><th>용도</th><th>발급일</th><th>발급자</th></tr></thead>
          <tbody>{certs.map(c => (
            <tr key={c.id}><td className="m-end">{c.no}</td><td><Badge tone={c.teacherId ? 'green' : 'line'}>{c.kind}</Badge></td><td className="m-main">{c.teacherId ? hub.teacherName(c.teacherId) : hub.students.find(x => x.id === c.studentId)?.name || ''}</td><td>{c.purpose}</td><td>{koDate(c.issuedAt.slice(0, 10))}</td><td data-label="발급">{c.issuedBy || ''}</td></tr>
          ))}</tbody></table> : <EmptyState>아직 발급한 증명서가 없습니다.</EmptyState>}
      </div>
    </>
  );
}
