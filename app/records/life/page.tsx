'use client';
import Link from 'next/link';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { toast } from '@/lib/toast';
import { useHub } from '@/lib/store';
import { useAuth } from '@/lib/auth';
import { can } from '@/lib/permissions';
import { DEMO_TODAY, QUARTER_LABEL, accumulation, demeritsInQuarter, guidanceCount, lateDishes, meritsInQuarter, quarterOf, stageFor } from '@/lib/rules';
import LifePaper, { type Sheet } from '@/components/LifePaper';
import QuickMerit from '@/components/QuickMerit';
import { PageHead, ArtLink, Badge, FormLink } from '@/components/ui';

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
  const q = quarterOf(DEMO_TODAY);
  const lastIncident = hub.records.filter(r => r.type === 'incident').at(-1); // 방금 쓴 지도 사유 (기록 순서상 마지막)
  const active = hub.students.filter(s => s.status === '재학');
  const seePrivate = can(auth.me, 'private');
  const mine = auth.me?.teacherId;
  const types = sheet === '상점·벌점' ? ['merit', 'demerit'] : ['incident'];
  const recent = hub.records.filter(r => types.includes(r.type))
    .filter(r => !r.private || seePrivate || (mine && r.author === mine))
    .sort((a, b) => b.date.localeCompare(a.date)).slice(0, 40);
  const summary = active.map(s => ({ s, m: meritsInQuarter(hub.records, s.id, q), d: demeritsInQuarter(hub.records, s.id, q), g: guidanceCount(hub.records, s.id) }))
    .filter(x => x.m || x.d || x.g).sort((a, b) => b.g - a.g || b.d - a.d);
  const dishes = lateDishes(hub.records, DEMO_TODAY);
  const name = (id: string) => hub.students.find(x => x.id === id)?.name;

  return (
    <div className="page wide flat">
      <PageHead
        title="생활 기록"
        desc={<>벌점이 쿼터에 5점 쌓이거나 제32조 행동이면 지도 사유가 자동으로 생깁니다. <ArtLink no={31} /> <ArtLink no={33} /></>}
        right={<FormLink no={4} label="별지 4 양식" />}
      />

      <p className="summary-line">
        <span>오늘 저녁 설거지 <b>{dishes.length}</b>명{dishes.length ? ` (${dishes.map(name).join(', ')})` : ''}</span>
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
        <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 1.4fr) minmax(0, 1fr)', alignItems: 'start' }}>
          <div className="card" style={{ padding: 0 }}>
            <div className="spread toolbar">
              <div className="tabs sm" style={{ marginBottom: 0, borderBottom: 0 }}>{(['상점·벌점', '생활·훈육 기록지'] as Sheet[]).map(x => <button key={x} className={sheet === x ? 'on' : ''} onClick={() => setSheet(x)}>{x === '생활·훈육 기록지' ? '생활·훈육 기록지 (별지 4)' : x}</button>)}</div>
              {sheet !== '상점·벌점' && <button className="btn primary" onClick={() => { setFlash(''); setWriting(true); }}>+ 생활·훈육 기록지</button>}
            </div>
            {sheet === '상점·벌점' && <div style={{ padding: '0 0 12px' }}><QuickMerit onSaved={setFlash} studentId={params.get('student') || undefined} />{flash && <div className="callout gold small" style={{ marginTop: 8 }}>{flash}{/지도 사유 \d+건이 생겼습니다/.test(flash) && (() => { const sid = hub.records.filter(r => r.type === 'incident').slice(-1)[0]?.studentId; return sid ? <> <Link href={`/records/interviews?student=${sid}&kind=지도`}>지도 면담 쓰기 ›</Link></> : null; })()}</div>}</div>}
            <table className="t">
              <thead><tr><th>날짜</th><th>학생</th><th>구분</th><th>내용</th><th>교사</th><th /></tr></thead>
              <tbody>
                {recent.map(r => (
                  <tr key={r.id}>
                    <td className="small">{r.date}</td>
                    <td><Link href={`/students/${r.studentId}`}><b>{name(r.studentId)}</b></Link></td>
                    <td><Badge tone={r.type === 'merit' ? 'green' : r.type === 'demerit' ? 'orange' : 'red'}>{r.type === 'merit' ? `상점 +${r.data.points}` : r.type === 'demerit' ? `벌점 ${r.data.points}` : '지도 사유'}</Badge>{r.private && <> <Badge tone="line">비공개</Badge></>}</td>
                    <td className="small">{r.title}{r.data.action ? ` · ${r.data.action}` : ''}</td>
                    <td className="small">{hub.teacherName(r.author)}</td>
                    <td className="num"><button className="btn sm ghost-danger" onClick={() => {
                      const linked = hub.records.filter(x => x.data?.fromRecord === r.id).length;
                      if (!confirm(`${name(r.studentId)} · ${r.title} 기록을 지울까요?${linked ? `\n이 벌점으로 생긴 지도 사유 ${linked}건도 같이 지웁니다.` : ''}`)) return;
                      hub.removeRecord(r.id); toast('기록을 지웠습니다', 'ok');
                    }}>지우기</button></td>
                  </tr>
                ))}
                {recent.length === 0 && <tr><td colSpan={6} className="empty-cell">아직 상점 · 벌점 기록이 없습니다. 위에서 학생과 항목을 골라 남기세요.</td></tr>}
              </tbody>
            </table>
          </div>

          <div className="card" style={{ padding: 0 }}>
            <div style={{ padding: '0 0 4px' }}><h3 style={{ margin: 0 }}>{q}쿼터 누적과 결과 <span className="tiny muted">별표 8 제4호</span></h3></div>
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
          </div>
        </div>
      )}
    </div>
  );
}
