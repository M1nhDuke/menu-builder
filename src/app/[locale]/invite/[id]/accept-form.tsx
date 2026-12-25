"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { FormMessage, SubmitButton } from "@/components/auth-ui";
import { acceptInvitationAction } from "./actions";

export function AcceptInvitationForm({ locale, invitationId, label }: { locale: string; invitationId: string; label: string }) {
  const t = useTranslations("Errors");
  const [state, action, pending] = useActionState(acceptInvitationAction.bind(null, locale, invitationId), null);
  return (
    <form action={action} className="flex flex-col gap-3">
      {state && !state.ok && <FormMessage tone="error">{t(state.error)}</FormMessage>}
      <SubmitButton pending={pending}>{label}</SubmitButton>
    </form>
  );
}
