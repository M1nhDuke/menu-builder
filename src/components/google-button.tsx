"use client";

import { useLocale, useTranslations } from "next-intl";
import { authClient } from "@/lib/auth-client";

export function GoogleButton({ callbackURL }: { callbackURL: string }) {
  const t = useTranslations("Auth");
  const locale = useLocale();
  return (
    <button
      type="button"
      className="rounded-md border border-zinc-300 px-4 py-2 font-medium dark:border-zinc-700"
      onClick={() =>
        authClient.signIn.social({
          provider: "google",
          callbackURL,
          errorCallbackURL: `/${locale}/sign-in`,
        })
      }
    >
      {t("continueWithGoogle")}
    </button>
  );
}
