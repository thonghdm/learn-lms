"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { signIn } from "next-auth/react";
import Link from "next/link";
import { AlertCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Spinner } from "@/components/ui/spinner";
import { AuthCard, AuthField } from "@/components/auth/auth-field";
import { useLocale } from "@/lib/i18n/use-locale";

export function SignInForm() {
  const { t } = useLocale();
  const d = t.learningUi;
  const formSchema = z.object({
    username: z.string().min(3, { message: d.usernameInvalid }),
    password: z.string().min(6, { message: d.passwordInvalid }),
  });
  const [isLoading, setIsLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
  });

  async function onSubmit(data: z.infer<typeof formSchema>) {
    setIsLoading(true);
    setFormError(null);

    try {
      const response = await signIn("credentials", {
        username: data.username,
        password: data.password,
        redirect: false,
      });

      if (response?.error) {
        setFormError(d.credentialsInvalid);
      } else {
        // The sign-in page redirects once the session updates.
        toast.success(d.signedIn);
      }
    } catch (error) {
      console.error("Sign in error:", error);
      setFormError(d.connectionFailed);
    } finally {
      setIsLoading(false);
    }
  }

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
        onSubmit={handleSubmit(onSubmit)}
        className="space-y-4"
        noValidate
        aria-busy={isLoading}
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
        <Button type="submit" size="lg" className="w-full" disabled={isLoading}>
          {isLoading ? <Spinner /> : null}
          {isLoading ? d.signingIn : d.signIn}
        </Button>
      </form>
    </AuthCard>
  );
}
