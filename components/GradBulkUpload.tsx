'use client';
// 여러 학생 파일 한 번에 올리기 (학생 자료 화면 "⋯", 오더 AB에서 졸업 요건 화면에서 옮김)
import { useState } from 'react';
import { useHub } from '@/lib/store';
import { today } from '@/lib/rules';
import { putFile } from '@/lib/fileStore';
import type { SubmissionKind } from '@/lib/types';
import CellInput from './CellInput';
import { toast } from '@/lib/toast';

const isPdf = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
const KINDS: SubmissionKind[] = ['독서록', '독서 보고서', '포트폴리오', '발표', '진로 탐색 보고서', '진로 계획서', '말씀·기도 노트', '프로젝트 결과물', '실적', '기타'];

interface Pending { file: File; studentId: string; kind: SubmissionKind; title: string }

/** 여러 학생 파일 한 번에 올리기: 파일 이름의 학생 이름으로 자동 연결 (예: 홍길동_어린왕자.pdf) */
export default function GradBulkUpload({ onClose }: { onClose: () => void }) {
  const hub = useHub();
  const [kind, setKind] = useState<SubmissionKind>('독서록');
  const [pending, setPending] = useState<Pending[]>([]);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState('');
  const all = hub.students.filter(s => s.status === '재학');

  const onFiles = (files: FileList | null) => {
    if (!files) return;
    const next: Pending[] = [...files].map(file => {
      const base = file.name.replace(/\.[^.]+$/, '');
      const s = [...all].sort((a, b) => b.name.length - a.name.length).find(x => base.includes(x.name));
      const title = (s ? base.replace(s.name, '') : base).replace(/^[\s_\-·.]+|[\s_\-·.]+$/g, '').replace(/[_]+/g, ' ') || base;
      return { file, studentId: s?.id || '', kind, title };
    });
    setPending(p => [...p, ...next]);
  };
  const save = async () => {
    setBusy(true);
    const bad = pending.filter(x => x.studentId && x.kind === '포트폴리오' && !isPdf(x.file));
    if (bad.length) { toast(`졸업 포트폴리오는 PDF로 올립니다: ${bad.map(b => b.file.name).join(', ')}`, 'error'); setBusy(false); return; }
    const ok = pending.filter(x => x.studentId);
    for (const p of ok) {
      const fileId = await putFile(p.file);
      hub.saveSubmission({ id: hub.newId('sub'), studentId: p.studentId, kind: p.kind, title: p.title, date: today(), fileId, fileName: p.file.name, by: 'teacher', ...(p.kind === '발표' ? { presentType: '기타 발표' as const } : {}) });
    }
    setPending(p => p.filter(x => !x.studentId));
    setDone(`${ok.length}개를 학생 자료에 넣었습니다`);
    setBusy(false);
  };

  return (
    <div className="card bulk-card">
      <div className="row">
        <select className="input" value={kind} onChange={e => setKind(e.target.value as SubmissionKind)} aria-label="종류">{KINDS.map(k => <option key={k}>{k}</option>)}</select>
        <label className="btn" style={{ cursor: 'pointer' }}>파일 고르기 (여러 개)<input type="file" multiple hidden onChange={e => { onFiles(e.target.files); e.target.value = ''; }} /></label>
        <span className="tiny muted" style={{ flex: 1 }}>파일 이름에 학생 이름을 넣으면 자동으로 맞춥니다 (예: 홍길동_어린왕자.pdf → 홍길동, 「어린왕자」)</span>
        <button className="btn sm" onClick={onClose}>닫기</button>
      </div>
      {done && <p className="small" style={{ color: 'var(--brand)', margin: '8px 0 0' }}>{done}</p>}
      {pending.length > 0 && (
        <>
          <div className="table-wrap" style={{ marginTop: 10 }}><table className="t small">
            <thead><tr><th>파일</th><th>학생</th><th>종류</th><th>제목 (독서록은 책 제목)</th><th /></tr></thead>
            <tbody>
              {pending.map((p, i) => (
                <tr key={i}>
                  <td className="tiny">{p.file.name}{p.kind === '포트폴리오' && !isPdf(p.file) && <div style={{ color: 'var(--red)' }}>PDF만 올릴 수 있습니다</div>}</td>
                  <td><select className={`input compact${p.studentId ? '' : ' empty'}`} value={p.studentId} onChange={e => setPending(pending.map((x, j) => (j === i ? { ...x, studentId: e.target.value } : x)))} aria-label="학생"><option value="">학생 선택</option>{all.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></td>
                  <td><select className="input compact" value={p.kind} onChange={e => setPending(pending.map((x, j) => (j === i ? { ...x, kind: e.target.value as SubmissionKind } : x)))} aria-label="종류">{KINDS.map(k => <option key={k}>{k}</option>)}</select></td>
                  <td><CellInput className="input compact" style={{ width: '100%' }} value={p.title} onChange={e => setPending(pending.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))} aria-label="제목" /></td>
                  <td><button className="btn sm" onClick={() => setPending(pending.filter((_, j) => j !== i))}>제외</button></td>
                </tr>
              ))}
            </tbody>
          </table></div>
          <div className="row" style={{ justifyContent: 'flex-end', marginTop: 8 }}>
            {pending.some(p => !p.studentId) && <span className="tiny muted">학생을 고르지 않은 파일은 남겨 둡니다</span>}
            <button className="btn primary" onClick={save} disabled={busy || !pending.some(p => p.studentId)}>{busy ? '올리는 중…' : `${pending.filter(p => p.studentId).length}개 저장`}</button>
          </div>
        </>
      )}
    </div>
  );
}

