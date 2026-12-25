"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { FormMessage } from "@/components/auth-ui";
import type { ActionResult } from "@/server/action-result";
import { changeRoleAction, inviteAction, removeMemberAction } from "./actions";

const input = "rounded-md border border-zinc-300 px-2 py-1 dark:border-zinc-700 dark:bg-zinc-900";

function ActionError({ state }: { state: ActionResult | null }) {
  const t = useTranslations("Errors");
  return state && !state.ok ? <FormMessage tone="error">{t(state.error)}</FormMessage> : null;
}

export function InviteForm({
  locale,
  roleLabels,
  labels,
}: {
  locale: string;
  roleLabels: Record<string, string>;
  labels: { email: string; role: string; invite: string; invited: string };
}) {
  const [state, action, pending] = useActionState(inviteAction.bind(null, locale), null);
  return (
    <form action={action} className="flex flex-wrap items-end gap-3 text-sm">
      <label className="flex flex-col gap-1">
        {labels.email}
        <input name="email" type="email" required className={input} />
      </label>
      <label className="flex flex-col gap-1">
        {labels.role}
        <select name="role" defaultValue="editor" className={input}>
          {Object.entries(roleLabels).map(([r, label]) => (
            <option key={r} value={r}>{label}</option>
          ))}
        </select>
      </label>
      <button disabled={pending} className="rounded-md bg-black px-3 py-1.5 font-medium text-white disabled:opacity-50 dark:bg-white dark:text-black">
        {labels.invite}
      </button>
      <ActionError state={state} />
      {state?.ok && <FormMessage tone="info">{labels.invited}</FormMessage>}
    </form>
  );
}

export function MemberRow({
  locale,
  member,
  isYou,
  roleLabels,
  labels,
}: {
  locale: string;
  member: { id: string; name: string; email: string; role: string };
  isYou: boolean;
  roleLabels: Record<string, string>;
  labels: { save: string; remove: string; you: string; role: string };
}) {
  const [roleState, roleAction, rolePending] = useActionState(changeRoleAction.bind(null, locale, member.id), null);
  const [removeState, removeAction, removePending] = useActionState(removeMemberAction.bind(null, locale, member.id), null);
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
      <span>
        {member.name} {isYou && <span className="text-zinc-500">({labels.you})</span>}
        <br />
        <span className="text-zinc-500">{member.email}</span>
      </span>
      <div className="flex items-center gap-2">
        <form action={roleAction} className="flex items-center gap-2">
          <select name="role" aria-label={labels.role} defaultValue={member.role} className={input}>
            {Object.entries(roleLabels).map(([r, label]) => (
              <option key={r} value={r}>{label}</option>
            ))}
          </select>
          <button disabled={rolePending} className="underline disabled:opacity-50">{labels.save}</button>
        </form>
        <form action={removeAction}>
          <button disabled={removePending} className="text-red-600 underline disabled:opacity-50">{labels.remove}</button>
        </form>
      </div>
      <ActionError state={roleState ?? removeState} />
    </li>
  );
}
