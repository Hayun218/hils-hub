// 운영 DB 학생 명단 바꾸기 (2026-12-08, 하윤 승인: 자퇴 학생 삭제 · 체험 입학 학생 추가). hub_kv만 고친다.
// - 이름 · id는 이 파일에 없다: 실행할 때 인자로 준다. 출력에도 이름을 쓰지 않는다(id · 상태 · 건수만).
// - 기본은 dry-run: 무엇이 바뀌는지만 보여 주고 쓰지 않는다. 쓰려면 --apply.
// - --remove <학생 id> (여러 번 가능): hub_kv 모든 줄(비공개 private:* 포함)을 훑어 그 id가 나온 모음 · 건수를 보인다.
//   기본으로 고치는 모음은 students(그 학생 한 줄) · schoolRecords(studentId가 그 id인 기록). 그 밖 모음에서 나오면 아무것도 쓰지 않고 멈춘다.
//   넓히려면 --also <모음> (여러 번 가능, 목록 모음이면 studentId가 그 id인 항목을 뺀다. --also private 는 studentId가 그 id인 private:* 줄을 지운다).
//   넓힌 모음에서도 그 학생 항목 밖에 id가 남으면 멈춘다.
//   목록이 아닌 모음(학생 id가 열쇠인 모음 등)은 --also로도 넓힐 수 없다 — 멈추고 그렇게 알린다.
// - 계정(Supabase Auth · profiles)은 --remove로는 건드리지 않는다. dry-run에 "연결된 계정 N개"만 알린다.
// - --delete-account-of <학생 id> (명시할 때만, 혼자 써도 된다): profiles에서 student_id가 그 id인 계정이 정확히 1개이고 role=student일 때만
//   Auth 사용자를 지운다(profiles 줄은 on delete cascade로 같이 지워짐). 교직원 계정이거나 2개 이상이면 멈춘다.
//   그 학생이 명단(students, 이번 --remove를 반영한 뒤)에 남아 있으면 멈춘다 — 재학생 계정을 잘못 지우지 않게.
//   **계정 삭제는 --restore로 되돌릴 수 없다.** 지우기 전 profiles 줄을 백업 파일에 넣는다(비밀번호는 없음).
//   되살릴 때는 관리자가 계정 · 권한 화면에서 새로 만든다. 출력에는 login_id · 이름을 쓰지 않는다(건수 · role만).
// - --add-trial "이름:성별:기숙|통학:출생연도": 앱의 입학 화면에서 문의 → 상담 → 체험으로 넘긴 학생과 같은 모양으로 한 줄
//   (id 's' + 7자, status 체험입학, admission { stage 체험, inquiredAt · trialFrom = 오늘 }, history [{ 오늘, 체험입학, note 체험 }]).
//   반(classGroup)은 비워 둔다(앱의 입학 화면도 반을 정하지 않는다 — 입학 처리 때 정함). 출생연도는 꼭 있어야 한다:
//   없으면 명단 · 입학 · 상세 · 정보 수정 화면에 "만 NaN세", 상세에 학교급 "undefined"가 보인다(앱의 문의 남기기도 출생연도를 필수로 받는다).
// - 쓰기 전 바뀌는 줄 전체를 백업 파일로(레포 밖 폴더만), 줄마다 읽은 updated_at과 같을 때만 쓴다(그 사이 저장이 있으면 그 줄은 멈춘다).
// - --restore <백업 파일>: 이 스크립트가 바꾼 것만 되돌린다 — 지운 학생 · 기록을 같은 id로 다시 넣고(이미 있으면 건너뜀), 넣은 학생은 뺀다.
//   그 사이 화면에서 고친 다른 학생 · 기록은 남는다. 역시 --apply가 있어야 쓴다.
//
// 사용:
//   node scripts/ops/student-roster-change.mjs <.env.local> <백업 폴더> --remove <학생 id> [--remove <학생 id> …] [--also <모음> …] [--apply]
//   node scripts/ops/student-roster-change.mjs <.env.local> <백업 폴더> --add-trial "이름:남|여:기숙|통학:YYYY" [--apply]
//   (둘을 한 번에 줘도 된다)
//   node scripts/ops/student-roster-change.mjs <.env.local> <백업 폴더> --delete-account-of <학생 id> [--apply]
//   node scripts/ops/student-roster-change.mjs <.env.local> <백업 폴더> --restore <백업 파일> [--apply]
//   node scripts/ops/student-roster-change.mjs <.env.local> <백업 폴더> --check-levels   (읽기 전용: 저장된 학교급이 학년과 어긋나는 학생 수)
// 백업 폴더는 어떤 git 작업 폴더 안도 안 된다. 백업 파일은 권한 600.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { schoolLevelOf } from '../../lib/rules.ts'; // 학교급 규칙은 앱과 한 곳 (node가 .ts를 바로 읽는다)
import { fileURLToPath } from 'node:url';

const BASE = ['students', 'schoolRecords']; // --remove가 늘 고쳐도 되는 모음 (--also로만 넓힌다)
const args = process.argv.slice(2);
const [envPath, backupDir] = args;
let addSpec = '', restore = '';
const removeIds = [], also = [], accountOf = [];
const flags = new Set();
for (let i = 2; i < args.length; i++) {
  if (args[i] === '--remove') removeIds.push((args[++i] || '').trim());
  else if (args[i] === '--also') also.push((args[++i] || '').trim());
  else if (args[i] === '--delete-account-of') accountOf.push((args[++i] || '').trim());
  else if (args[i] === '--add-trial') addSpec = args[++i] || '';
  else if (args[i] === '--restore') restore = args[++i] || '';
  else if (args[i] === '--check-levels') flags.add('--check-levels');
  else flags.add(args[i]);
}
const apply = flags.has('--apply');
const die = m => { console.log(m); process.exit(1); };
if (!envPath || !backupDir || (!removeIds.length && !addSpec && !accountOf.length && !restore && !flags.has('--check-levels')) || (restore && (removeIds.length || addSpec || accountOf.length)))
  die('사용: node scripts/ops/student-roster-change.mjs <.env.local> <백업 폴더> [--remove <학생 id> …] [--also <모음> …] [--add-trial "이름:성별:기숙|통학:출생연도"] [--delete-account-of <학생 id> …] [--apply] | --restore <백업 파일> [--apply]');

const repo = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const out = resolve(backupDir);
if (out === repo || out.startsWith(repo + sep)) die('백업 폴더는 저장소 밖이어야 합니다');
{ // 다른 워크트리 · 다른 git 저장소 안도 거부 (있는 가장 가까운 상위 폴더에서 git에 묻는다)
  let p = out; while (!existsSync(p) && dirname(p) !== p) p = dirname(p);
  let inGit = false;
  try { execFileSync('git', ['-C', p, 'rev-parse', '--is-inside-work-tree'], { stdio: 'pipe' }); inGit = true; } catch { /* git 밖 */ }
  if (inGit) die('백업 폴더가 git 작업 폴더 안입니다 — 저장소 밖 폴더를 주세요');
}
const restoreCmd = f => `되돌리기: node scripts/ops/student-roster-change.mjs ${envPath} ${backupDir} --restore ${f} --apply`;

const env = Object.fromEntries(readFileSync(envPath, 'utf8').split('\n')
  .filter(l => /^[A-Z_]+=/.test(l)).map(l => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).trim().replace(/^"|"$/g, '')]; }));
const url = env.NEXT_PUBLIC_SUPABASE_URL, key = env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) die('env에 NEXT_PUBLIC_SUPABASE_URL · SUPABASE_SERVICE_ROLE_KEY가 없습니다');
const H = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };

// 한국 시간 오늘 (앱 lib/rules.ts today()와 같은 값)
const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);

async function readRow(k) {
  const r = await fetch(`${url}/rest/v1/hub_kv?key=eq.${encodeURIComponent(k)}&select=key,value,updated_at`, { headers: H });
  if (!r.ok) die(`조회 실패 ${k} ${r.status}`);
  const [row] = await r.json();
  return row;
}
async function deleteRow(row) {
  const w = await fetch(`${url}/rest/v1/hub_kv?key=eq.${encodeURIComponent(row.key)}&updated_at=eq.${encodeURIComponent(row.updated_at)}`, { method: 'DELETE', headers: { ...H, Prefer: 'return=representation' } });
  if (!w.ok) return `지우기 실패 ${w.status}`;
  return (await w.json()).length ? '' : '그 사이 다른 저장이 있어 지우지 않았습니다';
}
async function insertRow(k, value) {
  const w = await fetch(`${url}/rest/v1/hub_kv`, { method: 'POST', headers: { ...H, Prefer: 'return=minimal' }, body: JSON.stringify({ key: k, value, updated_at: new Date().toISOString() }) });
  return w.ok ? '' : `넣기 실패 ${w.status}`;
}
async function writeRow(row, value) {
  const w = await fetch(`${url}/rest/v1/hub_kv?key=eq.${encodeURIComponent(row.key)}&updated_at=eq.${encodeURIComponent(row.updated_at)}`, {
    method: 'PATCH', headers: { ...H, Prefer: 'return=representation' }, body: JSON.stringify({ value, updated_at: new Date().toISOString() }),
  });
  if (!w.ok) return `쓰기 실패 ${w.status}`;
  return (await w.json()).length ? '' : '그 사이 다른 저장이 있어 쓰지 않았습니다';
}
const asList = (row, k) => { if (!row || !Array.isArray(row.value)) die(`hub_kv에 ${k} 목록이 없습니다`); return row.value; };

// ───────── 학교급 점검 (읽기 전용) ─────────
// 저장된 schoolLevel과 출생연도로 계산한 학교급(lib/rules.ts schoolLevelOf)이 다른 학생: id · 상태 · 저장 값 · 계산 값만(이름 없음). 쓰지 않는다
if (flags.has('--check-levels')) {
  const row = await readRow('students');
  const list = asList(row, 'students');
  const year = Number(today.slice(0, 4));
  const off = list.filter(s => typeof s.birthYear === 'number' && s.schoolLevel !== schoolLevelOf(s.birthYear, year));
  const noYear = list.filter(s => typeof s.birthYear !== 'number').length;
  console.log(`학생 ${list.length}명 중 저장된 학교급이 학년과 어긋나는 학생 ${off.length}명${noYear ? ` · 출생연도 없음 ${noYear}명` : ''} (${year}학년도 기준)`);
  for (const s of off) console.log(`  ${s.id} · ${s.status} · 저장 ${s.schoolLevel || '-'} · 계산 ${schoolLevelOf(s.birthYear, year)} · 반 ${s.classGroup || '-'}`);
  console.log('읽기만 했습니다 — 고치려면 학생 정보 수정 화면에서');
  process.exit(0);
}

// ───────── 되돌리기 ─────────
// 백업 파일: { kind, removed: { 모음: [지운 항목] }, deletedRows: [{ key, value }], addedId }
if (restore) {
  const b = JSON.parse(readFileSync(restore, 'utf8'));
  if (b.kind !== 'student-roster-change') die('이 스크립트의 백업 파일이 아닙니다');
  if (b.deletedAccounts?.length) console.log(`이 백업에서 지운 계정 ${b.deletedAccounts.length}개는 되돌리지 않습니다 — 관리자가 계정 · 권한 화면에서 새로 만드세요`);
  const plans = [];
  const keys = [...new Set([...Object.keys(b.removed || {}), ...(b.addedId ? ['students'] : [])])];
  for (const k of keys) {
    const row = await readRow(k);
    const cur = asList(row, k);
    const ids = new Set(cur.map(x => x.id));
    const all = b.removed?.[k] || [];
    const back = all.filter(x => !ids.has(x.id));
    let next = [...cur, ...back];
    let note = '';
    if (k === 'students' && b.addedId) { note = ` · 넣었던 학생 ${b.addedId} ${cur.some(x => x.id === b.addedId) ? '뺌' : '이미 없음'}`; next = next.filter(x => x.id !== b.addedId); }
    console.log(`${k}: 다시 넣을 것 ${back.length}건 (이미 있어 건너뜀 ${all.length - back.length}건)${note} → ${cur.length}건이 ${next.length}건`);
    if (JSON.stringify(next) !== JSON.stringify(cur)) plans.push({ row, next });
  }
  const rowsBack = [];
  for (const d of b.deletedRows || []) { if (await readRow(d.key)) console.log(`${d.key}: 이미 있어 건너뜀`); else rowsBack.push(d); }
  if (rowsBack.length) console.log(`비공개 줄 다시 넣기 ${rowsBack.length}줄`);
  if (!plans.length && !rowsBack.length) { console.log('되돌릴 것이 없어 쓰지 않았습니다'); process.exit(0); }
  if (!apply) { console.log('dry-run: 쓰지 않았습니다. 쓰려면 --apply'); process.exit(0); }
  for (const p of plans) { const e = await writeRow(p.row, p.next); if (e) die(`${p.row.key}: ${e}`); console.log(`${p.row.key}: 되돌렸습니다`); }
  for (const d of rowsBack) { const e = await insertRow(d.key, d.value); if (e) die(`${d.key}: ${e}`); }
  if (rowsBack.length) console.log(`비공개 줄 ${rowsBack.length}줄을 되돌렸습니다`);
  process.exit(0);
}

// ───────── 바꾸기 ─────────
const removed = {};      // 모음 → 지운 항목 (되돌리기용)
const deletedRows = [];  // 지운 private:* 줄
const lists = new Map(); // 모음 → { row, cur }
const getList = async k => {
  if (!lists.has(k)) { const row = await readRow(k); lists.set(k, { row, cur: row ? asList(row, k) : [] }); }
  return lists.get(k);
};
const stList = await getList('students');
const allowed = new Set([...BASE, ...also.filter(k => k !== 'private')]);
const allowPrivate = also.includes('private');
const isPrivate = k => k.startsWith('private:');

if (removeIds.length) {
  // 줄 한도(PostgREST 기본 1000)에 잘리지 않게 500줄씩 끝까지 읽는다
  const allRows = [];
  for (let from = 0; ; from += 500) {
    const r = await fetch(`${url}/rest/v1/hub_kv?select=key,value,updated_at&order=key`, { headers: { ...H, Range: `${from}-${from + 499}`, 'Range-Unit': 'items' } });
    if (!r.ok) die(`조회 실패 ${r.status}`);
    const part = await r.json();
    allRows.push(...part);
    if (part.length < 500) break;
  }
  console.log(`hub_kv ${allRows.length}줄을 훑음`);
  let stop = false;
  for (const id of removeIds) {
    if (!/^[A-Za-z0-9_-]+$/.test(id)) die(`학생 id 형식이 아닙니다: ${id}`);
    const target = stList.cur.filter(s => s.id === id);
    if (target.length !== 1) die(`students에서 ${id}가 정확히 한 줄이어야 합니다 (맞은 줄 ${target.length}) — 아무것도 쓰지 않았습니다`);
    const needle = JSON.stringify(id);
    const count = v => JSON.stringify(v).split(needle).length - 1;
    const hits = allRows.map(r => ({ key: r.key, n: count(r.value) })).filter(h => h.n);
    const prof = await fetch(`${url}/rest/v1/profiles?student_id=eq.${encodeURIComponent(id)}&select=id`, { headers: H });
    const linked = prof.ok ? (await prof.json()).length : -1;
    const privHits = hits.filter(h => isPrivate(h.key));
    const listHits = hits.filter(h => !isPrivate(h.key));
    console.log(`지울 학생 ${id}: 상태 ${target[0].status} · 나온 곳 ${listHits.map(h => `${h.key} ${h.n}`).join(' · ') || '없음'}${privHits.length ? ` · 비공개 줄 ${privHits.length}줄` : ''} · 연결된 계정 ${linked < 0 ? '확인 못 함' : `${linked}개`} (--remove는 계정을 건드리지 않음${accountOf.includes(id) ? ', 아래 --delete-account-of' : ''})`);

    for (const h of listHits) {
      const isList = Array.isArray(allRows.find(x => x.key === h.key)?.value);
      if (!isList) { console.log(`  멈춤: ${h.key}에 ${h.n}곳 — 목록이 아닌 모음이라 --also로도 못 넓힘(화면에서 정리하거나 manager에게)`); stop = true; continue; }
      if (!allowed.has(h.key)) { console.log(`  멈춤: ${h.key}에 ${h.n}곳 — 넓히려면 --also ${h.key}`); stop = true; continue; }
      const L = await getList(h.key);
      const mine = h.key === 'students' ? L.cur.filter(x => x.id === id) : L.cur.filter(x => x && x.studentId === id);
      const inside = mine.reduce((n, x) => n + count(x), 0);
      if (inside !== h.n) { console.log(`  멈춤: ${h.key}에서 그 학생 항목 밖에도 ${h.n - inside}곳 (다른 항목이 그 id를 가리킴)`); stop = true; continue; }
      removed[h.key] = [...(removed[h.key] || []), ...mine];
      L.cur = h.key === 'students' ? L.cur.filter(x => x.id !== id) : L.cur.filter(x => !(x && x.studentId === id));
      console.log(`  ${h.key}: ${mine.length}건 뺌${h.key === 'schoolRecords' ? ` (상태 ${mine.map(d => d.status).join(', ')})` : ''}`);
    }
    for (const h of privHits) {
      const r = allRows.find(x => x.key === h.key);
      if (!allowPrivate) { console.log(`  멈춤: 비공개 줄 ${h.key} — 넓히려면 --also private`); stop = true; continue; }
      if (r.value?.studentId !== id || count(r.value) !== h.n) { console.log(`  멈춤: 비공개 줄 ${h.key}는 다른 학생 기록인데 그 id가 나옴`); stop = true; continue; }
      deletedRows.push({ key: r.key, updated_at: r.updated_at, value: r.value });
    }
    if (allowPrivate && privHits.length) console.log(`  비공개 줄 ${deletedRows.filter(d => d.value.studentId === id).length}줄 지움`);
  }
  if (stop) die('멈췄습니다 — 아무것도 쓰지 않았습니다');
}

let addedId = '';
if (addSpec) {
  const [name, gender, life, by] = addSpec.split(':').map(x => (x || '').trim());
  if (!name || !['남', '여'].includes(gender) || !['기숙', '통학'].includes(life) || !by) die('--add-trial 형식: "이름:남|여:기숙|통학:출생연도" (출생연도 필수 — 없으면 화면에 학년이 "만 NaN세"로 보임)');
  const yNow = Number(today.slice(0, 4));
  if (!/^\d{4}$/.test(by) || !(Number(by) > 1990 && Number(by) <= yNow)) die(`출생연도는 1991 ~ ${yNow} 사이 네 자리 (앱 입학 화면과 같은 범위)`);
  if (stList.cur.some(s => s.name === name && s.status !== '퇴교' && s.status !== '졸업')) die('같은 이름의 학생이 이미 명단에 있습니다 — 아무것도 쓰지 않았습니다');
  do addedId = 's' + Math.random().toString(36).slice(2, 9); while (stList.cur.some(s => s.id === addedId) || addedId.length !== 8);
  const year = Number(today.slice(0, 4));
  const st = {
    name, gender, boarding: life === '기숙', status: '체험입학', homeroom: '',
    birthYear: Number(by), schoolLevel: schoolLevelOf(Number(by), year), // 앱과 같은 규칙(lib/rules.ts, 학년 1 ~ 6 = 초등)
    guardian: '', guardianPhone: '', consent: false, devicesSubmitted: false,
    admission: { stage: '체험', inquiredAt: today, trialFrom: today },
    id: addedId,
    history: [{ date: today, status: '체험입학', note: '체험' }],
  };
  stList.cur = [...stList.cur, st];
  console.log(`넣을 학생 ${addedId}: 체험입학 · ${gender} · ${life} · ${st.schoolLevel} · 반 없음(입학 처리 때 정함)`);
}

// 계정 삭제 (명시한 학생만, 학생 계정 1개일 때만). login_id · 이름은 출력하지 않는다
const accounts = []; // 지울 profiles 줄 (백업용, 비밀번호 없음)
for (const id of accountOf) {
  if (!/^[A-Za-z0-9_-]+$/.test(id)) die(`학생 id 형식이 아닙니다: ${id}`);
  const still = stList.cur.find(x => x.id === id);
  if (still) die(`명단에 있는 학생(${id}, 상태 ${still.status})의 계정은 지우지 않습니다 — 먼저 --remove로 명단에서 빼세요. 아무것도 쓰지 않았습니다`);
  const r = await fetch(`${url}/rest/v1/profiles?student_id=eq.${encodeURIComponent(id)}&select=*`, { headers: H });
  if (!r.ok) die(`계정 조회 실패 ${r.status}`);
  const ps = await r.json();
  const roles = ps.map(p => p.role).join(', ') || '없음';
  if (ps.length !== 1) die(`${id}에 연결된 계정이 ${ps.length}개(role ${roles}) — 정확히 1개일 때만 지웁니다. 아무것도 쓰지 않았습니다`);
  if (ps[0].role !== 'student') die(`${id}에 연결된 계정 role이 ${ps[0].role} — 학생 계정만 지웁니다. 아무것도 쓰지 않았습니다`);
  accounts.push(ps[0]);
  console.log(`지울 계정: 학생 ${id}(명단에 없음)에 연결된 계정 1개 · role student · 상태 ${ps[0].status || '-'}`);
}
if (accounts.length) console.log(`주의: 계정 삭제는 --restore로 되돌릴 수 없습니다(로그인 사용자 자체를 지움). 백업에는 profiles 줄만 남고 비밀번호는 없습니다. 되살리려면 관리자가 계정 · 권한 화면에서 새로 만듭니다`);

const changedLists = [...lists.entries()].filter(([, L]) => L.row && JSON.stringify(L.cur) !== JSON.stringify(L.row.value));
if (!changedLists.length && !deletedRows.length && !accounts.length) { console.log('바뀌는 것이 없어 쓰지 않았습니다'); process.exit(0); }
console.log(`바뀌는 것: ${[...changedLists.map(([k, L]) => `${k} ${L.row.value.length}건이 ${L.cur.length}건`), ...(deletedRows.length ? [`지우는 비공개 줄 ${deletedRows.length}`] : []), ...(accounts.length ? [`지우는 학생 계정 ${accounts.length}`] : [])].join(' · ')}`);
if (!apply) { console.log('dry-run: 쓰지 않았습니다. 쓰려면 --apply'); process.exit(0); }

mkdirSync(out, { recursive: true });
const savedAt = new Date().toISOString();
const file = resolve(out, `hub_kv-student-roster-${savedAt.replace(/[:.]/g, '-')}.json`);
writeFileSync(file, JSON.stringify({ kind: 'student-roster-change', savedAt, removedIds: removeIds, addedId: addedId || undefined, removed, deletedRows,
  deletedAccounts: accounts, // 되돌리기 대상 아님(기록용)
  rows: changedLists.map(([k, L]) => ({ key: k, updated_at: L.row.updated_at, value: L.row.value })) }, null, 2), { mode: 0o600 });
console.log(`백업: ${file}`);

// students를 먼저 쓴다(학생이 빠지면 화면에서 그 학생 기록도 안 보인다), 그다음 다른 모음, 비공개 줄
const order = changedLists.sort(([a], [b]) => (a === 'students' ? -1 : b === 'students' ? 1 : 0));
for (const [k, L] of order) {
  const e = await writeRow(L.row, L.cur);
  if (e) die(`${k}: ${e}${k !== 'students' ? ' — 앞 모음은 이미 바뀌었습니다' : ''} (백업은 남아 있음)\n${restoreCmd(file)}`);
  console.log(`${k}: 적용했습니다`);
}
for (const d of deletedRows) { const e = await deleteRow(d); if (e) die(`${d.key}: ${e} — 앞 것은 이미 바뀌었습니다 (백업은 남아 있음)\n${restoreCmd(file)}`); }
if (deletedRows.length) console.log(`비공개 줄 ${deletedRows.length}줄을 지웠습니다`);
// 계정은 기록을 다 고친 뒤 마지막에 (되돌릴 수 없으므로)
for (const p of accounts) {
  const w = await fetch(`${url}/auth/v1/admin/users/${encodeURIComponent(p.id)}`, { method: 'DELETE', headers: H });
  if (!w.ok) die(`계정 삭제 실패 ${w.status} (기록 변경은 이미 적용됨, 백업은 남아 있음)`);
  const left = await fetch(`${url}/rest/v1/profiles?id=eq.${encodeURIComponent(p.id)}&select=id`, { headers: H });
  const n = left.ok ? (await left.json()).length : -1;
  console.log(`학생 ${p.student_id}의 계정을 지웠습니다 (profiles 남은 줄 ${n < 0 ? '확인 못 함' : n})`);
}
if (addedId) console.log(`넣은 학생 id: ${addedId} (roster.csv에 넣을 때 이 id)`);
console.log('열린 화면에는 실시간으로 들어갑니다');
