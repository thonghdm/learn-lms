import { AssignmentOperationType } from '@prisma/client';
import {
  isDeleteOperation,
  requiredActionsForOperation,
} from './operation-actions';

describe('operation-actions policy', () => {
  it('classifies both delete operation variants and excludes non-delete types', () => {
    expect(
      isDeleteOperation(AssignmentOperationType.DELETE_RULE_KEEP_ENROLLMENTS),
    ).toBe(true);
    expect(
      isDeleteOperation(AssignmentOperationType.DELETE_RULE_REVOKE_ELIGIBLE),
    ).toBe(true);
    expect(isDeleteOperation(AssignmentOperationType.DEADLINE_RECONCILE)).toBe(
      false,
    );
    expect(isDeleteOperation(AssignmentOperationType.EDIT_RULE)).toBe(false);
  });

  it('requires only delete for both delete operation types regardless of config or actionMode', () => {
    expect(
      requiredActionsForOperation({
        type: AssignmentOperationType.DELETE_RULE_KEEP_ENROLLMENTS,
        proposedConfig: {
          requiresCreatePermission: true,
          requiresDeletePermission: true,
          removalMode: 'REVOKE_ELIGIBLE',
        },
        actionMode: 'REVOKE_ELIGIBLE',
      }),
    ).toEqual(['delete']);

    expect(
      requiredActionsForOperation({
        type: AssignmentOperationType.DELETE_RULE_REVOKE_ELIGIBLE,
        proposedConfig: null,
        actionMode: null,
      }),
    ).toEqual(['delete']);
  });

  it('requires update for DEADLINE_RECONCILE even when config flags are present', () => {
    expect(
      requiredActionsForOperation({
        type: AssignmentOperationType.DEADLINE_RECONCILE,
        proposedConfig: {
          requiresCreatePermission: true,
          requiresDeletePermission: true,
          removalMode: 'REVOKE_ELIGIBLE',
        },
        actionMode: 'REVOKE_ELIGIBLE',
      }),
    ).toEqual(['update']);
  });

  it('derives EDIT_RULE actions in update, create, delete order across config and actionMode variants', () => {
    expect(
      requiredActionsForOperation({
        type: AssignmentOperationType.EDIT_RULE,
        proposedConfig: null,
        actionMode: null,
      }),
    ).toEqual(['update']);

    expect(
      requiredActionsForOperation({
        type: AssignmentOperationType.EDIT_RULE,
        proposedConfig: {
          requiresCreatePermission: false,
          requiresDeletePermission: false,
          removalMode: 'KEEP_EXISTING',
        },
        actionMode: 'KEEP_EXISTING',
      }),
    ).toEqual(['update']);

    expect(
      requiredActionsForOperation({
        type: AssignmentOperationType.EDIT_RULE,
        proposedConfig: { requiresCreatePermission: true },
        actionMode: null,
      }),
    ).toEqual(['update', 'create']);

    expect(
      requiredActionsForOperation({
        type: AssignmentOperationType.EDIT_RULE,
        proposedConfig: { requiresDeletePermission: true },
        actionMode: null,
      }),
    ).toEqual(['update', 'delete']);

    expect(
      requiredActionsForOperation({
        type: AssignmentOperationType.EDIT_RULE,
        proposedConfig: { removalMode: 'REVOKE_ELIGIBLE' },
        actionMode: null,
      }),
    ).toEqual(['update', 'delete']);

    expect(
      requiredActionsForOperation({
        type: AssignmentOperationType.EDIT_RULE,
        proposedConfig: null,
        actionMode: 'REVOKE_ELIGIBLE',
      }),
    ).toEqual(['update', 'delete']);

    expect(
      requiredActionsForOperation({
        type: AssignmentOperationType.EDIT_RULE,
        proposedConfig: {
          requiresCreatePermission: true,
          requiresDeletePermission: true,
          removalMode: 'REVOKE_ELIGIBLE',
        },
        actionMode: 'REVOKE_ELIGIBLE',
      }),
    ).toEqual(['update', 'create', 'delete']);
  });

  it('preserves truthiness rules on malformed or non-boolean config values', () => {
    expect(
      requiredActionsForOperation({
        type: AssignmentOperationType.EDIT_RULE,
        proposedConfig: {
          requiresCreatePermission: 1,
          requiresDeletePermission: 'yes',
        },
        actionMode: null,
      }),
    ).toEqual(['update', 'create', 'delete']);

    expect(
      requiredActionsForOperation({
        type: AssignmentOperationType.EDIT_RULE,
        proposedConfig: {
          requiresCreatePermission: 0,
          requiresDeletePermission: '',
          removalMode: 'KEEP',
        },
        actionMode: '',
      }),
    ).toEqual(['update']);
  });
});
