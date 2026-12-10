// Reads the CIP-57 blueprint produced by the on-chain build (golden rule 1).
// It may be absent before the first `just build` (golden rule 2): callers get
// null and show a message instead of crashing.

export type BlueprintValidator = {
  title: string;
  compiledCode: string;
  hash: string;
  parameters?: unknown[];
};
export type Blueprint = { preamble?: { title?: string; plutusVersion?: string }; validators: BlueprintValidator[] };

export type ValidatorRow = {
  /** "<module>.<validator>" */
  name: string;
  /** Handlers present, e.g. ["spend"] or ["mint", "spend"]; "else" omitted. */
  purposes: string[];
  hash: string;
  compiledCode: string;
  /** Number of parameters: if > 0 the hash/address in the blueprint is of the UNAPPLIED script. */
  parameters: number;
};

/** Group the blueprint entries by validator ("mod.val.spend" + "mod.val.else" → one row). */
export function summarize(bp: Blueprint): ValidatorRow[] {
  const rows = new Map<string, ValidatorRow>();
  for (const v of bp.validators) {
    const parts = v.title.split(".");
    const purpose = parts.length >= 3 ? parts[parts.length - 1] : "";
    const name = parts.length >= 3 ? parts.slice(0, -1).join(".") : v.title;
    const row = rows.get(name) ?? {
      name,
      purposes: [],
      hash: v.hash,
      compiledCode: v.compiledCode,
      parameters: v.parameters?.length ?? 0,
    };
    if (purpose && purpose !== "else" && !row.purposes.includes(purpose)) row.purposes.push(purpose);
    rows.set(name, row);
  }
  return [...rows.values()];
}

// Vite inlines the file at build time if it exists; an empty glob otherwise.
const found = import.meta.glob<Blueprint>("../../blueprint/plutus.json", { eager: true, import: "default" });

export function loadBlueprint(): Blueprint | null {
  const bp = Object.values(found)[0];
  return bp && Array.isArray(bp.validators) ? bp : null;
}
