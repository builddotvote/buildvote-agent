import test from "node:test";
import assert from "node:assert/strict";
import { scoreLaunch } from "./pipeline.js";
import { base58Decode } from "./base58.js";
import { DeployerIndex } from "./deployerIndex.js";
import type { DiscoveredLaunch } from "./discovery.js";

const LAUNCH: DiscoveredLaunch = {
  mint: "Mint1111111111111111111111111111111111111",
  deployer: "Deployer111111111111111111111111111111111",
  bondingCurve: "BondingCurve11111111111111111111111111111",
  createdAt: 1700000000,
  signature: "sigCreate",
};

function bondingCurveAccountData(complete: boolean, realSolReserves: bigint): [string, string] {
  const buf = Buffer.alloc(8 + 5 * 8 + 1 + 32);
  let offset = 8 + 3 * 8;
  buf.writeBigUInt64LE(realSolReserves, offset);
  offset += 8;
  buf.writeBigUInt64LE(1_000_000_000n, offset); // token_total_supply
  offset += 8;
  buf.writeUInt8(complete ? 1 : 0, offset);
  offset += 1;
  Buffer.from(base58Decode("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA")).copy(buf, offset);
  return [buf.toString("base64"), "base64"];
}

function baseFakeRpc() {
  return {
    async getTokenSupply() {
      return { amount: "1000000000", decimals: 6, uiAmount: 1000, uiAmountString: "1000" };
    },
    async getTokenLargestAccounts() {
      return [
        { address: LAUNCH.bondingCurve, amount: "600000000", decimals: 6, uiAmount: 600, uiAmountString: "600" },
        { address: "Holder1", amount: "50000000", decimals: 6, uiAmount: 50, uiAmountString: "50" },
      ];
    },
    async getAccountInfo() {
      return {
        data: bondingCurveAccountData(false, 8_000_000_000n),
        executable: false,
        lamports: 1,
        owner: "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P",
        rentEpoch: 0,
      };
    },
    async getMultipleAccounts(addresses: string[]) {
      return addresses.map(() => null);
    },
    async getSignaturesForAddress() {
      return [];
    },
    async getTransaction() {
      return null;
    },
  };
}

test("scores a launch by combining all four signals", async () => {
  const score = await scoreLaunch(baseFakeRpc(), LAUNCH);

  assert.equal(score.mint, LAUNCH.mint);
  const names = score.signals.map((s) => s.name).sort();
  assert.deepEqual(names, [
    "bundled-buys",
    "deployer-history",
    "holder-concentration",
    "liquidity",
  ]);
  assert.ok(score.score >= 0 && score.score <= 100);
});

test("uses the deployer index to catch prior launches the signature scan missed", async () => {
  const rpc = baseFakeRpc(); // getSignaturesForAddress returns [] — scan alone finds no history
  const deployerIndex = new DeployerIndex();
  const priorLaunch: DiscoveredLaunch = {
    mint: "MintPrior11111111111111111111111111111111",
    deployer: LAUNCH.deployer,
    bondingCurve: "CurvePrior111111111111111111111111111111",
    createdAt: 1699999000,
    signature: "sigPrior",
  };

  // Simulate the watcher/poller having observed one earlier launch from this
  // deployer before the current one is scored.
  deployerIndex.record(priorLaunch);

  const score = await scoreLaunch(rpc, LAUNCH, deployerIndex);
  const deployerHistory = score.signals.find((s) => s.name === "deployer-history");

  assert.ok(deployerHistory);
  assert.ok(deployerHistory.reasons.some((r) => r.includes("1 of 1 prior token")));
});

test("records the current launch so a later launch from the same deployer sees it", async () => {
  const rpc = baseFakeRpc();
  const deployerIndex = new DeployerIndex();

  await scoreLaunch(rpc, LAUNCH, deployerIndex);

  assert.deepEqual(deployerIndex.getPriorLaunches(LAUNCH.deployer, "SomeOtherMint"), [
    { mint: LAUNCH.mint, bondingCurve: LAUNCH.bondingCurve },
  ]);
});

test("shares the bonding curve fetch between liquidity and holder-concentration, skipping getTokenSupply", async () => {
  let getTokenSupplyCalls = 0;
  const rpc = {
    ...baseFakeRpc(),
    async getTokenSupply() {
      getTokenSupplyCalls++;
      return { amount: "1000000000", decimals: 6, uiAmount: 1000, uiAmountString: "1000" };
    },
  };

  const score = await scoreLaunch(rpc, LAUNCH);

  assert.equal(getTokenSupplyCalls, 0);
  const holderConcentration = score.signals.find((s) => s.name === "holder-concentration");
  assert.ok(holderConcentration);
});

test("passes a known bundled buy through to bundled-buys without re-fetching the create transaction", async () => {
  const launchWithBundledBuy: DiscoveredLaunch = {
    ...LAUNCH,
    bundledBuy: {
      kind: "buy",
      mint: LAUNCH.mint,
      bondingCurve: LAUNCH.bondingCurve,
      user: "DevBuyer1111111111111111111111111111111111",
      amount: 1_000_000n,
    },
  };
  const rpc = {
    ...baseFakeRpc(),
    async getSignaturesForAddress(address: string) {
      // The create tx also touches the bonding curve, same as any other
      // early signature would — getTransaction on it should never be called.
      if (address === LAUNCH.bondingCurve) {
        return [{ signature: LAUNCH.signature, slot: 1, err: null, memo: null, blockTime: LAUNCH.createdAt }];
      }
      return [];
    },
    async getTransaction(signature: string) {
      if (signature === LAUNCH.signature) {
        throw new Error("should not re-fetch the create transaction for its own bundled buy");
      }
      return null;
    },
  };

  const score = await scoreLaunch(rpc, launchWithBundledBuy);
  const bundledBuys = score.signals.find((s) => s.name === "bundled-buys");

  assert.ok(bundledBuys);
  assert.ok(bundledBuys.reasons.some((r) => r.includes("1 early buyer")));
});

test("drops a signal that fails to fetch instead of failing the whole launch", async () => {
  const rpc = {
    ...baseFakeRpc(),
    async getAccountInfo() {
      throw new Error("RPC timeout");
    },
  };

  const score = await scoreLaunch(rpc, LAUNCH);
  const names = score.signals.map((s) => s.name).sort();
  assert.deepEqual(names, ["bundled-buys", "deployer-history", "holder-concentration"]);
});

test("carries the too-busy note from bundled-buys onto the score", async () => {
  const rpc = {
    ...baseFakeRpc(),
    async getSignaturesForAddress(address: string) {
      if (address !== LAUNCH.bondingCurve) return [];
      // One more early transaction than bundled-buys reads.
      return Array.from({ length: 21 }, (_, i) => ({
        signature: `early${i}`,
        slot: 1,
        err: null,
        memo: null,
        blockTime: LAUNCH.createdAt + 1,
      }));
    },
    async getTransaction() {
      return { meta: null, transaction: { message: { accountKeys: [] } } };
    },
  };

  const score = await scoreLaunch(rpc as unknown as Parameters<typeof scoreLaunch>[0], LAUNCH);

  assert.ok(!score.signals.some((s) => s.name === "bundled-buys"));
  assert.deepEqual(score.notes, {
    "bundled-buys": "too busy to check: 1 early transaction(s) not read",
  });
});

test("falls back to the curve ceiling when the largest-holder lookup fails", async () => {
  const out = 50_000_000_000_000n; // 5% of supply bought from the curve
  const real = 793_100_000_000_000n - out;
  const buf = Buffer.alloc(8 + 5 * 8 + 1 + 32 + 1);
  buf.writeBigUInt64LE(real + 279_900_000_000_000n, 8); // virtual_token_reserves
  buf.writeBigUInt64LE(real, 8 + 2 * 8); // real_token_reserves
  buf.writeBigUInt64LE(1_000_000_000_000_000n, 8 + 4 * 8); // token_total_supply
  const rpc = {
    ...baseFakeRpc(),
    async getAccountInfo() {
      const account = await baseFakeRpc().getAccountInfo();
      return { ...account, data: [buf.toString("base64"), "base64"] as [string, string] };
    },
    async getTokenLargestAccounts(): Promise<never> {
      throw new Error("429");
    },
  };

  const score = await scoreLaunch(rpc, LAUNCH);

  const holder = score.signals.find((s) => s.name === "holder-concentration");
  assert.equal(holder?.score, 5);
});

test("says why holder-concentration is missing when there is no list and no ceiling", async () => {
  const real = 793_100_000_000_000n - 412_000_000_000_000n; // 41.2% bought
  const buf = Buffer.alloc(8 + 5 * 8 + 1 + 32 + 1);
  buf.writeBigUInt64LE(real + 279_900_000_000_000n, 8); // virtual_token_reserves
  buf.writeBigUInt64LE(real, 8 + 2 * 8); // real_token_reserves
  buf.writeBigUInt64LE(1_000_000_000_000_000n, 8 + 4 * 8); // token_total_supply
  const rpc = {
    ...baseFakeRpc(),
    async getAccountInfo() {
      const account = await baseFakeRpc().getAccountInfo();
      return { ...account, data: [buf.toString("base64"), "base64"] as [string, string] };
    },
    async getTokenLargestAccounts(): Promise<never> {
      throw new Error("429");
    },
  };

  const score = await scoreLaunch(rpc, LAUNCH);

  assert.equal(score.signals.find((s) => s.name === "holder-concentration"), undefined);
  assert.equal(
    score.notes?.["holder-concentration"],
    "holder list unavailable; 41.2% of supply had left the bonding curve when scored",
  );
});
