'use client';
// 학생 자료 (생활 · 기록, 오더 AB 2026-12-08): 학생별 독서록 · 발표 · 과제 보관. 예전 졸업 요건 화면의 "학생 기록" 탭을 따로 꺼냈다.
// 여기 쌓인 자료가 졸업 요건 현황(지표)에 자동 반영된다. ?student=<id>로 들어오면 그 학생(반도 그 학생 반으로)을 연다.
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useHub } from '@/lib/store';
import { PageHead, ClassFilter, FilterBar, PageLoading } from '@/components/ui';
import GradRecords from '@/components/GradRecords';
import GradBulkUpload from '@/components/GradBulkUpload';
import { readingLogDocx } from '@/lib/readingLog';
import { downloadBlob } from '@/lib/formDocx';

export default function MaterialsPage() {
  return <Suspense fallback={<PageLoading />}><Materials /></Suspense>;
}

function Materials() {
  const hub = useHub();
  const params = useSearchParams();
  const router = useRouter();
  const qs = params.get('student') || '';
  const [cls, setCls] = useState('콜링반');
  const [bulk, setBulk] = useState(false);
  const [more, setMore] = useState(false);
  useEffect(() => {
    const s = qs ? hub.students.find(x => x.id === qs) : undefined;
    if (s) setCls(s.classGroup || '전체');
  }, [qs, hub.students]);
  const students = hub.students.filter(s => s.status === '재학' && (cls === '전체' || s.classGroup === cls)).sort((a, b) => a.birthYear - b.birthYear || a.name.localeCompare(b.name));
  return (
    <div className="page wide flat">
      <PageHead
        title="학생 자료"
        right={<div className="more">
          <button className="btn icon" onClick={() => setMore(!more)} aria-label="더보기" aria-expanded={more}>⋯</button>
          {more && <div className="more-menu" onMouseLeave={() => setMore(false)} onClick={() => setMore(false)}>
            <button onClick={() => setBulk(true)}>여러 파일 한 번에 올리기</button>
            <button onClick={async () => downloadBlob(await readingLogDocx(), 'HILS_독서록_양식.docx')}>빈 독서록 양식 Word</button>
          </div>}
        </div>}
      />
      <FilterBar><ClassFilter value={cls} onChange={c => { setCls(c); if (qs) router.replace('/students/materials'); }} /></FilterBar>
      {bulk && <GradBulkUpload onClose={() => setBulk(false)} />}
      <GradRecords students={students} initial={students.some(s => s.id === qs) ? qs : undefined} />
    </div>
  );
}
