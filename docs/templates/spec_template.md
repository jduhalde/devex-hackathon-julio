# <Protocol name> — specification

<!-- Kit template (pre-existing component, declared in the README). Same sections as the
     cardano-init example spec, plus threat model, invariant → test table and trust
     assumptions. Read before changing a validator or a transaction; update in the same change. -->

Status: <draft | reviewed at checkpoint N> · Validator hash(es): `<hash>` (blueprint `<module.validator.purpose>`)

## Overview
<What it does, for whom, in 3–5 sentences. What it does NOT guarantee.>

## Actors
| Actor | Identified by | Can do |
|---|---|---|
| <role> | <credential / address field> | <actions> |
| Attacker | — | Builds txs by hand, creates arbitrary UTxOs at the script address, mixes inputs of this and other scripts, front-runs, picks the validity range |

## Assets
- <What is locked/minted, where, with which datum. Who chooses the stake part of script addresses.>

## Validators
### `<name>` (<spend | mint | withdraw>)
- Parameters: <none | list, and why they must be parameters (not datum/redeemer)>
- Datum: <type>. **Decoded explicitly** (`Option<Data>` + `expect d: T = raw`) so a malformed datum is rejected by the deployed script (kit rule; see tools/eval_compiled.py).
- Redeemer: <type>
- Accept iff: <one condition per line, each a separate `?` in the code>

### contracts-library usage
<Which contract(s): use / compose / fork; package versions; what the library guarantees and what we add.>

## Transactions
### <Name>
- Inputs / reference inputs / outputs / mint / withdrawals / signers / validity range.
- Built by: `off-chain/src/<file>.ts` (`<function>`).

## Invariants
Rule: every rejection test changes ONE variable relative to an accepted control, and the control is also a test.

| id | Invariant | Accept control | Rejection tests (one variable each) | Compiled-script check (`ok_`/`ko_`) |
|---|---|---|---|---|
| I1 | <statement> | `<test>` | `<test>`, `<test>` | `<label>` |

## Threat model and trust assumptions
- <Script credentials as authorisers: only safe if we know which script (native vs Plutus V1/V2).>
- <Time: chain time, slot alignment, inclusive/exclusive bounds.>
- <Double satisfaction: tag outputs / one input per script / why.>
- <What is mitigated only off-chain (lock-time validation, address checks).>

## Out of scope
- <…>

## Decisions
- ADR-<n>: <title> → `docs/adr/ADR-<n>-<slug>.md`

## Implementation
- On-chain: `on-chain/validators/<file>.ak` · Off-chain: `off-chain/src/<file>.ts` · Frontend: `frontend/src/<file>.tsx`
