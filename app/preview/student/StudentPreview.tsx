'use client';
// 가상 학생(lib/seed.ts)으로 학생 화면을 그린다. 실제 명단 · 운영 DB는 읽지 않는다.
// 학교 공통 자료(학사일정 · 교과 로드맵 · 졸업 기준)만 이 브라우저 저장소에서 가져온다 (개인 정보 없음).
import Link from 'next/link';
import { useMemo, useState } from 'react';
import StudentHome from '@/components/StudentHome';
import { useHub } from '@/lib/store';
import { seed } from '@/lib/seed';
import { studentView } from '@/lib/studentView';
import { withPreviewRecords, filledStudents } from '@/lib/previewFixtures';
import { today } from '@/lib/rules';

export default function StudentPreview() {
  const hub = useHub();
  const list = seed.students.filter(s => s.status === '재학');
  // 반마다 한 명은 가상 기록(계획 · 독서록 · 성적 · 자기 평가 · 출결)이 채워진 학생
  const data = useMemo(() => withPreviewRecords({ ...seed, calendar: hub.calendar, roadmaps: hub.roadmaps, gradSettings: hub.gradSettings || seed.gradSettings }, today()), [hub.calendar, hub.roadmaps, hub.gradSettings]);
  const filled = useMemo(() => new Set(filledStudents(seed)), []);
  const [sid, setSid] = useState(filledStudents(seed)[0] || list[0]?.id || '');
  const me = useMemo(() => studentView(data, sid), [data, sid]);
  const exit = (
    <span className="stu-preview">
      <span className="tiny">미리보기 · 가상 학생</span>
      <select value={sid} onChange={e => setSid(e.target.value)} aria-label="미리 볼 가상 학생 (● = 가상 기록이 채워진 학생)" title="● = 가상 기록이 채워진 학생">
        {list.map(s => <option key={s.id} value={s.id}>{s.name} · {s.classGroup || s.schoolLevel}{filled.has(s.id) ? ' ●' : ''}</option>)}
      </select>
      <Link href="/">나가기</Link>
    </span>
  );
  return <StudentHome key={sid} preview={{ me, exit }} />;
}
