import test from "node:test";
import assert from "node:assert/strict";
import { withFastTransactions } from "./fallbackRpc.js";
import type { PipelineRpc } from "./pipeline.js";
import type { ParsedTransaction } from "./rpc.js";

const tx = (slot: number) => ({ slot }) as ParsedTransaction;

function scoringRpc(getTransaction: PipelineRpc["getTransaction"]): PipelineRpc {
  const unused = async (): Promise<never> => {
    throw new Error("unused");
  };
  return {
    getTokenSupply: unused,
    getTokenLargestAccounts: unused,
    getAccountInfo: unused,
    getMultipleAccounts: unused,
    getSignaturesForAddress: unused,
    getTransaction,
  };
}

test("uses the fast endpoint's transaction without touching the scoring RPC", async () => {
  let scoringCalls = 0;
  const rpc = withFastTransactions(
    { getTransaction: async () => tx(1), getSignaturesForAddress: async () => [] },
    scoringRpc(async () => {
      scoringCalls++;
      return tx(2);
    }),
  );
  assert.equal((await rpc.getTransaction("sig"))?.slot, 1);
  assert.equal(scoringCalls, 0);
});

test("falls back when the fast endpoint returns null (old history)", async () => {
  const rpc = withFastTransactions(
    { getTransaction: async () => null, getSignaturesForAddress: async () => [] },
    scoringRpc(async () => tx(2)),
  );
  assert.equal((await rpc.getTransaction("sig"))?.slot, 2);
});

test("falls back when the fast endpoint fails", async () => {
  const rpc = withFastTransactions(
    {
      getTransaction: async () => {
        throw new Error("429");
      },
      getSignaturesForAddress: async () => [],
    },
    scoringRpc(async () => tx(2)),
  );
  assert.equal((await rpc.getTransaction("sig"))?.slot, 2);
});

test("a scoring RPC failure still throws, so signals can mark data incomplete", async () => {
  const rpc = withFastTransactions(
    { getTransaction: async () => null, getSignaturesForAddress: async () => [] },
    scoringRpc(async () => {
      throw new Error("RPC HTTP error 429");
    }),
  );
  await assert.rejects(rpc.getTransaction("sig"), /429/);
});
