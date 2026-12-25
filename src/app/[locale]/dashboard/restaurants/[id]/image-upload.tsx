"use client";

import { useTranslations } from "next-intl";
import Image from "next/image";
import { useState, useTransition } from "react";
import { FormMessage } from "@/components/auth-ui";
import type { ImageTarget } from "@/server/branding";
import { attachImageAction, removeImageAction, requestUploadAction } from "./branding-actions";

const ACCEPT = "image/jpeg,image/png,image/webp";
const MAX_BYTES = 5 * 1024 * 1024; // checked again by the server before signing and after upload

// Browser → storage directly via a presigned URL; the server only signs and verifies.
export function ImageUpload({
  locale,
  restaurantId,
  target,
  currentUrl,
  label,
  aspect = "aspect-square",
}: {
  locale: string;
  restaurantId: string;
  target: ImageTarget;
  currentUrl: string | null;
  label: string;
  aspect?: string;
}) {
  const t = useTranslations("Branding");
  const tErrors = useTranslations("Errors");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function upload(file: File) {
    setError(null);
    if (!ACCEPT.split(",").includes(file.type) || file.size > MAX_BYTES) return setError(tErrors("INVALID_IMAGE"));
    startTransition(async () => {
      const signed = await requestUploadAction(target, { contentType: file.type, size: file.size });
      if (!signed.ok) return setError(tErrors(signed.error));
      const put = await fetch(signed.value.url, { method: "PUT", body: file, headers: { "content-type": file.type } }).catch(() => null);
      if (!put?.ok) return setError(t("uploadFailed"));
      const attached = await attachImageAction(locale, restaurantId, target, signed.value.key);
      if (!attached.ok) setError(tErrors(attached.error));
    });
  }

  return (
    <div className="flex flex-col gap-2 text-sm">
      <span className="font-medium">{label}</span>
      <div className="flex items-center gap-3">
        <div className={`relative w-24 shrink-0 overflow-hidden rounded-md bg-zinc-100 dark:bg-zinc-800 ${aspect}`}>
          {currentUrl && <Image src={currentUrl} alt="" fill unoptimized sizes="96px" className="object-cover" />}
        </div>
        <div className="flex flex-col items-start gap-1">
          <label className="cursor-pointer underline">
            {pending ? t("uploading") : currentUrl ? t("replace") : t("upload")}
            <input
              type="file"
              accept={ACCEPT}
              className="sr-only"
              disabled={pending}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) upload(file);
              }}
            />
          </label>
          {currentUrl && !pending && (
            <button
              type="button"
              className="text-red-700 underline dark:text-red-400"
              onClick={() =>
                startTransition(async () => {
                  const r = await removeImageAction(locale, restaurantId, target);
                  if (!r.ok) setError(tErrors(r.error));
                })
              }
            >
              {t("remove")}
            </button>
          )}
          <span className="text-xs text-zinc-500">{t("hint")}</span>
        </div>
      </div>
      {error && <FormMessage tone="error">{error}</FormMessage>}
    </div>
  );
}
