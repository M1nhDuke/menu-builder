"use client";

import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { AuthCard, Field, FormMessage, SubmitButton } from "@/components/auth-ui";
import { GoogleButton } from "@/components/google-button";
import { Link, useRouter } from "@/i18n/navigation";
import { authClient } from "@/lib/auth-client";
import { authErrorKey } from "@/lib/auth-error";
import { safeNext } from "@/lib/safe-next";

export default function SignUpPage() {
  return (
    <Suspense>
      <SignUp />
    </Suspense>
  );
}

function SignUp() {
  const t = useTranslations("Auth");
  const locale = useLocale();
  const router = useRouter();
  const next = safeNext(useSearchParams().get("next"));
  const destination = next ?? `/${locale}/dashboard`;
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setPending(true);
    const { error } = await authClient.signUp.email({
      name: String(form.get("name")),
      email: String(form.get("email")),
      password: String(form.get("password")),
      locale,
      callbackURL: destination, // where the verification link lands
    });
    setPending(false);
    if (error) return setError(t(authErrorKey(error)));
    router.push("/check-inbox");
  }

  return (
    <AuthCard title={t("signUpTitle")}>
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        <Field label={t("name")} name="name" autoComplete="name" />
        <Field label={t("email")} name="email" type="email" autoComplete="email" />
        <Field label={t("password")} name="password" type="password" autoComplete="new-password" minLength={8} hint={t("passwordHint")} />
        {error && <FormMessage tone="error">{error}</FormMessage>}
        <SubmitButton pending={pending}>{t("signUpSubmit")}</SubmitButton>
      </form>
      <div className="flex items-center gap-3 text-sm text-zinc-500">
        <hr className="flex-1" />
        {t("or")}
        <hr className="flex-1" />
      </div>
      <GoogleButton callbackURL={destination} />
      <p className="text-center text-xs text-zinc-500">
        {t.rich("agreeToLegal", {
          terms: (chunks) => <Link href="/terms" className="underline">{chunks}</Link>,
          privacy: (chunks) => <Link href="/privacy" className="underline">{chunks}</Link>,
        })}
      </p>
      <p className="text-sm">
        {t("haveAccount")}{" "}
        <Link href={next ? `/sign-in?next=${encodeURIComponent(next)}` : "/sign-in"} className="underline">{t("signInSubmit")}</Link>
      </p>
    </AuthCard>
  );
}
