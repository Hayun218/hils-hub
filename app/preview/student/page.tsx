// 학생 화면 미리보기 (로컬 모드 전용): 가상 학생으로 학생 계정 화면을 본다. 운영 모드에서는 404.
import { notFound } from 'next/navigation';
import { previewAllowed } from '@/lib/preview';
import StudentPreview from './StudentPreview';

export default function Page() {
  if (!previewAllowed()) notFound();
  return <StudentPreview />;
}
