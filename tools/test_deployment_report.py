"""Tests of deployment_report.py: one accepted control, one variable per rejection.
Reference addresses computed with @meshsdk/core-cst 2.0.1 scriptHashToBech32."""
import copy
import unittest

import deployment_report as dr

H = "94e352131fe045628ae4368c9957be04299e75d70db420661af9b5af"
ADDR = "addr_test1wz2wx5snrlsy2c52usmgex2hhczzn8n46uxmggrxrtumttcysvp0q"
ADDR_STAKED = "addr_test1zz2wx5snrlsy2c52usmgex2hhczzn8n46uxmggrxrtumtta4kk6mtdd4kk6mtdd4kk6mtdd4kk6mtdd4kk6mtdd4kk6sugn69s"
KEY_ADDR = "addr_test1qz2fxv2umyhttkxyxp8x0dlpdt3k6cwng5pxj3jhsydzer3jcu5d8ps7zex2k2xt3uqxgjqnnj83ws8lhrn648jjxtwq2ytjqp"
TX = "4e79fca07cd43a113f211b9b1671c0bfa56129d266269e93935b9f20cf287ffb"
BP = {"validators": [
    {"title": "escrow.escrow.spend", "hash": H},
    {"title": "escrow.escrow.else", "hash": H},
    {"title": "giftcard.gift_card.mint", "hash": "11" * 28},
]}
OK = {"network": "preprod", "items": [
    {"label": "Escrow", "validator": "escrow.escrow", "kind": "address", "value": ADDR, "hash": H, "parameters": "ninguno", "tx": TX},
    {"label": "Gift card", "validator": "giftcard.gift_card", "kind": "policy", "value": "ab" * 28, "hash": "ab" * 28, "parameters": "seed X#0"},
]}


def with_item(field, value, i=0):
    r = copy.deepcopy(OK)
    r["items"][i][field] = value
    return r


class Report(unittest.TestCase):
    def test_control(self):
        self.assertEqual(dr.check(BP, OK), [])
        self.assertIn("preprod.cardanoscan.io/address/" + ADDR, dr.table(OK))

    def test_address_with_stake_part_is_fine(self):
        self.assertEqual(dr.check(BP, with_item("value", ADDR_STAKED)), [])

    def test_network_not_preprod(self):
        r = copy.deepcopy(OK); r["network"] = "preview"
        self.assertTrue(any("preprod" in p for p in dr.check(BP, r)))

    def test_address_of_other_hash(self):
        # Only the declared hash changes: the address no longer matches it.
        self.assertTrue(any("corresponde al hash" in p for p in dr.check(BP, with_item("hash", "22" * 28))))

    def test_key_address_rejected(self):
        self.assertTrue(any("no es un script" in p for p in dr.check(BP, with_item("value", KEY_ADDR))))

    def test_bad_checksum(self):
        self.assertTrue(any("checksum" in p for p in dr.check(BP, with_item("value", ADDR[:-1] + "p"))))

    def test_mainnet_prefix(self):
        self.assertTrue(any("addr_test" in p or "bech32" in p or "checksum" in p for p in dr.check(BP, with_item("value", "addr1" + ADDR[9:]))))

    def test_unparameterised_hash_differs_from_blueprint(self):
        other = "33" * 28
        bp = copy.deepcopy(BP); bp["validators"][0]["hash"] = other; bp["validators"][1]["hash"] = other
        self.assertTrue(any("commit final" in p for p in dr.check(bp, OK)))

    def test_unknown_validator(self):
        self.assertTrue(any("no está en el blueprint" in p for p in dr.check(BP, with_item("validator", "nope.nope"))))

    def test_policy_mismatch(self):
        self.assertTrue(any("policy" in p for p in dr.check(BP, with_item("value", "cd" * 28, i=1))))

    def test_bad_tx(self):
        self.assertTrue(any("64 hex" in p for p in dr.check(BP, with_item("tx", "abc"))))




class Verify(unittest.TestCase):
    """--verify with a fake Blockfrost: one variable per rejection."""

    def fake(self, txs=None, outputs=None, policy_assets=True):
        txs = {TX: {"block": "b1"}} if txs is None else txs
        outputs = [ADDR] if outputs is None else outputs

        def get(path):
            if path.startswith("/txs/") and path.endswith("/utxos"):
                return 200, {"outputs": [{"address": a} for a in outputs]}
            if path.startswith("/txs/"):
                t = path.split("/")[2]
                return (200, txs[t]) if t in txs else (404, None)
            if path.startswith("/assets/policy/"):
                return (200, [{"asset": "x"}]) if policy_assets else (404, None)
            return 404, None
        return get

    def rec(self):
        r = copy.deepcopy(OK)
        r["items"][1]["tx"] = TX
        return r

    def test_control(self):
        self.assertEqual(dr.verify_onchain(self.rec(), self.fake()), [])

    def test_tx_missing_in_preprod(self):
        self.assertTrue(any("no está confirmada" in p for p in dr.verify_onchain(self.rec(), self.fake(txs={}))))

    def test_tx_not_in_block(self):
        self.assertTrue(any("no está confirmada" in p for p in dr.verify_onchain(self.rec(), self.fake(txs={TX: {"block": None}}))))

    def test_address_not_in_outputs(self):
        self.assertTrue(any("no tiene una salida" in p for p in dr.verify_onchain(self.rec(), self.fake(outputs=[KEY_ADDR]))))

    def test_policy_without_assets(self):
        self.assertTrue(any("policy no tiene activos" in p for p in dr.verify_onchain(self.rec(), self.fake(policy_assets=False))))

    def test_item_without_tx(self):
        r = self.rec(); r["items"][0]["tx"] = ""
        self.assertTrue(any("necesita el hash" in p for p in dr.verify_onchain(r, self.fake())))


class ExtractKey(unittest.TestCase):
    """08/12: the key pasted with its label and six times gave HTTP 403."""

    K = "preprod" + "a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6"

    def test_control_clean_key(self):
        self.assertEqual(dr.extract_key(self.K), self.K)

    def test_label_and_repetitions(self):
        self.assertEqual(dr.extract_key("BLOCKFROST_PROJECT_ID=" + self.K * 6 + "\n"), self.K)

    def test_no_id_returns_stripped(self):
        self.assertEqual(dr.extract_key("  previewXYZ \n"), "previewXYZ")

if __name__ == "__main__":
    unittest.main()
