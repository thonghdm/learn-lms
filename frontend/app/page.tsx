import { MobileCta } from "./mobile-cta";
import { MainNav } from "@/components/layout/main-nav";
import { HeroSection } from "@/components/home/hero-section";
import { FeaturedCourses } from "@/components/home/featured-courses";
import { TrainingWorkflow } from "@/components/home/training-workflow";

export default function Home() {
  return (
    <div className="flex flex-1 flex-col bg-background">
      <MainNav />
      <main id="main-content" className="flex-1 w-full">
        <HeroSection />
        <FeaturedCourses />
        <TrainingWorkflow />
        <MobileCta />
      </main>
    </div>
  );
}
