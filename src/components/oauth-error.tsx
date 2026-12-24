"use client";

import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { FormMessage } from "./auth-ui";

// Better Auth sends failed social sign-ins back with ?error=<code>.
export function OAuthError() {
  const t = useTranslations("Auth");
  return useSearchParams().has("error") ? <FormMessage tone="error">{t("oauthError")}</FormMessage> : null;
}
