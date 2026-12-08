'use client';
import { useState } from 'react';
import { useHub } from '@/lib/store';
import { ROLE_HINTS } from '@/lib/strengths';
import { isLeaving, isRetired, statusLabel } from '@/lib/staff';
import { today as kstToday } from '@/lib/rules';
import type { StaffRole, Teacher } from '@/lib/types';
import { PageHead, ArtLink, Badge, ListTabs } from '@/components/ui';
import { StaffHR } from '@/components/StaffHR';
import CellInput from '@/components/CellInput';

const ROLES: StaffRole[] = ['교사', '학교장', '목사', '행정'];
const AREAS = ['교육과정(정)', '교육과정(부)', '생활교육(정)', '생활교육(부)', '행정·대외협력(정)', '행정·대외협력(부)'];
const list = (s: string) => s.split(/[,/]/).map(x => x.trim()).filter(Boolean);

export default function StaffPage() {
  const hub = useHub();
  const [tab, setTab] = useState<'역할' | '인사 · 증명서'>('역할');
  const [detail, setDetail] = useState<string | null>(null);
  const [fresh, setFresh] = useState<string | null>(null); // "+ 교직원 추가"로 막 만든 줄: 이름 없이 닫으면 지운다
  const closeDetail = () => {
    const t = hub.teachers.find(x => x.id === detail);
    if (t && detail === fresh && !t.name.trim()) hub.removeTeacher(t.id);
    setFresh(null); setDetail(null);
  };
  const today = kstToday();
  const out = (t: Teacher) => isLeaving(t, today) || isRetired(t, today);
  const areaOwner = (a: string) => hub.teachers.filter(t => !out(t) && t.areas.includes(a)).map(t => t.name);

  return (
    <div className="page wide flat">
      <PageHead
        title="교직원"
        refs={<ArtLink no={35} />}
        right={<button className="btn primary" onClick={() => { const t = hub.addTeacher({ name: '', subjects: [], areas: [], role: '교사' }); setFresh(t.id); setDetail(t.id); }}>+ 교직원 추가</button>}
      />

      <ListTabs items={[{ key: '역할' as const }, { key: '인사 · 증명서' as const }]} value={tab} onChange={setTab} />
      {tab === '인사 · 증명서' && <StaffHR />}
      {tab === '역할' && <>

      {/* 표에는 주요 역할만, 강점 · 이직 · 비고 · 편집은 이름을 눌러 상세에서 (사용자 결정 2026-12-02) */}
      <div className="card table-wrap">
        <table className="t staff">
          <thead><tr><th>이름</th><th>역할</th><th>과목</th><th>운영 영역</th><th /></tr></thead>
          <tbody>
            {hub.teachers.map(t => {
              return (
                <tr key={t.id} className={out(t) ? 'leaving' : undefined}>
                  <td><button type="button" className="linklike" style={{ fontWeight: 600 }} onClick={() => setDetail(t.id)}>{t.name}</button>{out(t) && <> <Badge tone={isRetired(t, today) ? 'line' : 'gold'}>{statusLabel(t, today)}</Badge></>}</td>
                  <td>{t.role || '교사'}</td>
                  <td>{t.subjects.join(', ') || <span className="muted">-</span>}</td>
                  <td>{t.areas.join(', ') || <span className="muted">-</span>}</td>
                  <td style={{ textAlign: 'right' }}><button className="btn sm" onClick={() => setDetail(t.id)}>상세</button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="grid g2" style={{ marginTop: 16 }}>
        <div className="card">
          <h3>운영 영역 지정 현황 <span className="tiny muted">(제35조 제3항: 학년도 시작 전 학교장이 지정)</span></h3>
          <table className="t small"><tbody>
            {['교육과정', '생활교육', '행정·대외협력'].map(a => (
              <tr key={a}><td style={{ width: 120 }}><b>{a}</b></td>
                <td>정: {areaOwner(`${a}(정)`).join(', ') || <span className="muted">미지정</span>}</td>
                <td>부: {areaOwner(`${a}(부)`).join(', ') || <span className="muted">미지정</span>}</td></tr>
            ))}
          </tbody></table>
        </div>
        <div className="card">
          <h3>강점으로 본 역할 후보 <span className="tiny muted">(이직 예정 제외)</span></h3>
          <table className="t small fit role-hints"><tbody>
            {ROLE_HINTS.map(h => {
              const fit = hub.teachers.filter(t => !out(t) && t.role !== '학교장' && t.role !== '목사')
                .map(t => ({ t, n: (t.strengths || []).filter(x => h.themes.includes(x)).length })).filter(x => x.n).sort((a, b) => b.n - a.n);
              // 역할 이름 한 줄 · 그 옆 후보와 아래 설명 한 줄 (좁은 왼쪽 칸에서 설명이 3줄씩 쪼개지던 것, check 권장)
              return <tr key={h.role}><td className="nowrap"><b>{h.role}</b></td><td>{fit.map(x => `${x.t.name}(${x.n})`).join(', ') || <span className="muted">-</span>}<div className="tiny muted">{h.why}</div></td></tr>;
            })}
          </tbody></table>
          <p className="tiny muted" style={{ margin: '6px 0 0' }}>괄호 안은 그 역할과 맞는 강점 수. 배치를 정할 때 참고만 하고, 결정은 학교장이 합니다.</p>
        </div>
      </div>

      </>}
      {detail && (() => {
        const t = hub.teachers.find(x => x.id === detail);
        if (!t) return null;
        const up = (p: Partial<Teacher>) => hub.updateTeacher(t.id, p);
        // 칸을 고치는 순간 저장 → 닫을 때 묻지 않는다 (data-autosave, lib/discard.ts)
        return (
          <div className="modal-bg" data-autosave onClick={closeDetail}>
            <div className="modal" onClick={e => e.stopPropagation()}>
              <h2>{t.name.trim() || '새 교직원'}</h2>
              {detail === fresh && <p className="small muted" style={{ margin: '0 0 12px' }}>이름부터 적어 주세요. 이름 없이 닫으면 추가하지 않습니다.</p>}
              <div className="stack">
                <label className="field">이름<input className="input" value={t.name} onChange={e => up({ name: e.target.value })} autoFocus={detail === fresh} placeholder="이름" /></label>
                <label className="field">역할<select className="input" value={t.role || '교사'} onChange={e => up({ role: e.target.value as StaffRole })}>{ROLES.map(r => <option key={r}>{r}</option>)}</select></label>
                <label className="field">과목<CellInput className="input" defaultValue={t.subjects.join(', ')} onBlur={e => up({ subjects: list(e.target.value) })} placeholder="영어, 수학" /></label>
                <div className="field">운영 영역
                  <select className="input" value="" onChange={e => e.target.value && up({ areas: t.areas.includes(e.target.value) ? t.areas : [...t.areas, e.target.value] })}>
                    <option value="">+ 영역 추가</option>{AREAS.map(a => <option key={a}>{a}</option>)}
                  </select>
                  {t.areas.length > 0 && <div className="chips-edit">{t.areas.map(a => <span key={a} className="chip-x">{a}<button onClick={() => up({ areas: t.areas.filter(x => x !== a) })} aria-label={`${a} 빼기`}>×</button></span>)}</div>}
                </div>
                <label className="field">강점 TOP 5 <span className="tiny muted">Gallup, 역할 배치 참고용</span>
                  <CellInput className="input" defaultValue={(t.strengths || []).join(', ')} onBlur={e => up({ strengths: list(e.target.value) })} placeholder="신념, 지휘, …" />
                </label>
                <label className="field">비고<CellInput className="input" defaultValue={t.note || ''} onBlur={e => up({ note: e.target.value || undefined })} /></label>
                <p className="small muted" style={{ margin: 0 }}>재직 상태: <b>{statusLabel(t, today)}</b> · 이직 예정 · 퇴직(예정)일은 <b>인사 · 증명서</b> 탭에서 바꿉니다</p>
              </div>
              {/* 막 추가한 줄은 "취소"(묻지 않고 줄을 지우고 닫음) — 다른 창처럼 주요 단추 왼쪽 옆 40 (오더 Y #13). 이미 있는 교직원만 왼쪽 끝 "명단에서 빼기" */}
              <div className={detail === fresh ? 'row' : 'spread'} style={{ marginTop: 24, justifyContent: detail === fresh ? 'flex-end' : undefined }}>
                {detail === fresh
                  ? <button className="btn" onClick={() => { hub.removeTeacher(t.id); setFresh(null); setDetail(null); }}>취소</button>
                  : <button className="btn sm warn" onClick={() => { if (confirm(`${t.name}을(를) 명단에서 뺄까요?`)) { hub.removeTeacher(t.id); setFresh(null); setDetail(null); } }}>명단에서 빼기</button>}
                <button className="btn primary" onClick={closeDetail}>{detail === fresh ? '추가' : '닫기'}</button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
