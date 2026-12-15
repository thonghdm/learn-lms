import type { Prisma } from '@prisma/client';

type Work = {
  currentStatus: string;
  currentAttemptNumber: number;
  additionalAttemptsGranted: number;
  attempts: { resubmitDueAt: Date | null }[];
};

export function submissionPolicy(
  assignment: {
    availableFrom: Date | null;
    dueAt: Date | null;
    maxAttempts: number | null;
    allowResubmitBeforeReview: boolean;
  },
  work: Work | null | undefined,
  now: Date,
) {
  const maxAttempts = assignment.maxAttempts === null
    ? null
    : assignment.maxAttempts + (work?.additionalAttemptsGranted ?? 0);
  const returned = work?.currentStatus === 'RETURNED';
  const effectiveDue = returned ? work.attempts[0]?.resubmitDueAt : assignment.dueAt;
  const scheduled = Boolean(assignment.availableFrom && assignment.availableFrom > now);
  let reason: string | null = null;
  if (scheduled) reason = 'This homework assignment is not open yet';
  else if (work?.currentStatus === 'APPROVED' || work?.currentStatus === 'FAILED')
    reason = 'This homework submission is complete';
  else if (effectiveDue && effectiveDue < now)
    reason = returned ? 'The resubmission deadline has passed' : 'The homework deadline has passed';
  else if (work?.currentStatus === 'SUBMITTED' && !assignment.allowResubmitBeforeReview)
    reason = 'Resubmission is not allowed before review';
  else if (work && maxAttempts !== null && work.currentAttemptNumber >= maxAttempts)
    reason = 'No attempts remain for this assignment';
  return { scheduled, effectiveDue, maxAttempts, reason };
}

export async function pendingSubmissionIds(
  db: Prisma.TransactionClient,
  rows: { submissions: { id: string }[] }[],
) {
  const ids = rows.flatMap(row => row.submissions.map(work => work.id));
  if (!ids.length) return new Set<string>();
  const jobs = await db.homeworkFileDeletion.findMany({
    where: {
      ownerType: 'HomeworkSubmission',
      ownerId: { in: ids },
      status: { in: ['PENDING', 'PROCESSING', 'FAILED'] },
    },
    select: { ownerId: true },
  });
  return new Set(jobs.map(job => job.ownerId));
}
