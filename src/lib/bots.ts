// Automated fetches that are not a guest at a table: crawlers, link previews in chat apps,
// HTTP libraries. shortcut: a pattern list misses some bots; fine for owner-facing counts.
const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|slack|discord|skype|linkedin|pinterest|embedly|vkshare|curl|wget|python|okhttp|go-http|httpclient|axios|node-fetch|headless|lighthouse/i;

export const isBot = (userAgent: string | null) => !userAgent || BOT.test(userAgent);
