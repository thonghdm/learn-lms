import { BadRequestException } from '@nestjs/common';
import { ruleSourceMeta } from '../../enrollments/enrollment-sources';
import {
  CANONICAL_DELETE_PAYLOAD_HASH,
  canonicalizeEditRulePayload,
  hashCanonicalPayload,
  hasTimezoneOffset,
  normalizeIsoOrNull,
} from './assignment-edit-canonicalizer';

describe('assignment-edit-canonicalizer', () => {
  const baseRule = {
    id: 'rule-1',
    courseId: 'course-1',
    programId: null,
    targetType: 'GROUP' as const,
    orgUnitIds: ['ou-b', 'ou-a', 'ou-a'],
    roleIds: ['role-2', 'role-1'],
    userIds: [],
    policy: 'AUTO_ENROLL' as const,
    dueAt: new Date('2026-12-25T10:00:00.000Z'),
    note: '  initial note  ',
  };

  it('canonicalizes GROUP payloads identically with sorted deduplicated targets and stable hashes', () => {
    const first = canonicalizeEditRulePayload(baseRule, {
      orgUnitIds: ['ou-b', 'ou-a', 'ou-b'],
      roleIds: ['role-2', 'role-1', 'role-1'],
      dueAt: '2026-12-30T08:00:00+07:00',
      note: '   updated   ',
    });
    const second = canonicalizeEditRulePayload(baseRule, {
      orgUnitIds: ['ou-a', 'ou-b'],
      roleIds: ['role-1', 'role-2'],
      dueAt: '2026-12-30T01:00:00.000Z',
      note: 'updated',
    });

    expect(first).toEqual(second);
    expect(first).toEqual({
      action: 'EDIT',
      targetType: 'GROUP',
      orgUnitIds: ['ou-a', 'ou-b'],
      roleIds: ['role-1', 'role-2'],
      userIds: [],
      policy: 'AUTO_ENROLL',
      dueAt: '2026-12-30T01:00:00.000Z',
      note: 'updated',
    });
    expect(hashCanonicalPayload(first)).toBe(hashCanonicalPayload(second));
    expect(CANONICAL_DELETE_PAYLOAD_HASH).toBe(
      hashCanonicalPayload({ action: 'DELETE' }),
    );
  });

  it('preserves rule defaults and trims blank notes to null when fields are omitted', () => {
    const result = canonicalizeEditRulePayload(
      { ...baseRule, dueAt: null, note: '   ' },
      {},
    );
    expect(result).toEqual({
      action: 'EDIT',
      targetType: 'GROUP',
      orgUnitIds: ['ou-a', 'ou-b'],
      roleIds: ['role-1', 'role-2'],
      userIds: [],
      policy: 'AUTO_ENROLL',
      dueAt: null,
      note: null,
    });
  });

  it('rejects mixed GROUP/INDIVIDUAL target fields and enforces timezone offset when requested', () => {
    expect(() =>
      canonicalizeEditRulePayload(baseRule, {
        targetType: 'GROUP',
        userIds: ['u-1'],
      }),
    ).toThrow(BadRequestException);

    expect(() =>
      canonicalizeEditRulePayload(baseRule, {
        targetType: 'INDIVIDUAL',
        orgUnitIds: ['ou-a'],
      }),
    ).toThrow(BadRequestException);

    expect(() =>
      canonicalizeEditRulePayload(
        baseRule,
        { dueAt: '2026-12-30T08:00:00' },
        { requireTimezoneOffset: true },
      ),
    ).toThrow(BadRequestException);

    expect(hasTimezoneOffset('2026-12-30T08:00:00+07:00')).toBe(true);
    expect(hasTimezoneOffset('2026-12-30T08:00:00')).toBe(false);
    expect(normalizeIsoOrNull('invalid')).toBeNull();
  });

  it('constructs canonical course and program source keys via ruleSourceMeta', () => {
    expect(ruleSourceMeta({ id: 'rule-1', programId: null })).toEqual({
      sourceType: 'COURSE_ASSIGNMENT',
      sourceKey: 'COURSE_ASSIGNMENT:rule-1',
      assignmentRuleId: 'rule-1',
      programId: null,
    });
    expect(ruleSourceMeta({ id: 'rule-2', programId: 'prog-9' })).toEqual({
      sourceType: 'PROGRAM_ASSIGNMENT',
      sourceKey: 'PROGRAM_ASSIGNMENT:rule-2',
      assignmentRuleId: 'rule-2',
      programId: 'prog-9',
    });
  });
});
