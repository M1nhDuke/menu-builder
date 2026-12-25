import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// CI sets env vars directly; locally they come from .env.
if (existsSync(".env")) process.loadEnvFile(".env");

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    // Point the app's db module at the test database.
    env: { DATABASE_URL: process.env.TEST_DATABASE_URL!, S3_BUCKET: process.env.TEST_S3_BUCKET ?? "menu-builder-test" },
    globalSetup: ["./test/global-setup.ts"],
    setupFiles: ["./test/setup.ts"],
    clearMocks: true,
    testTimeout: 15_000, // real database and storage: files running in parallel can push a test past the 5 s default
  },
});
