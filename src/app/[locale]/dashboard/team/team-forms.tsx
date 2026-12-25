"use client";

import { ActionForm, Input, inputClass } from "@/components/action-form";
import type { Role } from "@/server/access";
import { changeRoleAction, inviteAction, removeMemberAction } from "./actions";

function RoleSelect({ label, roleLabels, defaultValue }: { label: string; roleLabels: Record<Role, string>; defaultValue: string }) {
  return (
    <select name="role" aria-label={label} defaultValue={defaultValue} className={inputClass}>
      {Object.entries(roleLabels).map(([role, text]) => (
        <option key={role} value={role}>{text}</option>
      ))}
    </select>
  );
}

export function InviteForm({
  locale,
  roleLabels,
  labels,
}: {
  locale: string;
  roleLabels: Record<Role, string>;
  labels: { email: string; role: string; invite: string; invited: string };
}) {
  return (
    <ActionForm action={inviteAction.bind(null, locale)} submit={labels.invite} saved={labels.invited}>
      <Input label={labels.email} name="email" type="email" required />
      <RoleSelect label={labels.role} roleLabels={roleLabels} defaultValue="editor" />
    </ActionForm>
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
  roleLabels: Record<Role, string>;
  labels: { save: string; remove: string; you: string; role: string };
}) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
      <span>
        {member.name} {isYou && <span className="text-zinc-500">({labels.you})</span>}
        <br />
        <span className="text-zinc-500">{member.email}</span>
      </span>
      <div className="flex items-center gap-2">
        <ActionForm action={changeRoleAction.bind(null, locale, member.id)} submit={labels.save} className="flex items-center gap-2">
          <RoleSelect label={labels.role} roleLabels={roleLabels} defaultValue={member.role} />
        </ActionForm>
        <ActionForm action={removeMemberAction.bind(null, locale, member.id)} submit={labels.remove} variant="danger" />
      </div>
    </li>
  );
}
