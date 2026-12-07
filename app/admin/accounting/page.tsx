'use client';
import { useAuth } from '@/lib/auth';
import { RequestTab } from '@/components/Accounting';
import { PageHead } from '@/components/ui';

export default function PurchaseRequestPage() {
  const auth = useAuth();
  return (
    <div className="page flat">
      <PageHead title="구입 신청" />
      <RequestTab me={auth.me?.teacherId || ''} />
    </div>
  );
}
