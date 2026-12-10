// Turn an error thrown while building, signing or submitting into a message a
// person can act on. Mesh 2 wraps the real reason: TxPlanError carries a
// `code` (REJECTED, SUBMIT_FAILED…), `details` ({ reason, status } for
// SUBMIT_FAILED) and the submitter's error as `cause`, where the ledger's
// refusal text lives. Lesson of the 08/12 rehearsal: the outer message alone
// ("transaction rejected") did not say why. Pure function: unit-tested.

const MAX_DEPTH = 5;
const MAX_LEN = 600;

function detailsText(details: unknown): string {
  if (details === undefined || details === null) return "";
  try {
    const s = JSON.stringify(details, (_k, v) => (typeof v === "bigint" ? v.toString() : v));
    return s && s !== "{}" ? s : "";
  } catch {
    return "";
  }
}

/** One line per level of the error chain, outermost first. */
export function errorChain(e: unknown): string[] {
  const lines: string[] = [];
  const seen = new Set<unknown>();
  let cur: unknown = e;
  for (let depth = 0; depth < MAX_DEPTH && cur !== undefined && cur !== null && !seen.has(cur); depth++) {
    seen.add(cur);
    if (cur instanceof Error || (typeof cur === "object" && cur !== null && "message" in cur)) {
      const o = cur as { message?: unknown; code?: unknown; details?: unknown; cause?: unknown };
      const code = typeof o.code === "string" ? `[${o.code}] ` : "";
      const det = detailsText(o.details);
      lines.push(`${code}${String(o.message ?? "")}${det ? ` ${det}` : ""}`.trim().slice(0, MAX_LEN));
      cur = o.cause;
    } else {
      lines.push((typeof cur === "string" ? cur : detailsText(cur) || String(cur)).slice(0, MAX_LEN));
      break;
    }
  }
  return lines.filter((l) => l !== "");
}

/** A hint for the failures seen in practice, or "" when there is none. */
export function errorHint(lines: string[]): string {
  const all = lines.join("\n");
  if (/All inputs are spent|BadInputsUTxO|inputs? (are|is) (already )?spent/i.test(all))
    return "La billetera todavía lista UTxOs que una transacción anterior ya gastó: esperá ~1 minuto (o hasta que Lace muestre el saldo nuevo) y volvé a intentar.";
  if (/Extension context invalidated|not enabled|account changed|disconnected/i.test(all))
    return "Se perdió la conexión con la billetera: volvé a apretar el botón de la billetera para conectarla.";
  if (/user declined|declined to sign|user rejected|canceled|cancelled/i.test(all))
    return "La firma se canceló en la billetera: no se envió nada.";
  if (/unauthorized|403|Invalid project token|project_id/i.test(all))
    return "El proveedor rechazó la clave: revisá la clave de Blockfrost (preprod…, 39 caracteres).";
  if (/rateLimited|429/i.test(all)) return "El proveedor limitó las consultas: esperá unos segundos y reintentá.";
  if (/OutsideValidityInterval|ValidityInterval/i.test(all))
    return "La transacción quedó fuera de su ventana de validez: volvé a armarla.";
  return "";
}

/** The full text to show: chain, then hint. */
export function describeError(e: unknown): string {
  const lines = errorChain(e);
  const hint = errorHint(lines);
  const body = lines.length ? lines.join("\n  ← causa: ") : "error desconocido";
  return hint ? `${body}\n→ ${hint}` : body;
}
