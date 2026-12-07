'use client';
// 가상 학생(lib/seed.ts)으로 학생 화면을 그린다. 실제 명단 · 운영 DB는 읽지 않는다.
// 두 가지 (manager 12:12 · 12:16):
// - 검수 저장소(로컬 모드 + 이 브라우저 저장소의 학생이 모두 가상, lib/preview reviewStoreOpen): 저장소에서 읽고(studentView, 비공개 거르기 운영과 같음)
//   학생이 하는 저장은 lib/studentWrite.ts(서버 /api/me와 같은 함수)로 저장소에 쓴다 → 같은 브라우저 교사 화면(/students/kpi · 면담 일지)에 그대로 보인다.
// - 그 밖(실제 명단이 있는 저장소): 가상 기록을 창 안에서만 그리고 저장하지 않는다. 학교 공통 자료(학사일정 · 교과 로드맵 · 졸업 기준)만 저장소에서.
import Link from 'next/link';
import { useMemo, useRef, useState } from 'react';
import StudentHome, { type PreviewLive } from '@/components/StudentHome';
import { useHub } from '@/lib/store';
import { seed } from '@/lib/seed';
import { studentView } from '@/lib/studentView';
import { withPreviewRecords, filledStudents } from '@/lib/previewFixtures';
import { previewFill, reviewStoreOpen } from '@/lib/preview';
import { applyStudentWrite, type StudentWriteBody } from '@/lib/studentWrite';
import { today } from '@/lib/rules';
import type { HubState } from '@/lib/types';

export default function StudentPreview() {
  const hub = useHub();
  const live = reviewStoreOpen(hub.students, seed.students); // 검수 저장소: 저장소의 학생이 모두 가상일 때만
  const roster = live ? hub.students : seed.students;
  const list = roster.filter(s => s.status === '재학');
  // 반마다 한 명은 가상 기록(계획 · 독서록 · 성적 · 자기 평가 · 출결)이 채워진 학생 (검수 저장소는 "가상 기록 채우기"로 저장소에 넣는다)
  const demo = useMemo(() => withPreviewRecords({ ...seed, calendar: hub.calendar, roadmaps: hub.roadmaps, gradSettings: hub.gradSettings || seed.gradSettings }, today()), [hub.calendar, hub.roadmaps, hub.gradSettings]);
  const data = (live ? hub : demo) as unknown as HubState;
  const filled = useMemo(() => new Set(filledStudents({ students: roster })), [roster]);
  const [sid, setSid] = useState(filledStudents(seed)[0] || list[0]?.id || '');
  const me = useMemo(() => studentView(data, sid), [data, sid]);
  // 쓰기 직후 다시 읽을 때(같은 틱) 새 값을 돌려주려고 저장소 · 화면 값을 ref로 들고 있는다
  const hubRef = useRef(data); hubRef.current = data;
  const meRef = useRef(me); meRef.current = me;
  const liveIo: PreviewLive | undefined = live ? {
    read: () => meRef.current,
    write: body => {
      const name = roster.find(s => s.id === sid)?.name || '';
      // 시각은 가상 오늘(NEXT_PUBLIC_DEMO_TODAY)의 날짜 + 지금 시각: 가상 기록 · 교사 쪽 기록과 순서가 맞게 (없으면 실제 시각과 같다)
      const now = `${today()}T${new Date().toISOString().slice(11)}`;
      const r = applyStudentWrite(hubRef.current, body as StudentWriteBody, { sid, name, now, today: today(), newId: p => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}` });
      if ('error' in r) return { error: r.error };
      const next = { ...hubRef.current, [r.key]: r.value } as HubState;
      hubRef.current = next; meRef.current = studentView(next, sid);
      hub.putPreview({ [r.key]: r.value });
      return {};
    },
  } : undefined;
  const fill = () => {
    const fx = withPreviewRecords({ students: hub.students } as Pick<HubState, 'students'> & Partial<HubState>, today());
    hub.putPreview(previewFill(hub, fx));
  };
  // 막대: 채우기는 고르기 칸 위 한 줄 (manager 12:40: 고르기 칸이 잘리고 채우기가 두 줄이던 것)
  const exit = (
    <span className="stu-preview-wrap">
      {live && <button type="button" className="linklike small stu-preview-fill" onClick={fill}>가상 기록 채우기</button>}
      <span className="stu-preview">
        <span className="tiny">{live ? '미리보기 · 가상 학생 · 검수 저장소(저장하면 교사 화면에 보임)' : '미리보기 · 가상 학생 · 저장 안 함'}</span>
        <select value={sid} onChange={e => setSid(e.target.value)} aria-label="미리 볼 가상 학생 (● = 가상 기록이 채워진 학생)" title="● = 가상 기록이 채워진 학생">
          {list.map(s => <option key={s.id} value={s.id}>{s.name} · {s.classGroup || s.schoolLevel}{filled.has(s.id) ? ' ●' : ''}</option>)}
        </select>
        <Link href="/">나가기</Link>
      </span>
    </span>
  );
  return <StudentHome key={sid} preview={{ me, exit, live: liveIo }} />;
}
