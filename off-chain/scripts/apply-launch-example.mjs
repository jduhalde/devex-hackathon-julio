// Applies the 10 `launch` parameters exactly as the off-chain code does
// (Mesh applyParamsToScript) and writes ../on-chain/launch_applied.json for
// tools/eval_compiled.py (contexts in on-chain/lib/launch_ctx.ak).
// Usage (from off-chain/, after `just build`): node scripts/apply-launch-example.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { applyParamsToScript, resolveScriptHash, mConStr0 } from "@meshsdk/core";

const bp = JSON.parse(readFileSync("../on-chain/plutus.json", "utf8"));
const code = bp.validators.find((v) => v.title === "launch.launch.mint").compiledCode;
const vesting = bp.validators.find((v) => v.title === "launch.vesting.spend").hash;
const applied = applyParamsToScript(code, [
  vesting,
  "aa".repeat(28),
  "736574746e6773",
  mConStr0([mConStr0(["dd".repeat(28)]), { alternative: 1, fields: [] }]),
  5_000_000,
  1_200_000,
  mConStr0(["11".repeat(32), 0]),
  "46414952",
  1_000_000,
  200_000,
]);
const hash = resolveScriptHash(applied, "V3");
// applyParamsToScript returns the script CBOR-wrapped twice; the blueprint
// format (and `aiken uplc eval --cbor`) uses one wrapping: drop the outer header.
const single = applied.slice(2 + 2 * (parseInt(applied.slice(0, 2), 16) - 0x58 + 1));
writeFileSync("../on-chain/launch_applied.json", JSON.stringify({ validators: [{ title: "launch.applied.mint", compiledCode: single, hash }] }));
console.log("launch.applied.mint", hash);
