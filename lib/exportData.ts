// 전체 데이터 내보내기: 이 브라우저에 쌓인 기록을 한 파일(JSON)로. Supabase로 일괄 이관할 때 이 파일을 원본으로 쓴다.
// 들어가는 것: 학교 데이터(hils-hub-demo-v2 전체), 계정·권한(비밀번호 해시는 빼고: Supabase Auth에서 새로 가입), 올린 파일(IndexedDB, base64).
// 주의: 브라우저 저장소는 주소마다 따로다 (localhost:3000과 Vercel 주소의 기록은 서로 다르다).
import { listFiles } from './fileStore';

export const EXPORT_FORMAT = 'hils-hub-export';

const toBase64 = (b: Blob) => new Promise<string>((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(String(r.result).split(',')[1] || '');
  r.onerror = () => rej(r.error);
  r.readAsDataURL(b);
});

export async function exportAll() {
  const read = (k: string) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
  const hub = read('hils-hub-demo-v2');
  const auth = read('hils-hub-auth-v1') as { accounts?: Record<string, unknown>[] } | null;
  const files = await listFiles().catch(() => []);
  const payload = {
    format: EXPORT_FORMAT,
    version: 1,
    exportedAt: new Date().toISOString(),
    origin: location.origin, // 어느 주소의 브라우저 기록인지
    hub, // 학생·기록·로드맵(현행·제안)·운영안·진단평가·생기부·회계 등 전부 (lib/types.ts HubState, supabase/schema.sql과 1:1)
    accounts: (auth?.accounts || []).map(a => ({ ...a, salt: undefined, hash: undefined })),
    files: await Promise.all(files.map(async f => ({ id: f.id, type: f.blob.type, size: f.blob.size, base64: await toBase64(f.blob) }))),
  };
  const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
  const name = `hils-hub-전체데이터-${new Date().toISOString().slice(0, 10)}.json`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return { name, files: payload.files.length, bytes: blob.size };
}
