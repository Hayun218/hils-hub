'use client';
// 교직원 > 인사 · 증명서: 재직 상태·입사일·퇴직일·직위·담당업무·생년월일·주소, 증명서 발급.
// 교직원 > 학교 정보 · 발급 대장: 증명서에 들어가는 기관명·주소·연혁·직인, 지금까지 낸 증명서.
import { useState } from 'react';
import { schoolYear, today as kstToday } from '@/lib/rules';
import { useHub } from '@/lib/store';
import { putFile, openFile } from '@/lib/fileStore';
import type { EmployStatus, SchoolInfo, Teacher } from '@/lib/types';
import { Badge, CountStrip, EmptyState } from './ui';
import CellInput from './CellInput';
import CertIssue from './CertIssue';
import { koDate, served } from '@/lib/certificates';
import { effectiveStatus, remainingWarning, statusLabel } from '@/lib/staff';

const STATUS: EmployStatus[] = ['재직', '휴직', '이직 예정', '퇴직'];

export function StaffHR() {
  const hub = useHub();
  const [cert, setCert] = useState<Teacher | null>(null);
  const today = kstToday();
  // 고르는 값은 저장된 상태(예전 leaving 표시 포함), 수 · 배지 · 증명서는 계산된 상태 (예정일이 지나면 퇴직, lib/staff.ts)
  const st = (t: Teacher): EmployStatus => (t.employStatus && t.employStatus !== '재직' ? t.employStatus : t.leaving ? '이직 예정' : t.employStatus || '재직');
  const eff = (t: Teacher) => effectiveStatus(t, today);
  return (
    <>
      <CountStrip items={STATUS.map(s => ({ label: s, n: hub.teachers.filter(t => eff(t) === s).length, tone: s === '재직' ? 'ok' : s === '휴직' || s === '이직 예정' ? 'caution' : 'neutral' }))} />
      {/* 퇴직 · 이직 예정인데 배정이 남아 있으면 표 위에 한 줄씩 (역할 탭 담임 경고와 같은 모양, 자동으로 바꾸지 않는다) */}
      {hub.teachers.map(t => remainingWarning(t, hub, today)).filter(Boolean).map(w => <div key={w} className="callout gold small" style={{ margin: '12px 0 6px' }}>{w}</div>)}
      <div className="card no-line" style={{ padding: 0, overflowX: 'auto', marginTop: 12 }}>
        <table className="t">
          <thead><tr><th>이름</th><th>재직 상태</th><th>입사일</th><th>퇴직(예정)일</th><th>근속</th><th>직위</th><th>담당업무</th><th>생년월일</th><th>주소</th><th /></tr></thead>
          <tbody>{hub.teachers.map(t => {
            const up = (p: Partial<Teacher>) => hub.updateTeacher(t.id, p);
            const label = statusLabel(t, today);
            return (
              <tr key={t.id}>
                <td><b>{t.name}</b><div className="tiny muted">{t.role || '교사'}</div></td>
                <td><select className="input compact" value={st(t)} onChange={e => up({ employStatus: e.target.value as EmployStatus, leaving: undefined, leaveDate: e.target.value === '퇴직' ? t.leaveDate || today : t.leaveDate })} aria-label="재직 상태">{STATUS.map(s => <option key={s}>{s}</option>)}</select>
                  {label !== st(t) && <div className="tiny muted">{label}</div>}</td>
                <td><input className="input compact" type="date" value={t.hireDate || ''} onChange={e => up({ hireDate: e.target.value || undefined })} aria-label="입사일" /></td>
                <td>{st(t) === '퇴직' || st(t) === '이직 예정' ? <input className="input compact" type="date" value={t.leaveDate || ''} onChange={e => up({ leaveDate: e.target.value || undefined })} aria-label={st(t) === '퇴직' ? '퇴직일' : '이직 예정일 (비우면 미정)'} title={st(t) === '이직 예정' ? '비우면 미정. 이 날이 지나면 퇴직으로 봅니다' : undefined} /> : <span className="muted">–</span>}</td>
                <td className="small" style={{ whiteSpace: 'nowrap' }}>{served(t.hireDate, eff(t) === '퇴직' ? t.leaveDate : undefined) || <span className="muted">–</span>}</td>
                <td><CellInput className="input compact" style={{ width: 110 }} defaultValue={t.position || ''} onBlur={e => up({ position: e.target.value.trim() || undefined })} placeholder={t.role || '교사'} aria-label="직위" /></td>
                <td><CellInput className="input compact" style={{ width: 200 }} defaultValue={t.duties || ''} onBlur={e => up({ duties: e.target.value.trim() || undefined })} placeholder="예: 영어 교과, 생활교육" aria-label="담당업무" /></td>
                <td><input className="input compact" type="date" value={t.birthDate || ''} onChange={e => up({ birthDate: e.target.value || undefined })} aria-label="생년월일" /></td>
                <td><CellInput className="input compact" style={{ width: 200 }} defaultValue={t.address || ''} onBlur={e => up({ address: e.target.value.trim() || undefined })} aria-label="주소" /></td>
                <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}><button className="btn sm primary" onClick={() => setCert(t)}>{eff(t) === '퇴직' ? '경력증명서' : '재직증명서'}</button></td>
              </tr>
            );
          })}</tbody>
        </table>
      </div>
      <p className="tiny muted">생년월일·주소는 증명서에만 쓰는 개인정보입니다. 학교 밖으로 내보내지 않습니다.</p>
      {cert && <CertIssue init={{ teacherId: cert.id }} onClose={() => setCert(null)} />}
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
    <label className="field">{label}<CellInput defaultValue={String(info[k] ?? '')} onBlur={e => set({ [k]: e.target.value.trim() })} placeholder={ph} /></label>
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
        {certs.length ? <table className="t small"><thead><tr><th>발급번호</th><th>종류</th><th>대상</th><th>용도</th><th>발급일</th><th>발급자</th></tr></thead>
          <tbody>{certs.map(c => (
            <tr key={c.id}><td>{c.no}</td><td><Badge tone={c.teacherId ? 'green' : 'line'}>{c.kind}</Badge></td><td>{c.teacherId ? hub.teacherName(c.teacherId) : hub.students.find(x => x.id === c.studentId)?.name || ''}</td><td>{c.purpose}</td><td>{koDate(c.issuedAt.slice(0, 10))}</td><td>{c.issuedBy || ''}</td></tr>
          ))}</tbody></table> : <EmptyState>아직 발급한 증명서가 없습니다.</EmptyState>}
      </div>
    </>
  );
}
