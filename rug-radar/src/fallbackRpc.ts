// Sends scoring's getTransaction calls to a faster endpoint first, falling back
// to the scoring RPC. The scoring RPC allows only about one getTransaction per
// 2s, which limits how many launches get scored.
//
// The fallback on null is required, not an optimisation: live-checked, the
// default discovery endpoint returns null (no error) for transactions about 3
// days old and older. Taking that null as final would hide old deployer
// launches and funding transfers, making a launch look safer than it is.

import type { PipelineRpc } from "./pipeline.js";

export function withFastTransactions(
  fast: Pick<PipelineRpc, "getTransaction" | "getSignaturesForAddress">,
  scoring: PipelineRpc,
): PipelineRpc {
  return {
    getTokenSupply: (mint) => scoring.getTokenSupply(mint),
    getTokenLargestAccounts: (mint) => scoring.getTokenLargestAccounts(mint),
    getAccountInfo: (address, encoding) => scoring.getAccountInfo(address, encoding),
    getMultipleAccounts: (addresses) => scoring.getMultipleAccounts(addresses),
    getSignaturesForAddress: (address, limit, until) =>
      scoring.getSignaturesForAddress(address, limit, until),
    // Not a silent fallback: only bundled-buys calls it, and it verifies the
    // result. Deployer and funder history can't be verified this way.
    getFallbackSignatures: (address, limit, until) =>
      fast.getSignaturesForAddress(address, limit, until),
    getTransaction: async (signature) => {
      const tx = await fast.getTransaction(signature).catch(() => null);
      return tx ?? scoring.getTransaction(signature);
    },
  };
}
