"use client";

import { useTranslations } from "next-intl";
import { useActionState, type ReactNode } from "react";
import type { ActionResult } from "@/server/action-result";
import { FormMessage } from "./auth-ui";

type Action = (prev: ActionResult | null, form: FormData) => Promise<ActionResult>;

// A form bound to a server action: shows pending state, translated errors and an optional success note.
export function ActionForm({
  action,
  submit,
  children,
  saved,
  variant = "primary",
  className = "flex flex-wrap items-end gap-3",
}: {
  action: Action;
  submit: string;
  children?: ReactNode;
  saved?: string;
  variant?: "primary" | "danger";
  className?: string;
}) {
  const t = useTranslations("Errors");
  const [state, formAction, pending] = useActionState(action, null);
  const button =
    variant === "danger"
      ? "text-sm text-red-600 underline disabled:opacity-50"
      : "rounded-md bg-black px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50 dark:bg-white dark:text-black";
  return (
    <form action={formAction} className={className}>
      {children}
      <button disabled={pending} className={button}>{submit}</button>
      {state && !state.ok && <FormMessage tone="error">{t(state.error)}</FormMessage>}
      {state?.ok && saved && <FormMessage tone="info">{saved}</FormMessage>}
    </form>
  );
}

export const inputClass = "rounded-md border border-zinc-300 px-2 py-1 text-sm dark:border-zinc-700 dark:bg-zinc-900";

export function Input({ label, ...props }: { label: string } & React.ComponentProps<"input">) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      {label}
      <input {...props} className={inputClass} />
    </label>
  );
}
