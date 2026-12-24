"use client";

import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Field, FormMessage, SubmitButton } from "@/components/auth-ui";
import { authErrorKey } from "@/lib/auth-error";
import { Link } from "@/i18n/navigation";
import { authClient } from "@/lib/auth-client";

export function ResetPasswordForm() {
  const t = useTranslations("Auth");
  const token = useSearchParams().get("token");
  const [state, setState] = useState<"idle" | "pending" | "done" | "invalid" | { error: string }>(token ? "idle" : "invalid");

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setState("pending");
    const { error } = await authClient.resetPassword({ newPassword: String(form.get("password")), token: token! });
    if (!error) return setState("done");
    setState(error.code === "INVALID_TOKEN" ? "invalid" : { error: t(authErrorKey(error)) });
  }

  if (state === "invalid") return <FormMessage tone="error">{t("resetInvalid")}</FormMessage>;
  if (state === "done")
    return (
      <>
        <FormMessage tone="info">{t("resetDone")}</FormMessage>
        <Link href="/sign-in" className="underline">{t("signInSubmit")}</Link>
      </>
    );

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <Field label={t("newPassword")} name="password" type="password" autoComplete="new-password" minLength={8} hint={t("passwordHint")} />
      {typeof state === "object" && <FormMessage tone="error">{state.error}</FormMessage>}
      <SubmitButton pending={state === "pending"}>{t("resetSubmit")}</SubmitButton>
    </form>
  );
}
