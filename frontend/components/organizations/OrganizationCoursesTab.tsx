import { BookOpen, ClipboardList, Plus } from "lucide-react";
import { stripHtmlToText } from "@/lib/html-text";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLoading } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { SelectField } from "@/components/ui/select-field";
import {
  check,
  control,
  displayDate,
  fieldLabel,
  panel,
} from "@/lib/organizations";
import { CourseEditor } from "@/components/organizations/course-editor";
import { ConfirmAction } from "@/components/organizations/confirm-action";
import type { ReadyOrganizationWorkspace } from "./useOrganizationWorkspace";

export function OrganizationCoursesTab({
  t,
  actions,
  assignmentSave,
  data,
  setTab,
  editor,
  setEditor,
  act,
  showError,
  org,
  managing,
  teaching,
  has,
  assignableTeams,
}: Pick<
  ReadyOrganizationWorkspace,
  | "t"
  | "actions"
  | "assignmentSave"
  | "data"
  | "setTab"
  | "editor"
  | "setEditor"
  | "act"
  | "showError"
  | "org"
  | "managing"
  | "teaching"
  | "has"
  | "assignableTeams"
>) {
  const copy = t.organizationWorkspaceDetail;
  return (
    <div className="space-y-6">
      {editor ? (
        <CourseEditor
          key={editor === "new" ? "new" : editor.id}
          initial={editor === "new" ? undefined : editor}
          enabled={org.modules}
          cancel={() => setEditor(null)}
          save={async (body, courseId) => {
            await act(
              courseId ? `/courses/${courseId}` : "/courses",
              body,
              courseId ? "PATCH" : "POST",
            );
            setEditor(null);
          }}
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">{copy.catalog}</h2>
              <p className="text-sm text-muted-foreground">
                {copy.coursesAvailable(data.courses.length)}
              </p>
            </div>
            {teaching && data.courses.length > 0 && (
              <Button onClick={() => setEditor("new")}>
                <Plus aria-hidden="true" />
                {copy.createCourse}
              </Button>
            )}
          </div>

          {data.courses.length === 0 ? (
            <EmptyState
              icon={BookOpen}
              title={copy.noCourses}
              description={
                teaching ? copy.noCoursesTeacher : copy.noCoursesLearner
              }
              action={
                teaching ? (
                  <Button onClick={() => setEditor("new")}>
                    <Plus aria-hidden="true" />
                    {copy.createCourse}
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <ul className="grid gap-4 md:grid-cols-2">
              {data.courses.map((course) => (
                <li key={course.id}>
                  <article className={`${panel} flex h-full flex-col`}>
                    <div className="space-y-2">
                      <h3 className="text-lg font-semibold">{course.title}</h3>
                      {stripHtmlToText(course.description) && (
                        <p className="line-clamp-3 text-sm leading-6 text-muted-foreground">
                          {stripHtmlToText(course.description)}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Badge variant="secondary">
                        {copy.lessonCount(course.lessons.length)}
                      </Badge>
                      {course.quiz && has("assessments") && (
                        <Badge variant="info">{copy.quiz}</Badge>
                      )}
                      {course.certificationEnabled && has("certifications") && (
                        <Badge variant="success">
                          {course.validityMonths
                            ? copy.validityMonths(course.validityMonths)
                            : copy.completionCertificate}
                        </Badge>
                      )}
                    </div>
                    <div className="mt-auto flex flex-wrap gap-2 pt-2">
                      <ButtonLoading
                        loading={actions.isBusy(course.id)}
                        loadingText={t.common.loading.starting}
                        onClick={() =>
                          void actions
                            .runKeyed(course.id, async () => {
                              await act(`/courses/${course.id}/enroll`, {});
                              setTab("training");
                            })
                            .catch(showError)
                        }
                      >
                        {copy.startLearning}
                      </ButtonLoading>
                      {course.canEdit && (
                        <Button
                          variant="outline"
                          onClick={() => setEditor(course)}
                          aria-label={copy.editCourseLabel(course.title)}
                        >
                          {copy.edit}
                        </Button>
                      )}
                    </div>
                  </article>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {managing && has("teams") && (
        <>
          <form
            className={panel}
            aria-labelledby="assign-heading"
            onSubmit={(event) => {
              event.preventDefault();
              const form = event.currentTarget;
              const values = new FormData(form);
              void assignmentSave
                .run(async () => {
                  await act("/assignments", {
                    courseId: values.get("courseId"),
                    userIds: values.getAll("userIds"),
                    teamId: values.get("teamId") || undefined,
                    dueAt: values.get("dueAt")
                      ? new Date(String(values.get("dueAt"))).toISOString()
                      : undefined,
                  });
                  form.reset();
                })
                .catch(showError);
            }}
          >
            <div className="space-y-1">
              <h2 id="assign-heading" className="text-lg font-semibold">
                {copy.assignTraining}
              </h2>
              <p className="text-sm text-muted-foreground">
                {copy.assignTrainingHint}
              </p>
            </div>
            <div className="grid gap-4 md:grid-cols-3">
              <SelectField
                label={copy.course}
                name="courseId"
                required
                requiredMessage={copy.chooseCourseRequired}
                placeholder={copy.chooseCourse}
                emptyMessage={copy.createCourseFirst}
                options={data.courses.map((course) => ({
                  value: course.id,
                  label: course.title,
                }))}
              />
              <SelectField
                label={
                  <>
                    {copy.team}{" "}
                    <span className="font-normal text-muted-foreground">
                      {copy.optional}
                    </span>
                  </>
                }
                name="teamId"
                options={[
                  { value: "", label: copy.individualOnly },
                  ...assignableTeams.map((team) => ({
                    value: team.id,
                    label: team.name,
                  })),
                ]}
              />
              <label className={fieldLabel}>
                {copy.deadline}{" "}
                <span className="font-normal text-muted-foreground">
                  {copy.deviceTimezone}
                </span>
                <input className={control} name="dueAt" type="datetime-local" />
              </label>
            </div>
            <fieldset className="space-y-3">
              <legend className="text-sm font-medium">
                {copy.employees}{" "}
                <span className="font-normal text-muted-foreground">
                  {copy.optionalWithTeam}
                </span>
              </legend>
              <div className="flex flex-wrap gap-x-5 gap-y-2">
                {data.members
                  .filter((member) => member.active)
                  .map((member) => (
                    <label
                      key={member.id}
                      className="flex items-center gap-2 text-sm"
                    >
                      <input
                        className={check}
                        type="checkbox"
                        name="userIds"
                        value={member.userId}
                      />
                      {member.user.username}
                    </label>
                  ))}
              </div>
            </fieldset>
            <ButtonLoading
              loading={assignmentSave.pending}
              disabled={!data.courses.length}
              loadingText={t.common.loading.saving}
            >
              <ClipboardList aria-hidden="true" />
              {copy.assignTraining}
            </ButtonLoading>
          </form>

          <section className={panel} aria-labelledby="assignments-heading">
            <h2 id="assignments-heading" className="text-lg font-semibold">
              {copy.assignments}
            </h2>
            {data.assignments.length === 0 ? (
              <EmptyState
                size="sm"
                icon={ClipboardList}
                title={copy.noAssignments}
                description={copy.noAssignmentsHint}
              />
            ) : (
              <ul className="divide-y">
                {data.assignments.map((assignment) => {
                  const learner =
                    data.members.find(
                      (member) => member.userId === assignment.userId,
                    )?.user.username || copy.member;
                  const cycle = assignment.cycles[0];
                  return (
                    <li
                      className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                      key={assignment.id}
                    >
                      <div className="space-y-1">
                        <p className="font-medium">
                          {assignment.course.title}{" "}
                          <span className="font-normal text-muted-foreground">
                            · {learner}
                          </span>
                        </p>
                        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                          {assignment.cancelledAt ? (
                            <Badge variant="secondary">{copy.cancelled}</Badge>
                          ) : cycle?.completedAt ? (
                            <Badge variant="success">
                              {copy.completedRenewing}
                            </Badge>
                          ) : (
                            <Badge variant="info">{copy.active}</Badge>
                          )}
                          <span>
                            {copy.due}{" "}
                            {displayDate(cycle?.dueAt || null, org.timezone)}
                          </span>
                        </div>
                      </div>
                      {!assignment.cancelledAt && (
                        <ConfirmAction
                          trigger={copy.cancel}
                          triggerLabel={copy.cancelAssignmentLabel(
                            assignment.course.title,
                            learner,
                          )}
                          title={copy.cancelTitle}
                          description={copy.cancelAssignmentDescription(
                            learner,
                            assignment.course.title,
                          )}
                          confirmLabel={copy.cancelAssignment}
                          disabled={actions.isBusy(assignment.id)}
                          onConfirm={() =>
                            actions.runKeyed(assignment.id, () =>
                              act(`/assignments/${assignment.id}/cancel`, {}),
                            )
                          }
                        />
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
