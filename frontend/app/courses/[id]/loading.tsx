import { PageLoadingRegion } from "@/components/ui/loading";
import { Skeleton } from "@/components/ui/skeleton";

export default function CourseLoading() {
  return (
    <PageLoadingRegion className="min-h-screen bg-background">
      <div className="border-b">
        <div className="container-page flex h-16 items-center justify-between">
          <Skeleton className="h-8 w-32" />
          <Skeleton className="h-9 w-24" />
        </div>
      </div>
      <div className="container-page grid gap-7 py-8 lg:grid-cols-[minmax(0,2fr)_minmax(19rem,1fr)] lg:gap-10">
        <div className="space-y-6">
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-12 w-4/5" />
          <Skeleton className="h-5 w-full" />
          <Skeleton className="aspect-video rounded-2xl" />
          <Skeleton className="h-10 w-2/3" />
          <div className="space-y-3">
            {Array.from({ length: 3 }, (_, index) => (
              <Skeleton key={index} className="h-14 w-full rounded-xl" />
            ))}
          </div>
        </div>
        <div className="space-y-4 rounded-2xl border p-5">
          <Skeleton className="h-7 w-1/2" />
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-5 w-3/4" />
          <Skeleton className="h-5 w-2/3" />
        </div>
      </div>
    </PageLoadingRegion>
  );
}
