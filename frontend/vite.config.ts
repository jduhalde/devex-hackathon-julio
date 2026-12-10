import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { nodePolyfills } from "vite-plugin-node-polyfills";

// MeshJS 2 uses Node's Buffer (and imports "crypto") in browser code paths:
// polyfill them. The blueprint lives one level up (../blueprint/plutus.json,
// golden rule 1): allow the dev server to read it. Vite reads VITE_* variables
// from frontend/.env.local (gitignored), never from the shared root .env.
export default defineConfig({
  plugins: [react(), nodePolyfills({ include: ["buffer", "crypto", "stream", "util", "process"], globals: { Buffer: true, process: true } })],
  server: { port: 5173, fs: { allow: [".."] } },
  // ADR-005: the page imports the off-chain package (file:../off-chain); one copy
  // of Mesh and of contracts-library for both.
  resolve: { dedupe: ["@meshsdk/core", "@meshsdk/core-cst", "@meshsdk/transaction", "@contracts-library/meshjs"] },
  build: { target: "es2022", chunkSizeWarningLimit: 6000 },
});
