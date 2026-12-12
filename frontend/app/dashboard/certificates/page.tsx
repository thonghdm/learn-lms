import { MobileLayout } from "@/components/layout/mobile-layout";
import { CertificatesCenterView as MobileView } from "@/components/learner/mobile/CertificatesCenterView";
import { CertificatesCenterView } from '@/components/learner/CertificatesCenterView';

export default function CertificatesCenterPage() {
  return (
    <MobileLayout mobile={<MobileView />}>
      <CertificatesCenterView />
    </MobileLayout>
  );
}
