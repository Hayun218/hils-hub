'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FORMS } from '@/lib/forms';
import { useHub } from '@/lib/store';
import { PageHead, ArtLink, Badge } from '@/components/ui';
import { rowLink } from '@/components/ui';

export default function FormsPage() {
  const hub = useHub();
  const router = useRouter();
  const count = (no: number) => hub.forms.filter(f => f.formNo === no).length;
  return (
    <div className="page flat">
      <PageHead
        title="별지 서식"
      />
      <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
        <table className="t m-rows">
          <thead>
            <tr><th style={{ width: 70 }}>번호</th><th>서식</th><th>근거</th><th>작성 시점</th><th>작성자</th><th className="num">기록</th><th /><th /></tr>
          </thead>
          <tbody>
            {FORMS.map(f => (
              <tr key={f.no} {...rowLink(() => router.push(`/forms/${f.no}`))}>
                <td className="muted m-end">별지 {f.no}</td>
                <td className="m-main">
                  <b>{f.title}</b>
                  {f.privateForm && <> <Badge tone="line">비공개</Badge></>}
                </td>
                <td className="m-hide"><div className="row" style={{ gap: 4 }}>{f.articles.map(a => <ArtLink key={a} no={a} />)}</div></td>
                <td className="small form-when">{f.when}</td>
                <td className="small">{f.writer}</td>
                <td className="num" data-label="기록">{count(f.no) || ''}</td>
                <td className="m-hide" style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
                  <Link className="btn sm" href={`/forms/${f.no}?new=1`}>작성</Link>
                </td>
                <td className="chev" aria-hidden>›</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="tiny muted">서식 원문은 학칙과 함께 관리합니다 (content/forms). 원문을 고치면 입력 화면과 Word 파일이 함께 바뀝니다.</p>
    </div>
  );
}
