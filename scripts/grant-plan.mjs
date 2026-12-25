// Grants a complimentary plan to every organization the given user owns (local testing before payments).
// Usage: pnpm plan:grant <owner email> <pro|business|free> [days]   ("free" ends the grant)
import { existsSync } from "node:fs";
import postgres from "postgres";

if (existsSync(".env")) process.loadEnvFile(".env");
const [email, plan, days] = process.argv.slice(2);
if (!email || !["pro", "business", "free"].includes(plan)) {
  console.error("Usage: pnpm plan:grant <owner email> <pro|business|free> [days]");
  process.exit(1);
}
const sql = postgres(process.env.DATABASE_URL, { max: 1 });
const until = days ? new Date(Date.now() + Number(days) * 86_400_000) : null;
const granted = plan === "free" ? null : plan;
const orgs = await sql`
  SELECT o.id, o.name FROM organization o
  JOIN member m ON m.organization_id = o.id AND m.role = 'owner'
  JOIN "user" u ON u.id = m.user_id
  WHERE lower(u.email) = lower(${email})`;
for (const org of orgs) {
  await sql`
    INSERT INTO subscriptions (organization_id, complimentary_plan, complimentary_ends_at) VALUES (${org.id}, ${granted}, ${granted && until})
    ON CONFLICT (organization_id) DO UPDATE SET complimentary_plan = excluded.complimentary_plan, complimentary_ends_at = excluded.complimentary_ends_at, updated_at = now()`;
  console.log(`${org.name}: ${plan}${granted && until ? ` until ${until.toISOString()}` : ""}`);
}
if (!orgs.length) console.error(`No organization owned by ${email}`);
// shortcut: runs outside the app, so cached public menus update at the next edit or daily job; the admin area (#17) will call grantComplimentaryPlan.
await sql.end();
process.exitCode = orgs.length ? 0 : 1;
