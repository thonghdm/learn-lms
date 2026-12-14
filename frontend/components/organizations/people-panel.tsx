"use client";

import { cn } from "@/lib/utils";
import { useLocale } from "@/lib/i18n/use-locale";
import { getLocalizedApiError } from "@/lib/api-error";
import { useKeyedBusy } from "@/hooks/useAsyncLifecycle";

import { useState } from "react";
import { Check, Copy, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLoading } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { SelectField } from "@/components/ui/select-field";
import { FormAlert } from "@/components/ui/form-alert";
import { ConfirmAction } from "@/components/organizations/confirm-action";
import {
  check,
  control,
  Department,
  fieldLabel,
  Member,
  panel,
  Team,
} from "@/lib/organizations";

type Action = (
  path: string,
  body: unknown,
  method?: string,
) => Promise<unknown>;

export function PeoplePanel({
  members,
  teams,
  departments,
  admin,
  teamsEnabled,
  act,
}: {
  members: Member[];
  teams: Team[];
  departments: Department[];
  admin: boolean;
  teamsEnabled: boolean;
  act: Action;
}) {
  const [error, setError] = useState("");
  const { t } = useLocale();
  const pp = t.organizationWorkspaceDetail.peoplePanel;
  const roles = [
    { value: "learner", label: pp.roleLearner, description: pp.roleLearnerDesc },
    { value: "manager", label: pp.roleManager, description: pp.roleManagerDesc },
    { value: "instructor", label: pp.roleInstructor, description: pp.roleInstructorDesc },
    { value: "admin", label: pp.roleAdmin, description: pp.roleAdminDesc },
  ];
  const actions = useKeyedBusy();
  const [inviteUrl, setInviteUrl] = useState("");
  const [copied, setCopied] = useState(false);
  const [editingTeam, setEditingTeam] = useState<Team | null>(null);

  const departmentOptions = departments.map((d) => ({
    value: d.id,
    label: d.name,
  }));

  const run = async (key: string, fn: () => Promise<unknown>) => {
    setError("");
    try {
      await actions.runKeyed(key, fn);
    } catch (e) {
      setError(getLocalizedApiError(e, t));
      throw e;
    }
  };

  const copyInvite = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      toast.success(pp.linkCopiedToast);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error(pp.linkCopyFailedToast);
    }
  };

  return (
    <div className="space-y-6">
      <FormAlert message={error || null} />

      {admin && (
        <form
          className={panel}
          aria-labelledby="invite-heading"
          onSubmit={(event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const data = Object.fromEntries(new FormData(form));
            void run("invite", async () => {
              const result = (await act("/invitations", data)) as {
                invitationUrl: string;
              };
              setInviteUrl(result.invitationUrl);
              setCopied(false);
              form.reset();
            }).catch(() => undefined);
          }}
        >
          <div className="space-y-1">
            <h2 id="invite-heading" className="text-lg font-semibold">
              {pp.inviteMember}
            </h2>
            <p className="text-sm text-muted-foreground">
              {pp.inviteHint}
            </p>
          </div>
          <div className="grid gap-4 md:grid-cols-[1fr_12rem_auto] md:items-end">
            <label className={fieldLabel}>
              {pp.email}
              <input
                disabled={actions.isBusy("invite")}
                className={control}
                name="email"
                type="email"
                autoComplete="off"
                required
              />
            </label>
            <SelectField
              disabled={actions.isBusy("invite")}
              label={pp.orgRole}
              name="role"
              defaultValue="learner"
              options={roles}
            />
            <ButtonLoading
              loading={actions.isBusy("invite")}
              loadingText={t.common.loading.saving}
            >
              <UserPlus aria-hidden="true" />
              {pp.createInvitation}
            </ButtonLoading>
          </div>
          {inviteUrl && (
            <div className="space-y-1.5 rounded-lg border bg-muted/40 p-4">
              <label htmlFor="invite-url" className="text-sm font-semibold">
                {pp.invitationLink}
              </label>
              <div className="flex gap-2">
                <input
                  id="invite-url"
                  className={`${control} mt-0 font-mono text-xs md:text-xs`}
                  readOnly
                  value={inviteUrl}
                  onFocus={(e) => e.target.select()}
                />
                <Button
                  type="button"
                  variant="outline"
                  className="shrink-0"
                  onClick={() => void copyInvite()}
                >
                  {copied ? (
                    <Check aria-hidden="true" />
                  ) : (
                    <Copy aria-hidden="true" />
                  )}
                  {copied ? pp.copied : pp.copy}
                </Button>
              </div>
            </div>
          )}
        </form>
      )}

      <section className={panel} aria-labelledby="members-heading">
        <div className="flex items-center justify-between gap-3">
          <h2 id="members-heading" className="text-lg font-semibold">
            {pp.membersHeading}
          </h2>
          <span className="text-sm tabular-nums text-muted-foreground">
            {pp.membersTotal(members.length)}
          </span>
        </div>
        {members.length === 0 ? (
          <EmptyState
            size="sm"
            icon={Users}
            title={pp.noMembersYet}
            description={
              admin ? pp.noMembersAdminHint : pp.noMembersMemberHint
            }
          />
        ) : (
          <div className="relative -mx-5 overflow-x-auto sm:-mx-6">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">{pp.membersTableCaption}</caption>
              <thead className="border-y bg-muted/40 text-muted-foreground">
                <tr>
                  <th
                    scope="col"
                    className="px-4 py-2.5 pl-5 font-semibold sm:pl-6"
                  >
                    {pp.colName}
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">
                    {pp.colRole}
                  </th>
                  {teamsEnabled && (
                    <th scope="col" className="px-4 py-2.5 font-semibold">
                      {pp.colDepartment}
                    </th>
                  )}
                  <th scope="col" className="px-4 py-2.5 font-semibold">
                    {pp.colStatus}
                  </th>
                  {admin && (
                    <th
                      scope="col"
                      className="px-4 py-2.5 pr-5 text-right font-semibold sm:pr-6"
                    >
                      <span className="sr-only">{pp.colActions}</span>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y">
                {members.map((member) => (
                  <tr key={member.id} className={admin ? "interactive-row" : undefined}>
                    <td className="px-4 py-3 pl-5 sm:pl-6">
                      <p className="font-medium">{member.user.username}</p>
                      <p className="text-muted-foreground">
                        {member.user.email}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      {admin ? (
                        <SelectField
                          aria-label={pp.roleFor(member.user.username)}
                          className="min-w-32"
                          size="sm"
                          disabled={actions.isBusy(member.id)}
                          value={member.role}
                          onValueChange={(role) =>
                            void run(member.id, () =>
                              act(`/members/${member.id}`, { role }, "PATCH"),
                            ).catch(() => undefined)
                          }
                          options={roles}
                        />
                      ) : (
                        <span className="capitalize">{member.role}</span>
                      )}
                    </td>
                    {teamsEnabled && (
                      <td className="px-4 py-3">
                        {admin ? (
                          <SelectField
                            aria-label={pp.departmentFor(member.user.username)}
                            className="min-w-36"
                            size="sm"
                            disabled={actions.isBusy(member.id)}
                            value={member.departmentId || ""}
                            onValueChange={(departmentId) =>
                              void run(member.id, () =>
                                act(
                                  `/members/${member.id}`,
                                  { departmentId: departmentId || null },
                                  "PATCH",
                                ),
                              ).catch(() => undefined)
                            }
                            options={[
                              { value: "", label: pp.unassigned },
                              ...departmentOptions,
                            ]}
                          />
                        ) : (
                          departments.find((d) => d.id === member.departmentId)
                            ?.name || "—"
                        )}
                      </td>
                    )}
                    <td className="px-4 py-3">
                      <Badge dot variant={member.active ? "success" : "secondary"}>
                        {member.active ? pp.statusActive : pp.statusInactive}
                      </Badge>
                    </td>
                    {admin && (
                      <td className="px-4 py-3 pr-5 text-right sm:pr-6">
                        {member.active ? (
                          <ConfirmAction
                            trigger={pp.deactivate}
                            triggerLabel={pp.deactivateLabel(member.user.username)}
                            title={pp.deactivateTitle(member.user.username)}
                            description={pp.deactivateDesc}
                            confirmLabel={pp.deactivate}
                            disabled={actions.isBusy(member.id)}
                            onConfirm={() =>
                              run(member.id, () =>
                                act(
                                  `/members/${member.id}`,
                                  { active: false },
                                  "PATCH",
                                ),
                              )
                            }
                          />
                        ) : (
                          <ButtonLoading
                            variant="outline"
                            size="sm"
                            loading={actions.isBusy(member.id)}
                            loadingText={t.common.loading.saving}
                            aria-label={pp.reactivateLabel(member.user.username)}
                            onClick={() =>
                              void run(member.id, () =>
                                act(
                                  `/members/${member.id}`,
                                  { active: true },
                                  "PATCH",
                                ),
                              ).catch(() => undefined)
                            }
                          >
                            {pp.reactivate}
                          </ButtonLoading>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {teamsEnabled && (
        <>
          <section className={panel} aria-labelledby="teams-heading">
            <h2 id="teams-heading" className="text-lg font-semibold">
              {pp.teamsHeading}
            </h2>
            {teams.length === 0 ? (
              <EmptyState
                size="sm"
                icon={Users}
                title={pp.noTeamsYet}
                description={
                  admin ? pp.noTeamsAdminHint : pp.noTeamsMemberHint
                }
              />
            ) : (
              <ul className="divide-y">
                {teams.map((team) => (
                  <li
                    className={cn(
                      "flex items-center justify-between gap-3 rounded-lg px-2 py-3 first:pt-2 last:pb-2",
                      admin && "interactive-row",
                    )}
                    key={team.id}
                  >
                    <div>
                      <p className="font-medium">{team.name}</p>
                      <p className="text-sm text-muted-foreground">
                        {pp.memberCount(team.members.length)} ·{" "}
                        {departments.find((d) => d.id === team.departmentId)
                          ?.name || pp.noDepartment}
                      </p>
                    </div>
                    {admin && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setEditingTeam(team)}
                        aria-label={pp.editTeamLabel(team.name)}
                      >
                        {t.organizationWorkspaceDetail.edit}
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {admin && (
            <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
              <form
                className={panel}
                aria-labelledby="department-heading"
                onSubmit={(event) => {
                  event.preventDefault();
                  const form = event.currentTarget;
                  void run("department", async () => {
                    await act(
                      "/departments",
                      Object.fromEntries(new FormData(form)),
                    );
                    form.reset();
                  }).catch(() => undefined);
                }}
              >
                <h2 id="department-heading" className="text-lg font-semibold">
                  {pp.addDepartment}
                </h2>
                <label className={fieldLabel}>
                  {pp.departmentName}
                  <input
                    disabled={actions.isBusy("department")}
                    className={control}
                    name="name"
                    required
                  />
                </label>
                <ButtonLoading
                  loading={actions.isBusy("department")}
                  loadingText={t.common.loading.saving}
                >
                  {pp.addDepartment}
                </ButtonLoading>
              </form>

              <form
                key={editingTeam?.id || "new"}
                className={panel}
                aria-labelledby="team-form-heading"
                onSubmit={(event) => {
                  event.preventDefault();
                  const form = event.currentTarget;
                  const data = new FormData(form);
                  const selected = data.getAll("members").map(String);
                  const managers = data.getAll("managers").map(String);
                  void run("team", async () => {
                    await act(
                      editingTeam ? `/teams/${editingTeam.id}` : "/teams",
                      {
                        name: data.get("name"),
                        departmentId: data.get("departmentId") || undefined,
                        members: [...new Set([...selected, ...managers])].map(
                          (membershipId) => ({
                            membershipId,
                            isManager: managers.includes(membershipId),
                          }),
                        ),
                      },
                      editingTeam ? "PATCH" : "POST",
                    );
                    setEditingTeam(null);
                    form.reset();
                  }).catch(() => undefined);
                }}
              >
                <h2 id="team-form-heading" className="text-lg font-semibold">
                  {editingTeam
                    ? pp.editTeamTitle(editingTeam.name)
                    : pp.createTeam}
                </h2>
                <label className={fieldLabel}>
                  {pp.teamName}
                  <input
                    disabled={actions.isBusy("team")}
                    className={control}
                    name="name"
                    required
                    defaultValue={editingTeam?.name}
                  />
                </label>
                <SelectField
                  disabled={actions.isBusy("team")}
                  label={pp.colDepartment}
                  name="departmentId"
                  defaultValue={editingTeam?.departmentId || ""}
                  options={[
                    { value: "", label: pp.noDepartment },
                    ...departmentOptions,
                  ]}
                />
                <fieldset
                  disabled={actions.isBusy("team")}
                  className="space-y-2"
                >
                  <legend className="mb-2 text-sm font-semibold">
                    {pp.membersAndManagers}
                  </legend>
                  <ul className="divide-y rounded-lg border">
                    {members
                      .filter((m) => m.active)
                      .map((member) => (
                        <li
                          className="interactive-row flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
                          key={member.id}
                        >
                          <label className="flex items-center gap-2 text-sm">
                            <input
                              className={check}
                              type="checkbox"
                              name="members"
                              value={member.id}
                              defaultChecked={editingTeam?.members.some(
                                (m) => m.membershipId === member.id,
                              )}
                            />
                            {member.user.username}
                          </label>
                          {["manager", "admin"].includes(member.role) && (
                            <label className="flex items-center gap-2 text-sm text-muted-foreground">
                              <input
                                className={check}
                                type="checkbox"
                                name="managers"
                                value={member.id}
                                aria-label={pp.managesTeamLabel(member.user.username)}
                                defaultChecked={editingTeam?.members.some(
                                  (m) =>
                                    m.membershipId === member.id && m.isManager,
                                )}
                              />
                              {pp.managesThisTeam}
                            </label>
                          )}
                        </li>
                      ))}
                  </ul>
                </fieldset>
                <div className="flex flex-wrap gap-2">
                  <ButtonLoading
                    loading={actions.isBusy("team")}
                    loadingText={t.common.loading.saving}
                  >
                    {pp.saveTeam}
                  </ButtonLoading>
                  {editingTeam && (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={actions.isBusy("team")}
                      onClick={() => setEditingTeam(null)}
                    >
                      {t.organizationWorkspaceDetail.cancel}
                    </Button>
                  )}
                </div>
              </form>
            </div>
          )}
        </>
      )}
    </div>
  );
}
