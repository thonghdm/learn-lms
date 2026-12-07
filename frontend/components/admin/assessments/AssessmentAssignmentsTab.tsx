"use client";
import { useId, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  AssignmentTargetsPicker,
  type AssignmentTargetsSelection,
} from "@/components/admin/courses/AssignmentTargetsPicker";
import {
  FormActions,
  panelClass,
  TextAreaField,
} from "@/components/admin/courses/builder/BuilderUI";
import { ConfirmActionDialog } from "@/components/admin/shared/ConfirmActionDialog";
import {
  EnterpriseSelect,
  EnterpriseState,
  TextField,
} from "@/components/admin/shared/EnterpriseUI";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { useAdminResource } from "@/hooks/useAdminResource";
import { enterpriseError, userName } from "@/lib/admin-enterprise";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import type {
  AssessmentAssignment,
  AssessmentAssignmentPayload,
  AssessmentsPageResponse,
} from "@/types/admin-assessments";

function AssignAssessmentModal({
  assessmentId,
  onClose,
  onSaved,
}: {
  assessmentId: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useLocale();
  const a = t.assessments.assignments;
  const ca = t.courseAssignments;
  const id = useId();

  const [targets, setTargets] = useState<AssignmentTargetsSelection>({
    targetType: "GROUP",
    orgUnitIds: [],
    roleIds: [],
    userIds: [],
  });
  const [dueAt, setDueAt] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const hasTargets =
      targets.targetType === "GROUP"
        ? targets.orgUnitIds.length > 0 || targets.roleIds.length > 0
        : targets.userIds.length > 0;
    if (!hasTargets) {
      toast.error(ca.targetRequired);
      return;
    }

    const payload: AssessmentAssignmentPayload = {
      targetType: targets.targetType,
      ...(targets.targetType === "GROUP"
        ? {
            orgUnitIds: targets.orgUnitIds,
            roleIds: targets.roleIds,
          }
        : {
            userIds: targets.userIds,
          }),
      dueAt: dueAt ? new Date(dueAt).toISOString() : null,
      note: note.trim() || null,
    };

    setBusy(true);
    try {
      await api.post(`/admin/assessments/${assessmentId}/assignments`, payload);
      toast.success(t.common.admin.saved);
      onSaved();
    } catch (error) {
      toast.error(enterpriseError(error, t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent
        closeLabel={t.common.admin.close}
        className="admin-console-theme max-h-[90dvh] overflow-y-auto sm:max-w-3xl"
      >
        <DialogHeader>
          <DialogTitle>{a.createTitle}</DialogTitle>
          <DialogDescription>{a.createDescription}</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-5">
          <fieldset disabled={busy} className="space-y-5">
            <EnterpriseSelect
              label={ca.target}
              value={targets.targetType}
              options={[
                { value: "GROUP", label: ca.group },
                { value: "INDIVIDUAL", label: ca.individual },
              ]}
              onValueChange={(next) =>
                setTargets({
                  targetType: next as AssignmentTargetsSelection["targetType"],
                  orgUnitIds: [],
                  roleIds: [],
                  userIds: [],
                })
              }
            />

            <AssignmentTargetsPicker
              value={targets}
              onChange={setTargets}
              exclusiveGroup
              hint={
                targets.targetType === "GROUP" ? a.groupHint : a.individualHint
              }
            />

            <TextField
              id={`${id}-due`}
              label={t.courseBuilder.dueAt}
              type="datetime-local"
              value={dueAt}
              onChange={(e) => setDueAt(e.target.value)}
            />

            <TextAreaField
              label={ca.note}
              rows={2}
              maxLength={10000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />

            <FormActions busy={busy}>
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={onClose}
              >
                {t.common.admin.cancel}
              </Button>
            </FormActions>
          </fieldset>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function AssessmentAssignmentsTab({
  initialAssessmentId,
}: {
  initialAssessmentId?: string | null;
}) {
  const { t, locale, intlTag } = useLocale();
  const a = t.assessments.assignments;
  const ca = t.courseAssignments;

  const assessmentsResource = useAdminResource<AssessmentsPageResponse>(
    "/admin/assessments?page=1&pageSize=100",
  );
  const assessments = assessmentsResource.data?.items ?? [];

  const [pickedId, setPickedId] = useState<string>(initialAssessmentId ?? "");
  const activeId =
    pickedId && assessments.some((item) => item.id === pickedId)
      ? pickedId
      : initialAssessmentId &&
          assessments.some((item) => item.id === initialAssessmentId)
        ? initialAssessmentId
        : (assessments[0]?.id ?? "");

  const assignmentsResource = useAdminResource<AssessmentAssignment[]>(
    activeId ? `/admin/assessments/${activeId}/assignments` : null,
  );
  const [modalOpen, setModalOpen] = useState(false);
  const [deleting, setDeleting] = useState<AssessmentAssignment | null>(null);

  return (
    <div className="space-y-4">
      <div
        className={`${panelClass} flex flex-wrap items-end justify-between gap-4`}
      >
        <div className="min-w-60 flex-1 space-y-1">
          <EnterpriseState
            loading={assessmentsResource.loading}
            error={assessmentsResource.error}
            retry={assessmentsResource.reload}
          >
            {assessments.length > 0 ? (
              <EnterpriseSelect
                label={a.selectAssessmentLabel}
                searchable
                value={activeId}
                onValueChange={setPickedId}
                options={assessments.map((item) => ({
                  value: item.id,
                  label: item.title,
                }))}
              />
            ) : (
              <p className="text-sm text-muted-foreground">{a.noAssessments}</p>
            )}
          </EnterpriseState>
          {assessments.length > 0 ? (
            <p className="text-xs text-muted-foreground">
              {a.selectAssessmentHint}
            </p>
          ) : null}
        </div>

        <Button
          type="button"
          disabled={!activeId}
          onClick={() => setModalOpen(true)}
        >
          <Plus aria-hidden="true" />
          {a.assignButton}
        </Button>
      </div>

      {activeId ? (
        <EnterpriseState
          loading={assignmentsResource.loading}
          error={assignmentsResource.error}
          retry={assignmentsResource.reload}
        >
          {assignmentsResource.data && assignmentsResource.data.length === 0 ? (
            <p
              className={`${panelClass} text-center text-sm text-muted-foreground`}
            >
              {a.emptyHint}
            </p>
          ) : assignmentsResource.data ? (
            <div className="overflow-hidden rounded-xl border bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{a.columns.target}</TableHead>
                    <TableHead>{a.columns.matchedUsers}</TableHead>
                    <TableHead>{a.columns.dueAt}</TableHead>
                    <TableHead>{a.columns.note}</TableHead>
                    <TableHead className="text-right">
                      {a.columns.actions}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {assignmentsResource.data.map((rule) => (
                    <TableRow key={rule.id}>
                      <TableCell className="min-w-56">
                        <div className="space-y-1.5">
                          <Badge variant="secondary">
                            {rule.targetType === "GROUP"
                              ? ca.group
                              : ca.individual}
                          </Badge>
                          <div className="flex flex-wrap gap-1">
                            {rule.targets.orgUnits.map((unit) => (
                              <Badge key={unit.id} variant="outline">
                                {resolveMultiLang(unit.nameI18n, locale)}
                              </Badge>
                            ))}
                            {rule.targets.roles.map((role) => (
                              <Badge key={role.id} variant="outline">
                                {resolveMultiLang(role.nameI18n, locale)}
                              </Badge>
                            ))}
                            {rule.targets.users.map((user) => (
                              <Badge key={user.id} variant="outline">
                                {userName(user)}
                              </Badge>
                            ))}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="whitespace-nowrap tabular-nums">
                        {rule.matchedUserCount}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        {rule.dueAt
                          ? new Intl.DateTimeFormat(intlTag, {
                              dateStyle: "medium",
                              timeStyle: "short",
                            }).format(new Date(rule.dueAt))
                          : t.common.admin.none}
                      </TableCell>
                      <TableCell className="max-w-xs">
                        <p className="break-words text-sm text-muted-foreground">
                          {rule.note || t.common.admin.none}
                        </p>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-right">
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="outline"
                          className="text-destructive hover:bg-destructive-soft hover:text-destructive"
                          aria-label={t.common.admin.delete}
                          onClick={() => setDeleting(rule)}
                        >
                          <Trash2 aria-hidden="true" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : null}
        </EnterpriseState>
      ) : null}

      {modalOpen && activeId ? (
        <AssignAssessmentModal
          assessmentId={activeId}
          onClose={() => setModalOpen(false)}
          onSaved={() => {
            setModalOpen(false);
            assignmentsResource.reload();
          }}
        />
      ) : null}

      <ConfirmActionDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={a.deleteTitle}
        description={a.deleteHint}
        destructive
        confirmLabel={t.common.admin.delete}
        cancelLabel={t.common.admin.cancel}
        onConfirm={async () => {
          if (!deleting || !activeId) return;
          try {
            await api.delete(
              `/admin/assessments/${activeId}/assignments/${deleting.id}`,
            );
            toast.success(t.common.admin.deleted);
            assignmentsResource.reload();
          } catch (error) {
            toast.error(enterpriseError(error, t));
            throw error;
          }
        }}
      />
    </div>
  );
}
