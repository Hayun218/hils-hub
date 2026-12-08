'use client';
import { useEffect, useRef, useState } from 'react';
import { useHub } from '@/lib/store';
import { useAuth } from '@/lib/auth';
import { today, gradeLabel } from '@/lib/rules';
import type { AttendanceStatus, Student } from '@/lib/types';
import { PageHead, Badge, CLASS_OPTIONS, FilterBar, FilterChips, CountStrip, type Tone } from '@/components/ui';
import { defaultTeacher } from '@/lib/staff';
import { undoToast } from '@/lib/toast';
import { myHomeroomStudents, homeroomAuthors } from '@/lib/homeroom';

const STATUSES: AttendanceStatus[] = ['출석', '지각', '결석', '조퇴', '외출'];
const MORE: AttendanceStatus[] = ['조퇴', '외출']; // 휴대폰에서 "더" 안에 두는 값
const MARK: Record<AttendanceStatus, string> = { 출석: '○', 지각: '지', 결석: '결', 조퇴: '조', 외출: '외' };
const DOW = ['일', '월', '화', '수', '목', '금', '토'];

const shift = (d: string, n: number) => {
  const x = new Date(`${d}T00:00:00`);
  x.setDate(x.getDate() + n);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
};

export default function AttendancePage() {
  const hub = useHub();
  const hubRef = useRef(hub); hubRef.current = hub; // 되돌리기 때 그 순간의 출결을 읽는다
  const [date, setDate] = useState(today());
  const [tab, setTab] = useState<'일별' | '월별'>('일별');
  const auth = useAuth();
  // 담임 계정이면 "내 담임"을 먼저 보여 준다 (담임은 자기 학생만 체크하고 예외만 고친다)
  const myId = auth.me?.teacherId;
  const hasMine = myHomeroomStudents(hub.students, myId).length > 0; // 담임 스위치가 꺼져 있으면 늘 false (오더 Z)
  const [cls, setCls] = useState('전체');
  const [picked, setPicked] = useState(false);
  useEffect(() => { if (hasMine && !picked) setCls('내 담임'); }, [hasMine, picked]);
  const students = hub.students.filter(s => (s.status === '재학' || s.status === '체험입학') && (cls === '전체' || (cls === '내 담임' ? s.homeroom === myId : s.classGroup === cls)))
    .sort((a, b) => b.birthYear - a.birthYear || a.name.localeCompare(b.name));
  const day = hub.attendance[date] || {};
  const count = (st: AttendanceStatus) => students.filter(s => day[s.id]?.status === st).length;
  const dow = new Date(`${date}T00:00:00`).getDay();

  return (
    <div className="page flat">
      <PageHead
        title="출석"
      />
      <div className="tabs">
        <button className={tab === '일별' ? 'on' : ''} onClick={() => setTab('일별')}>일별 체크</button>
        <button className={tab === '월별' ? 'on' : ''} onClick={() => setTab('월별')}>월별 현황</button>
      </div>

      {/* 날짜 줄 (오더 M 2단계): 상자 없이 한 줄, 일별이면 오른쪽 끝에 주요 버튼 하나 */}
      <div className="row att-date">
        <button className="btn sm" onClick={() => setDate(shift(date, -1))} aria-label="전날">←</button>
        <input type="date" className="input" value={date} onChange={e => setDate(e.target.value)} aria-label="날짜" />
        <button className="btn sm" onClick={() => setDate(shift(date, 1))} aria-label="다음날">→</button>
        <span className="small muted">{DOW[dow]}요일{date === today() ? ' · 오늘' : ''}</span>
        {tab === '일별' && students.some(s => !day[s.id]) && <button className="btn primary" style={{ marginLeft: 'auto' }} onClick={() => {
          // 여러 줄 한꺼번에 바꾸기 → 알림에 되돌리기 (오더 U 패턴 5, check 1차 (6))
          const ids = students.filter(s => !day[s.id]).map(s => s.id);
          ids.forEach(id => hub.setAttendance(date, id, { status: '출석' }));
          // 되돌릴 때는 아직 이 단추가 넣은 그대로(출석 · 메모 없음)인 줄만 미기록으로 — 그 뒤 손댄 줄은 건너뜀 (check U1 권장 3)
          undoToast(`${ids.length}명을 출석으로 기록했습니다`, () => ids.forEach(id => { const now = hubRef.current.attendance[date]?.[id]; if (now?.status === '출석' && !now.note) hub.setAttendance(date, id, null); }));
        }}>{/* 반마다 등교 시간이 달라 반으로 좁힌 채 그 반만 (오더 AD 가 2) */}{cls === '전체' ? '미기록 모두 출석' : `${cls} 미기록 ${students.filter(s => !day[s.id]).length}명 출석`}</button>}
      </div>
      <FilterBar><FilterChips label="반" options={hasMine ? ['내 담임', ...CLASS_OPTIONS] : (CLASS_OPTIONS as readonly string[])} value={cls} onChange={v => { setPicked(true); setCls(v); }} /></FilterBar>

      {tab === '일별' ? (
        <>
          <div className="row" style={{ marginBottom: 16 }}>
            {/* 0인 상태는 뺀다: 0이 아닌 것 + 미기록 (check 목록 3 F-2) */}
            <CountStrip items={[
              ...STATUSES.map(st => ({ label: st, n: count(st), tone: (st === '출석' ? 'ok' : st === '결석' ? 'danger' : 'caution') as Tone })).filter(x => x.n > 0),
              { label: '미기록', n: students.filter(s => !day[s.id]).length, tone: 'neutral' as Tone },
            ].filter(x => x.label !== '미기록' || x.n > 0)} />
            {students.length > 0 && students.every(s => day[s.id]) && <span className="small muted">모두 기록함</span>}
          </div>
          <div className="table-wrap">
            <table className="t att-table">
              <thead><tr><th>이름</th><th>출결</th><th>사유 · 메모</th></tr></thead>
              <tbody>{students.map(s => <AttRow key={s.id} s={s} date={date} />)}</tbody>
            </table>
          </div>
        </>
      ) : <Monthly month={date.slice(0, 7)} students={students} />}
    </div>
  );
}

function AttRow({ s, date }: { s: Student; date: string }) {
  const hub = useHub();
  const auth = useAuth();
  const e = hub.attendance[date]?.[s.id];
  const demerit = hub.records.some(r => r.studentId === s.id && r.type === 'demerit' && r.date === date && r.title === '지각');
  // 그날 지각 벌점(과 그로 생긴 지도 사유)을 지우고 되돌리기 알림. prev = 되돌릴 때 함께 돌려놓을 출결
  const dropLate = (text: string, prev: typeof e) => {
    const late = hub.records.find(r => r.studentId === s.id && r.type === 'demerit' && r.date === date && r.title === '지각');
    if (!late) return false;
    const removed = hub.records.filter(r => r.id === late.id || r.data?.fromRecord === late.id);
    hub.removeRecord(late.id);
    undoToast(text, () => { hub.restoreRecords(removed); hub.setAttendance(date, s.id, prev || null); });
    return true;
  };
  // 잘못 누른 출결을 미기록으로 (check 1차 (5)): 줄 끝 "지우기", 알림에 되돌리기
  const clear = () => {
    if (!e) return;
    hub.setAttendance(date, s.id, null);
    if (!dropLate(`${s.name} 출결과 지각 벌점을 삭제했습니다`, e)) undoToast(`${s.name} 출결을 삭제했습니다`, () => hub.setAttendance(date, s.id, e));
  };
  const pick = (st: AttendanceStatus) => {
    if (e?.status === st) return; // 같은 칸을 다시 눌러도 지우지 않는다 (휴대폰에서 두 번 눌러 사라지는 일 방지). 지우기는 줄 끝 "지우기"
    // 지각을 다른 것으로 바꾸면 그날 지각 벌점(설거지)도 지우고 알림에 되돌리기 (전: 브라우저 confirm, 오더 U 패턴 5)
    if (e?.status === '지각') dropLate(`${s.name} 출결을 ${st}으로 바꾸고 지각 벌점 1점 · 저녁 설거지를 삭제했습니다`, { status: '지각', note: e.note });
    hub.setAttendance(date, s.id, { status: st, note: e?.note });
  };
  return (
    <tr>
      <td className="att-name"><b>{s.name}</b> <span className="tiny muted">{gradeLabel(s.birthYear)} · {s.classGroup || s.schoolLevel}</span></td>
      <td className="att-status">
        <div className="att-status-line">
        <div className="seg att">
          {STATUSES.map(st => (
            <button key={st} className={`${e?.status === st ? `on s-${st}` : ''}${MORE.includes(st) ? ' att-more-v' : ''}`} onClick={() => pick(st)}>{st}</button>
          ))}
          {/* 휴대폰(≤760): 덜 쓰는 값(조퇴 · 외출)과 지우기는 "더" 안으로 — 이름과 출결이 한 줄에 (오더 AD 가 1) */}
          <select className={`att-more${e && MORE.includes(e.status) ? ` on s-${e.status}` : ''}`} value={e && MORE.includes(e.status) ? e.status : ''} aria-label={`${s.name} 출결 더`}
            onChange={ev => { const v = ev.target.value; if (v === '지우기') clear(); else if (v) pick(v as AttendanceStatus); }}>
            <option value="">더</option>
            {MORE.map(st => <option key={st} value={st}>{st}</option>)}
            {e && <option value="지우기">지우기</option>}
          </select>
        </div>
        {/* 출결이 없어도 자리를 비워 둔다: 생길 때 사유 칸이 오른쪽으로 밀리지 않게 (check U1 권장 7) */}
        <button type="button" className="btn sm ghost att-clear" onClick={clear} aria-label={`${s.name} 출결 삭제`} style={e ? undefined : { visibility: 'hidden' }} tabIndex={e ? undefined : -1} aria-hidden={e ? undefined : true}>지우기</button>
        </div>
      </td>
      <td className={`att-note${e && e.status !== '출석' ? '' : ' empty'}`}>
        {/* 사유 칸은 출석이 아닌 줄에만 (4차 검수: 메모 칸 20개가 화면을 무겁게 함) */}
        {e && e.status !== '출석' && <div className="row" style={{ flexWrap: 'nowrap' }}>
          <input className="input" style={{ flex: 1, minWidth: 140 }} value={e?.note || ''} placeholder="사유 (보호자 연락 여부 등)"
            onChange={ev => hub.setAttendance(date, s.id, { status: e!.status, note: ev.target.value })} aria-label={`${s.name} 사유`} />
          {e?.status === '지각' && (demerit
            ? <Badge tone="orange">벌점 1 · 저녁 설거지</Badge>
            : <button className="btn sm" title="별표 8: 지각 벌점 1점, 즉시 조치 당일 저녁 설거지" onClick={() => {
              const created = hub.addRecord({ studentId: s.id, type: 'demerit', date, title: '지각', author: defaultTeacher(hub.teachers, today(), auth.me?.teacherId, ...homeroomAuthors(s, hub.teachers, false)), private: false, data: { points: 1, area: '생활', action: '당일 저녁 설거지' } });
              // 기록 뒤 알림 + 되돌리기 (check 1차 (7)). 이 벌점으로 지도 사유가 생겼으면 그것도 같이 되돌림(removeRecord가 fromRecord도 지움)
              const inc = created.filter(r => r.type === 'incident').length;
              undoToast(`${s.name} 지각 벌점 1점 · 저녁 설거지를 기록했습니다${inc ? ` · 지도 사유 ${inc}건이 생겼습니다` : ''}`, () => hub.removeRecord(created[0].id));
            }}>벌점 1 + 저녁 설거지</button>)}
        </div>}
      </td>
    </tr>
  );
}

function Monthly({ month, students }: { month: string; students: Student[] }) {
  const hub = useHub();
  const [y, m] = month.split('-').map(Number);
  const days = Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)
    .filter(d => { const w = new Date(`${d}T00:00:00`).getDay(); return w !== 0 && w !== 6; });
  return (
    <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
      <table className="t att-month">
        <thead>
          <tr><th>이름</th>{days.map(d => <th key={d} className="num">{Number(d.slice(8))}</th>)}<th className="num">지각</th><th className="num">결석</th><th className="num">조퇴</th></tr>
        </thead>
        <tbody>
          {students.map(s => {
            const sts = days.map(d => hub.attendance[d]?.[s.id]?.status);
            const n = (x: AttendanceStatus) => sts.filter(v => v === x).length;
            return (
              <tr key={s.id}>
                <td style={{ whiteSpace: 'nowrap' }}>{s.name}</td>
                {sts.map((v, i) => <td key={i} className={`num m-${v || 'none'}`}>{v ? MARK[v] : ''}</td>)}
                <td className="num">{n('지각') || ''}</td><td className="num">{n('결석') || ''}</td><td className="num">{n('조퇴') || ''}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="tiny muted" style={{ padding: '8px 0', margin: 0 }}>○ 출석 · 지 지각 · 결 결석 · 조 조퇴 · 외 외출 (주말 제외)</p>
    </div>
  );
}
