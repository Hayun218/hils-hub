'use client';
// 학생 명단 내보내기: 지금 보는 목록(상태·반·검색 거르기 그대로)을 엑셀(.xlsx) · 이미지(.png) · 인쇄(PDF)로.
// 열은 골라서 넣는다. 보호자·연락처는 개인정보라 기본으로 빼 둔다.
import { useMemo, useState } from 'react';
import { backdropClose } from './ui';
import { useHub } from '@/lib/store';
import { HOMEROOM_ON } from '@/lib/homeroom';
import { today, schoolYear, age, gradeLabel } from '@/lib/rules';
import { downloadBlob } from '@/lib/formDocx';
import { xlsxBlob } from '@/lib/xlsx';
import { tablePng } from '@/lib/tableImage';
import type { Student } from '@/lib/types';
import { toast } from '@/lib/toast';

type Col = { key: string; label: string; width: number; get: (s: Student, i: number) => string | number; on?: boolean; private?: boolean; center?: boolean };
const CLASS_ORDER = ['어니스트반', '드림반', '콜링반'];

export default function RosterExport({ students, onClose }: { students: Student[]; onClose: () => void }) {
  const hub = useHub();
  const COLS: Col[] = useMemo(() => [
    { key: 'no', label: '번호', width: 6, get: (_, i) => i + 1, on: true, center: true },
    { key: 'name', label: '이름', width: 10, get: s => s.name, on: true },
    { key: 'class', label: '반', width: 11, get: s => s.classGroup || s.schoolLevel, on: true },
    { key: 'grade', label: '학년', width: 7, get: s => gradeLabel(s.birthYear), on: true, center: true },
    { key: 'age', label: '나이', width: 6, get: s => `${age(s.birthYear)}세`, center: true },
    { key: 'gender', label: '성별', width: 6, get: s => s.gender || '', on: true, center: true },
    ...(HOMEROOM_ON ? [{ key: 'homeroom', label: '담임', width: 9, get: (s: Student) => (s.homeroom ? hub.teacherName(s.homeroom) : ''), on: true }] : []),
    { key: 'boarding', label: '기숙', width: 7, get: s => (s.boarding ? '기숙' : '통학'), on: true, center: true },
    { key: 'status', label: '상태', width: 8, get: s => s.status, center: true },
    { key: 'en', label: '영어 레벨', width: 9, get: s => s.enLevel || '', center: true },
    { key: 'math', label: '수학 레벨', width: 9, get: s => s.mathLevel || '', center: true },
    { key: 'guardian', label: '보호자', width: 9, get: s => s.guardian || '', private: true },
    { key: 'phone', label: '보호자 연락처', width: 15, get: s => s.guardianPhone || '', private: true },
    { key: 'note', label: '비고', width: 24, get: s => s.note || '' },
    { key: 'blank', label: '확인', width: 8, get: () => '', center: true },
  ], [hub]);
  const [on, setOn] = useState<Record<string, boolean>>(() => Object.fromEntries(COLS.map(c => [c.key, !!c.on])));
  const [title, setTitle] = useState(`${schoolYear()}학년도 학생 명단`);
  const [busy, setBusy] = useState('');
  const cols = COLS.filter(c => on[c.key]);
  // 반 순서 → 학년 → 이름
  const list = [...students].sort((a, b) => {
    const ca = CLASS_ORDER.indexOf(a.classGroup || ''), cb = CLASS_ORDER.indexOf(b.classGroup || '');
    return (ca < 0 ? 9 : ca) - (cb < 0 ? 9 : cb) || b.birthYear - a.birthYear || a.name.localeCompare(b.name);
  });
  const rows = list.map((s, i) => cols.map(c => c.get(s, i)));
  const subtitle = `${today()} 기준 · ${list.length}명`;
  const file = `${title.replace(/[\\/:*?"<>|]/g, '').trim() || '학생 명단'}_${today()}`;
  const hasPrivate = cols.some(c => c.private);

  const excel = async () => {
    setBusy('엑셀');
    downloadBlob(await xlsxBlob({ sheet: '명단', title, subtitle, header: cols.map(c => c.label), rows, widths: cols.map(c => c.width), center: cols.map(c => !!c.center) }), `${file}.xlsx`);
    setBusy('');
  };
  const image = async () => {
    setBusy('이미지');
    downloadBlob(await tablePng({ title, subtitle, header: cols.map(c => c.label), rows: rows.map(r => r.map(String)), align: cols.map(c => (c.center ? 'center' : 'left')) }), `${file}.png`);
    setBusy('');
  };
  const print = () => {
    const w = window.open('', '_blank', 'width=900,height=1000');
    if (!w) { toast('팝업이 막혀 있습니다. 이 사이트의 팝업을 허용해 주세요.', 'error'); return; }
    const esc = (v: string | number) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;');
    w.document.write(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(file)}</title>
<style>
@page { size: A4 portrait; margin: 14mm; }
body { font-family: 'Pretendard Variable', Pretendard, 'Noto Sans KR', 'Apple SD Gothic Neo', sans-serif; color: #171719; margin: 0; }
h1 { font-size: 20px; color: #124046; margin: 0 0 4px; }
p { font-size: 12px; color: #70737c; margin: 0 0 14px; }
table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
th { background: #e7ecec; color: #124046; font-weight: 700; padding: 7px 8px; border: 1px solid #c2c4c8; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
td { padding: 6px 8px; border: 1px solid #c2c4c8; }
td.c, th.c { text-align: center; }
tr { break-inside: avoid; }
</style></head><body>
<h1>${esc(title)}</h1><p>${esc(subtitle)}</p>
<table><thead><tr>${cols.map(c => `<th class="${c.center ? 'c' : ''}">${esc(c.label)}</th>`).join('')}</tr></thead>
<tbody>${rows.map(r => `<tr>${r.map((v, i) => `<td class="${cols[i].center ? 'c' : ''}">${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table>
<script>window.onload = () => { window.print(); };</script>
</body></html>`);
    w.document.close();
  };

  return (
    <div className="modal-bg" onClick={backdropClose(onClose)}>
      <div className="modal wide" onClick={e => e.stopPropagation()}>
        <h2>명단 내보내기</h2>
        <p className="small muted" style={{ marginTop: 0 }}>지금 보는 목록 {list.length}명 (상태·반·검색 거르기 그대로) · 반 → 학년 → 이름 순</p>

        <label className="field" style={{ marginTop: 16 }}>제목<input value={title} onChange={e => setTitle(e.target.value)} /></label>

        <div className="export-cols">
          <span className="filter-label">넣을 열</span>
          {COLS.map(c => (
            <label key={c.key} className={`export-col${on[c.key] ? ' on' : ''}`}>
              <input type="checkbox" checked={on[c.key]} onChange={e => setOn({ ...on, [c.key]: e.target.checked })} />
              {c.label}{c.private && <span className="export-private">개인정보</span>}
            </label>
          ))}
        </div>
        {hasPrivate && <p className="small" style={{ color: 'var(--tone-caution-fg)', margin: '4px 0 0' }}>보호자 정보가 들어갑니다. 파일을 학교 밖으로 보내지 마세요.</p>}

        <div className="export-preview">
          <table className="t small">
            <thead><tr>{cols.map(c => <th key={c.key} style={c.center ? { textAlign: 'center' } : undefined}>{c.label}</th>)}</tr></thead>
            <tbody>{rows.slice(0, 6).map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j} style={cols[j].center ? { textAlign: 'center' } : undefined}>{v}</td>)}</tr>)}</tbody>
          </table>
          {rows.length > 6 && <p className="tiny muted" style={{ margin: '6px 0 0' }}>… 외 {rows.length - 6}명</p>}
        </div>

        <div className="row modal-btns" style={{ justifyContent: 'flex-end', marginTop: 18 }}>
          <button className="btn" onClick={onClose}>닫기</button>
          <button className="btn" onClick={print} disabled={!cols.length}>인쇄 · PDF</button>
          <button className="btn" onClick={image} disabled={!cols.length || !!busy}>{busy === '이미지' ? '만드는 중…' : '이미지 (PNG)'}</button>
          <button className="btn primary" onClick={excel} disabled={!cols.length || !!busy}>{busy === '엑셀' ? '만드는 중…' : '엑셀 (.xlsx)'}</button>
        </div>
      </div>
    </div>
  );
}
