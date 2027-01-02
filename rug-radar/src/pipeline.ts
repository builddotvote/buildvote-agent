// Turns one discovered launch into a full LaunchScore: fetches each signal's
// input from the public RPC, scores it, and combines the results. A signal
// whose data isn't available yet (e.g. too early for holder data to settle)
// is dropped rather than failing the whole launch.

import { fetchDeployerHistoryInput } from "./data/deployerHistory.js";
import { fetchBundledBuysInput } from "./data/bundledBuys.js";
import { fetchHolderConcentrationInput } from "./data/holderConcentration.js";
import { fetchLiquidityInput } from "./data/liquidity.js";
import { fetchBondingCurveAccount } from "./data/bondingCurve.js";
import { scoreDeployerHistory } from "./signals/deployerHistory.js";
import { scoreBundledBuys, TooBusyError } from "./signals/bundledBuys.js";
import { scoreHolderConcentration, scoreHolderConcentrationCeiling, holderListMissingNote } from "./signals/holderConcentration.js";
import { scoreLiquidity } from "./signals/liquidity.js";
import { combineSignals } from "./scorer.js";
import { KNOWN_PROGRAM_ACCOUNT_ADDRESSES } from "./knownAccounts.js";
import type { SolanaRpcClient } from "./rpc.js";
import type { DiscoveredLaunch } from "./discovery.js";
import type { DeployerIndex } from "./deployerIndex.js";
import type { LaunchScore, SignalResult } from "./types.js";

export type PipelineRpc = Pick<
  SolanaRpcClient,
  | "getTokenSupply"
  | "getTokenLargestAccounts"
  | "getAccountInfo"
  | "getMultipleAccounts"
  | "getSignaturesForAddress"
  | "getTransaction"
> & {
  // See data/bundledBuys.ts: the listing must be checked before it is trusted.
  getFallbackSignatures?: SolanaRpcClient["getSignaturesForAddress"];
};

export async function scoreLaunch(
  rpc: PipelineRpc,
  launch: DiscoveredLaunch,
  deployerIndex?: DeployerIndex,
): Promise<LaunchScore> {
  // Record before use so a deployer's current launch is visible to the next
  // one scored for the same deployer; getPriorLaunches excludes it here via
  // excludeMint, so recording first vs. after doesn't change this call's result.
  deployerIndex?.record(launch);
  const observedPriorLaunches = deployerIndex?.getPriorLaunches(launch.deployer, launch.mint) ?? [];

  // Fetched once and shared with both liquidity and holder-concentration
  // below: holder-concentration needs only tokenTotalSupply from it, which
  // saves a separate getTokenSupply call against the rate-limited scoring
  // RPC (one less call per launch scored). Each signal still falls back to
  // fetching its own copy if this fails, so one shared-fetch failure here
  // doesn't take either signal down by itself.
  const curve = await fetchBondingCurveAccount(rpc, launch.bondingCurve).catch(() => undefined);

  const notes: Record<string, string> = {};
  const safeSignal = async (
    name: string,
    run: () => Promise<SignalResult>,
  ): Promise<SignalResult | null> => {
    try {
      return await run();
    } catch (err) {
      console.error(`signal ${name} failed for this launch:`, err instanceof Error ? err.message : err);
      if (err instanceof TooBusyError) notes[name] = err.pageNote;
      return null;
    }
  };

  const results = await Promise.all([
    safeSignal("deployer-history", async () => {
      const history = await fetchDeployerHistoryInput(rpc, launch.deployer, launch.mint, {
        observedPriorLaunches,
        createSignature: launch.signature,
      });
      return scoreDeployerHistory({ deployer: launch.deployer, ...history });
    }),
    safeSignal("bundled-buys", async () => {
      const input = await fetchBundledBuysInput(
        rpc,
        launch.mint,
        launch.bondingCurve,
        launch.createdAt,
        {
          knownBundledBuy: launch.bundledBuy
            ? { buyer: launch.bundledBuy.user, signature: launch.signature }
            : undefined,
          createSignature: launch.signature,
        },
      );
      return scoreBundledBuys(input);
    }),
    safeSignal("holder-concentration", async () => {
      let input;
      try {
        input = await fetchHolderConcentrationInput(
          rpc,
          launch.mint,
          [launch.bondingCurve, ...KNOWN_PROGRAM_ACCOUNT_ADDRESSES],
          curve?.tokenTotalSupply,
        );
      } catch (err) {
        const ceiling = curve && scoreHolderConcentrationCeiling(curve);
        if (ceiling) return ceiling;
        notes["holder-concentration"] = holderListMissingNote(curve);
        throw err;
      }
      return scoreHolderConcentration(input);
    }),
    safeSignal("liquidity", async () => {
      const input = await fetchLiquidityInput(rpc, launch.bondingCurve, curve);
      return scoreLiquidity(input);
    }),
  ]);

  const signals = results.filter((s): s is SignalResult => s !== null);
  const score = combineSignals(launch.mint, signals);
  return Object.keys(notes).length > 0 ? { ...score, notes } : score;
}
