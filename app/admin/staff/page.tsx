'use client';
import { ask, ExpandItem, FilterBar, FilterChips, EmptyState, useExpand } from '@/components/ui';
import { askDo, askRemove, eul } from '@/lib/messages';
import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/lib/auth';
import { can } from '@/lib/permissions';
import { useHub } from '@/lib/store';
import { HOMEROOM_ON, assignHomerooms, homeroomWarnings } from '@/lib/homeroom';
import { ROLE_HINTS } from '@/lib/strengths';
import { canRemoveTeacher, effectiveStatus, isLeaving, isRetired, roleLabel, statusLabel } from '@/lib/staff';
import { today as kstToday } from '@/lib/rules';
import type { EmployStatus, StaffRole, Teacher } from '@/lib/types';
import { PageHead, ArtLink, Badge, ListTabs } from '@/components/ui';
import { StaffAccountSection, StaffCerts, StaffHrFields } from '@/components/StaffHR';

const ROLES: StaffRole[] = ['교사', '학교장', '목사', '행정'];
const AREAS = ['교육과정(정)', '교육과정(부)', '생활교육(정)', '생활교육(부)', '행정·대외협력(정)', '행정·대외협력(부)'];
const list = (s: string) => s.split(/[,/]/).map(x => x.trim()).filter(Boolean);

const STATUS_CHIPS: EmployStatus[] = ['재직', '휴직', '이직 예정', '퇴직'];
const TONE: Record<EmployStatus, 'green' | 'gold' | 'line'> = { 재직: 'green', 휴직: 'gold', '이직 예정': 'gold', 퇴직: 'line' };

/** 교직원 화면은 계정 관리 권한(학교장 기본, 관리자는 모두)이 있어야 연다 (계정 · 권한 화면과 같은 규칙) */
export default function StaffPage() {
  const auth = useAuth();
  if (!can(auth.me, 'accounts')) return <div className="page flat"><PageHead title="교직원" /><div className="callout red">계정 관리 권한이 있는 교직원만 볼 수 있습니다.</div></div>;
  return <StaffPageBody />;
}

function StaffPageBody() {
  const hub = useHub();
  const [preview, setPreview] = useState<{ map: Record<string, string>; warnings: string[] } | null>(null);
  // 탭: 교직원(목록 · 줄 아래 펼침에서 역할 · 인사 기록) | 증명서(발급 · 대장) — 하윤 2026-12-08
  const [tab, setTab] = useState<'교직원' | '증명서'>('교직원');
  const [status, setStatus] = useState<EmployStatus>('재직');
  const [fresh, setFresh] = useState<string | null>(null); // "+ 교직원 추가"로 막 만든 줄: 이름 없이 닫으면 지운다
  const dropFresh = (id: string) => {
    const t = hub.teachers.find(x => x.id === id);
    if (t && id === fresh && !t.name.trim()) hub.removeTeacher(t.id);
    if (id === fresh) setFresh(null);
  };
  const { open, setOpen, toggle } = useExpand(dropFresh);
  const today = kstToday();
  // 증명서 창의 "인사 기록 열기"(/admin/staff?open=id): 그 교직원 상태 칩 · 펼침
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('open');
    const t = id ? hub.teachers.find(x => x.id === id) : undefined;
    if (t) { setTab('교직원'); setStatus(effectiveStatus(t, today)); setOpen(t.id); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hub.teachers.length]);
  const warnings = HOMEROOM_ON ? homeroomWarnings(hub.students, hub.teachers) : [];
  const out = (t: Teacher) => isLeaving(t, today) || isRetired(t, today);
  const areaOwner = (a: string) => hub.teachers.filter(t => !out(t) && t.areas.includes(a)).map(t => t.name);
  const counts = Object.fromEntries(STATUS_CHIPS.map(st => [st, hub.teachers.filter(t => effectiveStatus(t, today) === st && t.id !== fresh).length])) as Record<EmployStatus, number>;
  const shown = hub.teachers.filter(t => t.id === fresh || effectiveStatus(t, today) === status);
  const add = () => { const t = hub.addTeacher({ name: '', subjects: [], areas: [], role: '교사' }); setTab('교직원'); setStatus('재직'); setFresh(t.id); setOpen(t.id); };

  return (
    <div className="page wide flat">
      <PageHead
        title="교직원"
        refs={<ArtLink no={35} />}
        right={<>
          <button className={HOMEROOM_ON ? 'btn' : 'btn primary'} onClick={add}>+ 교직원 추가</button>
          {HOMEROOM_ON && <button className="btn primary" onClick={() => setPreview(assignHomerooms(hub.students, hub.teachers))}>담임 다시 배정 (제35조)</button>}
        </>}
      />

      <ListTabs items={[{ key: '교직원' as const, count: hub.teachers.length }, { key: '증명서' as const, count: (hub.certificates || []).filter(c => c.teacherId).length }]} value={tab} onChange={setTab} />
      {tab === '증명서' && <StaffCerts />}
      {tab === '교직원' && <>
      {warnings.map(w => <div key={w} className="callout gold small" style={{ marginBottom: 6 }}>{w}</div>)}
      <FilterBar><FilterChips label="재직 상태" options={STATUS_CHIPS} value={status} onChange={v => { setStatus(v); setOpen(null); }} counts={counts} /></FilterBar>

      {/* 줄 = 이름 · 역할 · 과목 · 재직 상태, 누르면 그 줄 바로 아래 펼침(역할 · 인사 기록 · 퇴직 처리) — 성적 화면과 같은 부품 */}
      {shown.length === 0 ? <EmptyState>{status} 교직원이 없습니다.</EmptyState> : (
        <ul className="x-list">
          {shown.map(t => {
            const st = effectiveStatus(t, today);
            return (
              <ExpandItem key={t.id} id={t.id} open={open === t.id} onToggle={toggle}
                title={<><b>{t.name.trim() || '새 교직원'}</b><span className="muted"> · {roleLabel(t.role)}</span></>}
                meta={t.subjects.join(', ') || undefined}
                end={<Badge tone={TONE[st]}>{statusLabel(t, today)}</Badge>}>
                <StaffPanel t={t} fresh={t.id === fresh}
                  onGone={() => { hub.removeTeacher(t.id); setFresh(null); setOpen(null); }} />
              </ExpandItem>
            );
          })}
        </ul>
      )}

      <div className="grid g2" style={{ marginTop: 'var(--section-gap)' }}>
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
              return <tr key={h.role}><td className="nowrap"><b>{h.role}</b></td><td>{fit.map(x => `${x.t.name}(${x.n})`).join(', ') || <span className="muted">-</span>}<div className="tiny muted">{h.why}</div></td></tr>;
            })}
          </tbody></table>
          <p className="tiny muted" style={{ margin: '6px 0 0' }}>괄호 안은 그 역할과 맞는 강점 수. 배치를 정할 때 참고만 하고, 결정은 학교장이 합니다.</p>
        </div>
      </div>
      </>}
      {preview && (
        <div className="modal-bg" onClick={() => setPreview(null)}>
          <div className="modal wide" onClick={e => e.stopPropagation()}>
            <h2>담임 다시 배정</h2>
            <p className="small muted" style={{ marginTop: 0 }}>초등은 초등 담임에게, 중고등은 나이·성별·반을 섞어 중고등 담임에게 나눕니다. 이직 예정 교사는 뺍니다.</p>
            {preview.warnings.map(w => <div key={w} className="callout gold small" style={{ marginBottom: 6 }}>{w}</div>)}
            <div className="grid g3" style={{ marginTop: 10 }}>
              {hub.teachers.filter(t => Object.values(preview.map).includes(t.id)).map(t => {
                const ss = hub.students.filter(s => preview.map[s.id] === t.id).sort((a, b) => a.birthYear - b.birthYear);
                return (
                  <div key={t.id} className="card" style={{ padding: 12 }}>
                    <div className="spread"><b>{t.name}</b><Badge tone="line">{ss.length}명</Badge></div>
                    <div className="small" style={{ marginTop: 6 }}>{ss.map(s => `${s.name}(${s.classGroup?.replace('반', '') || ''}${s.gender ? '·' + s.gender : ''})`).join(', ')}</div>
                  </div>
                );
              })}
            </div>
            <div className="row" style={{ justifyContent: 'flex-end', marginTop: 16 }}>
              <button className="btn" onClick={() => setPreview(null)}>취소</button>
              <button className="btn primary" onClick={() => { hub.setHomerooms(preview.map); setPreview(null); }}>이대로 배정</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** 교직원 펼침: 구역 1 역할(이름 · 역할 · 과목 · 운영 영역 · 강점 · 비고), 구역 2 인사 기록, 아래 단추(퇴직 처리 · 재직으로 되돌리기 · 완전 삭제 · 막 추가한 줄은 취소).
 *  칸은 고치는 순간 저장. 완전 삭제는 어디에도 쓰이지 않은 교직원만(lib/staff.ts canRemoveTeacher), 그 밖에는 퇴직 처리 */
function StaffPanel({ t, fresh, onGone }: { t: Teacher; fresh: boolean; onGone: () => void }) {
  const hub = useHub();
  const auth = useAuth();
  // 계정의 연결 교사도 쓰임으로 본다. 펼친 줄에서만 계산
  const linked = useMemo(() => !canRemoveTeacher(t.id, hub, auth.accounts.map(a => ({ teacherId: a.teacherId }))), [t.id, hub, auth.accounts]);
  const up = (p: Partial<Teacher>) => hub.updateTeacher(t.id, p);
  const today = kstToday();
  const retired = effectiveStatus(t, today) === '퇴직';
  const retire = async () => {
    if (await ask(askDo(`${eul(t.name.trim() || '이 교직원')} 퇴직 처리하시겠습니까?`, '확인', `재직 상태를 퇴직으로, 퇴직일을 오늘(${today})로 바꿉니다. 퇴직일은 인사 기록에서 고칠 수 있습니다. 작성한 기록의 이름은 그대로 남습니다.`))) up({ employStatus: '퇴직', leaving: undefined, leaveDate: today });
  };
  const restore = async () => {
    if (await ask(askDo(`${eul(t.name.trim() || '이 교직원')} 재직으로 되돌리시겠습니까?`, '확인', '재직 상태를 재직으로 바꾸고 퇴직일을 비웁니다.'))) up({ employStatus: '재직', leaving: undefined, leaveDate: undefined });
  };
  return (
    <div className="staff-panel">
      {/* 구역 = 왼쪽 좁은 단(제목 + 설명 한 줄) | 오른쪽 칸 격자 (휴대폰은 한 단) */}
      <section className="staff-sec">
        <div className="staff-sec-head"><h3>역할</h3><p>{fresh ? '이름부터 적어 주세요. 이름 없이 닫으면 추가하지 않습니다.' : '교사 배치와 운영 영역'}</p></div>
        <div className="hr-grid">
          <label className="field">이름<input className="input" value={t.name} onChange={e => up({ name: e.target.value })} autoFocus={fresh} placeholder="이름" /></label>
          <label className="field">역할<select className="input" value={t.role || '교사'} onChange={e => up({ role: e.target.value as StaffRole })}>{ROLES.map(r => <option key={r} value={r}>{roleLabel(r)}</option>)}</select></label>
          {HOMEROOM_ON && <label className="field">담임<select className="input" value={t.homeroomFor || ''} onChange={e => up({ homeroomFor: (e.target.value || undefined) as Teacher['homeroomFor'] })}><option value="">안 함</option><option>초등</option><option>중고등</option></select></label>}
          <label className="field">과목<input className="input" defaultValue={t.subjects.join(', ')} onBlur={e => up({ subjects: list(e.target.value) })} placeholder="영어, 수학" /></label>
          <label className="field">운영 영역
            <select className="input" value="" onChange={e => e.target.value && up({ areas: t.areas.includes(e.target.value) ? t.areas : [...t.areas, e.target.value] })}>
              <option value="">+ 영역 추가</option>{AREAS.map(a => <option key={a}>{a}</option>)}
            </select>
          </label>
          {t.areas.length > 0 && <div className="chips-edit hr-wide">{t.areas.map(a => <span key={a} className="chip-x">{a}<button onClick={() => up({ areas: t.areas.filter(x => x !== a) })} aria-label={`${a} 빼기`}>×</button></span>)}</div>}
          <label className="field hr-wide">강점 TOP 5 <span className="tiny muted">Gallup, 역할 배치 참고용</span>
            <input className="input" defaultValue={(t.strengths || []).join(', ')} onBlur={e => up({ strengths: list(e.target.value) })} placeholder="신념, 지휘, …" />
          </label>
          <label className="field hr-wide">비고<input className="input" defaultValue={t.note || ''} onBlur={e => up({ note: e.target.value || undefined })} /></label>
        </div>
      </section>
      {!fresh && <section className="staff-sec">
        <div className="staff-sec-head"><h3>인사 기록</h3><p>증명서에 들어가는 값. 생년월일 · 주소는 증명서에만 쓰는 개인정보라 학교 밖으로 내보내지 않습니다.</p></div>
        <StaffHrFields t={t} />
      </section>}
      {!fresh && <section className="staff-sec">
        <div className="staff-sec-head"><h3>계정 · 권한</h3><p>로그인 계정의 역할과 권한</p></div>
        <StaffAccountSection t={t} />
      </section>}
      <div className="staff-panel-acts">
        {fresh
          ? <button className="btn sm" onClick={onGone}>취소</button>
          : !linked && can(auth.me, 'admin') && <button className="linklike small" onClick={async () => { if (await ask(askRemove(`${t.name.trim() || '이 교직원'}`, { extra: '아직 어떤 기록에도 쓰이지 않은 교직원이라 완전히 지울 수 있습니다.' }))) onGone(); }}>완전 삭제</button>}
        {!fresh && (retired
          ? <button className="btn sm" onClick={restore}>재직으로 되돌리기</button>
          : <button className="btn sm" onClick={retire}>퇴직 처리</button>)}
      </div>
    </div>
  );
}
