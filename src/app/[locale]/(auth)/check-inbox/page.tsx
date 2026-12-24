import { getTranslations } from "next-intl/server";
import { AuthCard } from "@/components/auth-ui";

export default async function CheckInboxPage() {
  const t = await getTranslations("Auth");
  return (
    <AuthCard title={t("checkInboxTitle")}>
      <p className="text-zinc-600 dark:text-zinc-400">{t("checkInboxBody")}</p>
    </AuthCard>
  );
}
