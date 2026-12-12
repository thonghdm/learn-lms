'use client';

import { BarChart3 } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { useLocale } from '@/lib/i18n/use-locale';
import { resolveMultiLang } from '@/components/admin/shared/MultiLangInput';
import type { LearnerDashboard } from '@/types/learner-dashboard';

export function SkillDistributionCard({ dashboard }: { dashboard: LearnerDashboard }) {
  const { t, locale } = useLocale();
  const d = t.learningCenter;
  return (
    <Card className="rounded-xl border-0 shadow-none">
      <CardHeader className="p-4 pb-2">
        <CardTitle className='flex items-center gap-2'><BarChart3 aria-hidden='true' className='size-5 text-muted-foreground' />{d.skills.title}</CardTitle>
        <p className='hidden sm:block text-sm leading-6 text-muted-foreground'>{d.skills.description}</p>
      </CardHeader>
      <CardContent className="p-4 pt-1">
        {dashboard.skillDistribution.length === 0 ? <p className='py-3 text-center text-sm text-muted-foreground'>{d.skills.empty}</p> : (
          <div className='space-y-4'>
            {dashboard.skillDistribution.map((skill) => <div key={skill.tagId} className='space-y-2'>
              <div className='flex items-center justify-between gap-3 text-sm'><span className='break-words font-semibold'>{resolveMultiLang(skill.nameI18n, locale)}</span><span className='shrink-0 tabular-nums text-muted-foreground'>{skill.percent}%</span></div>
              <Progress value={skill.percent} aria-label={`${resolveMultiLang(skill.nameI18n, locale)} ${d.common.progressLabel(skill.percent)}`} className='h-1 [&>div]:bg-primary/75' />
              <div className='flex justify-between text-xs text-muted-foreground'><span>{d.skills.courseCount(skill.courseCount)}</span><span>{d.skills.completedCount(skill.completedCount)}</span></div>
            </div>)}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
