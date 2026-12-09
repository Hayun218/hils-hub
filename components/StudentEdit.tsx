'use client';
// 학생 한 명의 정보 수정 (학생 명단, 학생 상세에서 함께 쓴다). 권한은 나중에 정한다.
import { useState } from 'react';
import { useHub } from '@/lib/store';
import { today, gradeLabel } from '@/lib/rules';
import type { Gender, GedLevel, LeaveType, Student, StudentStatus } from '@/lib/types';
import { backdropClose, ArtLink } from './ui';
import { HOMEROOM_ON, homeroomCandidates } from '@/lib/homeroom';
import { optionLabel } from '@/lib/staff';
import { today as todayKst } from '@/lib/rules';
import { useAuth } from '@/lib/auth';
import { needsCommuteReason } from '@/lib/finance';
import { putFile, openFile } from '@/lib/fileStore';
import { COMMUTE } from '@/lib/messages';
import { toast } from '@/lib/toast';

const STATUSES: StudentStatus[] = ['문의', '체험입학', '재학', '졸업', '퇴교'];
const LEAVE: { k: LeaveType; d: string }[] = [
  { k: '자퇴', d: '보호자 신청 (제34조 제1항 제1호)' },
  { k: '퇴학', d: '학교장 결정 (제34조 제1항 제2호)' },
  { k: '전학', d: '다른 학교로 옮김' },
];
const CLASSES = ['어니스트반', '드림반', '콜링반'];

export default function StudentEdit({ s, onClose }: { s: Student; onClose: () => void }) {
  const hub = useHub();
  const [v, setV] = useState<Student>(s);
  const set = (patch: Partial<Student>) => setV(x => ({ ...x, ...patch }));
  const [pending, setPending] = useState<File | null>(null); // 통학 근거 파일: 저장할 때 올린다(취소하면 남는 파일 없음)
  const changed = JSON.stringify(v) !== JSON.stringify(s) || !!pending;
  const needsReason = v.status === '퇴교' && !v.statusReason?.trim();
  const auth = useAuth();
  // 드림 · 콜링 통학이면 사유 필수 (기숙으로 바꾸면 칸만 숨기고 값은 그대로 둔다)
  const commuteAsk = !v.boarding && (v.classGroup === '드림반' || v.classGroup === '콜링반');
  const needsCommute = needsCommuteReason(v);
  const blockCommute = needsCommute && s.boarding; // 이번 수정에서 기숙 → 통학으로 바꾼 경우만 저장을 막는다 (이미 통학이던 학생은 안내만)
  const setCommute = (patch: Partial<NonNullable<Student['commuteReason']>>) =>
    set({ commuteReason: { reason: '', ...v.commuteReason, ...patch, at: todayKst(), by: auth.me?.name || '' } });
  const pickFile = (file?: File) => {
    if (!file) return;
    if (!/^(application\/pdf|image\/)/.test(file.type)) { toast(COMMUTE.fileErr, 'error'); return; }
    setPending(file);
  };
  const clearFile = () => { setPending(null); if (v.commuteReason?.fileId) setCommute({ fileId: undefined, fileName: undefined }); };
  const fileName = pending?.name || v.commuteReason?.fileName;
  const save = async () => {
    const out = { ...v, name: v.name.trim() };
    if (pending && out.commuteReason) {
      try { out.commuteReason = { ...out.commuteReason, fileId: await putFile(pending), fileName: pending.name }; } catch (e) { toast((e as Error).message, 'error'); return; }
    }
    if (out.status !== '퇴교') out.leaveType = undefined;
    if (out.status !== s.status && !out.statusDate) out.statusDate = today();
    hub.updateStudent(s.id, out);
    onClose();
  };
  const counts = (tid: string) => hub.students.filter(x => x.homeroom === tid && x.status === '재학' && x.id !== s.id).length;

  return (
    <div className="modal-bg" onClick={backdropClose(onClose)}>
      <div className="modal wide" onClick={e => e.stopPropagation()}>
        <div className="spread"><h2>{s.name} 정보 수정</h2><span className="tiny muted">{gradeLabel(v.birthYear)}</span></div>

        <h4 className="modal-sec">기본 정보</h4>
        <div className="grid g3">
          <label className="field">이름<input value={v.name} onChange={e => set({ name: e.target.value })} /></label>
          <label className="field">출생 연도
            <select value={v.birthYear} onChange={e => set({ birthYear: Number(e.target.value) })}>
              {Array.from({ length: 16 }, (_, i) => 2006 + i).map(y => <option key={y} value={y}>{y} ({gradeLabel(y)})</option>)}
            </select>
          </label>
          <label className="field">반
            <select value={v.classGroup || ''} onChange={e => set({ classGroup: e.target.value || undefined, schoolLevel: e.target.value === '어니스트반' ? '초등' : e.target.value ? '중고등' : v.schoolLevel })}>
              <option value="">없음</option>{CLASSES.map(c => <option key={c}>{c}</option>)}
            </select>
          </label>
          <label className="field">성별
            <select value={v.gender || ''} onChange={e => set({ gender: (e.target.value || undefined) as Gender | undefined })}><option value="">-</option><option>남</option><option>여</option></select>
          </label>
          {HOMEROOM_ON && <label className="field">담임
            <select value={v.homeroom} onChange={e => set({ homeroom: e.target.value })}>
              <option value="">미지정</option>
              {homeroomCandidates(hub.teachers, s.homeroom).map(t => <option key={t.id} value={t.id}>{optionLabel(t, todayKst())} (현재 {counts(t.id)}명)</option>)}
            </select>
          </label>}
          <div className="field">생활
            <div className="row" style={{ paddingTop: 6 }}>
              <label className="check small"><input type="checkbox" checked={v.boarding} onChange={e => set({ boarding: e.target.checked })} /> 기숙</label>
              <label className="check small"><input type="checkbox" checked={!v.dutyExempt} onChange={e => set({ dutyExempt: !e.target.checked })} /> 당번 참여</label>
              <label className="check small" title="제24조 제3항: 시험이 있는 쿼터에는 개별 집중학습 시간표"><input type="checkbox" checked={!!v.gedThisQuarter} onChange={e => set({ gedThisQuarter: e.target.checked })} /> 현재 쿼터 개별 시간표</label>
            </div>
          </div>
        </div>
        {commuteAsk && (
          <div className="grid g2" style={{ marginTop: 10 }}>
            <label className="field">{COMMUTE.label}
              <input value={v.commuteReason?.reason || ''} onChange={e => setCommute({ reason: e.target.value })} aria-invalid={needsCommute} />
              {needsCommute && <span className={blockCommute ? 'field-err' : 'tiny muted'}>{COMMUTE.need}</span>}
            </label>
            <div className="field">{COMMUTE.file}
              <div className="row">
                <label className="btn sm" style={{ cursor: 'pointer' }}>{fileName ? '바꾸기' : '붙이기'}<input type="file" accept="application/pdf,image/*" hidden onChange={e => { pickFile(e.target.files?.[0]); e.target.value = ''; }} /></label>
                {fileName && (pending ? <span className="small">{fileName}</span>
                  : <button type="button" className="linklike small" onClick={() => openFile(v.commuteReason!.fileId!, fileName)}>{fileName}</button>)}
                {fileName && <button type="button" className="linklike small" onClick={clearFile}>삭제</button>}
              </div>
            </div>
          </div>
        )}

        <div className="grid g3" style={{ marginTop: 10 }}>
          <label className="field">영어 레벨 (별표 7)<select value={v.enLevel || ''} onChange={e => set({ enLevel: e.target.value || undefined })}><option value="">-</option>{['EN-E', 'EN-MH', 'EN-B', 'EN-A'].map(l => <option key={l}>{l}</option>)}</select></label>
          <label className="field">수학 레벨 (별표 7)<select value={v.mathLevel || ''} onChange={e => set({ mathLevel: e.target.value || undefined })}><option value="">-</option>{['초등', 'M-C', 'M-B', 'M-A'].map(l => <option key={l}>{l}</option>)}</select></label>
        </div>
        <div className="row" style={{ marginTop: 10 }}>
          <span className="small muted">검정고시 응시</span>
          {(['초졸', '중졸', '고졸'] as GedLevel[]).map(l => (
            <label key={l} className="check small"><input type="checkbox" checked={(v.gedLevels || []).includes(l)} onChange={e => set({ gedLevels: e.target.checked ? [...(v.gedLevels || []), l] : (v.gedLevels || []).filter(x => x !== l) })} /> {l}</label>
          ))}
        </div>

        <h4 className="modal-sec">보호자</h4>
        <div className="grid g3">
          <label className="field">보호자<input value={v.guardian} onChange={e => set({ guardian: e.target.value })} /></label>
          <label className="field">연락처<input value={v.guardianPhone} onChange={e => set({ guardianPhone: e.target.value })} placeholder="010-" /></label>
          <div className="field">동의·제출
            <div className="row" style={{ paddingTop: 6 }}>
              <label className="check small"><input type="checkbox" checked={v.consent} onChange={e => set({ consent: e.target.checked })} /> 기록 동의</label>
              <label className="check small"><input type="checkbox" checked={v.devicesSubmitted} onChange={e => set({ devicesSubmitted: e.target.checked })} /> 전자기기 제출</label>
            </div>
          </div>
        </div>

        <h4 className="modal-sec">안전 정보 <span className="tiny muted">교직원만 봅니다</span></h4>
        <div className="grid g3">
          <label className="field">비상 연락<input value={v.emergencyContact || ''} onChange={e => set({ emergencyContact: e.target.value })} placeholder="이름 · 관계 · 번호" /></label>
          <label className="field">알레르기<input value={v.allergy || ''} onChange={e => set({ allergy: e.target.value })} placeholder="예: 땅콩, 페니실린" /></label>
          <label className="field">복용 약 · 건강<input value={v.medication || ''} onChange={e => set({ medication: e.target.value })} placeholder="예: 천식 흡입기 지참" /></label>
        </div>

        <h4 className="modal-sec">학적 상태 <ArtLink no={34} /></h4>
        <label className="field" style={{ marginBottom: 10, maxWidth: 240 }}>상태
          <select value={v.status} onChange={e => { const st = e.target.value as StudentStatus; set({ status: st, statusDate: st === s.status ? s.statusDate : today() }); }}>{STATUSES.map(st => <option key={st}>{st}</option>)}</select>
        </label>
        {v.status === '퇴교' && (
          <div className="row" style={{ marginBottom: 10 }}>
            {LEAVE.map(l => (
              <label key={l.k} className={`choice-card${v.leaveType === l.k ? ' on' : ''}`}>
                <input type="radio" name="leave" checked={v.leaveType === l.k} onChange={() => set({ leaveType: l.k })} />
                <b>{l.k}</b><span className="tiny muted">{l.d}</span>
              </label>
            ))}
          </div>
        )}
        <div className="grid" style={{ gridTemplateColumns: '180px minmax(0, 1fr)' }}>
          <label className="field">{v.status === '퇴교' ? '퇴교일' : v.status === '졸업' ? '졸업일' : '상태 변경일'}<input type="date" value={v.statusDate || ''} onChange={e => set({ statusDate: e.target.value || undefined })} /></label>
          <label className="field">{v.status === '퇴교' ? `${v.leaveType || '퇴교'} 사유` : '사유'}
            <input value={v.statusReason || ''} onChange={e => set({ statusReason: e.target.value })} placeholder={v.status === '퇴교' ? (v.leaveType === '전학' ? '예: 가정 이사로 ○○학교 전학' : '보호자 신청 내용 또는 학교장 결정 사유') : ''} />
          </label>
        </div>
        {v.status === '퇴교' && v.leaveType === '퇴학' && <p className="tiny muted" style={{ margin: '6px 0 0' }}>퇴학 결정 전에는 학생·보호자 면담과 교사회 의견 청취를 거치고, 결정은 사유와 함께 서면으로 알립니다 (제34조 제2항).</p>}
        <label className="field" style={{ marginTop: 10 }}>비고<textarea value={v.note || ''} onChange={e => set({ note: e.target.value })} /></label>
        {v.status !== '재학' && (
          <label className="field" style={{ marginTop: 10 }}>기록 보관 링크 (학생 상세에서 ZIP을 내려받아 드라이브에 올린 뒤)
            <input value={v.archiveUrl || ''} onChange={e => set({ archiveUrl: e.target.value || undefined, archivedAt: e.target.value ? (v.archivedAt || today()) : undefined })} placeholder="https://drive.google.com/…" />
          </label>
        )}

        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 16 }}>
          {needsReason && <span className="tiny muted">퇴교는 사유를 남겨 주세요</span>}
          {blockCommute && <span className="tiny muted">{COMMUTE.need}</span>}
          <button className="btn" onClick={onClose}>취소</button>
          <button className="btn primary" onClick={save} disabled={!changed || !v.name.trim() || blockCommute}>저장</button>
        </div>
      </div>
    </div>
  );
}
