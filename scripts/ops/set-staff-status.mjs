// 운영 DB 교직원 재직 상태 바꾸기 (오더 S, 2026-12-05). hub_kv의 teachers 줄 하나만 고친다.
// - 이름은 이 파일에 없다: 실행할 때 인자로 준다. 출력에도 이름을 쓰지 않는다(몇 번째 줄 · 상태만).
// - 기본은 --dry-run: 바뀔 사람 수와 상태 변화만 보여 주고 쓰지 않는다. 쓰려면 --apply.
// - 쓰기 전 teachers 줄 전체를 백업 파일로 저장한다(레포 밖 경로만 받는다).
// - 쓰기는 읽은 updated_at과 같을 때만(그 사이 누가 저장했으면 멈춘다).
// - 되돌리기: --restore <백업 파일> — 이 스크립트가 바꾼 사람(백업 파일의 changed)의 employStatus · leaveDate · leaving만 백업 값으로.
//   그 사이 인사 탭에서 고친 다른 값은 남는다. 줄 전체를 백업으로 덮으려면 --restore-all (그 사이 수정도 사라짐). 역시 --apply가 있어야 쓴다.
// - 같은 상태로 --set 하면 "변화 없음"으로 알리고 쓰지 않는다. 날짜 없이 "퇴직"으로 바꾸면 예전 퇴직(예정)일이 그대로 남는다(출력에 보인다).
//
// 사용:
//   node scripts/ops/set-staff-status.mjs <.env.local> <백업 폴더> --set "이름:이직 예정" --set "이름:이직 예정:2026-12-18" [--apply]
//   node scripts/ops/set-staff-status.mjs <.env.local> <백업 폴더> --set "이름:퇴직:2026-11-30" [--apply]
//   node scripts/ops/set-staff-status.mjs <.env.local> <백업 폴더> --restore <백업 파일> [--apply]
//   node scripts/ops/set-staff-status.mjs <.env.local> <백업 폴더> --restore-all <백업 파일> [--apply]
// 상태: 재직 · 휴직 · 이직 예정 · 퇴직. 날짜는 퇴직(예정)일(이직 예정은 비우면 미정, 지나면 화면에서 퇴직 취급).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const STATUS = ['재직', '휴직', '이직 예정', '퇴직'];
const args = process.argv.slice(2);
const [envPath, backupDir] = args;
const sets = [], flags = new Set();
let restore = '';
for (let i = 2; i < args.length; i++) {
  if (args[i] === '--set') sets.push(args[++i] || '');
  else if (args[i] === '--restore') restore = args[++i] || '';
  else if (args[i] === '--restore-all') { restore = args[++i] || ''; flags.add('--all'); }
  else flags.add(args[i]);
}
const apply = flags.has('--apply');
const die = m => { console.log(m); process.exit(1); };
if (!envPath || !backupDir || (!sets.length && !restore)) die('사용: node scripts/ops/set-staff-status.mjs <.env.local> <백업 폴더> --set "이름:상태[:YYYY-MM-DD]" … [--apply] | --restore <백업 파일> [--apply]');

const repo = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const out = resolve(backupDir);
if (out === repo || out.startsWith(repo + sep)) die('백업 폴더는 저장소 밖이어야 합니다');

const env = Object.fromEntries(readFileSync(envPath, 'utf8').split('\n')
  .filter(l => /^[A-Z_]+=/.test(l)).map(l => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).trim().replace(/^"|"$/g, '')]; }));
const url = env.NEXT_PUBLIC_SUPABASE_URL, key = env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) die('env에 NEXT_PUBLIC_SUPABASE_URL · SUPABASE_SERVICE_ROLE_KEY가 없습니다');
const H = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };

const res = await fetch(`${url}/rest/v1/hub_kv?key=eq.teachers&select=value,updated_at`, { headers: H });
if (!res.ok) die(`조회 실패 ${res.status}`);
const [row] = await res.json();
if (!row || !Array.isArray(row.value)) die('hub_kv에 teachers 줄이 없습니다');
const teachers = row.value;

const FIELDS = ['employStatus', 'leaveDate', 'leaving'];
let next, changed = [];
if (restore) {
  const b = JSON.parse(readFileSync(restore, 'utf8'));
  if (b.key !== 'teachers' || !Array.isArray(b.value)) die('teachers 백업 파일이 아닙니다');
  const old = new Map(b.value.map(t => [t.id, t]));
  const ids = new Set(b.changed || []);
  const diff = teachers.filter(t => JSON.stringify(t) !== JSON.stringify(old.get(t.id))).length + b.value.filter(t => !teachers.some(x => x.id === t.id)).length;
  console.log(`백업(${b.savedAt}) 이후 달라진 교직원 ${diff}명 (그중 이 스크립트가 바꾼 사람 ${ids.size}명)`);
  if (flags.has('--all')) {
    next = b.value;
    console.log(`줄 전체 되돌리기: 지금 ${teachers.length}명 → 백업 ${next.length}명 (그 사이 다른 수정도 사라짐)`);
  } else {
    if (!Array.isArray(b.changed)) die('이 백업에는 바꾼 사람 목록이 없습니다. 줄 전체로 되돌리려면 --restore-all');
    next = teachers.map(t => {
      if (!ids.has(t.id)) return t;
      const o = old.get(t.id) || {}, n = { ...t };
      for (const k of FIELDS) { if (k in o) n[k] = o[k]; else delete n[k]; }
      return n;
    });
    console.log(`재직 상태만 되돌리기: ${ids.size}명의 ${FIELDS.join(' · ')}`);
  }
} else {
  next = teachers.map(t => ({ ...t }));
  for (const s of sets) {
    const [name, status, date] = s.split(':').map(x => (x || '').trim());
    if (!name || !STATUS.includes(status)) die(`--set 형식: "이름:상태[:YYYY-MM-DD]" (상태: ${STATUS.join(' · ')})`);
    if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) die('날짜는 YYYY-MM-DD');
    const idx = next.map((t, i) => (t.name === name ? i : -1)).filter(i => i >= 0);
    if (idx.length !== 1) die(`이름이 정확히 한 명과 맞아야 합니다 (맞은 사람 ${idx.length}명) — 아무것도 쓰지 않았습니다`);
    const t = next[idx[0]];
    const before = `${t.employStatus || (t.leaving ? '이직 예정(예전 표시)' : '재직')}${t.leaveDate ? ` ${t.leaveDate}` : ''}`;
    const was = JSON.stringify(FIELDS.map(k => t[k]));
    t.employStatus = status;
    delete t.leaving; // 예전 표시는 상태 하나로 합친다
    if (date) t.leaveDate = date;
    else if (status === '재직' || status === '휴직') delete t.leaveDate;
    if (JSON.stringify(FIELDS.map(k => t[k])) === was) { console.log(`${idx[0] + 1}번째 교직원: 변화 없음 (이미 ${before})`); continue; }
    changed.push(t.id);
    console.log(`${idx[0] + 1}번째 교직원: ${before} → ${status}${t.leaveDate ? ` ${t.leaveDate}` : ''}`);
  }
}

if (!restore && !changed.length) { console.log('바뀌는 사람이 없어 쓰지 않았습니다'); process.exit(0); }
if (!apply) { console.log('dry-run: 쓰지 않았습니다. 쓰려면 --apply'); process.exit(0); }

mkdirSync(out, { recursive: true });
const savedAt = new Date().toISOString();
const file = resolve(out, `hub_kv-teachers-${savedAt.replace(/[:.]/g, '-')}.json`);
writeFileSync(file, JSON.stringify({ key: 'teachers', savedAt, updated_at: row.updated_at, changed, value: teachers }, null, 2));
console.log(`백업: ${file}`);

const w = await fetch(`${url}/rest/v1/hub_kv?key=eq.teachers&updated_at=eq.${encodeURIComponent(row.updated_at)}`, {
  method: 'PATCH', headers: { ...H, Prefer: 'return=representation' }, body: JSON.stringify({ value: next, updated_at: new Date().toISOString() }),
});
if (!w.ok) die(`쓰기 실패 ${w.status} (백업은 남아 있음)`);
const wrote = await w.json();
if (!wrote.length) die('그 사이 다른 저장이 있어 쓰지 않았습니다. 다시 실행하세요');
console.log('적용했습니다. 열린 화면에는 실시간으로 들어갑니다');
