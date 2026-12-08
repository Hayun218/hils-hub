'use client';
// 교육비 납입 증명서 (수납 → 청구 탭 아래, 회계 권한): 학생 + 해(1–12월) → 은행에 실제로 들어온 교육비로 한 장 인쇄 (연말정산 제출용).
// 계산은 lib/tuitionCert.ts. 양식은 학교 증명서(lib/certificates.ts printCert)와 같은 틀: 기관명 · 제목 · 표 · 증명 문장 · 날짜 · 직인 · 기관 정보.
import { useEffect, useState } from 'react';
import { financeOf, useHub } from '@/lib/store';
import { today as kstToday, won } from '@/lib/rules';
import { tuitionSummary } from '@/lib/tuitionCert';
import { getFile } from '@/lib/fileStore';
import { toast } from '@/lib/toast';
import type { SchoolInfo, Student } from '@/lib/types';
import { EmptyState } from './ui';

const esc = (x: string) => x.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const koDate = (d: string) => `${d.slice(0, 4)}년 ${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`;
const dataUrl = (b: Blob) => new Promise<string>(res => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.readAsDataURL(b); });

export default function TuitionCert() {
  const hub = useHub();
  const f = financeOf(hub);
  const thisYear = Number(kstToday().slice(0, 4));
  // 연말정산은 지난해 것을 1월에 낸다 → 1–2월이면 지난해가 기본
  const [year, setYear] = useState(Number(kstToday().slice(5, 7)) <= 2 ? thisYear - 1 : thisYear);
  const [sid, setSid] = useState('');
  const [seal, setSeal] = useState('');
  useEffect(() => { const id = hub.schoolInfo?.sealFileId; if (id) getFile(id).then(b => b && dataUrl(b).then(setSeal)).catch(() => {}); }, [hub.schoolInfo?.sealFileId]);
  const students = hub.students.filter(s => f.invoices.some(i => i.studentId === s.id)).sort((a, b) => a.name.localeCompare(b.name));
  const s = hub.students.find(x => x.id === sid);
  const sum = s ? tuitionSummary(f.invoices, f.bankTx, s.id, year) : null;

  return (
    <section className="tuition-cert">
      <h2>교육비 납입 증명서</h2>
      <p className="small muted">연말정산용입니다. 고른 해 1월 1일 – 12월 31일에 청구와 연결된 입금만 더합니다 (청구 달이 아니라 입금된 날 기준).</p>
      <div className="row">
        <select className="input" value={sid} onChange={e => setSid(e.target.value)} aria-label="학생"><option value="">학생</option>{students.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
        <select className="input" value={year} onChange={e => setYear(Number(e.target.value))} aria-label="해">{[thisYear, thisYear - 1, thisYear - 2].map(y => <option key={y} value={y}>{y}년</option>)}</select>
        {sum && <span className="summary-line"><span>납입 <b>{won(sum.total)}</b> · {sum.lines.length}건</span></span>}
        <button className="btn" disabled={!s || !sum?.total} onClick={() => s && sum && printTuition(hub.schoolInfo, s, sum, seal)}>인쇄</button>
      </div>
      {s && sum && !sum.total && <EmptyState size="sm">{year}년에 {s.name} 학생 청구로 들어온 입금이 없습니다.</EmptyState>}
    </section>
  );
}

function printTuition(info: SchoolInfo | undefined, s: Student, sum: ReturnType<typeof tuitionSummary>, seal: string) {
  const school: SchoolInfo = info || { name: '대안교육기관 HILS', address: '', phone: '', principal: '' };
  const w = window.open('', '_blank', 'width=820,height=1100');
  if (!w) { toast('팝업이 막혀 있습니다. 이 사이트의 팝업을 허용해 주세요.', 'error'); return; }
  const today = kstToday();
  const rows = sum.byMonth.map((v, m) => `<tr><td>${m + 1}월</td><td class="n">${v ? won(v) : '–'}</td></tr>`).join('');
  w.document.write(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>교육비납입증명서_${esc(s.name)}_${sum.year}</title>
<style>
@page { size: A4 portrait; margin: 18mm 18mm; }
* { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { font-family: 'Noto Sans KR', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif; color: #111; margin: 0; }
.org { text-align: center; font-size: 15px; margin: 24px 0 6px; letter-spacing: 0.05em; }
h1 { text-align: center; font-size: 30px; font-weight: 700; margin: 0 0 28px; letter-spacing: 0.1em; }
table { width: 100%; border-collapse: collapse; }
.main { font-size: 14px; }
.main th { width: 17%; background: #eef1f1; font-weight: 600; text-align: center; }
.main th, .main td { border: 1px solid #333; padding: 11px 14px; }
.months { font-size: 13px; margin-top: 14px; }
.months th { background: #eef1f1; font-weight: 600; }
.months th, .months td { border: 1px solid #333; padding: 7px 12px; }
.months td.n { text-align: right; }
.months tfoot td { font-weight: 700; }
.body { text-align: center; font-size: 16px; margin: 40px 0 22px; }
.date { text-align: center; font-size: 15px; margin: 0 0 32px; }
.sign { text-align: center; font-size: 22px; font-weight: 700; letter-spacing: 0.05em; }
.sign .seal { display: inline-block; position: relative; margin-left: 8px; font-size: 14px; font-weight: 400; color: #444; vertical-align: middle; }
.sign img { position: absolute; left: -10px; top: 50%; transform: translateY(-50%); width: 64px; height: 64px; object-fit: contain; opacity: 0.92; }
.foot { font-size: 12.5px; margin-top: 40px; }
.foot th { width: 17%; background: #f5f6f6; font-weight: 600; text-align: center; }
.foot th, .foot td { border: 1px solid #999; padding: 8px 12px; }
</style></head><body>
<div class="org">${esc(school.name)}</div>
<h1>교 육 비 납 입 증 명 서</h1>
<table class="main">
<tr><th>학생</th><td>${esc(s.name)}</td><th>출생연도</th><td>${s.birthYear}년</td></tr>
<tr><th>납입자</th><td>${esc(s.guardian || '')}</td><th>기간</th><td>${sum.year}. 1. 1. – ${sum.year}. 12. 31.</td></tr>
<tr><th>납입 합계</th><td colspan="3"><b>${won(sum.total)}</b></td></tr>
</table>
<table class="months"><thead><tr><th>달</th><th>납입 금액</th></tr></thead><tbody>${rows}</tbody>
<tfoot><tr><td>합계</td><td class="n">${won(sum.total)}</td></tr></tfoot></table>
<p class="body">위 금액을 교육비로 납입하였음을 증명합니다.</p>
<p class="date">${koDate(today)}</p>
<div class="sign">${esc(school.name)}<span class="seal">직인${seal ? `<img src="${seal}" alt="">` : ''}</span></div>
<table class="foot">
<tr><th>기관명</th><td>${esc(school.name)}${school.registration ? ` (등록번호 ${esc(school.registration)})` : ''}</td></tr>
<tr><th>주소</th><td>${esc(school.address)}</td></tr>
${school.phone ? `<tr><th>전화</th><td>${esc(school.phone)}</td></tr>` : ''}
</table>
<script>window.onload = () => setTimeout(() => window.print(), 200);</script>
</body></html>`);
  w.document.close();
}
