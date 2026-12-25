// PreToolUse hook: migrations in drizzle/ are append-only, and the agent can't switch this guard off.
// Exit code 2 blocks the tool call and shows stderr to the agent.
// shortcut: shell commands are matched by pattern, so a script file that writes to drizzle/ gets past;
// add a CI diff check on drizzle/ if that ever happens.
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const EMPTY_CUSTOM_MIGRATION = "-- Custom SQL migration file, put your code below! --";
const GUARDED = String.raw`(?<![\w-])(?:drizzle(?:[\\/]|["'\s]|$)|\.claude[\\/]+(?:hooks|settings))`;
const guarded = new RegExp(GUARDED, "i");
const redirectsIntoGuarded = new RegExp(String.raw`>\s*["']?[^\s"'|;&<>]*${GUARDED}`, "i");
const mutates =
  /^\s*(?:rm|mv|cp|tee|truncate|unlink|del|git\s+(?:rm|mv)|(?:sed|perl)\s(?:.*\s)?(?:-\w*i|--in-place)|find\s.*-delete|(?:Remove|Move|Copy|Rename|New)-Item|(?:Set|Add|Clear)-Content|Out-File)\b/i;
const scriptWrites = /\b(?:node|python3?)\b[^]*(?:writeFile|appendFile|unlink|rmSync|rename|copyFile|write_text|open\()/;
const quotedGuarded = new RegExp(String.raw`["'\`][^"'\`\s]*${GUARDED}`, "i");

function editIsBlocked(filePath) {
  const path = resolve(filePath);
  if (!/[\\/]drizzle[\\/](?:meta[\\/]|[^\\/]+\.sql$)/i.test(path)) return false;
  // The one legitimate hand edit: filling the empty file `db:generate --custom` just created.
  return !(existsSync(path) && readFileSync(path, "utf8").trim() === EMPTY_CUSTOM_MIGRATION);
}

function commandIsBlocked(command) {
  if (!guarded.test(command)) return false;
  return (
    redirectsIntoGuarded.test(command) ||
    (scriptWrites.test(command) && quotedGuarded.test(command)) ||
    command.split(/&&|\|\||[;|\n]/).some((part) => mutates.test(part) && guarded.test(part))
  );
}

const { tool_input: input } = JSON.parse(readFileSync(0, "utf8"));
if (input.file_path ? editIsBlocked(input.file_path) : commandIsBlocked(input.command ?? "")) {
  console.error(
    "Blocked by .claude/hooks/protect-migrations.mjs: files in drizzle/ (and this guard) are not edited by hand. " +
      "A migration may already have run, and a database that ran it never sees the change. " +
      "Fix forward: change src/db/schema.ts and run `pnpm db:generate --name <name>`, or for data " +
      "`pnpm db:generate --custom --name <name>` and fill the new empty file with the Edit tool.",
  );
  process.exit(2);
}
