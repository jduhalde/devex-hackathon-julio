# Fair-launch protocol (spec v1.4)

> Status: v1.4 after PC3 (GPT G-PC34-A-01..06) (10/12/2026). If the code and this spec
> disagree, one of them is wrong.

## 1. Overview

A **launcher** creates a new Cardano native token in a single transaction that:

1. mints the **whole supply** under a one-shot policy (no one can ever mint
   more);
2. locks the **team allocation** in a linear vesting contract composed from
   contracts-library `vesting/linear` (it is released linearly to the team over
   a minimum duration, starting after the launch);
3. pays a **protocol fee** to the protocol's fee address;
4. reads the protocol's contracts-library **Settings** instance and is rejected
   while the protocol is paused.

A **buyer** can verify on-chain, before buying, that the supply is fixed and
that the team allocation is vesting, without trusting the launcher or our
frontend: the policy id is the hash of a public script applied to public
parameters (§4), and the vesting UTxO holds the tokens under a datum anyone can
read.

**Pitch.** Buyers of new tokens lose money when the team dumps its allocation
on day one. This dApp launches a token with the on-chain guarantee that the
supply is fixed and the team allocation unlocks linearly over a minimum period.
The protocol earns a fee per launch.

## 2. Actors

| Actor | Role |
|---|---|
| Launcher | Builds and pays for the launch tx; receives the public allocation. |
| Team (beneficiary) | A verification-key credential that claims vested tokens. |
| Buyer | Reads the chain to verify a launch. Never signs our txs. |
| Protocol admin | Owns the Settings instance (pause) and receives fees. |

## 3. Assets

- **Launched token**: `total_supply` units of `(launch_policy, token_name)`.
- **Team allocation**: `team_amount` units of the launched token, locked in the
  vesting contract.
- **Fee**: at least `fee_lovelace` lovelace to `fee_address`.
- **Settings NFT**: identifies the protocol's Settings UTxO (read only).

## 4. Validators and parameter order (no cycles)

```
vesting           (no parameters)                     -> vesting_hash
Settings          (precompiled, @contracts-library/meshjs; launched first)
                                                      -> settings_policy, settings_token_name
launch(protocol constants..., per-launch values...)  -> launch_policy
```

`vesting` has no parameters, so its hash is fixed and `launch` can take it as
a parameter. Nothing depends on `launch_policy`, so there is no cycle.

### 4.1 `vesting` (spend) — Compose layer over `contracts_library/vesting/linear`

- Datum: received as `Option<Data>`; `expect Some(raw)` and
  `expect d: VestingDatum = raw` (explicit decoding, so a malformed datum makes
  the compiled script fail).
- Redeemer: received as `Data`; `expect r: VestingRedeemer = raw`.
- `Claim` → `linear.validate_claim(d, own_input_output, tx)`.
- `Cancel` → `linear.validate_cancel(d, tx)`.
- Any other purpose → `fail`.

It adds no rule of its own: all spending rules are the library's (beneficiary
authorization, linear release floored, remainder kept in clean continuations at
the same full address and datum, one continuation per shared input).

### 4.2 `launch` (mint) — one-shot policy

Parameters, in this order:

| # | name | type | kind |
|---|---|---|---|
| 1 | `vesting_hash` | `ScriptHash` | protocol constant |
| 2 | `settings_policy` | `PolicyId` | protocol constant |
| 3 | `settings_token_name` | `AssetName` | protocol constant |
| 4 | `fee_address` | `Address` | protocol constant |
| 5 | `fee_lovelace` | `Int` | protocol constant |
| 6 | `min_vesting_ms` | `Int` | protocol constant |
| 7 | `seed` | `OutputReference` | per launch |
| 8 | `token_name` | `AssetName` | per launch |
| 9 | `total_supply` | `Int` | per launch |
| 10 | `team_amount` | `Int` | per launch |

Redeemer: `Data`, decoded as `LaunchRedeemer { vesting_ix: Int, fee_ix: Int }`
(indices of the two outputs; the validator checks them, it does not trust
them).

Rules (all must hold):

- L1 **Seed**: an input spends `seed`.
- L2 **Exact mint**: the tokens of `own_policy` minted in the tx are exactly
  `[Pair(token_name, total_supply)]`.
- L3 **Amounts**: `0 < team_amount < total_supply`.
- L4 **Not paused**: a reference input holds the Settings NFT
  `(settings_policy, settings_token_name)` and its current value has
  `pause_protocol == False` (read with the template's `protocol_settings.read`).
  The library reader also requires (F-PC2-A-02): the Settings UTxO holds only
  ada and exactly one NFT, its datum is a `SettingsDatum` whose `current` is
  exactly `Constr 0 [Bool]`; it does not check the address (the NFT is one-shot
  and stays at the Settings script). Our off-chain creates and updates it that
  way (`launchParts`, `protocolSettingsData`); any other shape stops launches.
- L5 **Vesting output** (`outputs[vesting_ix]`):
  - address == `Address { payment: Script(vesting_hash), stake: None }`;
  - `InlineDatum` that decodes as `VestingDatum` `d` with:
    - `d.beneficiary` is a `VerificationKey` credential whose hash is 28 bytes;
    - `d.locker == d.beneficiary`;
    - `d.vesting == [VestedAsset { policy: own_policy, name: token_name, total: team_amount }]`;
    - `d.start_time > upper` where `upper` is the **finite upper bound** of the
      tx validity range (the vesting starts after the launch tx; an infinite
      upper bound fails);
    - `d.end_time > d.start_time` (holds even with a non-positive
      `min_vesting_ms`; otherwise the allocation could be locked forever);
    - `d.end_time - d.start_time >= min_vesting_ms`;
    - `d.recovery_time > d.end_time`;
  - holds exactly `team_amount` of `(own_policy, token_name)`;
  - holds only ada and that token (clean, like the library's continuations);
  - no reference script.
- L6 **Fee output** (`outputs[fee_ix]`): address == `fee_address`, lovelace
  `>= fee_lovelace`, **only ada**, no reference script, and
  `InlineDatum(own_policy)` (tag: one fee output cannot pay for two launches in
  the same tx). `fee_address` is a key address in the canonical constants.
- L7 Any other purpose → `fail`. There is no burn.

## 5. Transactions

| Tx | Inputs | Reference inputs | Mint | Outputs | Signers |
|---|---|---|---|---|---|
| Launch | seed + launcher funds | Settings UTxO | `+total_supply` | vesting UTxO, fee output, rest of supply to the launcher | launcher |
| Claim | vesting UTxO (+ team funds) | — | — | vested tokens to the team; continuation with the remainder (if any) | team key |
| Cancel | vesting UTxO | — | — | anything | team key (locker == beneficiary), after `recovery_time` |
| Pause / unpause | Settings (template recipes / library parts) | — | — | — | admin |

## 6. Invariants

- I1 Fixed supply: across the token's lifetime, `own_policy` mints exactly
  `total_supply` of `token_name` once, and nothing else, ever.
- I2 Team lock: the launch tx's output `vesting_ix` (and only it, then its
  continuations) holds exactly `team_amount` tokens with a datum naming this
  token and `team_amount`. Other UTxOs at the vesting address prove nothing:
  anyone can create them with their own datum (F-PC1-A-01).
- I3 No early unlock: at any time `now` before `end`, at least
  `team_amount - vested_quantity(team_amount, start, end, now)` tokens stay
  locked at the vesting address (library invariant), and `start` is after the
  launch tx. This bounds the **locked allocation**, not every token the team
  may hold (see §7).
- I4 Minimum duration: `end - start >= min_vesting_ms`.
- I5 Fee: every launch pays `>= fee_lovelace` to `fee_address` in an output
  tagged with its own policy id.
- I6 Pause: no launch while the Settings **current** value has
  `pause_protocol == True`; claims are not affected. Pausing takes two txs
  (Propose, then Apply after the Settings `apply_delay`), so it is not
  instantaneous; `Close` burns the Settings NFT and stops canonical launches for
  good (F-PC1-A-04).
- I7 Explicit decoding: a malformed datum or redeemer makes the **compiled**
  scripts fail (checked with `tools/eval_compiled.py`).

## 7. Trust and limits (stay off-chain or out of scope)

- The public allocation (`total_supply - team_amount`) goes wherever the
  launcher sends it: the protocol guarantees nothing about it.
- Canonical protocol constants (published in the README and the frontend):
  `min_vesting_ms > 0`, `fee_lovelace > 0`, the `vesting_hash` of the wrapper
  in the blueprint, and the Settings NFT minted once by the precompiled
  Settings policy (one-shot on its own seed) and held at the Settings script.
- "Verified launch" means: the policy id equals `launch` applied to the
  **canonical protocol constants** (§4.2 #1–#6). Anyone can apply the script
  with other constants (e.g. no fee); the frontend recomputes the policy id and
  only labels canonical ones as verified.
- The team key can be any key: the protocol does not know who the team is.
- The page (PC3): a launch is labelled **official** only when the loaded
  constants equal the instance this repo deployed (`frontend/src/canonical.ts`);
  imported or self-created constants are shown as a separate instance. The
  schedule shown is checked against the mint tx's own vesting output (same
  inline datum), so a UTxO with real tokens but another datum is not verified.
  Before each tx the page drops wallet UTxOs the provider no longer lists,
  unless the provider cannot be read or nothing would remain (availability
  over strictness; the ledger still rejects a spent input).
- What a buyer must look at (the frontend shows it next to "verified"): the
  team share `team_amount / total_supply` and the schedule, read from the mint
  tx's vesting output. A launch with a tiny team share is "verified" too: the
  label certifies the mechanism, not the tokenomics (F-PC1-A-01).
- `start_time` has no upper cap on-chain; our off-chain sets it one minute after
  the tx's upper bound. A team that builds its own datum with a far start only
  delays itself (F-PC1-A-02 c).
- Handlers take `Data` and decode explicitly (I7), so the blueprint has no
  datum/redeemer schema for them; the off-chain encodes `VestingDatum` with the
  contracts-library helpers (F-PC1-A-05).
- The vesting hash depends on how the blueprint is built: `just build`
  (no traces) is the canonical build.
- The policy id depends on the **CBOR encoding** of the parameters, not only on
  their values (F-PC2-A-03). Canonical encoding: Aiken's `cbor.serialise`
  (indefinite-length lists), i.e. `aiken blueprint apply`; our off-chain (Mesh
  `applyParamsToScript`) produces the same bytes (test
  `same policy id as aiken blueprint apply`). Another encoder may produce another
  policy id, which the page would not label verified.
- A UTxO at the vesting address with the team's exact datum can be created by
  anyone. If it is spent together with the real one, the library requires one
  full continuation per input, so the Claim fails until `end_time` (F-PC2-A-01,
  availability only). Our off-chain spends exactly one vesting UTxO per Claim,
  chosen by its out-ref, and the page only treats as the lock a UTxO that holds
  tokens of the verified launch.
- Pausing stops new launches only. The admin cannot touch vesting UTxOs.
- No burn, no metadata standard (CIP-25/68) in the MVP.

## 8. Demo on preprod (acceptance)

1. Launch: mint + vesting + fee (tx hash, policy id, vesting address in the
   README).
2. Team claims part of the vested amount (vesting of 20–30 min for the demo,
   `min_vesting_ms` set accordingly on preprod).
3. Rejected attempt shown in the page and in tests: claim more than vested, or
   launch while paused.

## 9. Evidence on the compiled scripts (I7, costs)

Generated with `tools/eval_compiled.py` (blueprint from `just build`, no traces).
The external auditor's suite (`tools/audit/`, 152 contexts on the compiled scripts,
parameters applied with `aiken blueprint apply`) was reproduced by the team: 0
deviations.

- `launch.vesting.spend` (`06c43d60…`), contexts in `on-chain/lib/vesting_ctx.ak`: the
  Claim control is accepted (cpu 81,387,448 · mem 221,361); 6 malformed or invalid
  variants are rejected (no datum, datum with an extra field, time as bytes, redeemer
  with a field, over-claim, Cancel before recovery).
- `launch` with its 10 parameters applied **by the off-chain code**
  (`off-chain/scripts/apply-launch-example.mjs`, Mesh `applyParamsToScript`), contexts in
  `on-chain/lib/launch_ctx.ak`: the launch control is accepted (cpu 106,040,299 · mem
  293,814, about 1 % / 2 % of the per-tx limits of 10,000,000,000 steps / 14,000,000
  memory); rejected: paused, redeemer with an extra field, redeemer index as bytes,
  vesting datum with an extra field, start not after the upper bound.
- The evaluator counts a "ko" only when the script itself fails; any other error is
  reported as INFRA and fails the run (PC2, GPT).

Reproduce (from the repo root, after `just build`):
```
(cd off-chain && node scripts/apply-launch-example.mjs)
cd on-chain
aiken check -m "launch_ctx.{..}" > /tmp/l.json && python3 -I ../tools/eval_compiled.py launch_applied.json launch.applied.mint /tmp/l.json
aiken check -m "vesting_ctx.{..}" > /tmp/v.json && python3 -I ../tools/eval_compiled.py plutus.json launch.vesting.spend /tmp/v.json
```
