"use client";

import { ActionForm } from "@/components/action-form";
import { acceptInvitationAction } from "./actions";

export function AcceptInvitationForm({ locale, invitationId, label }: { locale: string; invitationId: string; label: string }) {
  return <ActionForm action={acceptInvitationAction.bind(null, locale, invitationId)} submit={label} />;
}
