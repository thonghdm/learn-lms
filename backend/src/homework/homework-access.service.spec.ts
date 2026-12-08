import { resolveManagedOrgUnitIds } from './homework-access.service';

describe('resolveManagedOrgUnitIds', () => {
  it('includes managed units and their descendants but excludes siblings', () => {
    const units = [
      { id: 'manager-unit', parentId: null, managerUserId: 'manager-1' },
      { id: 'child-unit', parentId: 'manager-unit', managerUserId: null },
      { id: 'grandchild-unit', parentId: 'child-unit', managerUserId: null },
      { id: 'sibling-unit', parentId: null, managerUserId: null },
      { id: 'other-branch', parentId: 'sibling-unit', managerUserId: null },
    ];

    expect(resolveManagedOrgUnitIds(units, 'manager-1')).toEqual([
      'manager-unit',
      'child-unit',
      'grandchild-unit',
    ]);
  });

  it('returns workspace scope when the account does not manage a unit', () => {
    expect(
      resolveManagedOrgUnitIds(
        [{ id: 'unit', parentId: null, managerUserId: null }],
        'admin-1',
      ),
    ).toBeNull();
  });
});
