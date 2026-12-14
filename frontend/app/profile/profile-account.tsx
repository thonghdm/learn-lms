import { ButtonLoading } from "@/components/ui/loading";
import { useEffect, useRef, useState } from "react";
import { isAxiosError } from "axios";
import { Fingerprint, KeyRound, Save } from "lucide-react";
import { toast } from "sonner";
import { isCanceledError } from "@/lib/api-error";
import { performSignOut } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useLocale } from "@/lib/i18n/use-locale";
import api from "@/lib/api";

export interface Profile {
  id: string;
  username: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  phone: string | null;
  createdAt: string;
  mbtiType: string | null;
  orgUnit: { nameI18n: Record<string, string> } | null;
}

export function ProfileAccount({
  profile,
  onSaved,
}: {
  profile: Profile;
  onSaved: (profile: Profile) => void;
}) {
  const { locale, t } = useLocale();
  const p = t.profileSettings;
  const s = t.profilePage;
  const firstName = profile.firstName ?? "";
  const lastName = profile.lastName ?? "";
  const phone = profile.phone ?? "";
  const [draft, setDraft] = useState({ firstName, lastName, phone });
  const [saving, setSaving] = useState(false);
  const submitLock = useRef(false);
  const saveAbortRef = useRef<AbortController | null>(null);
  const activeProfileIdRef = useRef<string | null>(profile.id);
  useEffect(() => {
    activeProfileIdRef.current = profile.id;
    return () => {
      activeProfileIdRef.current = null;
      saveAbortRef.current?.abort();
    };
  }, [profile.id]);
  const dirty =
    firstName !== draft.firstName ||
    lastName !== draft.lastName ||
    phone !== draft.phone;
  const unit = profile.orgUnit?.nameI18n;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Fingerprint aria-hidden="true" className="size-5 text-muted-foreground" />
          {s.personalDetails}
        </CardTitle>
        <p className="text-sm text-muted-foreground">{s.contactHint}</p>
      </CardHeader>
      <CardContent>
        <form
          className="space-y-5"
          onSubmit={async (event) => {
            event.preventDefault();
            if (!dirty || submitLock.current) return;
            const trimmedFirstName = draft.firstName.trim();
            const trimmedLastName = draft.lastName.trim();
            if (!trimmedFirstName || !trimmedLastName) {
              toast.error(p.saveFailed);
              return;
            }
            submitLock.current = true;
            setSaving(true);
            saveAbortRef.current?.abort();
            const controller = new AbortController();
            saveAbortRef.current = controller;
            const ownerId = profile.id;
            try {
              const { data } = await api.put<Profile>(
                "/users/profile",
                {
                  firstName: trimmedFirstName,
                  lastName: trimmedLastName,
                  phone: draft.phone.trim(),
                },
                { signal: controller.signal },
              );
              if (
                controller.signal.aborted ||
                activeProfileIdRef.current !== ownerId ||
                data.id !== ownerId
              ) {
                return;
              }
              setDraft({
                firstName: data.firstName ?? "",
                lastName: data.lastName ?? "",
                phone: data.phone ?? "",
              });
              onSaved(data);
              toast.success(p.saved);
            } catch (err) {
              if (
                controller.signal.aborted ||
                isCanceledError(err) ||
                activeProfileIdRef.current !== ownerId
              ) {
                return;
              }
              toast.error(p.saveFailed);
            } finally {
              if (activeProfileIdRef.current === ownerId) {
                submitLock.current = false;
                setSaving(false);
              }
            }
          }}
        >
          <fieldset disabled={saving} className="grid gap-4 sm:grid-cols-2">
            {(
              [
                ["firstName", p.firstName, "given-name", "text", 200],
                ["lastName", p.lastName, "family-name", "text", 200],
                ["phone", s.phone, "tel", "tel", 50],
              ] as const
            ).map(([key, label, autoComplete, type, maxLength]) => (
              <div key={key} className="space-y-2">
                <Label className="font-semibold text-foreground" htmlFor={`profile-${key}`}>{label}</Label>
                <Input
                  id={`profile-${key}`}
                  type={type}
                  autoComplete={autoComplete}
                  maxLength={maxLength}
                  value={draft[key]}
                  onChange={(event) =>
                    setDraft({ ...draft, [key]: event.target.value })
                  }
                />
              </div>
            ))}
          </fieldset>
          <dl className="grid gap-4 rounded-lg border bg-muted/40 p-4 text-sm sm:grid-cols-2">
            {[
              [s.username, profile.username],
              [p.email, profile.email],
              ...(unit
                ? [
                    [
                      s.orgUnit,
                      unit[locale] || unit.vi || Object.values(unit)[0],
                    ],
                  ]
                : []),
            ].map(([label, value]) => (
              <div key={label} className="min-w-0 space-y-1">
                <dt className="text-xs font-semibold text-foreground">{label}</dt>
                <dd className="break-all font-medium">{value}</dd>
              </div>
            ))}
          </dl>
          <div className="flex justify-end">
            <ButtonLoading type="submit" disabled={!dirty} loading={saving} loadingText={s.saving}>
              <Save aria-hidden="true" />
              {p.save}
            </ButtonLoading>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

export function ProfileSecurity() {
  const { t } = useLocale();
  const s = t.profilePage;
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const submitLock = useRef(false);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <KeyRound aria-hidden="true" className="size-5 text-muted-foreground" />
          {s.security}
        </CardTitle>
        <p className="text-sm text-muted-foreground">{s.passwordHint}</p>
      </CardHeader>
      <CardContent>
        <Dialog
          open={open}
          onOpenChange={(next) => {
            if (submitLock.current) return;
            setError("");
            setOpen(next);
          }}
        >
          <DialogTrigger asChild>
            <Button variant="outline">{s.changePassword}</Button>
          </DialogTrigger>
          <DialogContent closeLabel={t.common.admin.close} className="viewport-dialog overflow-hidden p-0">
            <DialogHeader className="shrink-0 border-b p-4 pr-14">
              <DialogTitle>{s.changePassword}</DialogTitle>
              <DialogDescription>{s.passwordRules}</DialogDescription>
            </DialogHeader>
            <form
              className="flex min-h-0 flex-1 flex-col"
              onSubmit={async (event) => {
                event.preventDefault();
                if (submitLock.current) return;
                const values = new FormData(event.currentTarget);
                const currentPassword = String(values.get("currentPassword"));
                const newPassword = String(values.get("newPassword"));
                if (newPassword !== values.get("confirmPassword"))
                  return setError(s.passwordMismatch);
                if (new TextEncoder().encode(newPassword).length > 72)
                  return setError(s.passwordRules);
                submitLock.current = true;
                setSaving(true);
                setError("");
                try {
                  await api.put("/users/profile/password", {
                    currentPassword,
                    newPassword,
                  });
                  setOpen(false);
                  toast.success(s.passwordChanged);
                  void performSignOut({
                    callbackUrl: "/auth/signin",
                    revokeRemote: false,
                  });
                } catch (cause) {
                  const code = isAxiosError(cause)
                    ? cause.response?.data?.code
                    : undefined;
                  setError(
                    code === "INCORRECT_CURRENT_PASSWORD"
                      ? s.incorrectPassword
                      : code === "PASSWORD_UNCHANGED"
                        ? s.passwordUnchanged
                        : s.passwordFailed,
                  );
                } finally {
                  submitLock.current = false;
                  setSaving(false);
                }
              }}
            >
              <div className="min-h-0 space-y-4 overflow-y-auto p-4">
              <fieldset disabled={saving} className="space-y-4">
                {(
                  [
                    ["currentPassword", s.currentPassword],
                    ["newPassword", s.newPassword],
                    ["confirmPassword", s.confirmPassword],
                  ] as const
                ).map(([key, label]) => (
                  <div key={key} className="space-y-2">
                    <Label className="font-semibold text-foreground" htmlFor={key}>{label}</Label>
                    <Input
                      id={key}
                      name={key}
                      type="password"
                      required
                      autoComplete={
                        key === "currentPassword"
                          ? "current-password"
                          : "new-password"
                      }
                      minLength={key === "currentPassword" ? 1 : 8}
                      maxLength={key === "currentPassword" ? 1024 : 72}
                    />
                  </div>
                ))}
              </fieldset>
              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
              </div>
              <div className="shrink-0 border-t p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <ButtonLoading type="submit" loading={saving} loadingText={s.saving}>
                {s.changePassword}
              </ButtonLoading>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      </CardContent>
    </Card>
  );
}
