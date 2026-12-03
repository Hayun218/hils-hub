'use client';
import { useAuth } from '@/lib/auth';
import { RequestTab } from '@/components/Accounting';
import { PageHead } from '@/components/ui';

export default function PurchaseRequestPage() {
  const auth = useAuth();
  return (
    <div className="page flat">
      <PageHead title="구입 신청" desc="비품 구입 신청 → 결재(승인) → 구입 완료. 신청한 내용과 진행 상태를 봅니다." />
      <RequestTab me={auth.me?.teacherId || ''} />
    </div>
  );
}
