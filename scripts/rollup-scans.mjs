// Runs the daily scan rollup against a running app (locally there is no Vercel Cron).
// Usage: pnpm scans:rollup [base URL, default BETTER_AUTH_URL]
import { existsSync } from "node:fs";

if (existsSync(".env")) process.loadEnvFile(".env");
const base = process.argv[2] ?? process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
const res = await fetch(new URL("/api/cron/rollup-scans", base), { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
console.log(res.status, await res.text());
process.exitCode = res.ok ? 0 : 1;
