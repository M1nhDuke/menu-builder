import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, test } from "vitest";

const root = mkdtempSync(join(tmpdir(), "migrations-"));
mkdirSync(join(root, "drizzle/meta"), { recursive: true });
writeFileSync(join(root, "drizzle/0001_seed.sql"), "INSERT INTO locales VALUES ('en');\n");
writeFileSync(join(root, "drizzle/0002_empty.sql"), "-- Custom SQL migration file, put your code below! --\n");
afterAll(() => rmSync(root, { recursive: true }));

const blocked = (tool_input: object) =>
  spawnSync("node", [".claude/hooks/protect-migrations.mjs"], { input: JSON.stringify({ tool_input }) }).status === 2;

describe("protect-migrations hook", () => {
  test.each([
    ["drizzle/0001_seed.sql", true],
    ["drizzle/0009_handwritten.sql", true],
    ["drizzle/meta/_journal.json", true],
    ["drizzle/0002_empty.sql", false],
    ["src/db/schema.ts", false],
    ["drizzle.config.ts", false],
  ])("editing %s: blocked=%s", (file, expected) => {
    expect(blocked({ file_path: join(root, file) })).toBe(expected);
  });

  test.each([
    // The command that rewrote an applied migration in ticket #2.
    [`printf -- "INSERT" > drizzle/0001_seed_locales.sql && docker compose down -v`, true],
    ["sed -i 's/a/b/' drizzle/0003_catalog.sql", true],
    ["cd /e/repo && rm -rf drizzle", true],
    [`node -e 'fs.writeFileSync("drizzle/meta/_journal.json", s)'`, true],
    [`"x" | Set-Content drizzle\\0001_seed.sql`, true],
    ["echo '{}' > .claude/settings.json", true],
    ["cat drizzle/0001_seed.sql 2>&1 | head -5", false],
    // Blocked by mistake in a real session: the script writes to src/, and the migration is only read.
    [`node -e 'fs.writeFileSync("src/a.ts", s)' && pnpm db:generate --name x && cat drizzle/0009*.sql`, false],
    ["sed -n '1,20p' drizzle/0003_catalog.sql", false],
    ["git diff HEAD -- . ':!drizzle/meta' && git add drizzle/0009_new.sql", false],
    ["pnpm db:generate --name scans && pnpm db:migrate", false],
    ["sed -i 's/a/b/' src/db/schema.ts && pnpm exec drizzle-kit generate", false],
  ])("running %s: blocked=%s", (command, expected) => {
    expect(blocked({ command })).toBe(expected);
  });
});
