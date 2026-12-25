"use client";

import { useRouter } from "@/i18n/navigation";
import { authClient } from "@/lib/auth-client";

export function OrganizationSwitcher({
  label,
  organizations,
  activeId,
}: {
  label: string;
  organizations: { id: string; name: string }[];
  activeId: string;
}) {
  const router = useRouter();
  return (
    <select
      aria-label={label}
      defaultValue={activeId}
      className="rounded-md border border-zinc-300 px-2 py-1 text-sm dark:border-zinc-700 dark:bg-zinc-900"
      onChange={async (e) => {
        // set-active checks membership server-side.
        await authClient.organization.setActive({ organizationId: e.target.value });
        router.refresh();
      }}
    >
      {organizations.map((o) => (
        <option key={o.id} value={o.id}>{o.name}</option>
      ))}
    </select>
  );
}
