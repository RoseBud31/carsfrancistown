// Unit tests run in Node (WebCrypto and fetch are built in). Kept apart from
// vite.config.ts so the Cloudflare plugin doesn't start a Worker for tests.
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["worker/**/*.test.ts", "src/**/*.test.ts"],
    environment: "node",
  },
});
