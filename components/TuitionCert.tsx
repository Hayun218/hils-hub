'use client';
// 교육비 납입 증명서 (학생 수납 상세 「교육비 납입 증명서」 구역, 회계 권한, B-64): 기간(시작 달 ~ 끝 달) · 납입자 → 발급(기록 + 인쇄) → 발급 기록에서 다시 인쇄.
// 계산은 lib/tuitionCert.ts. 양식은 학교 증명서(lib/certificates.ts printCert)와 같은 틀: 기관명 · 제목 · 표 · 증명 문장 · 날짜 · 직인 · 기관 정보.
import { useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth';
import { financeOf, useHub } from '@/lib/store';
import { today as kstToday, won } from '@/lib/rules';
import { defaultTuitionRange, rangeMonths, reprintPayer, rangeText, tuitionIssue, tuitionSummary, type TuitionRange, type TuitionSummary } from '@/lib/tuitionCert';
import { getFile } from '@/lib/fileStore';
import { toast } from '@/lib/toast';
import type { SchoolInfo, Student } from '@/lib/types';
import { EmptyState } from './ui';

const esc = (x: string) => x.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const koDate = (d: string) => `${d.slice(0, 4)}년 ${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`;
const monthLabel = (m: string) => `${m.slice(0, 4)}년 ${Number(m.slice(5, 7))}월`;
const rangeLabel = (r: TuitionRange) => (r.from === r.to ? monthLabel(r.from) : `${monthLabel(r.from)} – ${monthLabel(r.to)}`);
const dataUrl = (b: Blob) => new Promise<string>(res => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.readAsDataURL(b); });

export default function TuitionCert({ student: s }: { student: Student }) {
  const hub = useHub();
  const auth = useAuth();
  const f = financeOf(hub);
  const today = kstToday();
  const thisYear = Number(today.slice(0, 4));
  const [range, setRange] = useState<TuitionRange>(() => defaultTuitionRange(today));
  const [payer, setPayer] = useState(s.guardian || '');
  const [seal, setSeal] = useState('');
  useEffect(() => { const id = hub.schoolInfo?.sealFileId; if (id) getFile(id).then(b => b && dataUrl(b).then(setSeal)).catch(() => {}); }, [hub.schoolInfo?.sealFileId]);
  // 고를 수 있는 달: 지난 2년 1월 ~ 현재 달
  const months = rangeMonths({ from: `${thisYear - 2}-01`, to: today.slice(0, 7) });
  const options = [...new Set([...months, range.from, range.to])].sort().map(m => <option key={m} value={m}>{monthLabel(m)}</option>);
  const badRange = range.from > range.to;
  const sum = tuitionSummary(f.invoices, f.bankTx, s.id, range);
  const issues = f.tuitionCerts.filter(x => x.studentId === s.id).sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));

  const issue = () => {
    if (badRange || !sum.total) return;
    const p = payer.trim();
    const rec = tuitionIssue({ studentId: s.id, range, summary: sum, by: auth.me?.name || '', at: new Date().toISOString(), payer: p || undefined });
    if (!printTuition(hub.schoolInfo, s, sum, p, seal)) return;
    hub.updateFinance(x => ({ tuitionCerts: [...x.tuitionCerts, rec] }));
    toast(`${s.name} 학생 교육비 납입 증명서를 발급했습니다.`, 'ok');
  };
  const reprint = (id: string) => {
    const rec = issues.find(x => x.id === id);
    if (!rec) return;
    const again = tuitionSummary(f.invoices, f.bankTx, s.id, { from: rec.from, to: rec.to });
    if (!printTuition(hub.schoolInfo, s, again, reprintPayer(rec), seal)) return;
    if (again.total !== rec.total) toast(`발급 때 합계(${won(rec.total)})와 현재 합계(${won(again.total)})가 달라 현재 합계로 인쇄했습니다.`);
  };

  return (
    <>
      <div className="disc-form">
        <label className="field">시작 달<select className="input compact" value={range.from} onChange={e => setRange(r => ({ ...r, from: e.target.value }))}>{options}</select></label>
        <label className="field">끝 달<select className="input compact" value={range.to} onChange={e => setRange(r => ({ ...r, to: e.target.value }))}>{options}</select></label>
        <label className="field fin-reason">납입자<input className="input compact" value={payer} onChange={e => setPayer(e.target.value)} /></label>
        <button className="btn primary" disabled={badRange || !sum.total} onClick={issue}
          title={badRange ? '끝 달이 시작 달보다 앞입니다.' : !sum.total ? '기간 안에 청구로 들어온 입금이 없습니다.' : undefined}>발급</button>
      </div>
      {badRange ? <p className="field-err" role="alert">끝 달이 시작 달보다 앞입니다. 기간을 다시 골라 주세요.</p>
        : sum.total ? <p className="summary-line"><span>{rangeLabel(range)} 납입 <b>{won(sum.total)}</b> · {sum.lines.length}건</span></p>
        : <EmptyState size="sm">{rangeLabel(range)}에 청구로 들어온 입금이 없습니다.</EmptyState>}
      <h3>발급 기록</h3>
      {issues.length === 0 ? <p className="small muted">아직 발급 기록이 없습니다.</p> : (
        <div className="table-wrap"><table className="t rows-m"><thead><tr><th>발급일</th><th>기간</th><th className="num">합계</th><th>납입자</th><th>발급자</th><th /></tr></thead>
          <tbody>{issues.map(x => (
            <tr key={x.id}>
              <td>{kstToday(new Date(x.issuedAt))}</td>
              <td data-label="기간">{rangeLabel(x)}</td>
              <td className="num" data-label="합계">{won(x.total)}</td>
              <td data-label="납입자">{x.payer || '–'}</td>
              <td data-label="발급자">{x.issuedBy || '–'}</td>
              <td className="num"><button className="linklike small" onClick={() => reprint(x.id)}>다시 인쇄</button></td>
            </tr>
          ))}</tbody></table></div>
      )}
    </>
  );
}

/** 인쇄 창을 열었으면 true (팝업이 막히면 false) */
function printTuition(info: SchoolInfo | undefined, s: Student, sum: TuitionSummary, payer: string, seal: string): boolean {
  const school: SchoolInfo = info || { name: '대안교육기관 HILS', address: '', phone: '', principal: '' };
  const w = window.open('', '_blank', 'width=820,height=1100');
  if (!w) { toast('팝업이 막혀 있습니다. 이 사이트의 팝업을 허용해 주세요.', 'error'); return false; }
  const today = kstToday();
  const multiYear = sum.from.slice(0, 4) !== sum.to.slice(0, 4);
  const rows = sum.byMonth.map((v, i) => `<tr><td>${multiYear ? `${sum.months[i].slice(0, 4)}년 ` : ''}${Number(sum.months[i].slice(5, 7))}월</td><td class="n">${v ? won(v) : '–'}</td></tr>`).join('');
  w.document.write(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>교육비납입증명서_${esc(s.name)}_${sum.from}_${sum.to}</title>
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
<tr><th>납입자</th><td>${esc(payer)}</td><th>기간</th><td>${rangeText(sum)}</td></tr>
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
  return true;
}
