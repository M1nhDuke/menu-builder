"use client";

import { useRouter } from "@/i18n/navigation";
import { authClient } from "@/lib/auth-client";

export function SignOutButton({ label }: { label: string }) {
  const router = useRouter();
  return (
    <button
      type="button"
      className="text-sm underline"
      onClick={async () => {
        await authClient.signOut();
        router.push("/sign-in");
      }}
    >
      {label}
    </button>
  );
}
