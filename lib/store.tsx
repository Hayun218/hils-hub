'use client';
// 저장소. 시안 모드: 브라우저 localStorage. 운영 모드(CLOUD, lib/supabase.ts): Supabase hub_kv에 모음별로 저장하고
// 다른 교사가 바꾼 모음을 Realtime으로 받는다 (lib/cloudSync.ts). 함수 이름은 그대로라 화면 코드는 바꾸지 않는다.
// 운영 모드에서 Supabase가 비어 있으면 이 브라우저의 기록을 보여 주고 "Supabase로 올리기"를 기다린다 (그 전에는 아무 데도 저장하지 않는다).
import { withHistory } from './admission';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { CLOUD } from './supabase';
import { loadCloud, pushChanged, snapshot, subscribe, uploadLocal } from './cloudSync';
import { lateSubscription } from './realtimeChannel';
import { applyRemote, fromStored, json, toStored } from './kv';
import { listFiles } from './fileStore';
import { TeachersCtx, useAuth } from './auth';
import type { CommonGoalSet, QuarterKpi, RecurringTask, SchoolDocument, MonthlyLog, InterviewRequest,
  HubState, Student, StudentRecord, PurchaseRequest, Teacher, RoadmapCell, ProgressReport, TimetableBlock,
  AttendanceEntry, GradeSheet, SchoolInfo, CertificateIssue, CertRequest, StudyPlan, CareerPlan, FormRecord, RoadmapDef, ReportTemplate, GedExam, SyllabusPlan, ArchiveEntry, Submission, GradCheck, GradSettings, SchoolRecordDoc, DiagnosticExam, Textbook,
} from './types';
import { normalizeRecord } from './schoolRecordModel';
import { normalizeRound } from './diagnosis';
import { withCurrentStages } from './curriculum';
import { seed } from './seed';
import { dropStudents } from './quarterKpi';
import { upsertGoalSet } from './commonGoal';
import { canEditCommonGoals } from './permissions';
import { today, demeritsInQuarter, guidanceCount, quarterOf, setQuarterStarts, stageFor } from './rules';
import { HOMEROOM_ON, assignHomerooms } from './homeroom';
import { toast } from '@/lib/toast';
import { guardRecordPatch } from './interviewKind';
import { issueDateOf } from './certificates';

const KEY = 'hils-hub-demo-v2';

async function fetchRoster(): Promise<{ students: Student[]; teachers: Teacher[] }> {
  try {
    const res = await fetch('/api/roster', { cache: 'no-store' });
    return await res.json();
  } catch { return { students: [], teachers: [] }; }
}

/** 담임이 없는(또는 없는 교사를 가리키는) 재학생에게 제35조 규칙으로 담임을 정한다 */
function fillHomerooms(students: Student[], teachers: Teacher[]): Student[] {
  if (!HOMEROOM_ON) return students; // 담임 스위치가 꺼져 있으면 채우지 않는다 (오더 Z)
  const ids = new Set(teachers.map(t => t.id));
  const missing = students.filter(s => s.status === '재학' && !ids.has(s.homeroom));
  if (!missing.length) return students;
  const { map } = assignHomerooms(missing, teachers);
  return students.map(s => (map[s.id] ? { ...s, homeroom: map[s.id] } : s));
}

/** 실제 명단(reference/private/roster.csv, staff.csv)이 있으면 그 명단으로, 없으면 가상 시연 데이터로 시작한다 */
async function initialState(): Promise<{ state: HubState; source: 'roster' | 'demo' }> {
  const { students, teachers } = await fetchRoster();
  if (students.length) {
    const ts = teachers.length ? teachers : seed.teachers;
    return { state: { ...seed, students: fillHomerooms(students, ts), teachers: ts, records: [], purchases: [], diagnostics: [] }, source: 'roster' };
  }
  return { state: seed, source: 'demo' };
}

/** 저장된 데이터에 명단 파일의 새 정보(성별, 교직원)를 채운다. 화면에서 고친 값은 그대로 둔다 */
async function mergeRoster(saved: HubState): Promise<HubState> {
  const { students, teachers } = await fetchRoster();
  if (!students.length) return saved;
  const byId = new Map(students.map(s => [s.id, s]));
  let ts = saved.teachers;
  const demoTeachers = ts.every(t => seed.teachers.some(x => x.id === t.id));
  if (teachers.length && demoTeachers) ts = teachers;
  else if (teachers.length) ts = ts.map(t => { const f = teachers.find(x => x.id === t.id); return f ? { ...f, ...t, strengths: t.strengths ?? f.strengths, homeroomFor: t.homeroomFor ?? f.homeroomFor, role: t.role ?? f.role } : t; });
  // 명단(roster.csv)에서 지운 학생(r번호)은 저장된 기록과 함께 뺀다 (예: 자퇴로 원본에서 삭제)
  const gone = new Set(saved.students.filter(s => /^r\d+$/.test(s.id) && !byId.has(s.id)).map(s => s.id));
  if (gone.size) {
    const keep = <T extends { studentId: string }>(xs: T[]) => xs.filter(x => !gone.has(x.studentId));
    saved = {
      ...saved, students: saved.students.filter(s => !gone.has(s.id)), records: keep(saved.records), reports: keep(saved.reports),
      forms: saved.forms.filter(f => !f.studentId || !gone.has(f.studentId)), gedExams: keep(saved.gedExams), diagnostics: saved.diagnostics.map(d => ({ ...d, students: d.students.filter(id => !gone.has(id)), results: Object.fromEntries(Object.entries(d.results).filter(([sid]) => !gone.has(sid))) })), submissions: keep(saved.submissions), schoolRecords: keep(saved.schoolRecords),
      attendance: Object.fromEntries(Object.entries(saved.attendance).map(([d, v]) => [d, Object.fromEntries(Object.entries(v).filter(([sid]) => !gone.has(sid)))])),
      progress: Object.fromEntries(Object.entries(saved.progress).filter(([sid]) => !gone.has(sid))),
      gradChecks: Object.fromEntries(Object.entries(saved.gradChecks).filter(([sid]) => !gone.has(sid))),
      quarterKpis: dropStudents(saved.quarterKpis, gone),
    };
  }
  const ss = saved.students.map(s => {
    const f = byId.get(s.id);
    return f ? { ...s, gender: s.gender ?? f.gender, classGroup: s.classGroup ?? f.classGroup } : s;
  });
  // 가상 시연 구입 신청(p1–p5, 없는 교사)은 실제 명단에서 뺀다
  const purchases = saved.purchases.filter(p => !(/^p\d$/.test(p.id) && !ts.some(t => t.id === p.requester)));
  return { ...saved, teachers: ts, students: fillHomerooms(ss, ts), purchases };
}

interface Hub extends HubState {
  source: 'roster' | 'demo';
  loaded: boolean;
  addStudent: (s: Omit<Student, 'id'>) => Student;
  updateStudent: (id: string, patch: Partial<Student>) => void;
  addRecord: (r: Omit<StudentRecord, 'id'>) => StudentRecord[];
  updateRecord: (id: string, patch: Partial<StudentRecord>) => void;
  /** 기록 지우기. 이 벌점 때문에 자동으로 생긴 지도 사유(data.fromRecord)도 같이 지운다 */
  removeRecord: (id: string) => void;
  /** 지운 기록을 그대로(같은 id) 다시 넣는다 — 되돌리기 전용. 이미 있는 id는 건너뜀. beforeId가 있으면 그 기록 앞(원래 자리)에 */
  restoreRecords: (recs: StudentRecord[], beforeId?: string) => void;
  addPurchase: (p: Omit<PurchaseRequest, 'id' | 'status'>) => void;
  updatePurchase: (id: string, patch: Partial<PurchaseRequest>) => void;
  teacherName: (id: string) => string;
  addTeacher: (t: Omit<Teacher, 'id'>) => Teacher;
  reset: () => Promise<void>;
  setProgress: (studentId: string, itemId: string, cell: RoadmapCell | null) => void;
  saveReport: (r: ProgressReport) => void;
  setPrayer: (period: string, text: string) => void;
  setTimetable: (blocks: TimetableBlock[]) => void;
  setAttendance: (date: string, studentId: string, entry: AttendanceEntry | null) => void;
  saveGrade: (g: GradeSheet) => void;
  removeGrade: (id: string) => void;
  saveForm: (f: FormRecord) => void;
  removeForm: (id: string) => void;
  newId: (prefix: string) => string;
  setRoadmaps: (r: RoadmapDef[]) => void;
  setRoadmapProposal: (r: RoadmapDef[] | undefined) => void;
  setReportTemplate: (t: ReportTemplate) => void;
  updateTeacher: (id: string, patch: Partial<Teacher>) => void;
  removeTeacher: (id: string) => void;
  setHomerooms: (map: Record<string, string>) => void;
  saveGed: (g: GedExam) => void;
  setCalendar: (c: HubState['calendar'], theme?: string) => void;
  saveSyllabus: (p: SyllabusPlan) => void;
  saveArchive: (a: Omit<ArchiveEntry, 'id' | 'savedAt'>) => void;
  saveSubmission: (x: Submission) => void;
  saveSchoolRecord: (r: SchoolRecordDoc) => void;
  saveDiagnostic: (d: DiagnosticExam) => void;
  saveTextbook: (t: Textbook) => void;
  removeTextbook: (id: string) => void;
  removeDiagnostic: (id: string) => void;
  removeSubmission: (id: string) => void;
  setGradCheck: (sid: string, key: string, c: GradCheck | null) => void;
  setGradSettings: (g: GradSettings) => void;
  removeArchive: (id: string) => void;
  removeSyllabus: (id: string) => void;
  removeGed: (id: string) => void;
  setSchoolInfo: (i: SchoolInfo) => void;
  saveStudyPlan: (p: StudyPlan) => void;
  saveInterviewRequest: (r: InterviewRequest) => void;
  /** 쿼터 KPI 한 장 저장 (규칙은 lib/quarterKpi.ts staffKpi로 만든 결과만 넣는다) */
  saveQuarterKpi: (s: QuarterKpi) => void;
  /** 쿼터 공통 목표 한 벌 저장 (B-63, 그 쿼터 벌만 바꾸고 다른 쿼터는 그대로, lib/commonGoal upsertGoalSet) */
  saveCommonGoals: (set: CommonGoalSet) => void;
  /** 로컬 검수 미리보기 전용 (가상 명단 저장소, lib/preview reviewStoreOpen): lib/studentWrite.ts가 만든 새 값으로 한 키를 바꾸거나 가상 기록을 채운다. 운영 모드에서는 아무것도 하지 않는다 */
  putPreview: (patch: Partial<Pick<HubState, 'interviewRequests' | 'quarterKpis' | 'certRequests' | 'studyPlans' | 'careerPlans' | 'submissions' | 'records' | 'grades' | 'attendance'>>) => void;
  saveMonthlyLog: (l: MonthlyLog) => void;
  saveDuty: (t: RecurringTask) => void;
  removeDuty: (id: string) => void;
  saveDocument: (d: SchoolDocument) => void;
  removeDocument: (id: string) => void;
  saveCareerPlan: (p: CareerPlan) => void;
  /** issuedDate: 발급일(YYYY-MM-DD, 기본 오늘 — 교직원 증명서에서 고칠 수 있다). 번호는 그대로 오늘의 해 기준 */
  addCertificate: (c: Omit<CertificateIssue, 'id' | 'no' | 'issuedAt'> & { issuedDate?: string }) => CertificateIssue;
  saveCertRequest: (r: CertRequest) => void;
  /** 재무 모음(비용표 · 감면 · 청구 · 은행 거래 · 규칙)을 한 번에 고친다. fn은 바뀐 모음만 돌려준다 */
  updateFinance: (fn: (f: FinanceState) => Partial<FinanceState>) => void;
  /** 운영 모드 상태: off(시안) · wait(로그인 전) · empty(Supabase 비어 있음, 올리기 전) · ready · error */
  cloud: { status: 'off' | 'wait' | 'empty' | 'ready' | 'error'; message: string; upload: (onStep?: (m: string) => void) => Promise<string> };
}

const Ctx = createContext<Hub | null>(null);
const uid = (p: string) => p + Math.random().toString(36).slice(2, 9);
const upsert = <T extends { id: string }>(list: T[], item: T) =>
  list.some(x => x.id === item.id) ? list.map(x => (x.id === item.id ? item : x)) : [...list, item];

/** 예전 버전에서 저장한 데이터에 없는 칸을 채운다 */
export type FinanceState = Required<Pick<HubState, 'feeItems' | 'discounts' | 'invoices' | 'bankTx' | 'matchRules' | 'budgetLines' | 'tuitionCerts'>>;
/** 재무 모음 (없으면 빈 목록). 기본값을 state에 넣지 않는 것은, 권한 없는 교직원이 빈 모음을 올리지 않게 하려고 (RLS) */
export const financeOf = (x: HubState): FinanceState => ({
  feeItems: x.feeItems || [], discounts: x.discounts || [], invoices: x.invoices || [], bankTx: x.bankTx || [], matchRules: x.matchRules || [], budgetLines: x.budgetLines || [], tuitionCerts: x.tuitionCerts || [],
});

const withDefaults = (s: Partial<HubState>): HubState => {
  const out = { ...seed, ...s } as HubState;
  if (!out.gradSettings || !('고등' in out.gradSettings)) out.gradSettings = seed.gradSettings; // 예전 한 가지 기준 → 학교급별
  else for (const t of ['초등', '중등', '고등'] as const) out.gradSettings[t] = { ...seed.gradSettings[t], ...out.gradSettings[t] };
  out.schoolRecords = (out.schoolRecords || []).map(normalizeRecord); // 예전 글 칸 → 표 행
  out.diagnostics = (out.diagnostics || []).map(d => ({ ...d, round: normalizeRound(d.round) }));
  out.roadmaps = withCurrentStages(out.roadmaps); // 현행: 학습 진도 보고서에 적힌 교재·방식 (빈 것은 미정)
  if (!s.diagnostics) out.diagnostics = out.students.some(x => seed.students.some(y => y.id === x.id)) ? seed.diagnostics : []; // 시연 진단평가는 가상 명단일 때만
  return out;
};

export function HubProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<HubState>(seed);
  const [loaded, setLoaded] = useState(false);
  const [source, setSource] = useState<'roster' | 'demo'>('demo');

  const auth = useAuth();
  const meRef = useRef(auth.me); meRef.current = auth.me; // 저장 함수 권한 검사용 (hub 메모의 의존성에 계정을 넣지 않으려고)
  const staffId = auth.me && auth.me.role !== 'student' && auth.me.status === '승인' ? auth.me.id : null;
  const [cloudStatus, setCloudStatus] = useState<Hub['cloud']['status']>(CLOUD ? 'wait' : 'off');
  const [cloudMsg, setCloudMsg] = useState('');
  const snap = useRef<Record<string, string>>({});

  /** 이 브라우저(localStorage)의 기록, 없으면 명단·시연 데이터 */
  const loadLocal = async (): Promise<{ state: HubState; source: 'roster' | 'demo' }> => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const saved = JSON.parse(raw) as HubState & { source?: 'roster' | 'demo' };
        return { state: saved.source === 'roster' ? await mergeRoster(withDefaults(saved)) : withDefaults(saved), source: saved.source || 'demo' };
      }
    } catch {}
    return initialState();
  };

  // 운영 모드: 교직원이 로그인하면 Supabase에서 읽는다
  useEffect(() => {
    if (!CLOUD) return;
    if (!staffId) { setCloudStatus('wait'); setLoaded(false); return; }
    // 정리(staffId 바뀜 · 화면 닫힘)가 loadCloud보다 먼저 돌면 그 뒤 결과는 반영하지 않고, 늦게 걸린 구독은 바로 푼다 (lib/realtimeChannel.ts)
    const sub = lateSubscription();
    (async () => {
      try {
        const cloud = await loadCloud();
        if (sub.cancelled) return;
        if (!cloud) {
          const local = await loadLocal();
          if (sub.cancelled) return;
          setState(local.state); setSource(local.source); setCloudStatus('empty'); setLoaded(true);
          return;
        }
        const s = withDefaults(fromStored(cloud));
        snap.current = snapshot(toStored(s));
        setState(s); setSource('roster'); setCloudStatus('ready'); setLoaded(true);
        sub.set(subscribe((key, value) => {
          const v = json(value);
          const prev = snap.current[key];
          if (value === undefined ? prev === undefined : prev === v) return;
          const base = prev === undefined ? undefined : JSON.parse(prev);
          const next = { ...snap.current };
          if (value === undefined) delete next[key]; else next[key] = v;
          snap.current = next;
          // 내 화면에서 아직 안 올린 수정은 살리고 다른 사람이 바꾼 것만 합친다
          setState(x => applyRemote(x, { [key]: { base, value } }));
        }));
      } catch (e) { if (sub.cancelled) return; setCloudStatus('error'); setCloudMsg(e instanceof Error ? e.message : String(e)); }
    })();
    return () => sub.cancel();
  }, [staffId]);

  // 운영 모드: 바뀐 모음만 0.6초 뒤에 올린다. 저장은 한 번에 하나씩 (앞 저장이 끝난 뒤 그때의 화면 상태로)
  const latest = useRef(state);
  latest.current = state;
  const pushing = useRef<Promise<void>>(Promise.resolve());
  useEffect(() => {
    if (!CLOUD || cloudStatus !== 'ready') return;
    const t = setTimeout(() => {
      pushing.current = pushing.current.then(async () => {
        try {
          const { snap: n, merged } = await pushChanged(toStored(latest.current), snap.current);
          snap.current = n;
          if (Object.keys(merged).length) setState(x => applyRemote(x, merged)); // 서버에서 합쳐진 다른 사람 수정
          setCloudMsg('');
        } catch (e) { setCloudMsg(`저장하지 못했습니다: ${e instanceof Error ? e.message : String(e)}`); }
      });
    }, 600);
    return () => clearTimeout(t);
  }, [state, cloudStatus]);

  useEffect(() => {
    if (CLOUD) return;
    (async () => {
      try {
        const raw = localStorage.getItem(KEY);
        if (raw) {
          const saved = JSON.parse(raw) as HubState & { source?: 'roster' | 'demo' };
          setState(saved.source === 'roster' ? await mergeRoster(withDefaults(saved)) : withDefaults(saved));
          setSource(saved.source || 'demo');
          setLoaded(true);
          return;
        }
      } catch {}
      const init = await initialState();
      setState(init.state);
      setSource(init.source);
      setLoaded(true);
    })();
  }, []);

  useEffect(() => {
    if (!loaded || CLOUD) return; // 운영 모드에서는 이 브라우저 기록(이관 원본)을 덮어쓰지 않는다
    try { localStorage.setItem(KEY, JSON.stringify({ ...state, source })); } catch {}
  }, [state, loaded, source]);

  // 쿼터 경계는 학사일정의 개학 날짜로 (quarterOf가 화면마다 같은 쿼터를 쓰게, 자식이 그리기 전에 넣는다)
  useMemo(() => setQuarterStarts(state.calendar || []), [state.calendar]);
  const hub = useMemo<Hub>(() => ({
    ...state,
    source,
    loaded,
    addStudent: (s) => {
      const st = { ...s, id: uid('s'), history: s.history || [{ date: today(), status: s.status }] };
      setState(x => ({ ...x, students: [...x.students, st] }));
      return st;
    },
    updateStudent: (id, patch) => setState(x => ({ ...x, students: x.students.map(s => (s.id === id ? { ...s, ...withHistory(s, patch, today()) } : s)) })),
    addRecord: (r) => {
      // 벌점이 쿼터 안에서 5점 단위를 넘으면 지도 사유를 자동 생성한다 (제33조 제1항 제3호)
      const created: StudentRecord[] = [{ ...r, id: uid('r') }];
      if (r.type === 'demerit' && r.data.triggers) {
        // 제32조 제2항 행동·전자기기 적발은 그 자체로 지도 사유 1건 (제31조 제5항, 제33조 제1항)
        const count = guidanceCount(state.records, r.studentId) + 1;
        created.push({
          id: uid('r'), studentId: r.studentId, type: 'incident', date: r.date, author: r.author, private: true,
          title: String(r.title), data: { reason: String(r.data.triggers), fact: String(r.data.note || r.title), step: stageFor(count)?.step || 1, fromRecord: created[0].id },
        });
      } else if (r.type === 'demerit') {
        const q = quarterOf(r.date);
        const before = demeritsInQuarter(state.records, r.studentId, q);
        const after = before + Number(r.data.points || 0);
        const crossings = Math.floor(after / 5) - Math.floor(before / 5);
        let count = guidanceCount(state.records, r.studentId);
        for (let i = 0; i < crossings; i++) {
          count += 1;
          created.push({
            id: uid('r'), studentId: r.studentId, type: 'incident', date: r.date, author: r.author, private: true,
            title: `벌점 ${Math.floor(after / 5) * 5}점 도달`,
            data: { reason: '벌점 누적', fact: `${q}쿼터 벌점 누적 ${after}점`, step: stageFor(count)?.step || 1, fromRecord: created[0].id },
          });
        }
      }
      setState(x => ({ ...x, records: [...x.records, ...created] }));
      return created;
    },
    updateRecord: (id, patch) => setState(x => ({ ...x, records: x.records.map(r => { if (r.id !== id) return r; const p = guardRecordPatch(r, patch); return { ...r, ...p, data: { ...r.data, ...(p.data || {}) } }; }) })),
    removeRecord: (id) => setState(x => ({ ...x, records: x.records.filter(r => r.id !== id && r.data?.fromRecord !== id) })),
    restoreRecords: (recs, beforeId) => setState(x => {
      const have = new Set(x.records.map(r => r.id));
      const add = recs.filter(r => !have.has(r.id));
      const at = beforeId ? x.records.findIndex(r => r.id === beforeId) : -1;
      return { ...x, records: at < 0 ? [...x.records, ...add] : [...x.records.slice(0, at), ...add, ...x.records.slice(at)] };
    }),
    addPurchase: (p) => setState(x => ({ ...x, purchases: [{ ...p, id: uid('p'), status: '신청' }, ...x.purchases] })),
    updatePurchase: (id, patch) => setState(x => ({ ...x, purchases: x.purchases.map(p => (p.id === id ? { ...p, ...patch } : p)) })),
    teacherName: (id) => (id ? state.teachers.find(t => t.id === id)?.name || id : '미지정'),
    addTeacher: (t) => {
      const teacher = { ...t, id: uid('t') };
      setState(x => ({ ...x, teachers: [...x.teachers, teacher] }));
      return teacher;
    },
    setProgress: (sid, item, cell) => setState(x => {
      const cur = { ...(x.progress[sid] || {}) };
      if (cell) cur[item] = cell; else delete cur[item];
      return { ...x, progress: { ...x.progress, [sid]: cur } };
    }),
    saveReport: (r) => setState(x => ({ ...x, reports: upsert(x.reports, { ...r, updatedAt: new Date().toISOString() }) })),
    setPrayer: (period, text) => setState(x => ({ ...x, prayers: { ...x.prayers, [period]: text } })),
    setTimetable: (blocks) => setState(x => ({ ...x, timetable: blocks })),
    setAttendance: (date, sid, entry) => setState(x => {
      const day = { ...(x.attendance[date] || {}) };
      if (entry) day[sid] = entry; else delete day[sid];
      return { ...x, attendance: { ...x.attendance, [date]: day } };
    }),
    saveGrade: (g) => setState(x => ({ ...x, grades: upsert(x.grades, g) })),
    removeGrade: (id) => setState(x => ({ ...x, grades: x.grades.filter(g => g.id !== id) })),
    saveForm: (f) => setState(x => ({ ...x, forms: upsert(x.forms, { ...f, updatedAt: new Date().toISOString() }) })),
    removeForm: (id) => setState(x => ({ ...x, forms: x.forms.filter(f => f.id !== id) })),
    newId: uid,
    setRoadmaps: (roadmaps) => setState(x => ({ ...x, roadmaps })),
    setRoadmapProposal: (roadmapProposal) => setState(x => ({ ...x, roadmapProposal })),
    setReportTemplate: (reportTemplate) => setState(x => ({ ...x, reportTemplate })),
    updateTeacher: (id, patch) => setState(x => ({ ...x, teachers: x.teachers.map(t => (t.id === id ? { ...t, ...patch } : t)) })),
    removeTeacher: (id) => setState(x => ({ ...x, teachers: x.teachers.filter(t => t.id !== id), students: HOMEROOM_ON ? x.students.map(s => (s.homeroom === id ? { ...s, homeroom: '' } : s)) : x.students })), // 스위치가 꺼져 있으면 저장된 담임 값을 건드리지 않는다
    saveTextbook: (t) => setState(x => ({ ...x, textbooks: upsert(x.textbooks, t) })),
    removeTextbook: (id) => setState(x => ({ ...x, textbooks: x.textbooks.filter(v => v.id !== id) })),
    saveDiagnostic: (d) => setState(x => ({ ...x, diagnostics: upsert(x.diagnostics, d) })),
    removeDiagnostic: (id) => setState(x => ({ ...x, diagnostics: x.diagnostics.filter(v => v.id !== id) })),
    saveSchoolRecord: (r) => setState(x => ({ ...x, schoolRecords: upsert(x.schoolRecords, { ...r, updatedAt: new Date().toISOString() }) })),
    saveSubmission: (sub) => setState(x => ({ ...x, submissions: upsert(x.submissions, sub) })),
    removeSubmission: (id) => setState(x => ({ ...x, submissions: x.submissions.filter(v => v.id !== id) })),
    setGradCheck: (sid, key, c) => setState(x => {
      const cur = { ...(x.gradChecks[sid] || {}) };
      if (c) cur[key] = c; else delete cur[key];
      return { ...x, gradChecks: { ...x.gradChecks, [sid]: cur } };
    }),
    setGradSettings: (gradSettings) => setState(x => ({ ...x, gradSettings })),
    saveArchive: (a) => setState(x => ({ ...x, archives: [...x.archives, { ...a, id: uid('ar'), savedAt: new Date().toISOString() }] })),
    removeArchive: (id) => setState(x => ({ ...x, archives: x.archives.filter(a => a.id !== id) })),
    saveSyllabus: (p) => setState(x => ({ ...x, syllabi: upsert(x.syllabi, { ...p, updatedAt: new Date().toISOString() }) })),
    removeSyllabus: (id) => setState(x => ({ ...x, syllabi: x.syllabi.filter(p => p.id !== id) })),
    setCalendar: (calendar, theme) => setState(x => ({ ...x, calendar, ...(theme !== undefined ? { calendarTheme: theme } : {}) })),
    saveGed: (g) => setState(x => ({ ...x, gedExams: upsert(x.gedExams, g) })),
    removeGed: (id) => setState(x => ({ ...x, gedExams: x.gedExams.filter(g => g.id !== id) })),
    setSchoolInfo: (schoolInfo) => setState(x => ({ ...x, schoolInfo })),
    saveDuty: (t) => setState(x => ({ ...x, duties: upsert(x.duties || [], t) })),
    removeDuty: (id) => setState(x => ({ ...x, duties: (x.duties || []).filter(t => t.id !== id) })),
    saveDocument: (d) => setState(x => ({ ...x, documents: upsert(x.documents || [], d) })),
    removeDocument: (id) => setState(x => ({ ...x, documents: (x.documents || []).filter(d => d.id !== id) })),
    saveMonthlyLog: (l) => setState(x => ({ ...x, monthlyLogs: upsert(x.monthlyLogs || [], l) })),
    saveInterviewRequest: (r) => setState(x => ({ ...x, interviewRequests: upsert(x.interviewRequests || [], r) })),
    saveQuarterKpi: (s) => setState(x => ({ ...x, quarterKpis: upsert(x.quarterKpis || [], s) })),
    saveCommonGoals: (set) => { if (!canEditCommonGoals(meRef.current)) { toast('공통 목표는 관리자 · 교사만 수정합니다.', 'error'); return; } setState(x => ({ ...x, commonGoals: upsertGoalSet(x.commonGoals, set) })); },
    putPreview: (patch) => { if (CLOUD) return; setState(x => ({ ...x, ...patch })); },
    saveStudyPlan: (p) => setState(x => ({ ...x, studyPlans: upsert(x.studyPlans || [], { ...p, updatedAt: new Date().toISOString() }) })),
    saveCareerPlan: (p) => setState(x => ({ ...x, careerPlans: { ...(x.careerPlans || {}), [p.studentId]: { ...p, updatedAt: new Date().toISOString() } } })),
    addCertificate: ({ issuedDate, ...c }) => {
      const year = Number(today().slice(0, 4)); // 번호는 달력 해마다 새로 (한국 시간)
      // 원본 양식 번호 HILS-연도-0001: 그해 마지막 번호 + 1 (해가 바뀌면 0001부터). 이 시스템 전에 그해 낸 번호(학교 정보)에 이어 붙인다
      const prefix = `HILS-${year}-`;
      const before = state.schoolInfo?.certIssuedBefore;
      const base = typeof before === 'object' && before ? before[String(year)] || 0 : 0;
      const last = Math.max(base, ...(state.certificates || []).filter(x => x.no.startsWith(prefix)).map(x => Number(x.no.slice(prefix.length)) || 0));
      const n = last + 1;
      const cert: CertificateIssue = { ...c, id: uid('cert'), no: `HILS-${year}-${String(n).padStart(4, '0')}`, issuedAt: issueDateOf(issuedDate, today()) !== today() ? `${issueDateOf(issuedDate, today())}T00:00:00.000Z` : new Date().toISOString() };
      setState(x => ({ ...x, certificates: [...(x.certificates || []), cert], certRequests: c.requestId ? (x.certRequests || []).map(r => (r.id === c.requestId ? { ...r, status: '발급' as const, certificateId: cert.id, certNo: cert.no, decidedBy: c.issuedBy, decidedAt: cert.issuedAt } : r)) : x.certRequests }));
      return cert;
    },
    // 반려는 사유가 있어야 저장한다 (오더 C: 화면만이 아니라 저장 길에서도)
    saveCertRequest: (r) => { if (r.status === '반려' && !r.note?.trim()) return; setState(x => ({ ...x, certRequests: upsert(x.certRequests || [], r) })); },
    updateFinance: (fn) => setState(x => ({ ...x, ...fn(financeOf(x)) })),
    setHomerooms: (map) => setState(x => ({ ...x, students: x.students.map(s => (map[s.id] !== undefined ? { ...s, homeroom: map[s.id] } : s)) })),
    cloud: {
      status: cloudStatus, message: cloudMsg,
      upload: async (onStep) => {
        const files = await listFiles();
        const r = await uploadLocal(state, files, onStep);
        snap.current = r.snap;
        setCloudStatus('ready');
        return `기록과 파일 ${r.files}개를 Supabase로 올렸습니다`;
      },
    },
    reset: async () => {
      if (CLOUD) { toast('운영 모드에서는 데이터 초기화를 쓰지 않습니다', 'info'); return; }
      try { localStorage.removeItem(KEY); } catch {}
      const init = await initialState();
      setState(init.state);
      setSource(init.source);
    },
  }), [state, source, loaded, cloudStatus, cloudMsg]);

  // 교직원 명단을 계정 쪽에 넘겨 로그인한 나의 교직원 연결을 이름으로도 찾게 한다 (lib/auth.tsx useAuth)
  return <Ctx.Provider value={hub}><TeachersCtx.Provider value={hub.teachers}>{children}</TeachersCtx.Provider></Ctx.Provider>;
}

export function useHub(): Hub {
  const v = useContext(Ctx);
  if (!v) throw new Error('HubProvider가 필요합니다');
  return v;
}
