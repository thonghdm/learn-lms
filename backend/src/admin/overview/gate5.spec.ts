import { PayloadTooLargeException } from '@nestjs/common';
import { REPORT_CSV_MAX_ROWS, reportCsv } from './report-data.service';
import { ReadinessController } from '../../readiness.controller';
import { PrismaService } from '../../prisma/prisma.service';

it('accepts ten thousand rows and rejects overflow before formatting', () => {
  const rows = Array.from({ length: 10000 }, (_, id) => ({ id, name: '=1' }));
  const csv = reportCsv(rows);
  expect(csv.split('\r\n')).toHaveLength(10001);
  expect(csv).toContain("'=1");
  expect(() => reportCsv([...rows, rows[0]])).toThrow(PayloadTooLargeException);
});

describe('reportCsv baseline characterization', () => {
  it('B01: handles empty rows with omitted, empty, and submittedAt emptyColumns', () => {
    expect(reportCsv([])).toBe('\ufeff');
    expect(reportCsv([], [])).toBe('\ufeff');
    expect(reportCsv([], ['colA', 'colB'])).toBe('\ufeff"colA","colB"');
    expect(reportCsv([], ['id', 'submittedAt'])).toBe(
      '\ufeff"id","submittedAt","submittedAtBusiness"',
    );
    expect(reportCsv([], ['id', 'submittedAtBusiness', 'submittedAt'])).toBe(
      '\ufeff"id","submittedAtBusiness","submittedAt"',
    );
  });

  it('B02: preserves first-seen column order across heterogeneous rows', () => {
    const csv = reportCsv(
      [
        { b: 1, a: 2 },
        { a: 3, c: 4 },
        { d: 5, b: 6 },
      ],
      ['ignored'],
    );
    expect(csv).toBe(
      '\ufeff"b","a","c","d"\r\n"1","2","",""\r\n"","3","4",""\r\n"6","","","5"',
    );
  });

  it('B03: preserves BOM, CRLF, escaping, multiline, whitespace, and Unicode', () => {
    const csv = reportCsv([
      {
        text: 'a, "b"\nc\r\nd',
        vi: 'Tiếng Việt có dấu: Đặng Thị Hương',
        zh: '繁體中文測試：學習進度',
        emoji: '🎓✅',
        empty: '',
        ws: '   ',
      },
    ]);
    const expected =
      '\ufeff"text","vi","zh","emoji","empty","ws"\r\n' +
      '"a, ""b""\nc\r\nd","Tiếng Việt có dấu: Đặng Thị Hương","繁體中文測試：學習進度","🎓✅","","   "';
    expect(csv).toBe(expected);
    expect(Buffer.from(csv, 'utf8').subarray(0, 3)).toEqual(
      Buffer.from([0xef, 0xbb, 0xbf]),
    );
  });

  it('B04: preserves serialization of numbers, booleans, objects, arrays, null, undefined, and invalid Date', () => {
    const csv = reportCsv([
      {
        int: 42,
        neg: -7.5,
        zero: 0,
        negZero: -0,
        nan: Number.NaN,
        inf: Number.POSITIVE_INFINITY,
        boolT: true,
        boolF: false,
        obj: { vi: 'Đơn vị A', en: 'Unit "A"' },
        arr: [1, 'x'],
        nil: null,
        undef: undefined,
      },
    ]);
    expect(csv).toBe(
      '\ufeff"int","neg","zero","negZero","nan","inf","boolT","boolF","obj","arr","nil","undef"\r\n' +
        '"42","-7.5","0","0","NaN","Infinity","true","false","{""vi"":""Đơn vị A"",""en"":""Unit \\""A\\""""}","[1,""x""]","",""',
    );
    expect(() => reportCsv([{ d: new Date('invalid') }])).toThrow(RangeError);
  });

  it('B05: preserves CSV formula injection escaping and numeric vs string distinction', () => {
    const csv = reportCsv([
      {
        eq: '=SUM(A1:A2)',
        plus: '+1+1',
        minus: '-1+1',
        at: '@cmd',
        tab: '\t1',
        cr: '\r1',
        lf: '\n1',
        wsEq: '  =1',
        quoted: '"=1"',
        numNeg: -123,
        strNeg: '-123',
      },
    ]);
    expect(csv).toBe(
      '\ufeff"eq","plus","minus","at","tab","cr","lf","wsEq","quoted","numNeg","strNeg"\r\n' +
        '"\'=SUM(A1:A2)","\'+1+1","\'-1+1","\'@cmd","\'\t1","\'\r1","\'\n1","\'  =1","""=1""","-123","\'-123"',
    );
  });

  it('B06: preserves Date ISO conversion and Asia/Ho_Chi_Minh submittedAtBusiness precedence', () => {
    const csv = reportCsv([
      {
        id: '1',
        submittedAt: new Date('2026-12-15T17:00:00.000Z'),
      },
      {
        id: '2',
        submittedAt: new Date('2026-12-31T17:00:00.000Z'),
        submittedAtBusiness: 'explicit-business-time',
      },
      {
        id: '3',
        submittedAt: null,
      },
      {
        id: '4',
        submittedAt: new Date('2026-12-16T01:02:03.000Z'),
        submittedAtBusiness: null,
      },
    ]);
    expect(csv).toBe(
      '\ufeff"id","submittedAt","submittedAtBusiness"\r\n' +
        '"1","2026-12-15T17:00:00.000Z","2026-12-16T00:00:00+07:00"\r\n' +
        '"2","2026-12-31T17:00:00.000Z","explicit-business-time"\r\n' +
        '"3","",""\r\n' +
        '"4","2026-12-16T01:02:03.000Z",""',
    );
  });

  it('B07: enforces REPORT_CSV_MAX_ROWS = 10000 boundary', () => {
    expect(REPORT_CSV_MAX_ROWS).toBe(10_000);
    const maxRows = Array.from({ length: REPORT_CSV_MAX_ROWS }, (_, i) => ({
      i,
    }));
    expect(reportCsv(maxRows).split('\r\n')).toHaveLength(10_001);
    expect(() => reportCsv([...maxRows, { i: REPORT_CSV_MAX_ROWS }])).toThrow(
      new PayloadTooLargeException('CSV row limit exceeded'),
    );
  });
});

it('recovers readiness after database failure and refuses probes on shutdown', async () => {
  const query = jest
    .fn()
    .mockRejectedValueOnce(new Error('private'))
    .mockResolvedValue([]);
  const controller = new ReadinessController({
    $queryRaw: query,
  } as unknown as PrismaService);
  await expect(controller.ready()).rejects.toMatchObject({ status: 503 });
  await expect(controller.ready()).resolves.toEqual({ status: 'ok' });
  const pending = controller.ready();
  controller.beginShutdown();
  await expect(pending).rejects.toMatchObject({ status: 503 });
  controller.onModuleDestroy();
  await expect(controller.ready()).rejects.toMatchObject({ status: 503 });
  expect(query).toHaveBeenCalledTimes(3);
});
