"use client";

import { useLocale } from "@/lib/i18n/use-locale";
import { useRef, useState } from "react";
import { AlertCircle, Mail, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { SelectField } from "@/components/ui/select-field";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { supportEmail as SUPPORT_EMAIL } from "@/lib/site-config";

type Field =
  "firstName" | "lastName" | "email" | "department" | "subject" | "message";
type ErrorKey =
  | "invalidName"
  | "missingEmail"
  | "invalidEmail"
  | "invalidSubject"
  | "invalidMessage";
type Errors = Partial<Record<Field, ErrorKey>>;

function validate(data: Record<Field, string>): Errors {
  const errors: Errors = {};
  if (!data.firstName.trim()) errors.firstName = "invalidName";
  if (!data.email.trim()) errors.email = "missingEmail";
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email.trim()))
    errors.email = "invalidEmail";
  if (!data.subject.trim() || /[\r\n]/.test(data.subject))
    errors.subject = "invalidSubject";
  if (data.message.trim().length < 10) errors.message = "invalidMessage";
  return errors;
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="flex items-center gap-1.5 text-sm text-destructive">
      <AlertCircle aria-hidden="true" className="size-3.5 shrink-0" />
      {message}
    </p>
  );
}

export function ContactForm({
  departments,
}: {
  departments: { name: string }[];
}) {
  const { t } = useLocale();
  const s = t.learnerSupport;
  const p = t.profileSettings;
  const [errors, setErrors] = useState<Errors>({});
  const [draft, setDraft] = useState(false);
  const lastDraft = useRef({ uri: "", time: -Infinity });
  const formRef = useRef<HTMLFormElement>(null);

  const onSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!SUPPORT_EMAIL) return;
    const form = new FormData(event.currentTarget);
    const data = Object.fromEntries(
      (
        [
          "firstName",
          "lastName",
          "email",
          "department",
          "subject",
          "message",
        ] as Field[]
      ).map((k) => [k, String(form.get(k) ?? "")]),
    ) as Record<Field, string>;
    const found = validate(data);
    setErrors(found);
    const first = Object.keys(found)[0];
    if (first) {
      setDraft(false);
      formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
      return;
    }
    const body = [
      `${p.name}: ${data.firstName} ${data.lastName}`.trim(),
      `${p.email}: ${data.email}`,
      data.department ? `${s.department}: ${data.department}` : "",
      "",
      data.message,
    ]
      .filter((line, i) => line !== "" || i === 3)
      .join("\n");
    const uri = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(data.subject)}&body=${encodeURIComponent(body)}`;
    const time = performance.now();
    if (lastDraft.current.uri === uri && time - lastDraft.current.time < 750)
      return;
    lastDraft.current = { uri, time };
    setDraft(true);
    const link = document.createElement("a");
    link.href = uri;
    event.currentTarget.append(link);
    try {
      link.click();
    } finally {
      link.remove();
    }
  };

  const fieldProps = (name: Field) => ({
    id: name,
    name,
    "aria-invalid": errors[name] ? true : undefined,
    "aria-describedby": errors[name] ? `${name}-error` : undefined,
  });

  return (
    <form
      ref={formRef}
      noValidate
      onInput={() => setDraft(false)}
      onSubmit={onSubmit}
      className="space-y-5"
    >
      {!SUPPORT_EMAIL ? (
        <Alert>
          <AlertCircle />
          <AlertTitle>{s.unavailable}</AlertTitle>
          <AlertDescription>{s.missing}</AlertDescription>
        </Alert>
      ) : null}
      <p className="text-sm text-muted-foreground">{s.required}</p>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <div className="space-y-2">
          <Label className="font-semibold text-foreground" htmlFor="firstName">
            {p.firstName}{" "}
            <span aria-hidden="true" className="text-destructive">
              *
            </span>
          </Label>
          <Input
            {...fieldProps("firstName")}
            autoComplete="given-name"
            required
          />
          <FieldError
            id="firstName-error"
            message={errors.firstName && s[errors.firstName]}
          />
        </div>
        <div className="space-y-2">
          <Label className="font-semibold text-foreground" htmlFor="lastName">
            {p.lastName}
          </Label>
          <Input {...fieldProps("lastName")} autoComplete="family-name" />
        </div>
      </div>
      <div className="space-y-2">
        <Label className="font-semibold text-foreground" htmlFor="email">
          {p.email}{" "}
          <span aria-hidden="true" className="text-destructive">
            *
          </span>
        </Label>
        <Input
          {...fieldProps("email")}
          type="email"
          autoComplete="email"
          required
        />
        <FieldError
          id="email-error"
          message={errors.email && s[errors.email]}
        />
      </div>
      <div className="space-y-2">
        <Label className="font-semibold text-foreground" htmlFor="department">
          {s.department}{" "}
          <span className="font-normal text-muted-foreground">
            ({s.optional})
          </span>
        </Label>
        <SelectField
          {...fieldProps("department")}
          options={[
            { value: "", label: s.none },
            ...departments.map((dept) => ({
              value: dept.name,
              label: dept.name,
            })),
          ]}
        />
      </div>
      <div className="space-y-2">
        <Label className="font-semibold text-foreground" htmlFor="subject">
          {s.subject}{" "}
          <span aria-hidden="true" className="text-destructive">
            *
          </span>
        </Label>
        <Input
          {...fieldProps("subject")}
          placeholder={s.subjectHint}
          required
        />
        <FieldError
          id="subject-error"
          message={errors.subject && s[errors.subject]}
        />
      </div>
      <div className="space-y-2">
        <Label className="font-semibold text-foreground" htmlFor="message">
          {s.message}{" "}
          <span aria-hidden="true" className="text-destructive">
            *
          </span>
        </Label>
        <Textarea
          {...fieldProps("message")}
          placeholder={s.messageHint}
          rows={6}
          required
        />
        <FieldError
          id="message-error"
          message={errors.message && s[errors.message]}
        />
      </div>
      <Button
        type="submit"
        className="w-full"
        size="lg"
        disabled={!SUPPORT_EMAIL}
      >
        <Send aria-hidden="true" />
        {s.send}
      </Button>
      {draft ? (
        <Alert role="status">
          <Mail />
          <AlertTitle>{s.draft}</AlertTitle>
          <AlertDescription>
            {s.draftHint}{" "}
            <span className="select-all break-all">{SUPPORT_EMAIL}</span>
            .
          </AlertDescription>
        </Alert>
      ) : null}
    </form>
  );
}
