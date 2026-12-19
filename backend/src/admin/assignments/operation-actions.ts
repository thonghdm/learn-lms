import { AssignmentOperationType, Prisma } from '@prisma/client';

type OperationAction = 'update' | 'create' | 'delete';

interface OperationActionInput {
  type: AssignmentOperationType;
  proposedConfig: Prisma.JsonValue;
  actionMode: string | null;
}

interface ProposedOperationActionConfig {
  requiresCreatePermission?: unknown;
  requiresDeletePermission?: unknown;
  removalMode?: unknown;
}

export function isDeleteOperation(type: AssignmentOperationType): boolean {
  return (
    type === AssignmentOperationType.DELETE_RULE_KEEP_ENROLLMENTS ||
    type === AssignmentOperationType.DELETE_RULE_REVOKE_ELIGIBLE
  );
}

export function requiredActionsForOperation(
  op: OperationActionInput,
): OperationAction[] {
  if (isDeleteOperation(op.type)) {
    return ['delete'];
  }
  if (op.type === AssignmentOperationType.EDIT_RULE) {
    const cfg = (op.proposedConfig ?? {}) as ProposedOperationActionConfig;
    const actions: OperationAction[] = ['update'];
    if (cfg.requiresCreatePermission) {
      actions.push('create');
    }
    if (
      cfg.requiresDeletePermission ||
      op.actionMode === 'REVOKE_ELIGIBLE' ||
      cfg.removalMode === 'REVOKE_ELIGIBLE'
    ) {
      actions.push('delete');
    }
    return actions;
  }
  return ['update'];
}
