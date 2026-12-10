# <Project name>

<Pitch: "[User] loses [resource] because of [problem]. <Project> lets them [action] with the verifiable guarantee that [invariant]. On preprod it shows [result + evidence]. Compared with [alternative], it adds [specific difference]."> · [2-min video](<url>)

**MVP scope (what works today):** <3 bullets>. **Not included:** <honest limits>.

![main flow](docs/flow.png)

## Team
| Name | Role | Contact |
|---|---|---|
| <name> | <role> | <email / GitHub> |

## Overview
<The problem, who has it, what this protocol does about it, why on Cardano. 1–2 paragraphs.>

## Deployed on preprod
<!-- Generated with: python3 -I tools/deployment_report.py blueprint/plutus.json deployments/preprod.json
     (it checks network, address ↔ hash and blueprint hash before printing). -->
<table>

<!-- Do NOT write the final commit SHA here: committing it changes the SHA. The exact
     SHA goes in the submission form (optionally also as a git tag, e.g. `submission`). -->
Hosted frontend (optional): <url> — built with `npm run build:public` (no provider key inside; each user enters their own).

## Run it
Requirements: Node ≥ 22, [just](https://just.systems), Aiken v1.1.24, Java 21 + Yaci DevKit 0.12 (devnet tests).
```bash
just build                     # on-chain → blueprint → off-chain → frontend
just test                      # unit + property tests, devnet end-to-end tests
cp frontend/.env.example frontend/.env.local   # put YOUR preprod Blockfrost project id there
just frontend                  # http://localhost:5173 — connect a CIP-30 wallet (e.g. Lace) on Preprod
```
Without `frontend/.env.local` the page asks for the key and keeps it only in the browser session.
`just test` includes the devnet end-to-end tests (Yaci DevKit) and takes about 7 minutes.

Try it (preprod, needs test ADA from the faucet): 1. <step> 2. <step> 3. <step — the main action, with the expected on-chain result>.

Provider note: Koios currently cannot be used from the browser (its responses lack the CORS
`Access-Control-Allow-Origin` header); Blockfrost announced it will stop serving preprod on 2026-12-30.

## Architecture
Generated with `cardano-init <version>` (`<flags>`); first commit is the untouched scaffold.

| Component | Tool | What it does |
|---|---|---|
| `on-chain/` | Aiken <v> + contracts-library-aiken <v> | <validators> |
| `off-chain/` | MeshJS <v> + @contracts-library/meshjs <v> | <transactions> |
| `devnet/` | Yaci DevKit <v> | end-to-end tests |
| `frontend/` | React + Vite + MeshJS <v> | dApp (CIP-30 wallet) |
| `spec/` | Markdown | specification and invariants |

How contracts-library is used: <use / compose / fork — which contract, which module>.

## Security
<!-- Only list what was actually run, with the real test names and results. -->
Specification with invariants: [`spec/<file>.md`](spec/<file>.md).

| Invariant | Accepted control | Rejection tests (one variable each) | Compiled-script check |
|---|---|---|---|
| <I1> | `<test>` | `<test>`, `<test>` | `ok_…` / `ko_…` |

- How to reproduce: `just test`; `python3 tools/eval_compiled.py …` (evaluates the **deployed** script against hand-built contexts).
- Independent reviews at checkpoints: findings and verdicts in [`docs/`](docs/). Not a certified audit.
- Known limitations and trust assumptions: <list>.

## Pre-existing components (declared per the rules)
Prepared before the hackathon and reused; only work done during the hackathon should be judged:
- `frontend/` base (wallet connection, provider key handling, blueprint table, smoke transaction), `tools/` (deployment report, compiled-script evaluation), `docs/templates/`, ADR-004. Source: the author's preparation repository.
- Everything else was built during the hackathon (see the commit history).

## Developer experience
Friction log and timeline: [`FEEDBACK_DX.md`](FEEDBACK_DX.md).

## Use of AI
<Factual description: which assistants were used, for what (code, review, docs), and how their output was verified (tests, auditor findings → tests). No instructions to reviewers.>

## License
Apache-2.0
