// 기록 묶음(ZIP)에 넣는 서식 문서(Word). 출석부·성적표·면담 일지·생활 기록·검정고시·졸업 지표·학생 정보.
// 학교 원본 양식이 정해진 것(학습 진도 보고서, 입학 서류)은 여기서 만들지 않는다.
import { AlignmentType, BorderStyle, Document, Packer, Paragraph, ShadingType, Table, TableCell, TextRun, WidthType } from 'docx';
import { bodyWidth, fitTable, spans } from './docxTable';
import type { DiagnosticExam, GedExam, GradeSheet, HubState, InterviewRequest, QuarterKpi, Student, StudentRecord } from './types';
import { reflectionSubmitted } from './quarterReflection';
import { readFromRequest } from './interviewRequest';
import { achievement, currentOf, quarterRate } from './quarterKpi';
import { GRAD_ITEMS, TRACK_LABEL, gradStatus, itemsOf, trackOf } from './graduation';
import { gradeLabel, today } from './rules';
import { interviewLabel, readInterview } from './interviewKind';
import { HOMEROOM_ON, hrText } from './homeroom.ts';

const F = 'Malgun Gothic';
const line = { style: BorderStyle.SINGLE, size: 6, color: '333333' };
const borders = { top: line, bottom: line, left: line, right: line };
const p = (t: string, o: { bold?: boolean; size?: number; center?: boolean; color?: string } = {}) =>
  new Paragraph({ alignment: o.center ? AlignmentType.CENTER : AlignmentType.LEFT, spacing: { after: 40 }, children: [new TextRun({ text: t, font: F, bold: o.bold, size: o.size ?? 19, color: o.color })] });
const cell = (t: string, head: boolean, width: { size: number; type: typeof WidthType.DXA }) => new TableCell({
  borders, width, shading: head ? { type: ShadingType.CLEAR, color: 'auto', fill: 'F2F2F2' } : undefined,
  children: (t || ' ').split('\n').map(x => p(x, { bold: head })),
});
/** 첫 행이 머리행인 표. side=true면 첫 열이 머리칸. 열 너비는 글 길이로 나눈다(docxTable, 오더 Z) */
const BODY = bodyWidth(900);
const table = (rows: string[][], side = false, widths?: number[]) =>
  fitTable(spans(rows), BODY, (c, ri, ci, width) => cell(c.text, side ? ci === 0 : ri === 0, width), side ? 0 : 1, widths);
const h = (t: string) => new Paragraph({ spacing: { before: 220, after: 80 }, children: [new TextRun({ text: t, font: F, bold: true, size: 22 })] });
const title = (t: string, sub: string) => [p(t, { bold: true, size: 32, center: true }), p(sub, { center: true, size: 18, color: '555555' })];
const doc = (children: (Paragraph | Table)[]) => Packer.toBlob(new Document({ sections: [{ properties: { page: { margin: { top: 900, bottom: 900, left: 900, right: 900 } } }, children }] }));
const DOW = ['일', '월', '화', '수', '목', '금', '토'];

export function studentInfoDocx(s: Student, tname: (id: string) => string) {
  return doc([
    ...title('학 생 정 보', `HILS · ${today()} 기준`),
    table([
      ['이름', s.name], ['출생 연도', `${s.birthYear} (${gradeLabel(s.birthYear)})`], ['반', s.classGroup || s.schoolLevel], ['성별', s.gender || ''],
      ...(HOMEROOM_ON ? [['담임', tname(s.homeroom)]] : []), ['입학일', s.admittedAt || ''], ['상태', `${s.status}${s.leaveType ? ` · ${s.leaveType}` : ''}`],
      ['상태 변경일', s.statusDate || ''], ['사유', s.statusReason || ''], ['영어·수학 레벨', `${s.enLevel || '-'} / ${s.mathLevel || '-'}`],
      ['보호자', `${s.guardian} ${s.guardianPhone}`], ['기록 동의', s.consent ? '예 (제28조 제4항)' : '아니오'], ['비고', s.note || ''],
    ], true),
  ]);
}

/** 출석부: 학년도 한 해, 달마다 표 + 합계 */
export function attendanceDocx(s: Student, year: string, days: [string, { status: string; note?: string }][]) {
  const count = (st: string) => days.filter(([, v]) => v.status === st).length;
  const months = [...new Set(days.map(([d]) => d.slice(5, 7)))];
  return doc([
    ...title('출 석 부', `${year}학년도 · ${s.name} (${s.classGroup || s.schoolLevel})`),
    table([['기록일수', '출석', '결석', '지각', '조퇴', '외출'], [String(days.length), String(count('출석')), String(count('결석')), String(count('지각')), String(count('조퇴')), String(count('외출'))]]),
    ...months.flatMap(m => [
      h(`${Number(m)}월`),
      table([['날짜', '요일', '출결', '사유'], ...days.filter(([d]) => d.slice(5, 7) === m).map(([d, v]) => [d, DOW[new Date(d).getDay()], v.status, v.note || ''])]),
    ]),
  ]);
}

/** 성적표: 학년도 한 해의 평가 */
export function gradesDocx(s: Student, year: string, sheets: GradeSheet[]) {
  const kinds = [...new Set(sheets.map(g => g.kind))];
  return doc([
    ...title('성 적 표', `${year}학년도 · ${s.name} (${s.classGroup || s.schoolLevel})`),
    ...kinds.flatMap(k => [
      h(k),
      table([['날짜', '과목', '평가', '점수', '만점'], ...sheets.filter(g => g.kind === k).sort((a, b) => a.date.localeCompare(b.date))
        .map(g => [g.date, g.subject, g.title, g.columns.map(c => `${g.columns.length > 1 ? `${c} ` : ''}${g.scores[s.id]?.[c] ?? ''}`).join(' / '), g.max ? String(g.max) : ''])]),
    ]),
  ]);
}

/** 쿼터 KPI (묶음 K5): 그 학년도 장을 쿼터마다 표 하나 — 종류 · KPI · 측정 방법 · 출발 · 최종 · 목표 · 달성, 아래 쿼터 달성 · 발표 평가 · 상태 */
/** 쿼터 KPI + 쿼터 돌아보기 (오더 Q 7장): 쿼터마다 KPI 표 아래 "돌아보기"(KPI별 서술 · 잘한 것 · 어려웠던 것 · 다음 쿼터 · 교사 피드백 · 확정).
 *  KPI 장이 없는 쿼터도 돌아보기가 제출됐으면 구역을 만든다. 쓰는 중(제출 전) 돌아보기는 넣지 않는다. 묻고 싶은 것 · 진단평가 신청은 면담 쪽 글이라 넣지 않는다 */
export function kpiDocx(s: Student, year: string, sheets: QuarterKpi[], current: string, reflections: InterviewRequest[] = [], tname: (id: string) => string = id => id) {
  // 쿼터 제목은 화면 말로: 승인 = 진행 중(지난 쿼터면 마감 안 함), 마감 제출 = 발표 평가 대기
  const word = (k: QuarterKpi) => k.status === '승인' ? (k.period < current ? '마감 안 함' : '진행 중') : k.status === '마감 제출' ? '평가 대기' : k.status === '검토 대기' ? '승인 대기' : k.status === '돌려받음' ? '반려' : k.status;
  const pct = (r: number | null) => (r === null ? '' : `${Math.round(r * 100)}%`);
  const refl = reflections.filter(r => r.studentId === s.id && r.kind === '자기 평가' && r.period.startsWith(year) && reflectionSubmitted(r));
  const periods = [...new Set([...sheets.map(k => k.period), ...refl.map(r => r.period)])].sort();
  const reflBlock = (r: InterviewRequest, k?: QuarterKpi) => {
    const rows: string[][] = [
      ...Object.entries(r.kpiNotes || {}).map(([id, t]) => [k?.items.find(x => x.id === id)?.name || '목표', t]),
      ...(r.good ? [['잘한 것', r.good]] : []), ...(r.hard ? [['어려웠던 것', r.hard]] : []), ...(r.next ? [['다음 쿼터에 바꿀 것', r.next]] : []),
      ...(r.feedback ? [['교사 피드백', `${r.feedback}${r.feedbackBy ? ` (${tname(r.feedbackBy)})` : ''}`]] : []),
      ['확정', r.confirmedAt ? `${r.confirmedAt.slice(0, 10)}${r.confirmedBy ? ` · ${tname(r.confirmedBy)}` : ''}` : '확정 전'],
      ...(r.writtenBy ? [['적은 사람', `${hrText('담임이', '교사가')} 받아 적음 (${tname(r.writtenBy)})`]] : []),
    ];
    return [p('돌아보기'), table(rows, true)];
  };
  return doc([
    ...title('쿼 터  K P I', `${year}학년도 · ${s.name} (${s.classGroup || s.schoolLevel})`),
    ...periods.flatMap(per => {
      const k = sheets.find(x => x.period === per);
      const r = refl.find(x => x.period === per);
      return [
        h(`${Number(per.slice(-1))}쿼터${k ? ` · ${word(k)}` : ' · 목표 없음'}`),
        ...(k ? [
          table([['종류', '목표', '측정 방법', '시작', '최종', '목표 값', '달성'], ...k.items.map(x => [x.kind, x.name, x.measure, String(x.start), currentOf(x) === null ? '최종 값 없음' : String(currentOf(x)), `${x.target} ${x.unit}`, currentOf(x) === null ? '0%' : pct(achievement(x))])]),
          p(`쿼터 달성 ${pct(quarterRate(k)) || '–'}${k.presentation ? ` · 발표 평가 ${k.presentation.grade}${k.presentation.note ? ` (${k.presentation.note})` : ''}` : ''}`),
        ] : []),
        ...(r ? reflBlock(r, k) : []),
      ];
    }),
  ]);
}

const LABEL: Record<string, string> = {
  kind: '면담 종류', step: '단계', subject: '과목', place: '장소', summary: '면담 내용', story: '학생의 이야기', guidance: '지도 내용',
  promise: '약속', follow: '후속 조치', reason: '사유', points: '점수', area: '영역', action: '조치', note: '비고', level: '레벨', from: '이전', to: '이후',
};
const fields = (r: StudentRecord) => Object.entries(r.data).filter(([, v]) => v !== '' && v !== undefined).map(([k, v]) => [LABEL[k] || k, String(v)]);
/** 면담: 종류 · 신청자 · 주제는 지금 규칙으로 한 줄(예전 "학습" → 신청 · 교과), 학생이 보낸 글(data.fromRequest)은 읽을 수 있게 풀어서, 나머지 칸은 그대로 */
const interviewFields = (r: StudentRecord) => {
  const f = readFromRequest(r.data);
  const sent = f ? [['학생이 보낸 글', [f.good && `잘한 것: ${f.good}`, f.hard && `어려웠던 것: ${f.hard}`, f.next && `다음 쿼터에 바꿀 것: ${f.next}`, f.ask && `${f.kind === '면담 신청' ? '이야기하고 싶은 것' : '정기 면담 때 나눌 이야기'}: ${f.ask}`, f.wantDiagnosis && `진단평가 재응시 요청: ${f.wantDiagnosis}`].filter(Boolean).join('\n')]] : [];
  return [['면담 종류', interviewLabel(readInterview(r.data))], ...fields(r).filter(([k]) => !['면담 종류', 'topics', 'requester', 'fromRequest'].includes(k)), ...sent];
};

/** 면담 일지 한 건 (별지 8 항목) */
export function interviewDocx(s: Student, r: StudentRecord, tname: (id: string) => string) {
  return doc([
    ...title('면 담 일 지', `별지 8 · ${r.private ? '비공개 기록 (제38조)' : 'HILS'}`),
    table([['학생', `${s.name} (${s.classGroup || s.schoolLevel})`], ['날짜', r.date], ['면담 교사', tname(r.author)], ['제목', r.title], ...interviewFields(r)], true),
  ]);
}

/** 생활 기록 (상점·벌점·레벨·진단·독서·지도 사유): 한 해를 표 하나로 */
export function lifeDocx(s: Student, year: string, recs: StudentRecord[], tname: (id: string) => string, label = '생 활 기 록') {
  const TYPE: Record<string, string> = { merit: '상점', demerit: '벌점', level: '레벨', diagnosis: '진단', reading: '독서', incident: '지도 사유', interview: '면담' };
  const merit = recs.filter(r => r.type === 'merit').reduce((a, r) => a + (Number(r.data.points) || 0), 0);
  const demerit = recs.filter(r => r.type === 'demerit').reduce((a, r) => a + (Number(r.data.points) || 0), 0);
  return doc([
    ...title(label, `${year}학년도 · ${s.name} (${s.classGroup || s.schoolLevel})`),
    table([['상점 합계', '벌점 합계', '기록 수'], [String(merit), String(demerit), String(recs.length)]]),
    h('기록'),
    table([['날짜', '종류', '내용', '세부', '교사'], ...recs.map(r => [r.date, TYPE[r.type] || r.type, r.title, fields(r).map(([k, v]) => `${k}: ${v}`).join('\n'), tname(r.author)])]),
  ]);
}

export function gedDocx(s: Student, exams: GedExam[]) {
  return doc([
    ...title('검정고시 응시 기록', s.name),
    ...(['초졸', '중졸', '고졸'] as const).filter(l => exams.some(e => e.level === l)).flatMap(l => {
      const list = exams.filter(e => e.level === l).sort((a, b) => a.date.localeCompare(b.date));
      const subs = [...new Set(list.flatMap(e => Object.keys(e.scores)))];
      return [h(`${l} 검정고시`), table([['회차', '시험일', ...subs, '결과', '선택 과목'], ...list.map(e => [e.round, e.date, ...subs.map(k => e.scores[k] || ''), e.status, e.electives || ''])])];
    }),
  ]);
}

export function gradDocx(hub: HubState, s: Student) {
  const t = trackOf(s);
  const st = gradStatus(hub, s);
  return doc([
    ...title(`${TRACK_LABEL[t]} 지표 점검`, `${s.name} · 별표 2 · ${today()} 기준`),
    table([['영역', '지표', '기준', '상태', '근거'], ...itemsOf(t).map(i => [i.area, i.label, i.target[t] || '', st[i.key]?.status || '', st[i.key]?.detail || ''])]),
    p(`확인 자료: ${GRAD_ITEMS.map(i => `${i.label}(${i.source})`).join(', ')}`, { size: 16, color: '555555' }),
  ]);
}

/** 진단평가 기록: 학년도 한 해 (문해력·영어·수학, 제20조) */
export function diagnosisDocx(s: Student, year: string, exams: DiagnosticExam[]) {
  return doc([
    ...title('진단평가 기록', `${year}학년도 · ${s.name} (${s.classGroup || s.schoolLevel})`),
    table([['날짜', '과목', '회차', '영역별', '판정', '빈 단원·메모'], ...exams.sort((a, b) => a.date.localeCompare(b.date)).map(d => {
      const r = d.results[s.id];
      return [d.date, d.subject, d.round, d.sections.map(x => `${x} ${r?.scores[x] || '-'}`).join('\n'), r?.level || '', [r?.gaps, r?.note].filter(Boolean).join(' / ')];
    })]),
  ]);
}
