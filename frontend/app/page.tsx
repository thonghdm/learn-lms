import { MobileLayout } from "@/components/layout/mobile-layout";
import { MobileCta } from "./mobile-cta";
import { Button } from '@/components/ui/button';
import Link from 'next/link';
import { MainNav } from '@/components/layout/main-nav';
import { HeroSection } from '@/components/home/hero-section';
import { FeaturedCourses } from '@/components/home/featured-courses';
import { GrowthFeatures } from '@/components/home/growth-features';

export default function Home() {
  return (
    <div className='flex flex-1 flex-col bg-background'>
      <MainNav />
      <main id='main-content' className='flex-1 w-full'>
        <HeroSection />
        <FeaturedCourses />
        <GrowthFeatures />

        <MobileLayout mobile={<MobileCta />}>
        <section aria-labelledby="cta-heading" className="bg-background py-10 sm:py-16 md:py-24">
          <div className="container-page">
            <div className="grid gap-6 rounded-xl border bg-card p-5 sm:p-6 md:grid-cols-[1fr_auto] md:items-center md:gap-8 md:p-10">
              <div className="space-y-2">
                <h2 id="cta-heading" className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl md:text-3xl">
                  Ready to start learning?
                </h2>
                <p className="max-w-2xl text-sm leading-6 text-muted-foreground md:text-base">
                  Create a free account, save courses, and pick up where you left off.
                </p>
              </div>
              <div className="flex flex-col gap-3 sm:flex-row">
                <Button asChild size="lg">
                  <Link href="/auth/signup">Create account</Link>
                </Button>
                <Button asChild size="lg" variant="outline">
                  <Link href="/contact">Contact us</Link>
                </Button>
              </div>
            </div>
          </div>
        </section>
        </MobileLayout>
      </main>
    </div>
  );
}
