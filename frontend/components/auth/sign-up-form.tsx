"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle } from "lucide-react";
import { toast } from "sonner";
import { useSafeMutation } from "@/hooks/useAsyncLifecycle";
import { getLocalizedApiError } from "@/lib/api-error";
import { useLocale } from "@/lib/i18n/use-locale";
import { ButtonLoading } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AuthCard, AuthField } from "@/components/auth/auth-field";
import { registerUser } from "@/lib/api";

export function SignUpForm() {
  const router = useRouter();
  const { t } = useLocale();
  const d = t.signUpForm;
  const auth = t.learningUi;
  const formSchema = z.object({
    username: z.string().min(3, { message: auth.usernameInvalid }),
    email: z.string().email({ message: d.emailInvalid }),
    password: z.string().min(6, { message: auth.passwordInvalid }),
    confirmPassword: z.string().min(6, { message: auth.passwordInvalid }),
    firstName: z.string().optional(),
    lastName: z.string().optional(),
  }).refine((data) => data.password === data.confirmPassword, {
    message: d.passwordMismatch,
    path: ["confirmPassword"],
  });

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
  });

  const { run, pending, error, status } = useSafeMutation(
    async ({ username, email, password, firstName, lastName }: z.infer<typeof formSchema>) => {
      await registerUser({ username, email, password, firstName, lastName });
      toast.success(d.success);
      const destination = new URLSearchParams(window.location.search).get("callbackUrl");
      router.push(
        destination?.startsWith("/") && !destination.startsWith("//")
          ? `/auth/signin?callbackUrl=${encodeURIComponent(destination)}`
          : "/auth/signin",
      );
    },
    { keepPendingOnSuccess: true },
  );
  const formError = status === "error"
    ? getLocalizedApiError(error, t, { fallback: d.error })
    : null;

  return (
    <AuthCard
      className="max-w-lg"
      eyebrow={d.eyebrow}
      title={d.title}
      description={d.description}
      footer={
        <>
          {d.haveAccount}{" "}
          <Link href="/auth/signin" className="link">
            {auth.signIn}
          </Link>
        </>
      }
    >
      {formError ? (
        <Alert variant="destructive">
          <AlertCircle aria-hidden="true" />
          <AlertTitle>{d.errorTitle}</AlertTitle>
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      ) : null}
      <form onSubmit={handleSubmit((data) => run(data).catch(() => undefined))} className="space-y-4" noValidate aria-busy={pending}>
        <div className="grid gap-4 sm:grid-cols-2">
          <AuthField
            id="firstName"
            label={d.firstName}
            optional
            placeholder={d.firstName}
            autoComplete="given-name"
            error={errors.firstName?.message}
            {...register("firstName")}
          />
          <AuthField
            id="lastName"
            label={d.lastName}
            optional
            placeholder={d.lastName}
            autoComplete="family-name"
            error={errors.lastName?.message}
            {...register("lastName")}
          />
        </div>
        <AuthField
          id="username"
          label={auth.username}
          placeholder={auth.usernamePlaceholder}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          error={errors.username?.message}
          {...register("username")}
        />
        <AuthField
          id="email"
          label={d.email}
          type="email"
          placeholder={d.emailPlaceholder}
          autoComplete="email"
          inputMode="email"
          error={errors.email?.message}
          {...register("email")}
        />
        <AuthField
          id="password"
          label={auth.password}
          type="password"
          autoComplete="new-password"
          hint={d.passwordHint}
          error={errors.password?.message}
          {...register("password")}
        />
        <AuthField
          id="confirmPassword"
          label={d.confirmPassword}
          type="password"
          autoComplete="new-password"
          error={errors.confirmPassword?.message}
          {...register("confirmPassword")}
        />
        <ButtonLoading type="submit" size="lg" className="w-full" loading={pending} loadingText={d.creating}>
          {auth.createAccount}
        </ButtonLoading>
      </form>
    </AuthCard>
  );
}
