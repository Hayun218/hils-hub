'use client';
// 대시보드 주기별 할 일: 매일(출석) · 쿼터마다(정기 면담 제35조 제2항 제4호, 성적, 학습 진도 보고서 제29조)
// · 학기마다 6월·12월(학교생활기록부, 졸업·수료 지표 점검 제16조 제5항). 담임 스위치(lib/homeroom.ts HOMEROOM_ON)가 켜져 있고 담임 계정이면 내 담임 학생만 센다. 초등 포함.
import Link from 'next/link';
import { useHub } from '@/lib/store';
import { quarterDeadline, quarterOf } from '@/lib/rules';
import { isNoClassDay } from '@/lib/weeks';
import { periodOf } from '@/lib/reports';
import { reviewedThisSemester, semesterEnd, semesterOf } from '@/lib/graduation';
import type { Student } from '@/lib/types';
import { isMoreHref } from '@/lib/menu';
import { hrText } from '@/lib/homeroom';
import { isEmptyRecord } from '@/lib/schoolRecordModel';

const dday = (today: string, end: string) => {
  const n = Math.round((new Date(end).getTime() - new Date(today).getTime()) / 86400000);
  return n === 0 ? 'D-day' : n > 0 ? `D-${n}` : `D+${-n}`;
};

interface Item { label: string; left: number; total: number; href: string; note?: string }

export default function CadenceTodos({ students, today, scope }: { students: Student[]; today: string; scope: string }) {
  const hub = useHub();
  const q = quarterOf(today);
  const year = today.slice(0, 4);
  const qEnd = quarterDeadline(Number(year), q, hub.calendar); // 정기 업무와 같은 쿼터 기한 (학사일정)
  const inQ = (d: string) => d.startsWith(year) && quarterOf(d) === q;
  const sem = semesterOf(today);
  const sEnd = semesterEnd(today);
  const n = students.length;
  const count = (f: (s: Student) => boolean) => students.filter(f).length;
  const period = periodOf(today);

  const off = isNoClassDay(hub.calendar, today); // 주말 · 휴일 · 방학에는 출석 할 일이 없다
  const daily: Item[] = off ? [] : [
    { label: '출석 체크', total: n, left: count(s => !hub.attendance[today]?.[s.id]), href: '/records/attendance' },
  ];
  const quarterly: Item[] = [
    { label: hrText('정기 면담 (담임)', '정기 면담'), total: n, href: '/records/interviews',
      left: count(s => !hub.records.some(r => r.studentId === s.id && r.type === 'interview' && r.data.kind === '정기' && inQ(r.date))) },
    { label: '성적 입력', total: n, href: '/records/grades', note: `${q}쿼터 성적이 하나도 없는 학생`,
      left: count(s => !hub.grades.some(g => inQ(g.date) && g.scores[s.id] && Object.values(g.scores[s.id]).some(v => String(v).trim()))) },
    { label: '학습 진도 보고서', total: n, href: '/reports', note: '검토·발송 전',
      left: count(s => { const r = hub.reports.find(x => x.studentId === s.id && x.period === period); return !r || r.status === '작성중'; }) },
  ];
  const semesterly: Item[] = [
    { label: '학교생활기록부', total: n, href: '/records/schoolrecord', note: `${q <= 2 ? 1 : 2}학기에 고친 기록이 없는 학생`,
      left: count(s => !hub.schoolRecords.some(d => d.studentId === s.id && d.year === Number(year) && !isEmptyRecord(d) && semesterOf(d.updatedAt.slice(0, 10)) === sem)) },
    { label: '졸업·수료 지표 점검', total: n, href: '/students/graduation', note: '제16조 제5항',
      left: count(s => !reviewedThisSemester(hub, s.id, today)) },
  ];

  // 보조 화면(lib/menu.ts more)에 딸린 항목은 칸에서 빼고 아래 "그 밖의 할 일" 한 줄로 접는다(남은 것만, 0이면 줄 없음, 오더 M)
  const core = (l: Item[]) => l.filter(i => !isMoreHref(i.href));
  const other = [...daily, ...quarterly, ...semesterly].filter(i => isMoreHref(i.href) && i.left > 0);
  const semCore = core(semesterly);
  return (
    <div className="card dash-line cadence">
      <div className="spread"><h2 style={{ margin: 0 }}>주기별 할 일</h2><span className="tiny muted">{scope} {n}명 기준</span></div>
      <div className={`cadence-grid${semCore.length ? '' : ' two'}`}>
        <Col title="매일" due={off ? '수업 없는 날' : '오늘'} items={core(daily)} empty="오늘은 출석 체크가 없습니다" />
        <Col title={`${q}쿼터`} due={`${qEnd.slice(5).replace('-', '/')}까지 · ${dday(today, qEnd)}`} items={core(quarterly)} />
        {semCore.length > 0 && <Col title={`${sem.endsWith('1') ? '1' : '2'}학기 (${sem.endsWith('1') ? '6월' : '12월'} 말)`} due={`${sEnd.slice(5).replace('-', '/')}까지 · ${dday(today, sEnd)}`} items={semCore} />}
      </div>
      {other.length > 0 && (
        <details className="todo-other">
          <summary>그 밖의 할 일 <span className="muted">· {other.map(i => `${i.label} ${i.left}명`).join(' · ')}{semesterly.some(i => other.includes(i)) ? ` (학기 말 ${sEnd.slice(5).replace('-', '/')}까지)` : ''}</span></summary>
          <div className="cadence-grid two">{other.map(i => <Col key={i.label} title="" due="" items={[i]} />)}</div>
        </details>
      )}
    </div>
  );
}

function Col({ title, due, items, empty }: { title: string; due: string; items: Item[]; empty?: string }) {
  return (
    <div className="cadence-col">
      {title && <div className="cadence-head"><b>{title}</b><span className="tiny muted">{due}</span></div>}
      {!items.length && empty && <span className="tiny muted">{empty}</span>}
      {items.map(i => (
        <Link key={i.label} href={i.href} className="cadence-item" title={i.note}>
          <span>{i.label}</span>
          {i.left ? <span className="cadence-left">{i.left}명 남음</span> : <span className="cadence-done">완료</span>}
          <span className="cadence-bar"><span style={{ width: `${i.total ? Math.round(((i.total - i.left) / i.total) * 100) : 0}%` }} /></span>
        </Link>
      ))}
    </div>
  );
}
