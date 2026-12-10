// Fails if a provider key ended up in the built JavaScript (dist/). Run before
// hosting the frontend: anything in VITE_* is inlined into the public bundle,
// so a hosted build must be made WITHOUT frontend/.env.local (the page then
// asks each user for their own key).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const patterns = [/(preprod|preview|mainnet)[A-Za-z0-9]{24,}/g];
for (const name of ["VITE_BLOCKFROST_PROJECT_ID", "VITE_KOIOS_TOKEN"]) {
  const v = (process.env[name] ?? "").trim();
  if (v.length >= 8) patterns.push(new RegExp(v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g"));
}
const files = [];
const walk = (d) => readdirSync(d).forEach((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : files.push(join(d, f))));
walk("dist");
let hits = 0;
for (const f of files) {
  const text = readFileSync(f, "utf8");
  for (const re of patterns) for (const m of text.matchAll(re)) {
    hits++;
    console.error(`KEY-LIKE STRING in ${f}: ${m[0].slice(0, 10)}…`);
  }
}
if (hits) {
  console.error(`\n${hits} occurrence(s). Rebuild without frontend/.env.local: npm run build:public`);
  process.exit(1);
}
console.log(`check-bundle: ${files.length} files, no provider key found.`);
