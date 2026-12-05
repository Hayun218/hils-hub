// 로컬 모드 전용 미리보기 (운영 모드에서는 경로가 없다 = 404). 운영 DB · service role을 쓰지 않고 가상 시연 데이터(lib/seed.ts)만 쓴다.
import { isCloud } from './rules.ts';

export const PREVIEW_PREFIX = '/preview/';
/** 이 서버 · 빌드에서 미리보기를 열 수 있는가 (Supabase 키가 있으면 = 운영 모드 → 닫힘) */
export const previewAllowed = () => !isCloud();
