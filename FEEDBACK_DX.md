# Developer experience log — devex-hackathon-julio

<!-- One entry per milestone and per problem, written WHEN it happens. Times in UTC−3 (ART). -->

Environment: Windows + WSL Ubuntu, Node 22.23.5, just 1.45.0, Aiken v1.1.24+bacbeb3, Java 21,
cardano-init 0.6.0 (`--contracts-library --devnet yaci`), contracts-library-aiken v0.1.0 /
@contracts-library/meshjs 0.2.0, @meshsdk/core 2.0.1, Yaci DevKit 0.12.

## Timeline
| Time | Milestone | Duration |
|---|---|---|
| 09:00 | Hackathon opens; brief is open-ended ("Ship a DeFi dApp or protocol that holds up on mainnet") | |
| 09:56 | Public GitHub repo created (empty) | |
| 09:57 | `cardano-init` scaffold pushed unchanged as first commit (`8aa6e3f`) | ~1 min |
| 09:59 | Second commit: preexisting kit (`2fae906`) | |
| 10:07 | Kickoff form submitted | |
| 10:17 | Baseline `just build && just test`: All tests passed (template e2e 374 s) | ~10 min |
| 10:22 | Spec v1 + PC1 package (GPT and Fable in parallel) | |
| 10:20 | Product chosen: fair token launch (team allocation vesting + fee + pause) | |
| 10:31 | Validators + 32 own tests green (Claude's env) | |
| 11:29 | Full flow on Yaci: `just test` All tests passed (our e2e 618 s, template 374 s) | |
| 11:39 | Preprod: protocol Settings created from the page with Lace (`672c84db…`) | |
| 12:20 | Preprod: first launch FAIR (`b2a7ce95…`), verified on-chain by the page; ex-units equal to the offline evaluation | |
| 12:35 | Preprod: launch rejected while paused (evaluation fails, nothing to sign) | |
| 12:38 | Preprod: partial claim while paused (`4d5f97c7…`, 53,444 FAIR) | |
| 12:51 | Preprod: protocol unpaused (`e4e34fee…`) | |
| 13:02 | Preprod: final claim, no continuation (`a78ac0b4…`); `deployment_report --verify` OK at 13:17 | |
| 13:32 | Preprod: DEMO launch with a 14-day vesting, verified by the page (official instance + schedule provenance) | |
| 13:35 | Clean clone from GitHub (`0e07d54`): `just build && just test` All tests passed in 12 min 10 s | 12 min |

## Friction log
### DX-1: Kickoff form link only on Discord at first
- **When:** 09:00–10:06 · **Where:** alwaystrue.io/hackathon
- **Symptom:** the page said "link posted here when it opens"; at 10:02 it was still not there. The link (Google Form) had been posted on Discord.
- **Time lost:** ~10 min · **Suggestion:** publish the form link on the official page at the same time as on Discord.

### DX-2: cardano-init 0.6.1 released the day before the event
- **When:** 08:55 · **Tool:** cardano-init (npm)
- **Symptom:** `npx cardano-init@0.6.0` prints "A new version of cardano-init is available! (0.6.0 → 0.6.1)". 0.6.1 was published 2026-12-09.
- **Decision:** stay on 0.6.0 (the version we tested); 0.6.1's changes (teardown recipe, GHC pin, Demeter fallback) are not needed by this project.
- **Suggestion:** freeze tool releases a few days before a hackathon, or say which version is expected.

### DX-3: the scaffold does not version `on-chain/aiken.lock` / `off-chain/package-lock.json`
- **When:** 10:17 · **Symptom:** after `just build`, `git status` shows `?? on-chain/aiken.lock`.
- **Impact:** dependency versions are not pinned by a lockfile in the generated repo (supply-chain hygiene).
- **Workaround:** commit the lockfiles ourselves.

### DX-4: the template's devnet e2e takes ~6 minutes
- **When:** 10:11–10:17 · `contract.integration.test.ts` 373.9 s of a 375.5 s run.
- **Impact:** a full `just test` costs ~7 min per run; we iterate with on-chain and offline tests and run the full suite at checkpoints.

### DX-5: two devnet e2e files in parallel break the Yaci faucet
- **When:** 10:47–10:53 · **Tool:** Yaci DevKit 0.12 faucet + vitest 2 (parallel files by default)
- **Symptom:** `Unknown Error: {"data":{...,"status":false,"message":"Topup failed"},"status":500}` in our e2e while the template's e2e was topping up at the same time; the devnet log shows `All inputs are spent` from the faucet.
- **Cause:** (hypothesis, consistent with the log) the faucet spends one UTxO per top-up; concurrent top-ups collide.
- **Workaround:** `fileParallelism: false` in `off-chain/vitest.config.ts` + retry top-ups. **Time lost:** ~8 min.
- **Suggestion:** the generated e2e could note it; the faucet could queue requests or return a retryable error.

### DX-6: the provider lists a new UTxO some seconds after the tx is in a block
- **When:** 11:39 · **Tool:** Mesh 2 `awaitInclusion()` + Blockfrost (preprod)
- **Symptom:** right after "confirmed", reading the Settings UTxO by address answered `Settings UTxO not found`; pressing "Actualizar" a minute later showed it.
- **Workaround:** the page reads again 20 s and 45 s after a confirmation.
- **Suggestion:** document that "included" (by tx hash) can precede the address index.

### DX-7 (our bug, from the Settings two-step rule): Apply right after Propose is rejected
- **When:** 12:27 · **Tool:** @contracts-library/meshjs Settings `applyParts`
- **Symptom:** `Cannot apply before next_apply (1796916432000, valid from 1796916384000)`.
- **Cause:** `next_apply` = end of the proposal's validity window + `applyDelay`; the page applied immediately. The template's e2e waits (`waitUntil(applyAfter)`); our page did not.
- **Fix:** separate "Aplicar cambio pendiente" button, enabled after `next_apply`. The library's own error message was clear.

### DX-8: Lace offers UTxOs that were spent minutes ago
- **When:** 12:40 and 12:48 · **Tool:** Lace (CIP-30 `getUtxos`), Mesh 2 TxBuilder with the CIP-30 api as payer
- **Symptom:** the ledger rejects with `BadInputsUTxO` for an input spent by our previous tx (one case: spent ~10 min before). The page showed the ledger reason and the hint (kit `errors.ts`), so no DevTools were needed.
- **Workaround:** wait until the page's wallet check shows "provider lists N, in common N". **Fix in the page:** before each build, drop the wallet UTxOs the provider no longer lists (`withProviderCheckedUtxos`).
- **Suggestion:** Mesh could offer this check as an option of the CIP-30 payer; Lace should refresh its UTxO set after a tx is included.

### DX-9: Blockfrost stopped accepting new accounts (2026-12-01) while the rules ask for a Blockfrost or Koios key
- **When:** 13:47 (raised by the PC3 auditor) · **Impact:** a reviewer without an existing Blockfrost account cannot run the frontend; Koios cannot be used from the browser (CORS, prep. log #69).
- **Workaround:** the page accepts the https URL of a Blockfrost-compatible endpoint (Demeter), untested by us against Demeter.
- **Suggestion:** the hackathon rules and cardano-init templates could name Demeter (0.6.1 already moved its fallback there).

## What worked well
- `cardano-init@0.6.0 --contracts-library --devnet yaci`: DEPS OK and a green `just build && just test` on the first try.
