"use client";
import { useId, useState } from "react";
import { Mail, Plus, Save, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { AdminPageHeader } from "@/components/admin/admin-ui";
import { panelClass } from "@/components/admin/courses/builder/BuilderUI";
import { clampInt } from "@/components/admin/courses/ai-wizard/wizard-helpers";
import {
  EnterpriseState,
  TextField,
  ToggleField,
} from "@/components/admin/shared/EnterpriseUI";
import { useAdminResource } from "@/hooks/useAdminResource";
import { enterpriseError } from "@/lib/admin-enterprise";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import {
  MAX_NOTIFICATION_EMAILS,
  NOTIFICATION_EVENT_KEYS,
  type NotificationSettings,
  type NotificationSettingsPayload,
} from "@/types/admin-settings";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function NotificationSettingsForm({
  initial,
  onReload,
}: {
  initial: NotificationSettings;
  onReload: () => void;
}) {
  const { t } = useLocale();
  const n = t.notificationSettings;
  const id = useId();

  const [form, setForm] = useState<NotificationSettingsPayload>(() => ({
    courseExpiring: initial.courseExpiring,
    certificateExpiring: initial.certificateExpiring,
    announcementPublished: initial.announcementPublished,
    homeworkRejected: initial.homeworkRejected,
    enrollmentPending: initial.enrollmentPending,
    enrollmentApproved: initial.enrollmentApproved,
    enrollmentRejected: initial.enrollmentRejected,
    courseReminderDaysBefore: initial.courseReminderDaysBefore,
    certReminderDaysBefore: initial.certReminderDaysBefore,
    bccContactEmailEnabled: initial.bccContactEmailEnabled,
    notificationEmails: Array.isArray(initial.notificationEmails)
      ? initial.notificationEmails
      : [],
  }));
  const [emailInput, setEmailInput] = useState("");
  const [saving, setSaving] = useState(false);

  const addEmail = () => {
    const trimmed = emailInput.trim();
    if (!trimmed) return;
    if (!EMAIL_REGEX.test(trimmed)) {
      toast.error(t.common.admin.emailInvalid);
      return;
    }
    if (form.notificationEmails.length >= MAX_NOTIFICATION_EMAILS) {
      toast.error(n.emailLimitReached(MAX_NOTIFICATION_EMAILS));
      return;
    }
    if (
      form.notificationEmails.some(
        (existing) => existing.toLowerCase() === trimmed.toLowerCase(),
      )
    ) {
      toast.info(n.emailDuplicate);
      return;
    }
    setForm((prev) => ({
      ...prev,
      notificationEmails: [...prev.notificationEmails, trimmed],
    }));
    setEmailInput("");
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.patch<NotificationSettings>("/admin/notification-settings", {
        ...form,
        courseReminderDaysBefore: clampInt(
          String(form.courseReminderDaysBefore),
          1,
          365,
          3,
        ),
        certReminderDaysBefore: clampInt(
          String(form.certReminderDaysBefore),
          1,
          365,
          30,
        ),
      });
      toast.success(t.common.admin.saved);
      onReload();
    } catch (error) {
      toast.error(enterpriseError(error, t));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <AdminPageHeader
        eyebrow={n.eyebrow}
        title={n.title}
        description={n.description}
        action={
          <Button type="submit" disabled={saving}>
            {saving ? <Spinner /> : <Save aria-hidden="true" />}
            {saving ? t.common.admin.saving : n.saveButton}
          </Button>
        }
      />

      <fieldset disabled={saving} className="space-y-6">
        <section className={`${panelClass} space-y-4`}>
          <div className="space-y-1">
            <h2 className="text-base font-semibold">{n.eventsCard}</h2>
            <p className="text-sm text-muted-foreground">
              {n.eventsDescription}
            </p>
          </div>
          <div className="space-y-2.5">
            {NOTIFICATION_EVENT_KEYS.map((key) => {
              const switchId = `${id}-event-${key}`;
              const copy = n.events[key];
              return (
                <div
                  key={key}
                  className="flex items-center justify-between gap-4 rounded-xl border bg-muted/30 px-4 py-3"
                >
                  <div className="space-y-0.5">
                    <Label htmlFor={switchId} className="font-medium">
                      {copy.label}
                    </Label>
                    <p className="text-xs text-muted-foreground">
                      {copy.description}
                    </p>
                  </div>
                  <Switch
                    id={switchId}
                    checked={form[key]}
                    onCheckedChange={(checked) =>
                      setForm({ ...form, [key]: checked })
                    }
                  />
                </div>
              );
            })}
          </div>
        </section>

        <section className={`${panelClass} space-y-4`}>
          <div className="space-y-1">
            <h2 className="text-base font-semibold">{n.timingCard}</h2>
            <p className="text-sm text-muted-foreground">
              {n.timingDescription}
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <TextField
                id={`${id}-course-days`}
                label={n.courseReminderLabel}
                type="number"
                min={1}
                max={365}
                required
                value={form.courseReminderDaysBefore}
                onChange={(e) =>
                  setForm({
                    ...form,
                    courseReminderDaysBefore: clampInt(
                      e.target.value,
                      1,
                      365,
                      form.courseReminderDaysBefore,
                    ),
                  })
                }
              />
              <p className="text-xs text-muted-foreground">{n.daysHint}</p>
            </div>
            <div className="space-y-1">
              <TextField
                id={`${id}-cert-days`}
                label={n.certReminderLabel}
                type="number"
                min={1}
                max={365}
                required
                value={form.certReminderDaysBefore}
                onChange={(e) =>
                  setForm({
                    ...form,
                    certReminderDaysBefore: clampInt(
                      e.target.value,
                      1,
                      365,
                      form.certReminderDaysBefore,
                    ),
                  })
                }
              />
              <p className="text-xs text-muted-foreground">{n.daysHint}</p>
            </div>
          </div>
        </section>

        <section className={`${panelClass} space-y-4`}>
          <div className="space-y-1">
            <h2 className="text-base font-semibold">{n.archiveCard}</h2>
            <p className="text-sm text-muted-foreground">
              {n.archiveDescription}
            </p>
          </div>

          <ToggleField
            id={`${id}-bcc-enabled`}
            label={n.bccEnabledLabel}
            checked={form.bccContactEmailEnabled}
            onChange={(bccContactEmailEnabled) =>
              setForm({ ...form, bccContactEmailEnabled })
            }
          />

          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label htmlFor={`${id}-email-input`}>{n.emailsLabel}</Label>
              <span className="text-xs tabular-nums text-muted-foreground">
                {n.emailsHint(
                  form.notificationEmails.length,
                  MAX_NOTIFICATION_EMAILS,
                )}
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              <Input
                id={`${id}-email-input`}
                type="email"
                className="min-w-56 flex-1"
                placeholder={n.emailsPlaceholder}
                value={emailInput}
                disabled={
                  saving ||
                  form.notificationEmails.length >= MAX_NOTIFICATION_EMAILS
                }
                onChange={(e) => setEmailInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addEmail();
                  }
                }}
              />
              <Button
                type="button"
                variant="outline"
                disabled={
                  saving ||
                  !emailInput.trim() ||
                  form.notificationEmails.length >= MAX_NOTIFICATION_EMAILS
                }
                onClick={addEmail}
              >
                <Plus aria-hidden="true" />
                {n.addEmail}
              </Button>
            </div>

            {form.notificationEmails.length > 0 ? (
              <ul className="flex flex-wrap gap-2 pt-1">
                {form.notificationEmails.map((email) => (
                  <li
                    key={email}
                    className="inline-flex items-center gap-1.5 rounded-lg border bg-muted/40 px-3 py-1.5 text-sm"
                  >
                    <Mail
                      aria-hidden="true"
                      className="size-3.5 text-primary"
                    />
                    <span>{email}</span>
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      className="size-6"
                      aria-label={n.removeEmail(email)}
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          notificationEmails: prev.notificationEmails.filter(
                            (item) => item !== email,
                          ),
                        }))
                      }
                    >
                      <X aria-hidden="true" className="size-3.5" />
                    </Button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </section>
      </fieldset>
    </form>
  );
}

export default function AdminNotificationSettingsPage() {
  const resource = useAdminResource<NotificationSettings>(
    "/admin/notification-settings",
  );
  return (
    <EnterpriseState
      skeletonVariant="form"
      loading={resource.loading && !resource.data}
      error={resource.error}
      retry={resource.reload}
    >
      {resource.data ? (
        <NotificationSettingsForm
          key={resource.data.updatedAt}
          initial={resource.data}
          onReload={resource.reload}
        />
      ) : null}
    </EnterpriseState>
  );
}
