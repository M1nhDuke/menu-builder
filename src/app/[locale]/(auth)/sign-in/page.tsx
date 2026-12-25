"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRouter as useNextRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { AuthCard, Field, FormMessage, SubmitButton } from "@/components/auth-ui";
import { GoogleButton } from "@/components/google-button";
import { Link } from "@/i18n/navigation";
import { authClient } from "@/lib/auth-client";
import { authErrorKey } from "@/lib/auth-error";
import { safeNext } from "@/lib/safe-next";

export default function SignInPage() {
  return (
    <Suspense>
      <SignIn />
    </Suspense>
  );
}

function SignIn() {
  const t = useTranslations("Auth");
  const locale = useLocale();
  const router = useNextRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const destination = next ?? `/${locale}/dashboard`;
  // Failed social sign-ins come back with ?error=<code>.
  const [error, setError] = useState<string | null>(params.has("error") ? t("oauthError") : null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setPending(true);
    const { error } = await authClient.signIn.email({
      email: String(form.get("email")),
      password: String(form.get("password")),
      callbackURL: destination,
    });
    setPending(false);
    // EMAIL_NOT_VERIFIED: Better Auth has just re-sent the link (sendOnSignIn).
    if (error) return setError(t(authErrorKey(error)));
    router.push(destination);
  }

  return (
    <AuthCard title={t("signInTitle")}>
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        <Field label={t("email")} name="email" type="email" autoComplete="email" />
        <Field label={t("password")} name="password" type="password" autoComplete="current-password" />
        {error && <FormMessage tone="error">{error}</FormMessage>}
        <SubmitButton pending={pending}>{t("signInSubmit")}</SubmitButton>
      </form>
      <div className="flex items-center gap-3 text-sm text-zinc-500">
        <hr className="flex-1" />
        {t("or")}
        <hr className="flex-1" />
      </div>
      <GoogleButton callbackURL={destination} />
      {/* Google can create a new user from here too, so the same notice as on sign-up. */}
      <p className="text-center text-xs text-zinc-500">
        {t.rich("agreeToLegal", {
          terms: (chunks) => <Link href="/terms" className="underline">{chunks}</Link>,
          privacy: (chunks) => <Link href="/privacy" className="underline">{chunks}</Link>,
        })}
      </p>
      <div className="flex flex-col gap-2 text-sm">
        <Link href="/forgot-password" className="underline">{t("forgotPassword")}</Link>
        <p>
          {t("noAccount")}{" "}
          <Link href={next ? `/sign-up?next=${encodeURIComponent(next)}` : "/sign-up"} className="underline">{t("signUpSubmit")}</Link>
        </p>
      </div>
    </AuthCard>
  );
}
