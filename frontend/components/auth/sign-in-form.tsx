"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { signIn } from "next-auth/react";
import Link from "next/link";
import { AlertCircle } from "lucide-react";
import { toast } from "sonner";
import { useSafeMutation } from "@/hooks/useAsyncLifecycle";
import { ButtonLoading } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AuthCard, AuthField } from "@/components/auth/auth-field";
import { useLocale } from "@/lib/i18n/use-locale";

class SignInFailure extends Error {}

export function SignInForm() {
  const { t } = useLocale();
  const d = t.learningUi;
  const formSchema = z.object({
    username: z.string().min(3, { message: d.usernameInvalid }),
    password: z.string().min(6, { message: d.passwordInvalid }),
  });
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
  });

  const { run, pending, error, status } = useSafeMutation(
    async (data: z.infer<typeof formSchema>) => {
      const response = await signIn("credentials", {
        username: data.username,
        password: data.password,
        redirect: false,
      });
      if (response?.error) throw new SignInFailure(d.credentialsInvalid);
      if (!response?.ok) throw new SignInFailure(d.connectionFailed);
      toast.success(d.signedIn);
    },
  );
  const formError =
    status === "error"
      ? error instanceof SignInFailure
        ? error.message
        : d.connectionFailed
      : null;

  return (
    <AuthCard
      eyebrow={d.welcome}
      title={d.signIn}
      description={d.signInDescription}
      footer={
        <>
          {d.noAccount}{" "}
          <Link href="/auth/signup" className="link">
            {d.createAccount}
          </Link>
        </>
      }
    >
      {formError ? (
        <Alert variant="destructive">
          <AlertCircle aria-hidden="true" />
          <AlertTitle>{d.signInFailed}</AlertTitle>
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      ) : null}
      <form
        onSubmit={handleSubmit((data) => run(data).catch(() => undefined))}
        className="space-y-4"
        noValidate
        aria-busy={pending}
      >
        <AuthField
          id="username"
          label={d.username}
          placeholder={d.usernamePlaceholder}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          error={errors.username?.message}
          {...register("username")}
        />
        <AuthField
          id="password"
          label={d.password}
          type="password"
          autoComplete="current-password"
          error={errors.password?.message}
          {...register("password")}
        />
        <ButtonLoading type="submit" size="lg" className="w-full" loading={pending} loadingText={d.signingIn}>
          {d.signIn}
        </ButtonLoading>
      </form>
    </AuthCard>
  );
}
