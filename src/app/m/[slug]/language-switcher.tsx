"use client";

// Plain links (the choice lives in the URL); the open menu tab (#menu-<id>) is kept.
export function LanguageSwitcher({
  slug,
  current,
  locales,
  label,
}: {
  slug: string;
  current: string;
  locales: { code: string; name: string }[];
  label: string;
}) {
  return (
    <nav className="flex flex-wrap gap-2 text-sm" aria-label={label}>
      {locales.map((l) => (
        <a
          key={l.code}
          href={`/m/${slug}/${l.code}`}
          hrefLang={l.code}
          lang={l.code}
          aria-current={l.code === current ? "true" : undefined}
          onClick={(e) => (e.currentTarget.href = `/m/${slug}/${l.code}${location.hash}`)}
          className={`rounded-full border px-3 py-1 ${l.code === current ? "border-zinc-900 font-semibold" : "border-zinc-300 text-zinc-600"}`}
        >
          {l.name}
        </a>
      ))}
    </nav>
  );
}
