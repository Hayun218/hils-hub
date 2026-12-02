// 독서록·결과물·성적표 같은 파일. 운영 모드(Supabase)는 Storage 비공개 버킷 'hub-files', 시안 모드는 브라우저 IndexedDB.
// 함수 이름은 그대로라 화면 코드는 바꾸지 않는다. listFiles는 이 브라우저(IndexedDB)의 파일 (내보내기·Supabase로 올리기용).
import { CLOUD, FILE_BUCKET, supabase } from './supabase';
import { toast } from '@/lib/toast';

const DB = 'hils-hub-files';
const STORE = 'files';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

const tx = async <T,>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>) => {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const r = fn(db.transaction(STORE, mode).objectStore(STORE));
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
};
const localGet = (id: string) => tx<Blob | undefined>('readonly', s => s.get(id) as IDBRequest<Blob | undefined>);

export async function putFile(file: Blob, id = `file-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`) {
  if (CLOUD) {
    const { error } = await supabase!.storage.from(FILE_BUCKET).upload(id, file, { upsert: true, contentType: file.type || 'application/octet-stream' });
    if (error) throw new Error(`파일을 올리지 못했습니다: ${error.message}`);
    return id;
  }
  await tx('readwrite', s => s.put(file, id));
  return id;
}
export async function getFile(id: string): Promise<Blob | undefined> {
  if (CLOUD) {
    const { data } = await supabase!.storage.from(FILE_BUCKET).download(id);
    return data || (await localGet(id).catch(() => undefined)); // 올리기 전 파일은 이 브라우저에 있을 수 있다
  }
  return localGet(id);
}
export async function deleteFile(id: string) {
  if (CLOUD) { await supabase!.storage.from(FILE_BUCKET).remove([id]); return; }
  await tx('readwrite', s => s.delete(id));
}

export async function openFile(id: string, name: string) {
  const b = await getFile(id);
  if (!b) { toast('파일을 찾을 수 없습니다 (다른 브라우저에서 올린 파일일 수 있습니다)', 'error'); return; }
  const url = URL.createObjectURL(b);
  const a = document.createElement('a');
  a.href = url; a.download = name; a.target = '_blank';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** 이 브라우저(IndexedDB)에 저장된 파일 전체 (데이터 내보내기·Supabase Storage 이관용) */
export async function listFiles(): Promise<{ id: string; blob: Blob }[]> {
  const keys = (await tx('readonly', s => s.getAllKeys())) as IDBValidKey[];
  const out: { id: string; blob: Blob }[] = [];
  for (const k of keys) { const b = await localGet(String(k)); if (b) out.push({ id: String(k), blob: b }); }
  return out;
}
