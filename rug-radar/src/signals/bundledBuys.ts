import type { SignalResult } from "../types.js";

export interface EarlyBuy {
  buyer: string;
  // The wallet that funded this buyer's first SOL shortly before the buy,
  // or null if no funding source could be traced.
  fundedBy: string | null;
  secondsAfterLaunch: number;
}

export interface BundledBuysInput {
  earlyBuys: EarlyBuy[];
  // Only buys within this many seconds of launch count as "early". Default 5 minutes.
  windowSeconds?: number;
  // Transaction lookups that failed while collecting earlyBuys (early buys
  // themselves or their funding sources). Above 0 means the data has gaps.
  failedLookups?: number;
  // True when the transaction scan stopped before reaching the launch, so the
  // earliest buys were never read.
  truncated?: boolean;
  // Transactions inside the window that were listed but not read (read cap).
  unreadTransactions?: number;
  // Buyers with no funding source found before the lookup cap, although they
  // had more transactions.
  cutShortFundingSearches?: number;
}

const DEFAULT_WINDOW_SECONDS = 300;
const HIGH_RISK_SHARE = 0.5;
const MODERATE_RISK_SHARE = 0.3;
const MIN_BUNDLE_SIZE = 2;
const FLAGGED_SCORE = 55;

// Thrown instead of a plain Error when the signal is dropped because the launch
// had more transactions than were read, so the page can say so.
export class TooBusyError extends Error {
  constructor(
    message: string,
    readonly pageNote: string,
  ) {
    super(message);
  }
}

// With gaps in the data a bundle that was found is still worth reporting, but
// a low score could just mean the evidence is in what we couldn't read. Throw
// in that case so pipeline.ts drops the signal and the score shows as partial.
export function scoreBundledBuys(input: BundledBuysInput): SignalResult {
  const result = scoreEarlyBuys(input);
  const gaps: string[] = [];
  const failed = input.failedLookups ?? 0;
  if (failed > 0) gaps.push(`${failed} transaction lookup(s) failed`);
  if (input.truncated) gaps.push("the scan did not reach back to the launch");
  const unread = input.unreadTransactions ?? 0;
  if (unread > 0) gaps.push(`${unread} later early transaction(s) not read`);
  const cutShort = input.cutShortFundingSearches ?? 0;
  if (cutShort > 0) gaps.push(`funding search stopped early for ${cutShort} buyer(s)`);
  if (gaps.length === 0) return result;
  if (result.score < FLAGGED_SCORE) {
    const message = `incomplete early buy data: ${gaps.join("; ")}`;
    if (input.truncated) {
      throw new TooBusyError(message, "too busy to check: could not read back to the launch");
    }
    if (unread > 0) {
      throw new TooBusyError(message, `too busy to check: ${unread} early transaction(s) not read`);
    }
    throw new Error(message);
  }
  return {
    ...result,
    reasons: [...result.reasons, `${gaps.join("; ")}, so the share is approximate`],
  };
}

function scoreEarlyBuys(input: BundledBuysInput): SignalResult {
  const windowSeconds = input.windowSeconds ?? DEFAULT_WINDOW_SECONDS;
  const early = input.earlyBuys.filter((b) => b.secondsAfterLaunch <= windowSeconds);

  if (early.length === 0) {
    return {
      name: "bundled-buys",
      score: 0,
      reasons: ["no early buys seen"],
    };
  }

  // Distinct buyers, not buy events: a single wallet buying early more than
  // once must not inflate the denominator below (that would let a bundled
  // wallet dilute its own detected share just by repeat-buying small amounts).
  const uniqueBuyerCount = new Set(early.map((b) => b.buyer)).size;

  const bySource = new Map<string, Set<string>>();
  for (const buy of early) {
    if (!buy.fundedBy) continue;
    const buyers = bySource.get(buy.fundedBy) ?? new Set<string>();
    buyers.add(buy.buyer);
    bySource.set(buy.fundedBy, buyers);
  }

  let largestSource: string | null = null;
  let largestCount = 0;
  for (const [source, buyers] of bySource) {
    if (buyers.size > largestCount) {
      largestCount = buyers.size;
      largestSource = source;
    }
  }

  if (!largestSource || largestCount < MIN_BUNDLE_SIZE) {
    return {
      name: "bundled-buys",
      score: 0,
      reasons: [`no common funding source among ${uniqueBuyerCount} early buyer(s)`],
    };
  }

  const share = largestCount / uniqueBuyerCount;
  const sharePct = (share * 100).toFixed(1);
  const label = `${largestCount} of ${uniqueBuyerCount} early buyers were funded from one wallet (${sharePct}%) within ${windowSeconds}s of launch`;

  if (share >= HIGH_RISK_SHARE) {
    return { name: "bundled-buys", score: 90, reasons: [`${label} (>= 50%)`] };
  }
  if (share >= MODERATE_RISK_SHARE) {
    return { name: "bundled-buys", score: 55, reasons: [`${label} (30-50%)`] };
  }
  return {
    name: "bundled-buys",
    score: Math.round(share * 100),
    reasons: [label],
  };
}
