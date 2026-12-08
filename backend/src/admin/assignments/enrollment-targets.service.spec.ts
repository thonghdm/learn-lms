import type { Db } from '../../rbac/rbac.service';
import { EnrollmentTargetsService } from './enrollment-targets.service';

describe('EnrollmentTargetsService', () => {
  it('uses a fixed set of queries to summarize one or many rules', async () => {
    const service = new EnrollmentTargetsService();
    const queryCounts = [];

    for (const ruleCount of [1, 10]) {
      const counts = { orgUnits: 0, roles: 0, users: 0 };
      const db = {
        orgUnit: {
          findMany: jest.fn(async () => {
            counts.orgUnits++;
            return [];
          }),
        },
        role: {
          findMany: jest.fn(async () => {
            counts.roles++;
            return [];
          }),
        },
        user: {
          findMany: jest.fn(async () => {
            counts.users++;
            return [];
          }),
        },
      } as unknown as Db;
      const rules = Array.from({ length: ruleCount }, (_, index) => ({
        id: `rule-${index}`,
        orgUnitIds: [`unit-${index}`],
        roleIds: [`role-${index}`],
        userIds: [`user-${index}`],
      }));

      await service.resolveListTargets(db, rules);
      queryCounts.push(counts);
    }

    expect(queryCounts).toEqual([
      { orgUnits: 1, roles: 1, users: 2 },
      { orgUnits: 1, roles: 1, users: 2 },
    ]);
  });
});
