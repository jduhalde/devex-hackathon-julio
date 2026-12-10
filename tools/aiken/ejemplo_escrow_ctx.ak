//// Ejemplo de contextos para tools/eval_compiled.py, sobre el escrow v3.1
//// (preparación). En el hackathon: copiar, adaptar el datum, la tx y las
//// etiquetas al validador del desafío. Cada "ko_" cambia UNA sola cosa
//// respecto de su "ok_" (regla de una variable).

use cardano/address.{Address, Inline, Script, VerificationKey}
use cardano/assets
use cardano/transaction.{InlineDatum, Input, Output, OutputReference, Transaction, placeholder}
use ctx_emit.{emit_spend}

const buyer_pkh = #"b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0"

const seller_pkh = #"5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e"

const escrow_hash = #"94e352131fe045628ae4368c9957be04299e75d70db420661af9b5af"

const deadline: Int = 1_800_000_000_000

/// Same shape as EscrowDatum, declared here so it can also be made malformed.
type Datum3 {
  buyer: Address,
  seller: Address,
  deadline: Int,
}

type Datum4 {
  buyer: Address,
  seller: Address,
  deadline: Int,
  extra: Int,
}

type Redeemer {
  Release
}

fn own_ref() -> OutputReference {
  OutputReference { transaction_id: #"1111111111111111111111111111111111111111111111111111111111111111", output_index: 0 }
}

fn buyer() -> Address {
  Address { payment_credential: VerificationKey(buyer_pkh), stake_credential: None }
}

fn seller() -> Address {
  Address { payment_credential: VerificationKey(seller_pkh), stake_credential: Some(Inline(VerificationKey(seller_pkh))) }
}

fn release_tx(datum: Data) -> Transaction {
  let locked = assets.from_lovelace(10_000_000)
  Transaction {
    ..placeholder,
    inputs: [
      Input {
        output_reference: own_ref(),
        output: Output {
          address: Address { payment_credential: Script(escrow_hash), stake_credential: None },
          value: locked,
          datum: InlineDatum(datum),
          reference_script: None,
        },
      },
    ],
    outputs: [Output { address: seller(), value: locked, datum: InlineDatum(own_ref()), reference_script: None }],
    extra_signatories: [buyer_pkh],
  }
}

test contexts() {
  let good: Data = Datum3 { buyer: buyer(), seller: seller(), deadline }
  let extra: Data = Datum4 { buyer: buyer(), seller: seller(), deadline, extra: 1 }
  let release: Data = Release
  and {
    emit_spend(@"ok_release_control", release_tx(good), own_ref(), Some(good), release),
    // Variable: no datum.
    emit_spend(@"ko_release_sin_datum", release_tx(good), own_ref(), None, release),
    // Variable: no buyer signature.
    emit_spend(@"ko_release_sin_firma", Transaction { ..release_tx(good), extra_signatories: [] }, own_ref(), Some(good), release),
    // Variable: datum with an extra field (F-PC2-A-02: the escrow v3.1 ACCEPTS it).
    emit_spend(@"ko_release_datum_campo_de_mas", release_tx(extra), own_ref(), Some(extra), release),
  }
}
