import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(path.dirname(fileURLToPath(import.meta.url)), "src") } },
  test: { include: ["tests/unit/**/*.test.ts"], environment: "node", env: { ANTHROPIC_API_KEY: "", OPENAI_API_KEY: "", RATE_LIMIT_PER_MINUTE: "" }, testTimeout: 30_000 },
});
