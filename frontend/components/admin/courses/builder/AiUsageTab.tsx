"use client";
import { EnterpriseState } from "@/components/admin/shared/EnterpriseUI";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useAdminResource } from "@/hooks/useAdminResource";
import { useLocale } from "@/lib/i18n/use-locale";
import type { AiFeature, AiUsage } from "@/types/admin-course-builder";
import { panelClass } from "./BuilderUI";
export function AiUsageTab({ courseId }: { courseId: string }) {
  const { t, intlTag } = useLocale();
  const b = t.courseBuilder;
  const resource = useAdminResource<AiUsage>(
    `/admin/courses/${courseId}/ai-usage`,
  );
  const data = resource.data;
  const number = (n: number) =>
    new Intl.NumberFormat(intlTag, { maximumFractionDigits: 4 }).format(n);
  return (
    <EnterpriseState
      loading={resource.loading}
      error={resource.error}
      retry={resource.reload}
    >
      {data ? (
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className={panelClass}>
              <h2 className="text-sm text-muted-foreground">{b.totalTokens}</h2>
              <p className="mt-2 text-3xl font-semibold tabular-nums">
                {number(data.totalTokens)}
              </p>
            </div>
            <div className={panelClass}>
              <h2 className="text-sm text-muted-foreground">{b.totalPoints}</h2>
              <p className="mt-2 text-3xl font-semibold tabular-nums">
                {number(data.totalPoints)}
              </p>
              <p className="mt-2 text-xs text-muted-foreground">
                {b.pointsHint}
              </p>
            </div>
          </div>
          <div className="overflow-hidden rounded-xl border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{b.feature}</TableHead>
                  <TableHead>{b.totalTokens}</TableHead>
                  <TableHead>{b.totalPoints}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(
                  Object.entries(data.byFeature) as [
                    AiFeature,
                    { totalTokens: number; totalPoints: number },
                  ][]
                ).map(([feature, sum]) => (
                  <TableRow key={feature}>
                    <TableCell>{b.features[feature]}</TableCell>
                    <TableCell>{number(sum.totalTokens)}</TableCell>
                    <TableCell>{number(sum.totalPoints)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <section className="space-y-3">
            <h2 className="font-semibold">{b.history}</h2>
            {data.logs.length ? (
              <div className="overflow-hidden rounded-xl border bg-card">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{b.time}</TableHead>
                      <TableHead>{b.feature}</TableHead>
                      <TableHead>{b.model}</TableHead>
                      <TableHead>{b.totalTokens}</TableHead>
                      <TableHead>{b.totalPoints}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.logs.map((log) => (
                      <TableRow key={log.id}>
                        <TableCell className="whitespace-nowrap">
                          {new Intl.DateTimeFormat(intlTag, {
                            dateStyle: "medium",
                            timeStyle: "short",
                          }).format(new Date(log.createdAt))}
                        </TableCell>
                        <TableCell>{b.features[log.feature]}</TableCell>
                        <TableCell>{log.model}</TableCell>
                        <TableCell>{number(log.totalTokens)}</TableCell>
                        <TableCell>{number(log.points)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <p className={`${panelClass} text-muted-foreground`}>
                {t.common.admin.empty}
              </p>
            )}
          </section>
        </div>
      ) : null}
    </EnterpriseState>
  );
}
