// Picks the guest's language from an Accept-Language header among a restaurant's enabled
// languages: by q-value, exact tag first, then same language in another region.
export function negotiateLocale(menu: { locales: string[]; defaultLocale: string }, header: string | null) {
  const wanted = (header ?? "")
    .split(",")
    .map((part, index) => {
      const [tag, ...params] = part.trim().split(";");
      const q = params.find((p) => p.trim().startsWith("q="));
      return { tag: tag.trim().toLowerCase(), q: q ? Number(q.trim().slice(2)) : 1, index };
    })
    .filter((w) => /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/.test(w.tag) && w.q > 0 && w.q <= 1)
    .sort((a, b) => b.q - a.q || a.index - b.index);

  const language = (tag: string) => tag.split("-")[0];
  for (const { tag } of wanted) {
    const match =
      menu.locales.find((l) => l.toLowerCase() === tag) ?? menu.locales.find((l) => language(l.toLowerCase()) === language(tag));
    if (match) return match;
  }
  return menu.defaultLocale;
}
