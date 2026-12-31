import assert from "node:assert/strict";
import { test } from "node:test";
import { fetchBundledBuysInput } from "./bundledBuys.js";
import type { ParsedTransaction, SignatureInfo } from "../rpc.js";

const MINT = "mint111111111111111111111111111111111111";
const CURVE = "curve11111111111111111111111111111111111";

function sig(signature: string, blockTime: number | null): SignatureInfo {
  return { signature, slot: 1, err: null, memo: null, blockTime };
}

function buyTx(buyer: string, preAmount: string, postAmount: string): ParsedTransaction {
  return {
    slot: 1,
    blockTime: 1000,
    transaction: {
      signatures: ["sig"],
      message: { accountKeys: [{ pubkey: CURVE, signer: false, writable: true }] },
    },
    meta: {
      err: null,
      fee: 5000,
      preBalances: [0],
      postBalances: [0],
      preTokenBalances: [
        {
          accountIndex: 0,
          mint: MINT,
          owner: buyer,
          uiTokenAmount: { amount: preAmount, decimals: 6, uiAmount: null, uiAmountString: preAmount },
        },
      ],
      postTokenBalances: [
        {
          accountIndex: 0,
          mint: MINT,
          owner: buyer,
          uiTokenAmount: { amount: postAmount, decimals: 6, uiAmount: null, uiAmountString: postAmount },
        },
      ],
    },
  };
}

// A real sell: the seller's balance of `mint` drops while the bonding
// curve's own token account for that mint rises by the same shape (two
// entries, not the single-entry shape `buyTx` uses) — confirmed live
// (session 103) against a real pump.fun bonding curve's recent signatures.
function sellTxAgainstCurve(
  seller: string,
  sellerPre: string,
  sellerPost: string,
  curvePre: string,
  curvePost: string,
): ParsedTransaction {
  return {
    slot: 1,
    blockTime: 1000,
    transaction: {
      signatures: ["sig"],
      message: {
        accountKeys: [
          { pubkey: seller, signer: true, writable: true },
          { pubkey: CURVE, signer: false, writable: true },
        ],
      },
    },
    meta: {
      err: null,
      fee: 5000,
      preBalances: [0, 0],
      postBalances: [0, 0],
      preTokenBalances: [
        {
          accountIndex: 0,
          mint: MINT,
          owner: seller,
          uiTokenAmount: { amount: sellerPre, decimals: 6, uiAmount: null, uiAmountString: sellerPre },
        },
        {
          accountIndex: 1,
          mint: MINT,
          owner: CURVE,
          uiTokenAmount: { amount: curvePre, decimals: 6, uiAmount: null, uiAmountString: curvePre },
        },
      ],
      postTokenBalances: [
        {
          accountIndex: 0,
          mint: MINT,
          owner: seller,
          uiTokenAmount: { amount: sellerPost, decimals: 6, uiAmount: null, uiAmountString: sellerPost },
        },
        {
          accountIndex: 1,
          mint: MINT,
          owner: CURVE,
          uiTokenAmount: { amount: curvePost, decimals: 6, uiAmount: null, uiAmountString: curvePost },
        },
      ],
    },
  };
}

function fundingTx(recipient: string, sender: string, amount: number): ParsedTransaction {
  return {
    slot: 1,
    blockTime: 900,
    transaction: {
      signatures: ["funding-sig"],
      message: {
        accountKeys: [
          { pubkey: sender, signer: true, writable: true },
          { pubkey: recipient, signer: false, writable: true },
        ],
      },
    },
    meta: {
      err: null,
      fee: 5000,
      preBalances: [amount + 5000, 0],
      postBalances: [0, amount],
    },
  };
}

test("finds a buyer and their funding source for an early buy", async () => {
  const rpc = {
    getSignaturesForAddress: async (address: string) => {
      if (address === CURVE) return [sig("buy-sig", 1050)];
      if (address === "buyerA") return [sig("funding-sig", 900)];
      return [];
    },
    getTransaction: async (signature: string) => {
      if (signature === "buy-sig") return buyTx("buyerA", "0", "1000");
      if (signature === "funding-sig") return fundingTx("buyerA", "funder1", 2_000_000_000);
      return null;
    },
  };

  const result = await fetchBundledBuysInput(rpc, MINT, CURVE, 1000, { windowSeconds: 300 });
  assert.equal(result.earlyBuys.length, 1);
  assert.equal(result.earlyBuys[0].buyer, "buyerA");
  assert.equal(result.earlyBuys[0].fundedBy, "funder1");
  assert.equal(result.earlyBuys[0].secondsAfterLaunch, 50);
});

test("ignores transactions outside the early window", async () => {
  const rpc = {
    getSignaturesForAddress: async (address: string) => {
      if (address === CURVE) return [sig("late-sig", 5000)];
      return [];
    },
    getTransaction: async () => buyTx("buyerA", "0", "1000"),
  };

  const result = await fetchBundledBuysInput(rpc, MINT, CURVE, 1000, { windowSeconds: 300 });
  assert.equal(result.earlyBuys.length, 0);
});

test("skips transactions with no increase in the tracked mint (e.g. a sell)", async () => {
  const rpc = {
    getSignaturesForAddress: async (address: string) => {
      if (address === CURVE) return [sig("sell-sig", 1050)];
      return [];
    },
    getTransaction: async () => buyTx("buyerA", "1000", "500"),
  };

  const result = await fetchBundledBuysInput(rpc, MINT, CURVE, 1000, { windowSeconds: 300 });
  assert.equal(result.earlyBuys.length, 0);
});

test("does not report the bonding curve itself as a buyer when a sell sends tokens back to it", async () => {
  const rpc = {
    getSignaturesForAddress: async (address: string) => {
      if (address === CURVE) return [sig("sell-sig", 1050)];
      return [];
    },
    getTransaction: async () => sellTxAgainstCurve("seller1", "1000", "500", "0", "500"),
  };

  const result = await fetchBundledBuysInput(rpc, MINT, CURVE, 1000, { windowSeconds: 300 });
  assert.equal(result.earlyBuys.length, 0);
});

test("reports a null funding source when the buyer has no prior transactions", async () => {
  const rpc = {
    getSignaturesForAddress: async (address: string) => {
      if (address === CURVE) return [sig("buy-sig", 1050)];
      if (address === "buyerA") return [];
      return [];
    },
    getTransaction: async (signature: string) =>
      signature === "buy-sig" ? buyTx("buyerA", "0", "1000") : null,
  };

  const result = await fetchBundledBuysInput(rpc, MINT, CURVE, 1000, { windowSeconds: 300 });
  assert.equal(result.earlyBuys.length, 1);
  assert.equal(result.earlyBuys[0].fundedBy, null);
});

test("finds the funding source when it's not the buyer's single oldest transaction", async () => {
  const rpc = {
    getSignaturesForAddress: async (address: string) => {
      if (address === CURVE) return [sig("buy-sig", 1050)];
      // Newest-first: an unrelated, older transaction sits before (i.e. is
      // older than) the real funding transfer within the lookback limit.
      if (address === "buyerA") return [sig("funding-sig", 920), sig("unrelated-sig", 900)];
      return [];
    },
    getTransaction: async (signature: string) => {
      if (signature === "buy-sig") return buyTx("buyerA", "0", "1000");
      if (signature === "funding-sig") return fundingTx("buyerA", "funder1", 2_000_000_000);
      if (signature === "unrelated-sig") {
        // A transaction involving buyerA that isn't a SOL funding transfer
        // (balance unchanged) — e.g. some other activity, or a failed tx.
        return {
          slot: 1,
          blockTime: 900,
          transaction: {
            signatures: ["unrelated-sig"],
            message: { accountKeys: [{ pubkey: "buyerA", signer: true, writable: true }] },
          },
          meta: { err: null, fee: 5000, preBalances: [1000], postBalances: [1000] },
        } satisfies ParsedTransaction;
      }
      return null;
    },
  };

  const result = await fetchBundledBuysInput(rpc, MINT, CURVE, 1000, { windowSeconds: 300 });
  assert.equal(result.earlyBuys.length, 1);
  assert.equal(result.earlyBuys[0].fundedBy, "funder1");
});

test("caches the funding-source lookup when the same buyer appears twice", async () => {
  let fundingLookups = 0;
  const rpc = {
    getSignaturesForAddress: async (address: string) => {
      if (address === CURVE) return [sig("buy-sig-1", 1010), sig("buy-sig-2", 1020)];
      if (address === "buyerA") {
        fundingLookups++;
        return [sig("funding-sig", 900)];
      }
      return [];
    },
    getTransaction: async (signature: string) => {
      if (signature === "buy-sig-1" || signature === "buy-sig-2") {
        return buyTx("buyerA", "0", "1000");
      }
      if (signature === "funding-sig") return fundingTx("buyerA", "funder1", 2_000_000_000);
      return null;
    },
  };

  const result = await fetchBundledBuysInput(rpc, MINT, CURVE, 1000, { windowSeconds: 300 });
  assert.equal(result.earlyBuys.length, 2);
  assert.equal(fundingLookups, 1);
});

test("uses the known bundled buy directly instead of re-fetching its transaction", async () => {
  let createTxFetches = 0;
  const rpc = {
    getSignaturesForAddress: async (address: string) => {
      // The create tx also touches the bonding curve, so it shows up here
      // same as any other early signature would.
      if (address === CURVE) return [sig("create-sig", 1000)];
      if (address === "devBuyer") return [sig("funding-sig", 900)];
      return [];
    },
    getTransaction: async (signature: string) => {
      if (signature === "create-sig") {
        createTxFetches++;
        return buyTx("devBuyer", "0", "1000");
      }
      if (signature === "funding-sig") return fundingTx("devBuyer", "funder1", 2_000_000_000);
      return null;
    },
  };

  const result = await fetchBundledBuysInput(rpc, MINT, CURVE, 1000, {
    windowSeconds: 300,
    knownBundledBuy: { buyer: "devBuyer", signature: "create-sig" },
  });

  assert.equal(createTxFetches, 0);
  assert.equal(result.earlyBuys.length, 1);
  assert.equal(result.earlyBuys[0].buyer, "devBuyer");
  assert.equal(result.earlyBuys[0].fundedBy, "funder1");
  assert.equal(result.earlyBuys[0].secondsAfterLaunch, 0);
});

test("still finds other early buyers alongside a known bundled buy", async () => {
  const rpc = {
    getSignaturesForAddress: async (address: string) => {
      if (address === CURVE) return [sig("create-sig", 1000), sig("buy-sig", 1050)];
      return [];
    },
    getTransaction: async (signature: string) => {
      if (signature === "buy-sig") return buyTx("buyerB", "0", "1000");
      return null;
    },
  };

  const result = await fetchBundledBuysInput(rpc, MINT, CURVE, 1000, {
    windowSeconds: 300,
    knownBundledBuy: { buyer: "devBuyer", signature: "create-sig" },
  });

  assert.equal(result.earlyBuys.length, 2);
  assert.ok(result.earlyBuys.some((r) => r.buyer === "devBuyer" && r.secondsAfterLaunch === 0));
  assert.ok(result.earlyBuys.some((r) => r.buyer === "buyerB"));
});

test("counts failed early and funding lookups", async () => {
  const rpc = {
    getSignaturesForAddress: async (address: string) =>
      address === CURVE ? [sig("buy-sig", 1050), sig("lost-sig", 1060)] : [sig("funding-sig", 900)],
    getTransaction: async (signature: string): Promise<ParsedTransaction> => {
      if (signature === "buy-sig") return buyTx("buyerA", "0", "1000");
      throw new Error("HTTP 429");
    },
  };

  const result = await fetchBundledBuysInput(rpc, MINT, CURVE, 1000);
  assert.equal(result.failedLookups, 2);
  assert.equal(result.earlyBuys[0].fundedBy, null);
});

test("marks the scan truncated when a full page does not reach the launch", async () => {
  const run = async (signatures: SignatureInfo[], createSignature?: string) => {
    const rpc = {
      getSignaturesForAddress: async () => signatures,
      getTransaction: async () => buyTx("buyer", "0", "0"),
    };
    const input = await fetchBundledBuysInput(rpc, MINT, CURVE, 1000, {
      scanLimit: 2,
      createSignature,
    });
    return input.truncated;
  };

  // Full page, all after the window: every early buy was cut off.
  assert.equal(await run([sig("c", 2000), sig("b", 1900)]), true);
  // Full page inside the window that still does not include the launch.
  assert.equal(await run([sig("c", 1010), sig("b", 1000)], "create"), true);
  // Full page that includes the create transaction.
  assert.equal(await run([sig("b", 1010), sig("create", 1000)], "create"), false);
  // Full page reaching back before the launch.
  assert.equal(await run([sig("b", 1010), sig("a", 999)]), false);
  // Page not full: this is the whole history.
  assert.equal(await run([sig("b", 2000)]), false);
});

test("reads the earliest successful transactions when later ones fill the history", async () => {
  const read: string[] = [];
  const rpc = {
    // Newest-first: trades after the window, then early ones, one of them failed.
    getSignaturesForAddress: async (address: string) =>
      address === CURVE
        ? [
            sig("late", 5000),
            sig("third", 1030),
            sig("second", 1020),
            { ...sig("failed", 1015), err: { InstructionError: [0, "Custom"] } },
            sig("first", 1010),
          ]
        : [],
    getTransaction: async (signature: string) => {
      read.push(signature);
      return buyTx(signature, "0", "1000");
    },
  };

  const result = await fetchBundledBuysInput(rpc, MINT, CURVE, 1000, { signatureLimit: 2 });
  assert.deepEqual(read.sort(), ["first", "second"]);
  assert.equal(result.unreadTransactions, 1);
  assert.equal(result.truncated, false);
});

test("looks for the funder in the buyer's oldest transactions, not the newest", async () => {
  const read: string[] = [];
  const rpc = {
    getSignaturesForAddress: async (address: string, limit?: number) => {
      if (address === CURVE) return [sig("buy-sig", 1050)];
      // Newest-first: a later incoming transfer, then the original funding.
      return [sig("proceeds-sig", 950), sig("funding-sig", 900)].slice(0, limit);
    },
    getTransaction: async (signature: string) => {
      read.push(signature);
      if (signature === "buy-sig") return buyTx("buyerA", "0", "1000");
      if (signature === "proceeds-sig") return fundingTx("buyerA", "someone-else", 1_000);
      return fundingTx("buyerA", "funder1", 2_000_000_000);
    },
  };

  const result = await fetchBundledBuysInput(rpc, MINT, CURVE, 1000, { signatureLimit: 1 });
  assert.equal(result.earlyBuys[0].fundedBy, "funder1");
  assert.ok(!read.includes("proceeds-sig"));
});

test("reports an unknown funder when the buyer's history is cut off", async () => {
  const read: string[] = [];
  const rpc = {
    getSignaturesForAddress: async (address: string) =>
      address === CURVE ? [sig("buy-sig", 1050)] : [sig("b", 950), sig("a", 900)],
    getTransaction: async (signature: string) => {
      read.push(signature);
      return signature === "buy-sig"
        ? buyTx("buyerA", "0", "1000")
        : fundingTx("buyerA", "someone-else", 1_000);
    },
  };

  const result = await fetchBundledBuysInput(rpc, MINT, CURVE, 1000, { scanLimit: 2 });
  assert.equal(result.earlyBuys[0].fundedBy, null);
  assert.equal(result.failedLookups, 0);
  assert.deepEqual(read, ["buy-sig"]);
});

// One buyer with five transactions; "f5" is the newest, "f1" the oldest.
function cappedFundingRpc(fundingSignature: string, lookups: string[]) {
  return {
    getSignaturesForAddress: async (address: string) =>
      address === CURVE
        ? [sig("buy-sig", 1050)]
        : ["f5", "f4", "f3", "f2", "f1"].map((s) => sig(s, 900)),
    getTransaction: async (signature: string) => {
      if (signature === "buy-sig") return buyTx("buyerA", "0", "1000");
      lookups.push(signature);
      return signature === fundingSignature
        ? fundingTx("buyerA", "funder1", 2_000_000_000)
        : buyTx("buyerA", "0", "1");
    },
  };
}

test("reads at most three transactions per buyer and reports the search as cut short", async () => {
  const lookups: string[] = [];
  const result = await fetchBundledBuysInput(cappedFundingRpc("f4", lookups), MINT, CURVE, 1000);
  assert.deepEqual(lookups, ["f1", "f2", "f3"]);
  assert.equal(result.earlyBuys[0].fundedBy, null);
  assert.equal(result.cutShortFundingSearches, 1);
});

test("stops at the funding transfer and reports nothing cut short", async () => {
  const lookups: string[] = [];
  const result = await fetchBundledBuysInput(cappedFundingRpc("f1", lookups), MINT, CURVE, 1000);
  assert.deepEqual(lookups, ["f1"]);
  assert.equal(result.earlyBuys[0].fundedBy, "funder1");
  assert.equal(result.cutShortFundingSearches, 0);
});

test("fetchBundledBuysInput keeps other buyers when one buyer's signature listing fails", async () => {
  const receipt = (owner: string) => ({
    meta: {
      preTokenBalances: [],
      postTokenBalances: [{ accountIndex: 0, mint: "Mint", owner, uiTokenAmount: { amount: "5" } }],
    },
  });
  const rpc = {
    getSignaturesForAddress: async (address: string) => {
      if (address === "Curve") {
        return [
          { signature: "buyB", err: null, blockTime: 102 },
          { signature: "buyA", err: null, blockTime: 101 },
        ];
      }
      if (address === "BuyerB") throw new Error("RPC HTTP error 429");
      return [];
    },
    getTransaction: async (signature: string) => receipt(signature === "buyA" ? "BuyerA" : "BuyerB"),
  } as unknown as Parameters<typeof fetchBundledBuysInput>[0];

  const input = await fetchBundledBuysInput(rpc, "Mint", "Curve", 100);

  assert.equal(input.earlyBuys.length, 2);
  assert.equal(input.failedLookups, 1);
});

const listed = (signature: string) => ({
  signature,
  slot: 1,
  err: null,
  memo: null,
  blockTime: 1000,
});

function rateLimitedCurve(fallback: ReturnType<typeof listed>[]) {
  return {
    getSignaturesForAddress: async (): Promise<never> => {
      throw new Error("RPC HTTP error 429");
    },
    getFallbackSignatures: async () => fallback,
    getTransaction: async () => null,
  };
}

test("uses the fallback curve listing when it reaches the create transaction", async () => {
  const input = await fetchBundledBuysInput(
    rateLimitedCurve([listed("buy"), listed("create")]),
    "mint",
    "curve",
    1000,
    { createSignature: "create", knownBundledBuy: { buyer: "dev", signature: "create" } },
  ).catch((err) => err);
  assert.equal(input.truncated, false);
  // "buy" was listed by the fallback and its (null) lookup counted.
  assert.ok(input.failedLookups >= 1);
});

test("keeps the original error when the fallback listing misses the create transaction", async () => {
  for (const listing of [[], [listed("buy")]]) {
    await assert.rejects(
      fetchBundledBuysInput(rateLimitedCurve(listing), "mint", "curve", 1000, {
        createSignature: "create",
      }),
      /429/,
    );
  }
});
