"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { AuthCard, Field, FormMessage, SubmitButton } from "@/components/auth-ui";
import { authErrorKey } from "@/lib/auth-error";
import { authClient } from "@/lib/auth-client";

export default function ForgotPasswordPage() {
  const t = useTranslations("Auth");
  const locale = useLocale();
  const [message, setMessage] = useState<{ tone: "error" | "info"; text: string } | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setPending(true);
    const { error } = await authClient.requestPasswordReset({
      email: String(form.get("email")),
      redirectTo: `/${locale}/reset-password`,
    });
    setPending(false);
    // Same message whether or not the account exists, to avoid leaking which emails are registered.
    setMessage(error ? { tone: "error", text: t(authErrorKey(error)) } : { tone: "info", text: t("forgotSent") });
  }

  return (
    <AuthCard title={t("forgotTitle")}>
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        <Field label={t("email")} name="email" type="email" autoComplete="email" />
        {message && <FormMessage tone={message.tone}>{message.text}</FormMessage>}
        <SubmitButton pending={pending}>{t("forgotSubmit")}</SubmitButton>
      </form>
    </AuthCard>
  );
}
