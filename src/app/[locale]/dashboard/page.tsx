import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { requireSession } from "@/server/session";

export default function DashboardPage() {
  return (
    <Suspense>
      <Dashboard />
    </Suspense>
  );
}

async function Dashboard() {
  const { user, active } = await requireSession();
  const t = await getTranslations("Dashboard");
  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">{t("welcome", { name: user.name })}</h1>
        <p className="text-zinc-600 dark:text-zinc-400">{t("organization", { name: active.name })}</p>
      </div>
      <p className="text-zinc-500">{t("empty")}</p>
    </>
  );
}
