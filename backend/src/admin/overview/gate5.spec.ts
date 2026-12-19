import { PayloadTooLargeException } from '@nestjs/common';
import { reportCsv } from './report-data.service';
import { ReadinessController } from '../../readiness.controller';
import { PrismaService } from '../../prisma/prisma.service';

it('accepts ten thousand rows and rejects overflow before formatting', () => {
  const rows = Array.from({length: 10000}, (_, id) => ({ id, name: '=1' }));
  const csv = reportCsv(rows);
  expect(csv.split('\r\n')).toHaveLength(10001);
  expect(csv).toContain("'=1");
  expect(() => reportCsv([...rows, rows[0]])).toThrow(PayloadTooLargeException);
});

it('recovers readiness after database failure and refuses probes on shutdown', async () => {
  const query = jest.fn().mockRejectedValueOnce(new Error('private')).mockResolvedValue([]);
  const controller = new ReadinessController({ $queryRaw: query } as unknown as PrismaService);
  await expect(controller.ready()).rejects.toMatchObject({ status: 503 });
  await expect(controller.ready()).resolves.toEqual({ status: 'ok' });
  const pending = controller.ready();
  controller.beginShutdown();
  await expect(pending).rejects.toMatchObject({ status: 503 });
  controller.onModuleDestroy();
  await expect(controller.ready()).rejects.toMatchObject({ status: 503 });
  expect(query).toHaveBeenCalledTimes(3);
});
