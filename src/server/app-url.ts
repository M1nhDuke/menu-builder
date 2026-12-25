// Absolute URL on the app's public origin (links in emails, URLs inside printed QR codes).
export const appUrl = (path: string) => new URL(path, process.env.BETTER_AUTH_URL ?? "http://localhost:3000").toString();
