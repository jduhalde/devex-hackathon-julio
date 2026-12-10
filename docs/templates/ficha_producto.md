# Product sheet — chosen at kickoff (max 20 minutes)

<!-- Kit template. Method suggested by the 07/12 review (GPT), adopted by Julio and Claude.
     Fill it BEFORE the spec. It drives the scope, the README pitch and the video. -->

## 1. The challenge, literally
- What it requires (verbatim list): …
- Stack / tools confirmed at kickoff: …
- Hard constraints (deadline, network, required components): …

## 2. Questions (answer in one line each)
1. Who would use this tomorrow?
2. What loss, friction or dependency do they suffer today?
3. Which part needs a guarantee that can be verified without trusting an operator?
4. Which designated tool (contracts-library contract, cardano-init template) makes that guarantee possible?
5. What evidence of the benefit can we produce TODAY on preprod?
6. Who pays the fees, and how do users enter and leave the system?
7. What stays OUT of the MVP?

## 3. Three candidate ideas → score 1–3 (own method, not the official rubric)
| Idea | Meets every explicit requirement? | Real utility | Needs Cardano | Specific novelty | Easy to demo | Feasible in ~10 h | Manageable security | Total |
|---|---|---|---|---|---|---|---|---|
| A | | | | | | | | |
| B | | | | | | | | |
| C | | | | | | | | |
Discard ideas that miss a requirement or depend on data, APIs, oracles or partners we do not have. Utility and the ability to FINISH weigh more than technical complexity. Tie-break: lower risk, better evidence.

## 4. The chosen idea, on one page
- **User and pain:** …
- **Current process:** …
- **Proposed change:** …
- **On-chain guarantee (invariant):** …
- **Designated tool used for it:** …
- **Measurable result (only what we can measure today):** tx cost in tADA, steps removed, actions verifiable without an intermediary…
- **Assumptions and limits (what stays trusted off-chain):** …
- **Three critical demo actions:** (1) a state transition with real value, (2) its legitimate close, (3) an improper attempt that is rejected.
- **Acceptance criteria of the MVP** (real actions, visible state, confirmed txs, recoverable errors): …

## 5. Pitch (fill and reuse in README and video)
"[User] loses [resource] because of [problem]. Our dApp lets them [action] with the verifiable guarantee that [invariant]. On preprod it shows [result and evidence]. Compared with [alternative], it adds [specific difference]. The next step would be [pending validation]."
Do not call something decentralized if it still depends on a single authority.
