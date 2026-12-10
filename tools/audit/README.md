# Audit suite (PC2, external auditor Claude Fable, 10/12/2026)

Written by the external auditor during checkpoint PC2 (phase A) and added to the repo
unchanged (md5 in the auditor's package). It evaluates the **compiled** `launch` policy
(parameters applied with `aiken blueprint apply`) and the compiled `vesting` validator
against 152 hand-built contexts (`on-chain/lib/audit/`), and reports execution costs.

From `on-chain/`, after `just build`:
```
../tools/audit/run_all.sh ../tools/audit        # expects "0 no cumplen lo esperado" in all 5 groups
../tools/audit/encoding_check.sh ../tools/audit
```
Reproduced by the team on 10/12 (12:15): 97 + 6 + 5 + 1 + 43 contexts, 0 deviations.
