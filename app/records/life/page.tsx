'use client';
import Link from 'next/link';
import { Suspense, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { toast } from '@/lib/toast';
import { useHub } from '@/lib/store';
import { useAuth } from '@/lib/auth';
import { can } from '@/lib/permissions';
import { today, QUARTER_LABEL, accumulation, demeritsInQuarter, guidanceCount, lateDishes, meritsInQuarter, quarterOf, stageFor } from '@/lib/rules';
import LifePaper, { type Sheet } from '@/components/LifePaper';
import QuickMerit from '@/components/QuickMerit';
import type { StudentRecord } from '@/lib/types';
import { PageHead, ArtLink, Badge, FormLink, ListTabs } from '@/components/ui';

export default function LifePage() {
  return <Suspense><Life /></Suspense>;
}

function Life() {
  const hub = useHub();
  const auth = useAuth();
  const params = useSearchParams();
  const [sheet, setSheet] = useState<Sheet>(params.get('sheet') === 'incident' ? '생활·훈육 기록지' : '상점·벌점');
  const [flash, setFlash] = useState('');
  const [writing, setWriting] = useState(params.get('sheet') === 'incident' && !!params.get('student'));
  // 탭 셋 (check 목록 3 G-3): 기록(날짜순) · 학생별 누적 · 생활 · 훈육 기록지. 두 표를 나란히 두지 않는다
  const [byStudent, setByStudent] = useState(false);
  // 상점 · 벌점 입력 줄은 주요 버튼을 눌렀을 때만 (G-1). 학생 상세에서 오면 열려 있다
  const [adding] = useState(!!params.get('student') && params.get('sheet') !== 'incident');
  // 표 안 입력 줄(오더 U 묶음 3): 방금 기록한 줄을 잠깐 강조, 지도 사유가 생긴 학생은 면담 링크 한 줄
  const [fresh, setFresh] = useState('');
  const [incFor, setIncFor] = useState('');
  // 지운 줄은 그 자리에 "지웠습니다 · 되돌리기" 한 줄로 남긴다 (check U1 권장 1: 아래 줄 ×가 커서 밑으로 올라오지 않게, 키보드 포커스도 그 줄로)
  type Gone = { rec: StudentRecord; removed: StudentRecord[]; beforeId?: string };
  const [gone, setGone] = useState<Gone[]>([]);
  const undoBtn = useRef<HTMLButtonElement>(null);
  // 되돌린 뒤 포커스는 돌아온 줄의 × (check U2 권장 2)
  const restore = (g: Gone) => {
    hub.restoreRecords(g.removed, g.beforeId); setGone(xs => xs.filter(x => x.rec.id !== g.rec.id));
    window.setTimeout(() => document.querySelector<HTMLElement>(`tr[data-rec="${g.rec.id}"] .rec-del`)?.focus(), 50);
  };
  const del = (r: StudentRecord) => {
    const removed = hub.records.filter(x => x.id === r.id || x.data?.fromRecord === r.id);
    const ids = new Set(removed.map(x => x.id));
    const at = hub.records.findIndex(x => x.id === r.id);
    const beforeId = hub.records.slice(at + 1).find(x => !ids.has(x.id))?.id; // 원래 자리(다음 기록 앞)로 되돌리기 (권장 2)
    const g: Gone = { rec: r, removed, beforeId };
    hub.removeRecord(r.id);
    setGone(xs => [...xs, g]);
    // 지운 자리 줄이 같은 말을 하므로 알림은 띄우지 않는다(패턴 4-3, check U2 권장 1). 지도 사유도 같이 지웠으면 그 줄에 적는다
    
    requestAnimationFrame(() => undoBtn.current?.focus());
  };

  const q = quarterOf(today());
  const lastIncident = hub.records.filter(r => r.type === 'incident').at(-1); // 방금 쓴 지도 사유 (기록 순서상 마지막)
  const active = hub.students.filter(s => s.status === '재학');
  const seePrivate = can(auth.me, 'private');
  const mine = auth.me?.teacherId;
  const types = sheet === '상점·벌점' ? ['merit', 'demerit'] : ['incident'];
  const goneIds = new Set(gone.map(g => g.rec.id));
  // 지운 줄은 원래 자리(다음 기록 앞)에 끼워 넣어 같은 날짜 안 순서도 그대로
  const withGone = gone.reduce((list, g) => { const at = g.beforeId ? list.findIndex(r => r.id === g.beforeId) : -1; return at < 0 ? [...list, g.rec] : [...list.slice(0, at), g.rec, ...list.slice(at)]; }, hub.records.filter(r => !goneIds.has(r.id)));
  const recent = withGone.filter(r => types.includes(r.type))
    .filter(r => !r.private || seePrivate || (mine && r.author === mine))
    .sort((a, b) => b.date.localeCompare(a.date)).slice(0, 40);
  const summary = active.map(s => ({ s, m: meritsInQuarter(hub.records, s.id, q), d: demeritsInQuarter(hub.records, s.id, q), g: guidanceCount(hub.records, s.id) }))
    .filter(x => x.m || x.d || x.g).sort((a, b) => b.g - a.g || b.d - a.d);
  const dishes = lateDishes(hub.records, today());
  const name = (id: string) => hub.students.find(x => x.id === id)?.name;

  return (
    <div className="page wide flat">
      <PageHead
        title="생활 기록"
        desc={<>상점 · 벌점을 남깁니다. 벌점이 쿼터에 5점 쌓이면 지도 사유가 자동으로 생깁니다 <ArtLink no={33} /></>}
        // 상점 · 벌점은 머리 단추 없이 표 맨 위 "+ 상점 · 벌점" 줄에서 (check U1 반드시 1). 기록지는 종이 서식이라 머리 단추 그대로
        right={writing || sheet === '상점·벌점' ? undefined : <button className="btn primary" onClick={() => { setFlash(''); setWriting(true); }}>+ 생활·훈육 기록지</button>}
      />

      {!writing && <ListTabs
        items={[{ key: '기록' }, { key: '학생별 누적' }, { key: '생활·훈육 기록지' }]}
        value={sheet !== '상점·벌점' ? '생활·훈육 기록지' : byStudent ? '학생별 누적' : '기록'}
        onChange={v => { setSheet(v === '생활·훈육 기록지' ? '생활·훈육 기록지' : '상점·벌점'); setByStudent(v === '학생별 누적'); }}
      />}

      <p className="summary-line">
        {dishes.length > 0 && <span>오늘 저녁 설거지 <b>{dishes.length}</b>명 ({dishes.map(name).join(', ')})</span>}
        <span className={summary.some(x => x.g) ? 'over' : ''}>{QUARTER_LABEL[q]} 지도 사유 대상 <b>{summary.filter(x => x.g).length}</b>명</span>
        <span>{q}쿼터 상점 합계 <b>{summary.reduce((a, x) => a + x.m, 0)}</b>점</span>
      </p>

      {writing ? (
        <div className="paper-wrap">
          <div className="paper-top no-print">
            <button className="btn sm" onClick={() => setWriting(false)}>← 목록</button>
            {flash && <span className="callout gold small">{flash}</span>}
            {flash.includes('지도 사유를 기록했습니다') && lastIncident && (
              <Link className="btn sm primary" href={`/records/interviews?student=${lastIncident.studentId}&kind=지도`}>이 사유로 지도 면담 쓰기 (별지 8) →</Link>
            )}
          </div>
          <LifePaper sheet="생활·훈육 기록지" onSheet={() => {}} studentId={params.get('student') || undefined} onSaved={setFlash} />
        </div>
      ) : (
        <>
          {!byStudent && <div className="table-wrap">
            {sheet !== '상점·벌점' && <div className="toolbar"><FormLink no={4} label="빈 양식 (별지 4)" /></div>}
            {sheet === '상점·벌점' && incFor && <div className="callout gold small" style={{ marginBottom: 12 }}>{name(incFor)} 지도 사유가 생겼습니다. <Link href={`/records/interviews?student=${incFor}&kind=지도`}>지도 면담 쓰기 ›</Link></div>}
            {/* 칸 너비 고정: 입력 줄을 열어도 · 지운 자리 줄이 생겨도 머리가 움직이지 않게 (manager 13:50, 패턴 1-2) */}
            <table className="t t-fixed life-table">
              <colgroup><col className="c-date" /><col className="c-student" /><col className="c-kind" /><col /><col className="c-teacher" /><col className="c-act" /></colgroup>
              <thead><tr><th>날짜</th><th>학생</th><th>구분</th><th>내용</th><th>교사</th><th /></tr></thead>
              <tbody>
                {sheet === '상점·벌점' && <QuickMerit studentId={params.get('student') || undefined} initialOpen={adding}
                  onSaved={(id, inc) => { setFresh(id); setIncFor(inc || ''); window.setTimeout(() => setFresh(f => (f === id ? '' : f)), 2000); }} />}
                {recent.map(r => goneIds.has(r.id) ? (
                  <tr key={r.id} className="row-gone">
                    <td colSpan={5} className="small muted">{name(r.studentId)} · {r.title} 기록을 지웠습니다{(() => { const n = (gone.find(x => x.rec.id === r.id)?.removed.length || 1) - 1; return n ? ` (지도 사유 ${n}건 포함)` : ''; })()}</td>
                    <td className="num"><button ref={gone.at(-1)?.rec.id === r.id ? undoBtn : undefined} type="button" className="btn sm ghost" onClick={() => { const g = gone.find(x => x.rec.id === r.id); if (g) { restore(g); toast('되돌렸습니다', 'ok'); } }}>되돌리기</button></td>
                  </tr>
                ) : (
                  <tr key={r.id} data-rec={r.id} className={r.id === fresh ? 'row-new' : undefined}>
                    <td className="small date">{r.date}</td>
                    <td><Link href={`/students/${r.studentId}`}><b>{name(r.studentId)}</b></Link></td>
                    <td><Badge tone={r.type === 'merit' ? 'green' : r.type === 'demerit' ? 'orange' : 'red'}>{r.type === 'merit' ? `상점 +${r.data.points}` : r.type === 'demerit' ? `벌점 ${r.data.points}` : '지도 사유'}</Badge>{r.private && <> <Badge tone="line">비공개</Badge></>}</td>
                    <td className="small">{r.title}{r.data.action ? ` · ${r.data.action}` : ''}</td>
                    <td className="small">{hub.teacherName(r.author)}</td>
                    {/* 묻지 않고 지우고 되돌리기 (오더 U 패턴 5, check 1차 (4)). 이 벌점으로 생긴 지도 사유도 같이 지우고 같이 되돌린다 */}
                    <td className="num"><button className="rec-del" title="지우기" aria-label={`${name(r.studentId)} ${r.title} 지우기`} onClick={() => del(r)}>×</button></td>
                  </tr>
                ))}
                {recent.length === 0 && <tr><td colSpan={6} className="empty-cell">{sheet === '상점·벌점' ? '아직 상점 · 벌점 기록이 없습니다.' : '아직 생활 · 훈육 기록지가 없습니다.'}</td></tr>}
              </tbody>
            </table>
          </div>}

          {byStudent && <div className="table-wrap">
            <p className="tiny muted" style={{ margin: '0 0 8px' }}>{q}쿼터 누적과 결과 · 별표 8 제4호</p>
            <table className="t small">
              <thead><tr><th>이름</th><th className="num">상점</th><th className="num">벌점</th><th>결과</th></tr></thead>
              <tbody>
                {summary.map(({ s, m, d, g }) => {
                  const st = stageFor(g);
                  return (
                    <tr key={s.id}>
                      <td><Link href={`/students/${s.id}`}>{s.name}</Link></td>
                      <td className="num">{m || ''}</td>
                      <td className="num" style={{ color: d % 5 >= 3 ? 'var(--red)' : undefined }}>{d || ''}</td>
                      <td className="tiny">{st ? <Badge tone={st.step >= 3 ? 'red' : 'orange'}>{st.label}</Badge> : accumulation(m, d).demerit || (m ? '메릿마켓' : '')}</td>
                    </tr>
                  );
                })}
                {summary.length === 0 && <tr><td colSpan={4} className="empty-cell">이번 쿼터 상점 · 벌점이 쌓이면 학생별 합계가 여기에 나옵니다.</td></tr>}
              </tbody>
            </table>
          </div>}
        </>
      )}
    </div>
  );
}
