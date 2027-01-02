import type { SignalResult } from "../types.js";
import type { BondingCurveAccount } from "../pumpfun.js";

export interface HolderBalance {
  address: string;
  amount: bigint;
}

export interface HolderConcentrationInput {
  totalSupply: bigint;
  // Largest holder accounts for the mint (as returned by getTokenLargestAccounts).
  holders: HolderBalance[];
  // Addresses to leave out before ranking, e.g. the bonding curve account and
  // known program accounts (see knownAccounts.ts) — they aren't real holders.
  excludedAddresses: string[];
}

const HIGH_RISK_SHARE = 0.5;
const MODERATE_RISK_SHARE = 0.3;

// A standard pump.fun curve: 1B supply (6 decimals), 793.1M of it sellable by
// the curve, and virtual reserves 279.9M above the real ones.
const STANDARD_SUPPLY = 1_000_000_000_000_000n;
const STANDARD_SELLABLE = 793_100_000_000_000n;
const STANDARD_VIRTUAL_OFFSET = 279_900_000_000_000n;

// How many tokens have left the bonding curve, which is the most that wallets
// can hold between them. Null when that can't be relied on: migrated, mayhem
// mode (extra supply), or reserves that don't match a standard curve.
export function tokensOutOfCurve(curve: BondingCurveAccount): bigint | null {
  if (curve.complete || curve.isMayhemMode !== false) return null;
  if (curve.tokenTotalSupply !== STANDARD_SUPPLY) return null;
  if (curve.virtualTokenReserves - curve.realTokenReserves !== STANDARD_VIRTUAL_OFFSET) return null;
  const out = STANDARD_SELLABLE - curve.realTokenReserves;
  return out < 0n ? null : out;
}

// For when the largest-holder lookup fails: if little has left the curve, the
// top holders can't hold more than that. Scores the ceiling itself, so it
// never reads as safer than the truth. Null when the ceiling is 30% or more,
// since that says nothing about how concentrated the holders are.
export function scoreHolderConcentrationCeiling(curve: BondingCurveAccount): SignalResult | null {
  const out = tokensOutOfCurve(curve);
  if (out === null) return null;
  const share = Number(out) / Number(curve.tokenTotalSupply);
  if (share >= MODERATE_RISK_SHARE) return null;
  return {
    name: "holder-concentration",
    score: Math.ceil(share * 100),
    reasons: [
      `at most ${(share * 100).toFixed(1)}% of supply has left the bonding curve, so top holders hold no more than that (ceiling; holder list unavailable)`,
    ],
  };
}

// Shown on the page when there is no holder signal at all.
export function holderListMissingNote(curve: BondingCurveAccount | undefined): string {
  const out = curve ? tokensOutOfCurve(curve) : null;
  if (!curve || out === null) return "holder list unavailable";
  const share = Number(out) / Number(curve.tokenTotalSupply);
  return `holder list unavailable; ${(share * 100).toFixed(1)}% of supply had left the bonding curve when scored`;
}

// For a holder list built from observed trades, which may have missed buyers.
// Worst case, one unseen wallet holds everything not accounted for. Returns
// null if that could put the launch in a higher risk band than what was seen.
export function scoreObservedHolders(
  curve: BondingCurveAccount,
  holders: HolderBalance[],
): SignalResult | null {
  const seen = scoreHolderConcentration({
    totalSupply: curve.tokenTotalSupply,
    holders,
    excludedAddresses: [],
  });
  const out = tokensOutOfCurve(curve);
  const accounted = holders.reduce((sum, h) => sum + h.amount, 0n);
  if (out !== null && accounted >= out) return seen;

  // 90 is the top band: unseen buyers could not make it worse.
  if (seen.score >= 90) return seen;
  if (out === null) return null;

  const top10 = holders
    .map((h) => h.amount)
    .sort((a, b) => (a < b ? 1 : a > b ? -1 : 0))
    .slice(0, 10)
    .reduce((sum, a) => sum + a, 0n);
  const supply = Number(curve.tokenTotalSupply);
  const low = Number(top10) / supply;
  const high = Number(top10 + out - accounted) / supply;
  const band = (share: number) => (share >= HIGH_RISK_SHARE ? 2 : share >= MODERATE_RISK_SHARE ? 1 : 0);
  if (band(low) !== band(high)) return null;

  return {
    name: "holder-concentration",
    score: band(high) === 0 ? Math.ceil(high * 100) : seen.score,
    reasons: [
      `top holders hold between ${(low * 100).toFixed(1)}% and ${(high * 100).toFixed(1)}% of supply (not every buyer was seen)`,
    ],
  };
}

export function scoreHolderConcentration(input: HolderConcentrationInput): SignalResult {
  if (input.totalSupply <= 0n) {
    // Not a 0 score: that would read as "safe". Throwing drops the signal.
    throw new Error("total supply is zero or unknown, cannot assess concentration");
  }

  const excluded = new Set(input.excludedAddresses);
  const eligible = input.holders
    .filter((h) => !excluded.has(h.address))
    .slice()
    .sort((a, b) => (a.amount < b.amount ? 1 : a.amount > b.amount ? -1 : 0));
  const top10 = eligible.slice(0, 10);

  const top10Total = top10.reduce((sum, h) => sum + h.amount, 0n);
  const share = Number(top10Total) / Number(input.totalSupply);
  const sharePct = (share * 100).toFixed(1);
  const label = `top ${top10.length} non-program holder${top10.length === 1 ? "" : "s"} hold ${sharePct}% of supply`;

  if (share >= HIGH_RISK_SHARE) {
    return { name: "holder-concentration", score: 90, reasons: [`${label} (>= 50%)`] };
  }
  if (share >= MODERATE_RISK_SHARE) {
    return { name: "holder-concentration", score: 55, reasons: [`${label} (30-50%)`] };
  }
  return {
    name: "holder-concentration",
    score: Math.round(share * 100),
    reasons: [label],
  };
}
