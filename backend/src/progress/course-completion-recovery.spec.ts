import { CourseCompletionService } from './course-completion.service';

describe('CourseCompletionService.recoverPendingAttendanceCompletions', () => {
  it('drains healthy enrollments even when head-of-line courses fail asset staging', async () => {
    const queryRaw = jest
      .fn()
      .mockResolvedValueOnce([
        { enrollmentId: 'e-bad-1', courseId: 'c-bad' },
        { enrollmentId: 'e-bad-2', courseId: 'c-bad' },
      ])
      .mockResolvedValueOnce([
        { enrollmentId: 'e-good-1', courseId: 'c-good' },
      ]);

    const db = {
      $queryRaw: queryRaw,
      $transaction: jest.fn(async (cb: (tx: unknown) => Promise<unknown>) => cb(db)),
    };

    const service = new CourseCompletionService(undefined, db as never);

    jest
      .spyOn(
        service as unknown as {
          prepareCertificateAssets: (courseId: string) => Promise<unknown>;
        },
        'prepareCertificateAssets',
      )
      .mockImplementation(async (courseId: string) => {
        if (courseId === 'c-bad') {
          throw new Error('Asset fetch failed');
        }
        return undefined;
      });

    const reconcileSpy = jest
      .spyOn(service, 'reconcileEnrollment')
      .mockResolvedValue({ completed: true, certificateIssued: true } as never);

    const result = await service.recoverPendingAttendanceCompletions(2);

    expect(queryRaw).toHaveBeenCalledTimes(2);
    expect(reconcileSpy).toHaveBeenCalledTimes(1);
    expect(reconcileSpy).toHaveBeenCalledWith(
      expect.anything(),
      'e-good-1',
      undefined,
    );
    expect(result).toEqual({ scanned: 3, reconciled: 1, failed: 2 });
  });
});
