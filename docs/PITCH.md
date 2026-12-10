# Fair Launch — pitch

## The problem
Every new token asks buyers to trust the team: "the team allocation is locked", "no more tokens will be minted". Today that is a promise, a spreadsheet or a custodian. When the promise is broken, the buyers absorb the loss.

## The product
Fair Launch turns the promise into ledger rules, in one transaction:
- the **supply is fixed** (one-shot minting policy: it can never mint again);
- the **team allocation is locked** in contracts-library linear vesting, starting **after** the launch and lasting at least the protocol's minimum;
- any buyer can **verify it from the chain alone**: the page recomputes the policy id from the mint transaction and shows the team share and the schedule.

Demonstrated on Cardano preprod on 2026-12-10 (see the README): launch, partial claims, a launch rejected while the protocol was paused, a claim while paused, the final claim.

## Who pays, and why
- **Who pays:** the project that launches the token, once, per launch.
- **What they pay for:** a credible signal to buyers ("verified fair launch") that costs nothing to check. A lock that buyers can verify is worth more to the team than a lock they must take on faith.
- **How it is collected:** the fee is a rule of the minting policy (an output to the protocol address, tagged with the token's policy id). There is no server to bypass and no invoice to chase: a launch without the fee does not exist.

## Revenue model (assumptions, not data)
The fee is a protocol constant. On preprod it is 5 tADA. The figures below are an illustration of the model under stated assumptions, not market data:

| Assumption | Value |
|---|---|
| Fee per launch on mainnet | 50 ADA (a constant chosen at deployment) |
| Launches per month (scenario) | 20 / 100 / 300 |
| Monthly revenue | 1,000 / 5,000 / 15,000 ADA |

Operating costs are low: no custody, no server-side signing; the page runs with the user's own provider key and can be hosted as a static site. The main costs are audits and front-end hosting.

## Extensions (next steps)
- Optional protection for the public allocation (e.g. a liquidity lock composed in the same launch).
- Token metadata standards (CIP-25/CIP-68) and a public registry of verified launches.
- Multisig team credentials (an auditor suggested the condition: prove at launch that the credential can authorize, by requiring it in the launch tx).
- Fee tiers or a fee in the launched token, still enforced by the policy.

## Risks and limits
- "Verified" certifies the mechanism, not the tokenomics: a launch with a tiny team share or a bad project is still "verified" (the page always shows the share).
- The public allocation goes to the launcher; the protocol says nothing about it.
- contracts-library is pre-release and not audited; this protocol was reviewed by two AI auditors at checkpoints, which is not a certified audit.
