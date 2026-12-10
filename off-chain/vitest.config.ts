import { defineConfig } from "vitest/config";

// The devnet e2e files share one Yaci faucet: run test files one after the
// other, or concurrent top-ups fail ("Topup failed", 10/12 — DX log).
export default defineConfig({
  test: { fileParallelism: false },
});
