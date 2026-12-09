'use client';
import Link from 'next/link';
import { useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useHub } from '@/lib/store';
import type { SchoolLevel, Student, StudentStatus } from '@/lib/types';
import { useAuth } from '@/lib/auth';
import StudentEdit from '@/components/StudentEdit';
import RosterExport from '@/components/RosterExport';
import { HOMEROOM_ON, homeroomCandidates } from '@/lib/homeroom';
import { schoolYear, age, gradeLabel, schoolLevelOf } from '@/lib/rules';
import { backdropClose, PageHead, Badge, StatusBadge, ArtLink, ListTabs, FilterBar, ClassFilter } from '@/components/ui';
import { rowLink } from '@/components/ui';
import { optionLabel, pickable } from '@/lib/staff';
import { today as todayKst } from '@/lib/rules';
import { defaultBoarding } from '@/lib/finance';

// 탭은 셋 (오더 M 2단계, check 목록 2 D-1): 전체 = 재학 + 재학 아님(졸업 · 퇴교). 문의 · 체험입학은 입학 화면에서 보고,
// 이름 검색으로만 명단에서도 찾아진다 (check R1: 탭 수가 맞게)
type View = '재학' | '재학 아님' | '전체';
const VIEWS: View[] = ['재학', '재학 아님', '전체'];
const inView = (v: View, st: StudentStatus) => (v === '재학' ? st === '재학' : v === '재학 아님' ? st === '졸업' || st === '퇴교' : st === '재학' || st === '졸업' || st === '퇴교');

export default function StudentsPage() {
  const hub = useHub();
  const auth = useAuth();
  const mine = HOMEROOM_ON ? auth.me?.teacherId : undefined; // 담임 스위치가 꺼져 있으면 "내 담임" 없음 (오더 Z)
  const [status, setStatus] = useState<View>('재학');
  const [more, setMore] = useState(false);
  const [byHomeroom, setByHomeroom] = useState(false); // ⋯ 담임별 인원 (제35조)
  const [cls, setCls] = useState('전체');
  const [onlyMine, setOnlyMine] = useState(false);
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Student | null>(null);
  const [exporting, setExporting] = useState(false); // 명단 내보내기 (엑셀·이미지·인쇄)
  const router = useRouter();

  const list = useMemo(() => hub.students
    .filter(s => inView(status, s.status) || (!!search && (s.status === '문의' || s.status === '체험입학')))
    .filter(s => cls === '전체' || s.classGroup === cls || (!s.classGroup && cls === s.schoolLevel))
    .filter(s => !onlyMine || (mine && s.homeroom === mine))
    .filter(s => !search || s.name.includes(search))
    .sort((a, b) => Number(b.homeroom === mine) - Number(a.homeroom === mine) || b.birthYear - a.birthYear || a.name.localeCompare(b.name)),
  [hub.students, status, cls, onlyMine, mine, search]);

  const activeCount = (tid: string) => hub.students.filter(s => s.homeroom === tid && s.status === '재학').length;
  const homerooms = hub.teachers.filter(t => activeCount(t.id) > 0);
  const noHomeroom = HOMEROOM_ON ? hub.students.filter(s => s.status === '재학' && !s.homeroom).length : 0;

  return (
    <div className="page flat">
      <PageHead
        title="학생 명단"
        right={<>
          <button className="btn primary" onClick={() => setAdding(true)}>+ 학생 추가</button>
          {/* 안전 정보 · 명단 내보내기 · 담임별 인원은 "⋯" (check D-2 · D-3) */}
          <div className="more">
            <button className="btn icon" onClick={() => setMore(!more)} aria-label="더보기" aria-expanded={more}>⋯</button>
            {more && <div className="more-menu" onMouseLeave={() => setMore(false)} onClick={() => setMore(false)}>
              <button onClick={() => setExporting(true)}>명단 내보내기</button>
              <Link href="/students/safety">안전 정보</Link>
              {HOMEROOM_ON && <button onClick={() => { setStatus('재학'); setByHomeroom(!byHomeroom); }}>{byHomeroom ? '담임별 인원 닫기' : '담임별 인원 (제35조)'}</button>}
            </div>}
          </div>
        </>}
      />

      <ListTabs items={VIEWS.map(v => ({ key: v, count: hub.students.filter(x => inView(v, x.status)).length }))} value={status} onChange={setStatus} />

      <FilterBar right={<input className="input" placeholder="이름 검색" value={search} onChange={e => setSearch(e.target.value)} aria-label="이름 검색" />}>
        <ClassFilter value={cls} onChange={setCls} />
        {mine && <label className="check small"><input type="checkbox" checked={onlyMine} onChange={e => setOnlyMine(e.target.checked)} /> 내 담임 학생만</label>}
      </FilterBar>

      {/* 담임별 인원은 ⋯에서 열 때만. 담임 미지정은 할 일이라 있을 때만 한 줄 */}
      {status === '재학' && (byHomeroom || noHomeroom > 0) && (
        <div className="summary-line">
          {byHomeroom && <><span className="summary-label">담임별 재학생 <Link href="/hakchik#art35">제35조</Link></span>
            {homerooms.map(t => <span key={t.id}>{t.name} <b>{activeCount(t.id)}</b></span>)}</>}
          {noHomeroom > 0 && <span className="warn">담임 미지정 {noHomeroom}</span>}
        </div>
      )}

      <div className="card no-line" style={{ padding: 0, overflowX: 'auto' }}>
        <table className="t m-rows">
          <thead>
            {/* 재학 탭에서는 상태가 모두 재학이라 상태 칸을 뺀다 (manager 권장) */}
            <tr><th>이름</th><th>반</th><th>학년</th>{HOMEROOM_ON && <th>담임</th>}{status !== '재학' && <th>상태</th>}<th /></tr>
          </thead>
          <tbody>
            {list.map(s => (
              <tr key={s.id} {...rowLink(() => router.push(`/students/${s.id}`), mine && s.homeroom === mine ? 'mine' : '')}>
                <td className="nowrap">
                  <Link href={`/students/${s.id}`} style={{ fontWeight: 600 }}>{s.name}</Link>
                  {!s.boarding && <span className="tiny muted"> · 통학</span>}
                  {s.gedThisQuarter && <> <Badge tone="gold">검정고시</Badge></>}
                  {/* 검색으로 나온 입학 진행 중 학생: 관리는 입학 화면에서 (check 권장) */}
                  {(s.status === '문의' || s.status === '체험입학') && <> <Link className="tiny" href="/students/admission" onClick={e => e.stopPropagation()}>입학 화면에서 관리 ›</Link></>}
                </td>
                <td className="small">{s.classGroup || s.schoolLevel}</td>
                <td className="small">{gradeLabel(s.birthYear)}{!gradeLabel(s.birthYear).startsWith('만') && <span className="muted"> {age(s.birthYear)}세</span>}</td>
                {HOMEROOM_ON && <td className="small">{s.homeroom ? hub.teacherName(s.homeroom) : s.status === '재학' ? <Badge tone="gold">미지정</Badge> : <span className="muted">-</span>}</td>}
                {status !== '재학' && <td className="m-end">
                  <StatusBadge s={s.status} />
                  {s.status === '퇴교' && s.leaveType && <span className="tiny muted"> {s.leaveType}</span>}
                  {s.statusDate && s.status !== '재학' && <div className="tiny muted">{s.statusDate}</div>}
                </td>}
                <td className="chev-cell m-end"><button className="btn sm ghost" onClick={e => { e.stopPropagation(); setEditing(s); }}>편집</button><span className="chev" aria-hidden>›</span></td>
              </tr>
            ))}
            {list.length === 0 && <tr><td colSpan={(status === '재학' ? 4 : 5) + (HOMEROOM_ON ? 1 : 0)} className="empty-cell">조건에 맞는 학생이 없습니다. 반이나 상태를 바꿔 보세요.</td></tr>}
          </tbody>
        </table>
      </div>

      {adding && <AddStudent onClose={() => setAdding(false)} />}
      {editing && <StudentEdit s={editing} onClose={() => setEditing(null)} />}
      {exporting && <RosterExport students={list} onClose={() => setExporting(false)} />}
    </div>
  );
}

function AddStudent({ onClose }: { onClose: () => void }) {
  const hub = useHub();
  const router = useRouter();
  const [name, setName] = useState('');
  const [birthYear, setBirthYear] = useState(2013);
  const [boardingSet, setBoarding] = useState<boolean | null>(null);
  const [homeroom, setHomeroom] = useState('');
  const [guardian, setGuardian] = useState('');
  const [phone, setPhone] = useState('');
  const [status, setStatus] = useState<StudentStatus>('체험입학');
  const schoolLevel: SchoolLevel = schoolLevelOf(birthYear);
  const boarding = boardingSet ?? defaultBoarding(schoolLevel); // 손으로 바꾸기 전에는 학교급 기본값(초등 = 통학)
  const teachers = homeroomCandidates(hub.teachers);

  // 빠진 칸이면 단추는 늘 눌리고 칸 아래 한 줄 + 그 칸 포커스 (오더 U 패턴 4-1, check 1차 (11))
  const [nameErr, setNameErr] = useState('');
  const nameRef = useRef<HTMLInputElement>(null);
  const save = () => {
    if (!name.trim()) { setNameErr('이름을 적으세요'); nameRef.current?.focus(); return; }
    const s = hub.addStudent({ name: name.trim(), birthYear, schoolLevel, boarding, status, homeroom, guardian, guardianPhone: phone, consent: false, devicesSubmitted: false });
    onClose();
    router.push(`/students/${s.id}`);
  };

  return (
    <div className="modal-bg" onClick={backdropClose(onClose)}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <h2>학생 추가</h2>
        <p className="small muted" style={{ marginTop: 0 }}>체험 입학으로 등록하면 체험 마지막 주에 별지 2 진단을 한 번 기록하고, 교사회 심사 후 재학으로 바꿉니다. <ArtLink no={28} /></p>
        <div className="grid g2">
          <label className="field">이름<input ref={nameRef} value={name} onChange={e => { setName(e.target.value); setNameErr(''); }} aria-invalid={!!nameErr} autoFocus />{nameErr && <span className="field-err" role="alert">{nameErr}</span>}</label>
          <label className="field">출생 연도
            <select value={birthYear} onChange={e => setBirthYear(Number(e.target.value))}>
              {Array.from({ length: 13 }, (_, i) => 2008 + i).map(y => <option key={y} value={y}>{y} ({gradeLabel(y)})</option>)}
            </select>
          </label>
          <label className="field">상태
            <select value={status} onChange={e => setStatus(e.target.value as StudentStatus)}><option>문의</option><option>체험입학</option></select>
          </label>
          {HOMEROOM_ON && <label className="field">담임 (제35조)
            <select value={homeroom} onChange={e => setHomeroom(e.target.value)}>
              <option value="">미지정</option>
              {teachers.map(t => <option key={t.id} value={t.id}>{optionLabel(t, todayKst())} (현재 {hub.students.filter(s => s.homeroom === t.id && s.status === '재학').length}명)</option>)}
            </select>
          </label>}
          <label className="field">보호자<input value={guardian} onChange={e => setGuardian(e.target.value)} /></label>
          <label className="field">보호자 연락처<input value={phone} onChange={e => setPhone(e.target.value)} placeholder="010-" /></label>
        </div>
        <div className="row" style={{ marginTop: 12 }}>
          <label className="check"><input type="checkbox" checked={boarding} onChange={e => setBoarding(e.target.checked)} /> 기숙</label>
          <Badge tone="line">학교급 자동: {schoolLevel}</Badge>
        </div>
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 18 }}>
          <button className="btn" onClick={onClose}>취소</button>
          <button className="btn primary" onClick={save}>등록하고 학생 기록 열기</button>
        </div>
      </div>
    </div>
  );
}
