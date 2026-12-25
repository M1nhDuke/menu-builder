import { getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { AuthCard } from "@/components/auth-ui";
import { Link } from "@/i18n/navigation";
import { getVerifiedSession } from "@/server/session";
import { AcceptInvitationForm } from "./accept-form";

export default function InvitePage({ params }: PageProps<"/[locale]/invite/[id]">) {
  return (
    <Suspense>
      <Invite params={params} />
    </Suspense>
  );
}

async function Invite({ params }: { params: PageProps<"/[locale]/invite/[id]">["params"] }) {
  const [{ id }, session, t, locale] = await Promise.all([params, getVerifiedSession(), getTranslations("Invite"), getLocale()]);
  const next = encodeURIComponent(`/${locale}/invite/${id}`);

  return (
    <AuthCard title={t("title")}>
      {session ? (
        <>
          <p className="text-zinc-600 dark:text-zinc-400">{t("body")}</p>
          <AcceptInvitationForm locale={locale} invitationId={id} label={t("accept")} />
        </>
      ) : (
        <>
          <p className="text-zinc-600 dark:text-zinc-400">{t("signInFirst")}</p>
          <div className="flex gap-4">
            <Link href={`/sign-in?next=${next}`} className="underline">{t("signIn")}</Link>
            <Link href={`/sign-up?next=${next}`} className="underline">{t("signUp")}</Link>
          </div>
        </>
      )}
    </AuthCard>
  );
}
