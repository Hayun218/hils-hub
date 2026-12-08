'use client';
// 안전 정보 한 장 (기획 2장 "안전 · 건강"): 재학생의 보호자 · 비상 연락 · 알레르기 · 복용 약을 반별로 모아 인쇄한다 (현장 학습 · 비상시).
// 교직원만 본다 (학생 · 학부모 화면과 월간 일지에는 넣지 않는다). 개인정보라 인쇄물은 행사 뒤 회수 · 파기한다.
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useHub } from '@/lib/store';
import { gradeLabel } from '@/lib/rules';
import { CLASS_OPTIONS, FilterChips, PageHead } from '@/components/ui';
import { rowLink } from '@/components/ui';

export default function SafetyPage() {
  const hub = useHub();
  const router = useRouter();
  const [cls, setCls] = useState('전체');
  const rows = hub.students
    .filter(s => (s.status === '재학' || s.status === '체험입학') && (cls === '전체' || s.classGroup === cls))
    .sort((a, b) => (a.classGroup || '').localeCompare(b.classGroup || '') || b.birthYear - a.birthYear || a.name.localeCompare(b.name));
  const missing = rows.filter(s => !s.guardianPhone && !s.emergencyContact).length;
  return (
    <div className="page flat">
      <PageHead
        back={{ href: '/students', label: '학생 명단' }}
        title="안전 정보"
        right={<button className="btn primary" onClick={() => window.print()}>인쇄</button>}
      />
      <p className="summary-line no-print"><span>교직원만 봅니다. 인쇄물은 행사 뒤 회수해 파기합니다.</span></p>
      <div className="no-print"><FilterChips label="반" options={CLASS_OPTIONS as readonly string[]} value={cls} onChange={setCls} /></div>
      {missing > 0 && <p className="summary-line no-print"><span className="over">연락처가 비어 있는 학생 <b>{missing}</b>명 · 학생 상세 "정보 수정"에서 채우세요</span></p>}
      <table className="t safety-sheet m-rows">
        <thead><tr><th>이름</th><th>반 · 학년</th><th>보호자</th><th>비상 연락</th><th>알레르기</th><th>복용 약 · 건강</th></tr></thead>
        <tbody>
          {rows.map(s => (
            <tr key={s.id} {...rowLink(() => router.push(`/students/${s.id}`))}>
              <td><b>{s.name}</b></td>
              <td className="small">{s.classGroup || '-'} · {gradeLabel(s.birthYear)}</td>
              <td className="small" data-label="보호자">{[s.guardian, s.guardianPhone].filter(Boolean).join(' ') || <span className="muted">-</span>}</td>
              <td className="small" data-label="비상 연락">{s.emergencyContact || <span className="muted">-</span>}</td>
              <td className={`small${s.allergy ? ' warn-text' : ''}`} data-label="알레르기">{s.allergy || <span className="muted">-</span>}</td>
              <td className="small" data-label="복용 약 · 건강">{s.medication || <span className="muted">-</span>}</td>
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={6} className="empty-cell">이 반에 재학생이 없습니다.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
