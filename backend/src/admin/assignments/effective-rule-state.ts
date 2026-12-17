import { AssignmentOperationType, AssignmentPolicy, AssignmentTargetType } from '@prisma/client';
import {
  expandOrgUnitTree,
  matchesRuleAudienceForUser,
} from './smart-revoke-decision';

export interface ProposedRuleConfigSnapshot {
  targetType?: AssignmentTargetType;
  orgUnitIds?: string[];
  roleIds?: string[];
  userIds?: string[];
  policy?: AssignmentPolicy;
  dueAt?: string | null;
  note?: string | null;
}

export function isAppliedOperationItemStatus(status: string): boolean {
  return status === 'APPLIED' || status === 'RETAINED' || status === 'PROTECTED';
}

export function resolveEffectiveAppliedRulePairState(input: {
  operationType: AssignmentOperationType;
  itemStatus: string;
  proposedConfig: unknown;
  userId: string;
  userOrgUnitId: string | null;
  userRoleIds: string[];
  unitsById: Map<string, { id: string; parentId: string | null }>;
}): {
  withdrawnFromAutoEnroll: boolean;
  overrideDueAt: { hasOverride: boolean; dueAt: Date | null };
  effectivePolicy?: AssignmentPolicy;
  inProposedAudience?: boolean;
} {
  if (!isAppliedOperationItemStatus(input.itemStatus)) {
    return {
      withdrawnFromAutoEnroll: false,
      overrideDueAt: { hasOverride: false, dueAt: null },
    };
  }

  if (
    input.operationType === 'DELETE_RULE_KEEP_ENROLLMENTS' ||
    input.operationType === 'DELETE_RULE_REVOKE_ELIGIBLE'
  ) {
    return {
      withdrawnFromAutoEnroll: true,
      overrideDueAt: { hasOverride: false, dueAt: null },
    };
  }

  const cfg = (input.proposedConfig ?? {}) as ProposedRuleConfigSnapshot;
  const dueAt = cfg.dueAt ? new Date(cfg.dueAt) : null;

  if (input.operationType === 'DEADLINE_RECONCILE') {
    if (input.itemStatus !== 'APPLIED') {
      return {
        withdrawnFromAutoEnroll: false,
        overrideDueAt: { hasOverride: false, dueAt: null },
      };
    }
    return {
      withdrawnFromAutoEnroll: false,
      overrideDueAt: { hasOverride: true, dueAt },
    };
  }

  if (input.operationType === 'EDIT_RULE') {
    const targetType = cfg.targetType ?? 'GROUP';
    const allUnits = [...input.unitsById.values()];
    const expandedOrgUnits =
      targetType === 'GROUP'
        ? expandOrgUnitTree(allUnits, cfg.orgUnitIds ?? [])
        : new Set<string>();
    const inProposedAudience = matchesRuleAudienceForUser(
      input.userId,
      {
        activeAcademic: true,
        orgUnitId: input.userOrgUnitId,
        roleIds: new Set(input.userRoleIds),
      },
      {
        targetType,
        roleIds: cfg.roleIds ?? [],
        userIds: cfg.userIds ?? [],
      },
      expandedOrgUnits,
    );
    const effectivePolicy = cfg.policy ?? 'AUTO_ENROLL';
    const proposedAutoApplies =
      effectivePolicy === 'AUTO_ENROLL' && inProposedAudience;

    return {
      withdrawnFromAutoEnroll: !proposedAutoApplies,
      overrideDueAt: proposedAutoApplies
        ? { hasOverride: true, dueAt }
        : { hasOverride: false, dueAt: null },
      effectivePolicy,
      inProposedAudience,
    };
  }

  return {
    withdrawnFromAutoEnroll: false,
    overrideDueAt: { hasOverride: false, dueAt: null },
  };
}
