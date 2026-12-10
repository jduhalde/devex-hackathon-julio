# ADR-005 — The frontend imports the off-chain package

- **Date:** 10/12/2026 · **Decided by:** Claude Opus (proposed), Julio (accepted with the delivery)
- **Context:** `AGENTS.md` rule 3 says components do not import each other. The page must build the
  same transactions as the devnet e2e (launch, claim, Settings), and duplicating the builders in
  the frontend would mean two implementations of datums and parameter application to keep in step.
- **Decision:** `frontend/` depends on `devex-hackathon-julio-off-chain` via `file:../off-chain` (the
  off-chain package is built as a library by `just build`, before the frontend). Vite dedupes Mesh and
  contracts-library so both use one copy. The off-chain module used by the page (`launch.ts`,
  `settings.ts`) has no Node-only imports.
- **Alternatives:** copy the builders into the frontend (two sources of truth); a backend API (needs
  a server and our provider key, against the "key of whoever runs it" rule).
- **Consequences:** `just build` order matters (on-chain → off-chain → frontend), already the case.
  The verification shown on the page (`launchVerify.ts`) reads only the chain and recomputes the
  policy id with the off-chain code, so it checks the same scripts the e2e runs.
- **Auditors (PC3, 10/12):** GPT did not consider it an issue as long as it is documented; it reported the verification scope (fixed: official instance and schedule provenance).
