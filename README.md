# Fair Launch — token launches with an on-chain lock on the team allocation

Buyers of new tokens lose money when the team sells its whole allocation right after launch. **Fair Launch** lets anyone launch a Cardano native token in **one transaction** with the verifiable guarantee that the **supply is fixed forever** and the **team allocation unlocks linearly** over a minimum period that starts after the launch. Any buyer can check it from the chain alone; the page labels a launch "verified" only after recomputing its minting policy. The protocol earns a **fee per launch**, enforced on-chain.

**MVP scope (works today):** one-shot launch (mint + team vesting + tagged fee) that is rejected while the protocol is paused; linear claims by the team; verification from the chain with the team share and schedule shown. **Not included:** any guarantee on the public allocation (it goes to the launcher), liquidity pools, token metadata standards, burning.

**Demo video** (about 3 min, narrated in Spanish): https://youtu.be/Ojkfp2EScY8 — a live launch on preprod, the on-chain verification in the page, and the team's final claim.

**Presentation** (PDF, 11 slides, Spanish): [`docs/pitch.pdf`](docs/pitch.pdf) (source: `docs/pitch.html`).

## Team
| Name | Role | Contact |
|---|---|---|
| Julio Duhalde (GitHub `jduhalde`) | Product owner, deployment, tests | webitexperto@gmail.com |

Built with AI assistance (see [Use of AI](#use-of-ai)).

## Overview
Token launches on Cardano usually rely on a promise ("the team tokens are locked") or a custodian. Fair Launch turns the promise into ledger rules:

1. `launch` is a **one-shot minting policy**: it mints exactly `total_supply` once (it must spend a given UTxO, the seed) and can never mint or burn again.
2. In the same transaction, `team_amount` tokens must go to `vesting`, a thin wrapper over contracts-library **`vesting/linear`**, with a schedule that starts **after** the launch transaction and lasts at least `min_vesting_ms`.
3. The transaction pays the protocol fee to the protocol's address, in an output tagged with the token's policy id (one fee cannot pay for two launches).
4. The policy reads the protocol's contracts-library **Settings** instance: no launch while it is paused. Claims never depend on it.

**Revenue model:** a fixed fee per launch (5 tADA in the preprod deployment), collected by the ledger rules, not by a server. Details and assumptions: [`docs/PITCH.md`](docs/PITCH.md).

## Deployed on preprod
<!-- Generated with: python3 -I tools/deployment_report.py blueprint/plutus.json deployments/preprod.json --verify -->
| Component | Validator | Kind | Address / policy ID (preprod) | Parameters | Tx |
|---|---|---|---|---|---|
| Vesting (team allocation) | `launch.vesting` | script (spend) | [`addr_test1wqrvg0tq0re99rpn95ynfctt8pl964y455kalwe8ecm03fcefxcxt`](https://preprod.cardanoscan.io/address/addr_test1wqrvg0tq0re99rpn95ynfctt8pl964y455kalwe8ecm03fcefxcxt) | none | [b2a7ce956e…](https://preprod.cardanoscan.io/transaction/b2a7ce956e9a9cd89bed5769883d35af42ac4df767fbe420ce584e557064a300) |
| Launch policy — token FAIR | `launch.launch` | policy (mint) | [`d678064e5a16ea4b595652c167827e543b8537b08f06ea44b75ebc0b`](https://preprod.cardanoscan.io/tokenPolicy/d678064e5a16ea4b595652c167827e543b8537b08f06ea44b75ebc0b) | protocol constants below; seed = the input of the mint tx; token FAIR, supply 1,000,000, team 200,000 | [b2a7ce956e…](https://preprod.cardanoscan.io/transaction/b2a7ce956e9a9cd89bed5769883d35af42ac4df767fbe420ce584e557064a300) |
| Launch policy — token DEMO (14-day vesting, live for review) | `launch.launch` | policy (mint) | [`8442a8e8d6c540b903add34ea1717b50f1e3dfa4e7ede18f9d6a9213`](https://preprod.cardanoscan.io/tokenPolicy/8442a8e8d6c540b903add34ea1717b50f1e3dfa4e7ede18f9d6a9213) | same protocol constants; seed = the input of the mint tx; token DEMO, supply 1,000,000, team 200,000 | [e9021379d9…](https://preprod.cardanoscan.io/transaction/e9021379d96354a1451e88e4dbd608da5cf41ef0f4fc84da3632892ec67faf42) |
| Launch policy — token TOKEN_LANZAMIENTO (launched live in the demo video) | `launch.launch` | policy (mint) | [`def27ae638cfb516d2a76a41f9f92a03acda96f9e86a63e546f5b0eb`](https://preprod.cardanoscan.io/tokenPolicy/def27ae638cfb516d2a76a41f9f92a03acda96f9e86a63e546f5b0eb) | same protocol constants; seed = the input of the mint tx; token TOKEN_LANZAMIENTO, supply 1,000,000, team 200,000 | [fb9c6970af…](https://preprod.cardanoscan.io/transaction/fb9c6970aff2a844baee0792321fc13d2d93d7fe8b4ec8fea6c3e820ab5a2313) |

Protocol instance on preprod (the `launch` policy is applied to these constants; anyone can import them in the page):

| Item | Value |
|---|---|
| Settings NFT policy (contracts-library Settings, pause switch) | [`1994b9e17b15670bda69c1956b7957ad30d01374db0d87b2bd82cf02`](https://preprod.cardanoscan.io/tokenPolicy/1994b9e17b15670bda69c1956b7957ad30d01374db0d87b2bd82cf02) |
| Settings address | `addr_test1wqvefw0p0v2kwz76d8qe26me27knp5qnwndsmpajhkpv7qsa6ym4j` |
| Fee | 5 tADA to `addr_test1qzcset0yz2ye49vpjfgx2k5gqrtq27kw9lv2zzqflujqmhkl7ah8z9tfyecm2cv9ymq6s4pfa6glrxqar9k3pwjn4uxs2qzyua` |
| Minimum vesting | 20 minutes (short for the demo; a real deployment would use months) |
| Constants (JSON for "import") | `{"deployment":{"seedUtxo":{"txHash":"344557ae2d9e6a118c42c90624380dfe820d20812d4d998fdc2051c336a42925","outputIndex":1},"authKeyHash":"b10cade412899a95819250655a8800d6057ace2fd8a10809ff240dde","applyDelay":0},"feeAddress":"addr_test1qzcset0yz2ye49vpjfgx2k5gqrtq27kw9lv2zzqflujqmhkl7ah8z9tfyecm2cv9ymq6s4pfa6glrxqar9k3pwjn4uxs2qzyua","feeLovelace":"5000000","minVestingMs":1200000}` |

The full cycle, signed with Lace from the page on 2026-12-10 (times UTC−3):

| # | Action | Tx |
|---|---|---|
| 1 | Create the protocol's Settings | [`672c84db…`](https://preprod.cardanoscan.io/transaction/672c84db3760baa998e568f502f891da9f5fa6c94844976d397e99b027860a0c) (11:39) |
| 2 | **Launch FAIR**: mint 1,000,000, 200,000 to vesting (30 min), 5 tADA fee | [`b2a7ce95…`](https://preprod.cardanoscan.io/transaction/b2a7ce956e9a9cd89bed5769883d35af42ac4df767fbe420ce584e557064a300) (12:20) |
| 3 | Pause (apply) | [`a6e3e9af…`](https://preprod.cardanoscan.io/transaction/a6e3e9afc87dd1770a677e46e7af63a419a4699fa6162a07464911d0a0860e30) (12:34) |
| 4 | **Launch of FAIR2 while paused: rejected** by the policy at evaluation (nothing to sign) | — (12:35) |
| 5 | **Claim while paused**: 53,444 FAIR (pausing never blocks claims) | [`4d5f97c7…`](https://preprod.cardanoscan.io/transaction/4d5f97c7cc879ed358472e82566fc9280be2c4782076c4b75ca9c4775b374140) (12:38) |
| 6 | Unpause (propose, apply) | [`be075004…`](https://preprod.cardanoscan.io/transaction/be0750041a6bdddc27bcf6ddfcce972117dd8b9cba8125a220c5ad1968cb83bb), [`e4e34fee…`](https://preprod.cardanoscan.io/transaction/e4e34feed473072428e035635718212bdae03e4c195c4c824d11c4a179c9e02f) (12:44, 12:51) |
| 7 | Claim: 120,556 FAIR (= 174,000 vested − 53,444 already claimed) | [`7a0e000e…`](https://preprod.cardanoscan.io/transaction/7a0e000efa3e9b594e5a135b601edffcf1bdef07e332afc63c139c47d1aef10d) (12:56) |
| 8 | **Final claim** after the end: 26,000 FAIR, no continuation | [`a78ac0b4…`](https://preprod.cardanoscan.io/transaction/a78ac0b40df939cc1709f92fbf89df314c326e08302d6c56fbd544b412db7fe9) (13:02) |
| 9 | **Launch DEMO** with a 14-day vesting (2026-12-10 13:42 → 12-24 13:42), left running so it can be seen live: the page shows it as "✔ Verified on-chain (official protocol)" | [`e9021379…`](https://preprod.cardanoscan.io/transaction/e9021379d96354a1451e88e4dbd608da5cf41ef0f4fc84da3632892ec67faf42) (13:32) |
| 10 | **Launch TOKEN_LANZAMIENTO** live in the demo video: 20-minute vesting starting 10 minutes after the launch (15:52 → vesting 16:02–16:22), verified by the page as "official protocol" | [`fb9c6970…`](https://preprod.cardanoscan.io/transaction/fb9c6970aff2a844baee0792321fc13d2d93d7fe8b4ec8fea6c3e820ab5a2313) (15:52) |
| 11 | **Final claim of TOKEN_LANZAMIENTO** after its schedule ended: 200,000 to the team, 1 input → 1 output (the lock is closed, no continuation); 106.8K mem / 37.4M steps | [`fd911817…`](https://preprod.cardanoscan.io/transaction/fd911817413a77a7d6462d065639fa16c3b75c6061d0af7f7b90d8036a0b946e) (17:14) |

`tools/deployment_report.py --verify` checked against preprod (all four items, 2026-12-10) that the listed transactions exist in a block, that the mint tx has an output at the vesting address, and that the policy has minted assets; the rest of the cycle is evidenced by the transaction links above.

The execution units on preprod are close to the offline evaluation of the compiled scripts (launch: 293.8K mem / 106.5M steps on-chain vs 293,814 / 106,040,299 offline).

## Run it
Requirements: Node ≥ 22, [just](https://just.systems), Aiken v1.1.24, Java 21 + Yaci DevKit 0.12 (devnet tests).
```bash
just build                     # on-chain → blueprint → off-chain → frontend
just test                      # Aiken tests, offline tests, frontend tests, devnet end-to-end test
cp frontend/.env.example frontend/.env.local   # put YOUR preprod Blockfrost project id there
just frontend                  # http://localhost:5173 — connect a CIP-30 wallet (e.g. Lace) on Preprod
```
Without `frontend/.env.local` the page asks for the key and keeps it only in the browser session. Blockfrost stopped accepting new accounts on 2026-12-01 and closes preprod on 2026-12-30; the page also accepts the **https URL of a Blockfrost-compatible endpoint** (for example Demeter, which IOG recommends) in the same field. That path is implemented but was not tested against Demeter by us.
`just test` includes the devnet end-to-end test (Yaci DevKit) and takes about 12 minutes from a clean clone (measured: 12 min 10 s): the test waits for the vesting schedule to advance. If `yaci-devkit` is not installed, the template's devnet step skips the e2e and still prints "All tests passed" — install Yaci DevKit 0.12 to run it.

Try it on preprod (needs test ADA): 1. paste your key and connect Lace; the page loads the **official protocol instance** of this repo by default (constants in the "Deployed on preprod" section); 2. **Launch** a token (name, supply, team amount, duration ≥ 20 min); 3. watch it appear under "Vestings" as **✔ Verified on-chain (official protocol)**, with the team share and schedule; 4. as the team, **claim** what has vested. Creating or importing other constants works too, but those launches are labelled as another instance.

Provider note: Koios currently cannot be used from the browser (its responses lack the CORS `Access-Control-Allow-Origin` header); Blockfrost announced it will stop serving preprod on 2026-12-30.

## Architecture
Generated with `cardano-init 0.6.0` (`--contracts-library --devnet yaci`); the first commit is the untouched scaffold. The template's gift-card example was replaced by this protocol.

| Component | Tool | What it does |
|---|---|---|
| `on-chain/` | Aiken v1.1.24 + contracts-library-aiken v0.1.0 | `launch` (one-shot policy) and `vesting` (wrapper over `vesting/linear`) |
| `off-chain/` | MeshJS 2.0.1 + @contracts-library/meshjs 0.2.0 | `FairLaunch` (launch, list, claim) and `ProtocolSettings` (create, pause) |
| `devnet/` | Yaci DevKit 0.12 | end-to-end test |
| `frontend/` | React + Vite + MeshJS 2.0.1 | dApp (CIP-30 wallet); imports the off-chain package ([ADR-005](docs/adr/ADR-005-frontend-imports-off-chain.md)) |
| `spec/` | Markdown | [`spec/launch.md`](spec/launch.md): rules L1–L7, invariants I1–I7, limits |

How contracts-library is used:
- **Compose** — `contracts_library/vesting/linear`: our `vesting` validator decodes datum and redeemer explicitly and delegates every rule to `validate_claim` / `validate_cancel`; off-chain we use the library's datum helpers (`vestingDatumToData`, `requiredRemainder`, `claimRedeemer`, `authorizationParts`).
- **Use** — Settings (precompiled in `@contracts-library/meshjs`): the protocol's pause switch, read by `launch` as a reference input.

## Security
Specification with invariants: [`spec/launch.md`](spec/launch.md). Every rejection test changes one variable with respect to an accepted control test.

| Invariant | Accepted control | Rejection tests (examples) | Compiled-script check |
|---|---|---|---|
| I1 fixed supply | `launch_control` | `launch_without_seed_fails`, `launch_mints_more_fails`, `launch_mints_second_name_fails`, `launch_burn_fails` | — |
| I2 team lock | `launch_control` | `launch_vesting_short_quantity_only_fails`, `launch_datum_total_mismatch_fails`, `launch_vesting_extra_token_fails`, `launch_vesting_with_stake_fails` | `ko_launch_vesting_datum_extra_field` |
| I3 no early unlock | `claim_control` | `claim_more_than_vested_fails`, `claim_at_start_fails`, `claim_without_team_signature_fails`, `cancel_at_recovery_time_fails` | `ok_claim_control` / `ko_claim_more_than_vested` |
| I3/I4 schedule | `launch_control`, `launch_min_zero_control` | `launch_start_at_upper_bound_fails`, `launch_unbounded_upper_fails`, `launch_duration_too_short_fails`, `launch_min_zero_empty_schedule_fails` | `ko_launch_start_not_after_upper` |
| I5 fee | `launch_control` | `launch_fee_short_fails`, `launch_fee_wrong_address_fails`, `launch_fee_wrong_tag_fails`, `launch_fee_with_token_fails` | — |
| I6 pause | `launch_control` | `launch_when_paused_fails`, `launch_without_settings_fails` | `ko_launch_paused` |
| I7 explicit decoding | `claim_control` | `claim_no_datum_fails`, `claim_malformed_datum_fails`, `claim_unknown_redeemer_fails` | `ko_claim_datum_extra_field`, `ko_launch_redeemer_extra_field`, … |

- **Reproduce:** `just test` (Aiken tests, offline off-chain and frontend tests, devnet e2e). Compiled scripts: see [`spec/launch.md` §9](spec/launch.md) (`tools/eval_compiled.py`, with the `launch` parameters applied by the off-chain code). Costs: a launch uses about 1 % CPU / 2 % memory of the per-transaction limits.
- **Independent reviews** at checkpoints by two external AI auditors (GPT and Claude Fable), each finding reproduced or rejected with evidence. The auditor's PC2 suite is in [`tools/audit/`](tools/audit/) (152 contexts on the compiled scripts, 0 deviations when reproduced). Not a certified audit.
- **Known limits:** the public allocation is not protected; "verified" certifies the mechanism, not the tokenomics (the page shows the team share); pausing takes two transactions and `Close` of the Settings is irreversible; the team key is whatever key the launcher names. Details in [`spec/launch.md` §7](spec/launch.md).

## Pre-existing components (declared per the rules)
Prepared before the hackathon and reused, declared per the rules:
- `frontend/` base (wallet connection, provider key handling, blueprint table, smoke transaction, error descriptions), `tools/` (deployment report, compiled-script evaluation), `docs/templates/`, ADR-004. Source: the author's preparation kit (second commit).
- Open-source tools and libraries used as designated: cardano-init 0.6.0 (scaffold, first commit), contracts-library (`vesting/linear`, Settings), Aiken stdlib, MeshJS, Yaci DevKit.
- `tools/audit/` and `on-chain/lib/audit/`: test suite written by an external auditor (Claude Fable) during the hackathon, added unchanged.
- Everything else was built during the hackathon (see the commit history).

## Developer experience
Friction log and timeline: [`FEEDBACK_DX.md`](FEEDBACK_DX.md).

## Use of AI
Code, tests and documentation were written with Claude Opus (Anthropic) working with the team member, who ran every build, test and transaction on his machine and made the product decisions. Two other assistants reviewed the work at checkpoints as external auditors: GPT (OpenAI) and Claude Fable (Anthropic). Each of their findings was reproduced with a test or rejected with a reason before acting on it.

## License
Apache-2.0
