// Makes a user a platform admin (docs/adr/0007). Usage: pnpm admin:promote <email>
import { existsSync } from "node:fs";
import postgres from "postgres";

if (existsSync(".env")) process.loadEnvFile(".env");
const [email] = process.argv.slice(2);
if (!email) {
  console.error("Usage: pnpm admin:promote <email>");
  process.exit(1);
}
const sql = postgres(process.env.DATABASE_URL, { max: 1 });
const rows = await sql`UPDATE "user" SET platform_admin = true WHERE lower(email) = lower(${email}) RETURNING email`;
console.log(rows.length ? `${rows[0].email} is now a platform admin.` : `No user with email ${email}`);
await sql.end();
process.exitCode = rows.length ? 0 : 1;
