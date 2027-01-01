import test from "node:test";
import assert from "node:assert/strict";
import { scoreHolderConcentration, scoreHolderConcentrationCeiling, type HolderConcentrationInput } from "./holderConcentration.js";

function baseInput(overrides: Partial<HolderConcentrationInput> = {}): HolderConcentrationInput {
  return {
    totalSupply: 1_000_000_000n,
    holders: [],
    excludedAddresses: [],
    ...overrides,
  };
}

test("scores high risk when top 10 holders own more than half of supply", () => {
  const result = scoreHolderConcentration(
    baseInput({
      totalSupply: 1_000_000_000n,
      holders: [
        { address: "H1", amount: 300_000_000n },
        { address: "H2", amount: 250_000_000n },
      ],
    }),
  );
  assert.equal(result.name, "holder-concentration");
  assert.equal(result.score, 90);
  assert.match(result.reasons[0], /55\.0%/);
});

test("excludes the bonding curve and known program accounts before ranking", () => {
  const result = scoreHolderConcentration(
    baseInput({
      totalSupply: 1_000_000_000n,
      holders: [
        { address: "BondingCurve", amount: 700_000_000n },
        { address: "RealHolder1", amount: 100_000_000n },
        { address: "RealHolder2", amount: 50_000_000n },
      ],
      excludedAddresses: ["BondingCurve"],
    }),
  );
  // Only RealHolder1 + RealHolder2 count: 150M / 1000M = 15%.
  assert.equal(result.score, 15);
  assert.match(result.reasons[0], /15\.0%/);
  assert.match(result.reasons[0], /top 2/);
});

test("scores moderate risk in the 30-50% band", () => {
  const result = scoreHolderConcentration(
    baseInput({
      totalSupply: 1_000_000_000n,
      holders: [{ address: "H1", amount: 400_000_000n }],
    }),
  );
  assert.equal(result.score, 55);
});

test("only considers the top 10 remaining holders even if more are supplied", () => {
  const holders = Array.from({ length: 15 }, (_, i) => ({
    address: `Holder${i}`,
    amount: 10_000_000n,
  }));
  const result = scoreHolderConcentration(baseInput({ totalSupply: 1_000_000_000n, holders }));
  // 10 * 10M / 1000M = 10%
  assert.equal(result.score, 10);
  assert.match(result.reasons[0], /top 10/);
});

test("throws when total supply is zero, so the signal is dropped", () => {
  assert.throws(() => scoreHolderConcentration(baseInput({ totalSupply: 0n })), /zero/);
});

test("boundary: exactly 50% share counts as high risk", () => {
  const result = scoreHolderConcentration(
    baseInput({
      totalSupply: 1_000_000_000n,
      holders: [{ address: "H1", amount: 500_000_000n }],
    }),
  );
  assert.equal(result.score, 90);
  assert.match(result.reasons[0], />= 50%/);
});

test("boundary: exactly 30% share counts as moderate risk", () => {
  const result = scoreHolderConcentration(
    baseInput({
      totalSupply: 1_000_000_000n,
      holders: [{ address: "H1", amount: 300_000_000n }],
    }),
  );
  assert.equal(result.score, 55);
  assert.match(result.reasons[0], /30-50%/);
});

function curve(out: bigint, extra: { complete?: boolean; isMayhemMode?: boolean } = {}) {
  const real = 793_100_000_000_000n - out;
  return {
    virtualTokenReserves: real + 279_900_000_000_000n,
    virtualSolReserves: 0n,
    realTokenReserves: real,
    realSolReserves: 0n,
    tokenTotalSupply: 1_000_000_000_000_000n,
    complete: false,
    creator: "Creator",
    isMayhemMode: false,
    ...extra,
  };
}

test("ceiling scores the share that has left the curve when it is under 30%", () => {
  assert.equal(scoreHolderConcentrationCeiling(curve(50_000_000_000_000n))?.score, 5);
});

test("ceiling says nothing when 30% or more is out, or the curve can't be relied on", () => {
  assert.equal(scoreHolderConcentrationCeiling(curve(300_000_000_000_000n)), null);
  assert.equal(scoreHolderConcentrationCeiling(curve(0n, { complete: true })), null);
  assert.equal(scoreHolderConcentrationCeiling(curve(0n, { isMayhemMode: true })), null);
  assert.equal(scoreHolderConcentrationCeiling({ ...curve(0n), virtualTokenReserves: 1n }), null);
});
