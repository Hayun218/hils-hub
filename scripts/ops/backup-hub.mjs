// 읽기 전용 백업: 운영 Supabase의 hub_kv · profiles 전체와 Storage hub-files 파일을 로컬 폴더로 내려받는다.
// GET · list만 한다(쓰기 없음). 출력은 건수 · 크기만, 값 · 이름 · 키는 출력하지 않는다.
// 저장 폴더는 git 작업 폴더 밖이어야 한다(실제 학생 기록). 폴더 700 · 파일 600.
// 되돌리기(hub_kv 덮어쓰기)는 운영 DB 쓰기라 하윤 확인 뒤 따로 한다.
// 처음 쓴 때: 2026-12-09 학교장 1차 컨펌 전 (하윤 "슈퍼베이스 데이터 백업도 우선 진행해둬").
// 사용: node scripts/ops/backup-hub.mjs <.env.local 경로> <저장 폴더>   (예: ~/hils-hub-backups/YYYY-MM-DD-이름)
import { readFileSync, writeFileSync, mkdirSync, chmodSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { execSync } from 'node:child_process';

const [envPath, outDir] = process.argv.slice(2);
if (!envPath || !outDir) { console.log('사용: node scripts/ops/backup-hub.mjs <.env.local> <저장 폴더>'); process.exit(1); }
const env = Object.fromEntries(readFileSync(envPath, 'utf8').split('\n')
  .filter(l => /^[A-Z_]+=/.test(l)).map(l => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).trim().replace(/^"|"$/g, '')]; }));
const url = env.NEXT_PUBLIC_SUPABASE_URL, key = env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) { console.log('env에 NEXT_PUBLIC_SUPABASE_URL · SUPABASE_SERVICE_ROLE_KEY가 없습니다'); process.exit(1); }
const H = { apikey: key, Authorization: `Bearer ${key}` };

const out = resolve(outDir);
mkdirSync(out, { recursive: true, mode: 0o700 });
let inGit = true;
try { execSync('git rev-parse --is-inside-work-tree', { cwd: out, stdio: 'pipe' }); } catch { inGit = false; }
if (inGit) { console.log('저장 폴더가 git 작업 폴더 안입니다 — 저장소 밖 폴더를 주세요'); process.exit(1); }
chmodSync(out, 0o700);
const save = (p, data) => { mkdirSync(dirname(p), { recursive: true, mode: 0o700 }); writeFileSync(p, data, { mode: 0o600 }); chmodSync(p, 0o600); };

async function table(name) {
  const all = [];
  for (let from = 0; ; from += 1000) {
    const r = await fetch(`${url}/rest/v1/${name}?select=*`, { headers: { ...H, Range: `${from}-${from + 999}` } });
    if (!r.ok) throw new Error(`${name} 조회 실패 ${r.status}`);
    const rows = await r.json(); all.push(...rows);
    if (rows.length < 1000) break;
  }
  save(join(out, `${name}.json`), JSON.stringify(all, null, 1));
  console.log(`${name}: ${all.length}줄`);
}
await table('hub_kv');
await table('profiles');

// Storage: 폴더를 따라 내려가며 목록 → 파일 내려받기
const files = [];
async function list(prefix) {
  for (let offset = 0; ; offset += 1000) {
    const r = await fetch(`${url}/storage/v1/object/list/hub-files`, { method: 'POST', headers: { ...H, 'Content-Type': 'application/json' }, body: JSON.stringify({ prefix, limit: 1000, offset }) });
    if (!r.ok) throw new Error(`파일 목록 실패 ${r.status}`);
    const items = await r.json();
    for (const it of items) {
      const p = prefix ? `${prefix}/${it.name}` : it.name;
      if (it.id) files.push(p); else await list(p);
    }
    if (items.length < 1000) break;
  }
}
await list('');
let bytes = 0, fail = 0;
for (const p of files) {
  const r = await fetch(`${url}/storage/v1/object/hub-files/${p.split('/').map(encodeURIComponent).join('/')}`, { headers: H });
  if (!r.ok) { fail++; continue; }
  const b = Buffer.from(await r.arrayBuffer()); bytes += b.length;
  save(join(out, 'files', p), b);
}
console.log(`파일: ${files.length - fail}/${files.length}개, ${Math.round(bytes / 1024)}KB${fail ? `, 실패 ${fail}` : ''}`);
console.log(`저장: ${out}`);
