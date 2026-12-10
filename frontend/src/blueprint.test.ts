import { describe, expect, it } from "vitest";

import { summarize, type Blueprint } from "./blueprint";

const bp: Blueprint = {
  validators: [
    { title: "giftcard.gift_card.mint", compiledCode: "aa", hash: "h1", parameters: [{}, {}] },
    { title: "giftcard.gift_card.else", compiledCode: "aa", hash: "h1", parameters: [{}, {}] },
    { title: "escrow.escrow.spend", compiledCode: "bb", hash: "h2" },
    { title: "escrow.escrow.else", compiledCode: "bb", hash: "h2" },
  ],
};

describe("summarize", () => {
  it("groups handlers per validator and drops else", () => {
    expect(summarize(bp)).toEqual([
      { name: "giftcard.gift_card", purposes: ["mint"], hash: "h1", compiledCode: "aa", parameters: 2 },
      { name: "escrow.escrow", purposes: ["spend"], hash: "h2", compiledCode: "bb", parameters: 0 },
    ]);
  });
  it("empty blueprint gives no rows", () => {
    expect(summarize({ validators: [] })).toEqual([]);
  });
});
