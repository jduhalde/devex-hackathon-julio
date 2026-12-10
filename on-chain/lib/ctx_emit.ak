//// Emite un ScriptContext serializado como traza, para evaluar el script
//// COMPILADO con tools/eval_compiled.py. Copiar a on-chain/lib/ y escribir los
//// contextos en un módulo de tests propio (ver ejemplo_escrow_ctx.ak).
////
//// Etiquetas: "ok_<nombre>" (debe aceptar), "ko_<nombre>" (debe rechazar),
//// "info_<nombre>" (solo informa). El datum va como `Data` a propósito: así se
//// pueden armar datums malformados, que es lo que hay que probar.

use aiken/cbor
use aiken/primitive/bytearray
use cardano/script_context.{ScriptContext, Spending}
use cardano/transaction.{OutputReference, Transaction}

pub fn emit(label: String, ctx: ScriptContext) -> Bool {
  trace label: bytearray.to_hex(cbor.serialise(ctx))
  True
}

pub fn emit_spend(
  label: String,
  tx: Transaction,
  own_ref: OutputReference,
  datum: Option<Data>,
  redeemer: Data,
) -> Bool {
  emit(
    label,
    ScriptContext { transaction: tx, redeemer, info: Spending { output: own_ref, datum } },
  )
}
