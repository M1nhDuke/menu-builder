import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DomainError } from "@/server/errors";
import { requireSession } from "@/server/session";
import { ROLES, type Role } from "@/server/access";
import { listTeam } from "@/server/team";
import { InviteForm, MemberRow } from "./team-forms";

export default function TeamPage() {
  return (
    <Suspense>
      <Team />
    </Suspense>
  );
}

async function Team() {
  const { ctx, user } = await requireSession();
  const team = await listTeam(ctx).catch((e) => {
    if (e instanceof DomainError && e.code === "FORBIDDEN") notFound(); // editors have no team page
    throw e;
  });
  const [t, tRoles, format, locale] = await Promise.all([
    getTranslations("Team"),
    getTranslations("Roles"),
    getFormatter(),
    getLocale(),
  ]);
  const roleLabels = Object.fromEntries(ROLES.map((r) => [r, tRoles(r)])) as Record<Role, string>;

  return (
    <>
      <h1 className="text-2xl font-semibold">{t("title")}</h1>

      <section className="flex flex-col gap-3">
        <h2 className="font-semibold">{t("members")}</h2>
        <ul className="flex flex-col divide-y divide-zinc-200 dark:divide-zinc-800">
          {team.members.map((m) => (
            <MemberRow
              key={m.id}
              locale={locale}
              member={m}
              isYou={m.userId === user.id}
              roleLabels={roleLabels}
              labels={{ save: t("save"), remove: t("remove"), you: t("you"), role: t("role") }}
            />
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="font-semibold">{t("invitations")}</h2>
        {team.invitations.length === 0 ? (
          <p className="text-sm text-zinc-500">{t("none")}</p>
        ) : (
          <ul className="flex flex-col gap-1 text-sm">
            {team.invitations.map((i) => (
              <li key={i.id}>
                {i.email} · {roleLabels[(i.role ?? "editor") as Role]} · {t("expires", { date: format.dateTime(i.expiresAt, { dateStyle: "medium" }) })}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="font-semibold">{t("inviteTitle")}</h2>
        <InviteForm locale={locale} roleLabels={roleLabels} labels={{ email: t("email"), role: t("role"), invite: t("invite"), invited: t("invited") }} />
      </section>
    </>
  );
}
