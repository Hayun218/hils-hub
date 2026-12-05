// 읽기 전용 점검 (묶음 A Task 0): 운영 DB hub_kv에 시안 상수로 저장됐을 수 있는 값의 건수만 센다.
//   ① 날짜 "2027-03-16"(옛 DEMO_TODAY)  ② "2027 연도 도장"(옛 SCHOOL_YEAR): year · checkedYear = 2027, "2027학년도" 글자, period가 2027로 시작
// GET만 한다(쓰기 없음). 모음별 건수 · 필드 이름 · 마지막 저장일만 출력하고 값 · 이름 · 키는 출력하지 않는다.
// 사용: node scripts/ops/count-demo-date.mjs <.env.local 경로>
import { readFileSync } from 'node:fs';

const envPath = process.argv[2];
if (!envPath) { console.log('사용: node scripts/ops/count-demo-date.mjs <.env.local 경로>'); process.exit(1); }
const env = Object.fromEntries(readFileSync(envPath, 'utf8').split('\n')
  .filter(l => /^[A-Z_]+=/.test(l)).map(l => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).trim().replace(/^"|"$/g, '')]; }));
const url = env.NEXT_PUBLIC_SUPABASE_URL, key = env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) { console.log('env에 NEXT_PUBLIC_SUPABASE_URL · SUPABASE_SERVICE_ROLE_KEY가 없습니다'); process.exit(1); }

const res = await fetch(`${url}/rest/v1/hub_kv?select=key,value,updated_at`, { method: 'GET', headers: { apikey: key, Authorization: `Bearer ${key}` } });
if (!res.ok) { console.log('조회 실패', res.status); process.exit(1); }
const rows = await res.json();

const isId = p => /^\d+$/.test(p) || /^[a-z]{1,4}-[\w-]+$/i.test(p) || /^\d{4}-\d{2}-\d{2}/.test(p); // 배열 번호 · 기록 id · 날짜 키는 필드 이름이 아니다
const out = {};
for (const r of rows) {
  const group = String(r.key).startsWith('private:') ? 'private:*' : r.key;
  const g = out[group] ||= { 날짜_2027_03_16: 0, 연도_2027: 0, 필드: {}, 마지막저장: '' };
  const day = String(r.updated_at).slice(0, 10); if (day > g.마지막저장) g.마지막저장 = day;
  const hit = (kind, path) => { g[kind]++; const f = path.filter(p => !isId(p)).slice(-1)[0] || '(값)'; const k = `${kind === '연도_2027' ? '연도' : '날짜'}:${f}`; g.필드[k] = (g.필드[k] || 0) + 1; };
  const walk = (v, path) => {
    const last = path[path.length - 1];
    if (typeof v === 'string') {
      if (v.startsWith('2027-03-16')) hit('날짜_2027_03_16', path);
      else if (v.includes('2027학년도') || (last === 'period' && v.startsWith('2027'))) hit('연도_2027', path);
      return;
    }
    if (typeof v === 'number') { if (v === 2027 && (last === 'year' || last === 'checkedYear')) hit('연도_2027', path); return; }
    if (Array.isArray(v)) return v.forEach((x, i) => walk(x, [...path, String(i)]));
    if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) {
      if (k.startsWith('2027-03-16')) hit('날짜_2027_03_16', [...path, '(날짜 키)']);
      walk(x, [...path, k]);
    }
  };
  walk(r.value, []);
}
for (const [k, g] of Object.entries(out)) if (!g.날짜_2027_03_16 && !g.연도_2027) delete out[k];
console.log('hub_kv 줄 수', rows.length);
console.log(JSON.stringify(out, null, 1));
