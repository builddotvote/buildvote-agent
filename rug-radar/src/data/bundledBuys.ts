import { safeGetTransaction } from "../rpc.js";
import type { ParsedTransaction, SolanaRpcClient } from "../rpc.js";
import type { BundledBuysInput } from "../signals/bundledBuys.js";

type BuysFetcher = Pick<SolanaRpcClient, "getSignaturesForAddress" | "getTransaction"> & {
  // A second endpoint's listing, only used for the bonding curve.
  getFallbackSignatures?: SolanaRpcClient["getSignaturesForAddress"];
};

export interface FetchBundledBuysOptions {
  windowSeconds?: number;
  // How many of the earliest in-window bonding-curve transactions to read.
  signatureLimit?: number;
  // How many of each buyer's own oldest transactions to read while looking for
  // their funding source.
  fundingLookupLimit?: number;
  // How many signatures to list for the bonding curve (looking for the launch)
  // and for each buyer (looking for their first transactions).
  // One RPC call whatever the size, so it defaults to the RPC maximum.
  scanLimit?: number;
  // The dev's own bundled buy, already decoded from the create transaction
  // (see discovery.ts's DiscoveredLaunch.bundledBuy) at no extra RPC cost.
  // When set, its signature is excluded from the bonding-curve scan below
  // and it's added to the result directly instead — without this, the scan
  // re-discovers the exact same signature (the create tx also touches the
  // bonding curve account) and pays a second getTransaction call just to
  // re-derive a buyer address this process already knows for free.
  knownBundledBuy?: { buyer: string; signature: string };
  // Signature of the create transaction. Nothing on the curve is older, so
  // seeing it in the scan means the history was read all the way to launch.
  createSignature?: string;
}

const DEFAULT_WINDOW_SECONDS = 300;
// Lowered from 50 (session 41): live-measured across 12 real launches, the
// outer bonding-curve scan itself reaches up toward this cap for any mint
// with real trading activity by the time it's scored (observed 20, 25, and
// a full 50/50 in the same run), and each of those launches' concurrent
// getTransaction resolves against the official scoring endpoint hit HTTP 429
// on 648 of 658 calls (98.5%) — worse than session 40's single-launch
// measurement for this same signal (25/28, 89%). A smaller cap doesn't fix
// the endpoint's throughput ceiling, but it bounds how many requests one
// launch throws at an already-saturated endpoint, the same tradeoff session
// 40 made for deployer-history's retroactive scan.
const DEFAULT_SIGNATURE_LIMIT = 20;
const DEFAULT_SCAN_LIMIT = 1000;
// A wallet can't send anything before it has SOL, so its funding is almost
// always in its first transaction. A deeper search cost up to 20 lookups per
// buyer (400 per launch) on a lane paced at one getTransaction per 2s.
const DEFAULT_FUNDING_LOOKUP_LIMIT = 3;

export async function fetchBundledBuysInput(
  rpc: BuysFetcher,
  mint: string,
  bondingCurveAddress: string,
  launchTimestampSec: number,
  options: FetchBundledBuysOptions = {},
): Promise<BundledBuysInput> {
  const windowSeconds = options.windowSeconds ?? DEFAULT_WINDOW_SECONDS;
  const signatureLimit = options.signatureLimit ?? DEFAULT_SIGNATURE_LIMIT;
  const scanLimit = options.scanLimit ?? DEFAULT_SCAN_LIMIT;
  const fundingLookupLimit = options.fundingLookupLimit ?? DEFAULT_FUNDING_LOOKUP_LIMIT;
  const knownBundledBuy = options.knownBundledBuy;

  const signatures = await listCurveSignatures(
    rpc,
    bondingCurveAddress,
    scanLimit,
    options.createSignature,
  );
  // A full page that doesn't reach back to the launch means older transactions,
  // possibly the earliest buys, were cut off by scanLimit.
  const oldest = signatures[signatures.length - 1];
  const truncated =
    signatures.length >= scanLimit &&
    !signatures.some((sig) => sig.signature === options.createSignature) &&
    (oldest?.blockTime ?? launchTimestampSec) >= launchTimestampSec;
  const inWindow = signatures.filter((sig) => {
    // A failed transaction moves no tokens, so it isn't worth a lookup.
    if (sig.err !== null) return false;
    if (knownBundledBuy && sig.signature === knownBundledBuy.signature) return false;
    if (sig.blockTime === null) return false;
    const delta = sig.blockTime - launchTimestampSec;
    return delta >= 0 && delta <= windowSeconds;
  });
  // Newest-first, so the end of the list holds the earliest buys.
  const early = inWindow.slice(-signatureLimit);
  const unreadTransactions = inWindow.length - early.length;

  // Resolve every early signature's transaction concurrently rather than one
  // at a time: the RPC client (rpc.ts) already caps in-flight requests at its
  // own maxConcurrent, so firing these together lets it keep that many slots
  // busy instead of a backoff delay on signature N blocking signature N+1
  // from even starting (confirmed live — see README's "Known limitations").
  let failedLookups = 0;
  const resolved = await Promise.all(
    early.map(async (sig) => {
      const tx = await safeGetTransaction(rpc, sig.signature);
      if (!tx) {
        failedLookups++;
        return null;
      }
      const buyer = findTokenReceiver(tx, mint, bondingCurveAddress);
      if (!buyer) return null;
      return { buyer, secondsAfterLaunch: (sig.blockTime as number) - launchTimestampSec };
    }),
  );
  const found = resolved.filter((r): r is NonNullable<typeof r> => r !== null);
  if (knownBundledBuy) {
    found.push({ buyer: knownBundledBuy.buyer, secondsAfterLaunch: 0 });
  }

  // Look up each distinct buyer's funding source once, also concurrently,
  // instead of per-occurrence — same dedup intent as the old fundingCache,
  // just resolved as one parallel batch rather than built up sequentially.
  const uniqueBuyers = [...new Set(found.map((f) => f.buyer))];
  let cutShortFundingSearches = 0;
  const fundingEntries = await Promise.all(
    uniqueBuyers.map(async (buyer): Promise<[string, string | null]> => [
      buyer,
      await findFundingSource(
        rpc,
        buyer,
        fundingLookupLimit,
        scanLimit,
        () => failedLookups++,
        () => cutShortFundingSearches++,
      ),
    ]),
  );
  const fundingMap = new Map(fundingEntries);

  return {
    earlyBuys: found.map((f) => ({
      buyer: f.buyer,
      fundedBy: fundingMap.get(f.buyer) ?? null,
      secondsAfterLaunch: f.secondsAfterLaunch,
    })),
    failedLookups,
    truncated,
    unreadTransactions,
    cutShortFundingSearches,
    windowSeconds,
  };
}

// If the scoring RPC can't list the curve (usually HTTP 429), ask the fallback.
// Its answer is used only if it contains the create transaction: a listing that
// doesn't reach back to the launch could hide the earliest buys and read as low
// risk. Otherwise the original error stands and the signal is dropped.
async function listCurveSignatures(
  rpc: BuysFetcher,
  address: string,
  limit: number,
  createSignature: string | undefined,
) {
  try {
    return await rpc.getSignaturesForAddress(address, limit);
  } catch (err) {
    if (!rpc.getFallbackSignatures || !createSignature) throw err;
    const listing = await rpc.getFallbackSignatures(address, limit).catch(() => null);
    if (!listing?.some((sig) => sig.signature === createSignature)) throw err;
    return listing;
  }
}

// The buyer is whichever owner's balance of `mint` went up in this
// transaction. Excludes the bonding curve's own balance: a sell sends tokens
// back to the curve, which is exactly as much an "increase" as a real buy,
// but the curve isn't a buyer — confirmed live (session 103) by scanning a
// real bonding curve's recent signatures and finding "Sell" transactions
// reported back as bundled buys with the curve's own address as the buyer
// (and a nonsense "funding source" looked up for it as a result).
function findTokenReceiver(
  tx: ParsedTransaction,
  mint: string,
  bondingCurveAddress: string,
): string | null {
  const pre = tx.meta?.preTokenBalances ?? [];
  const post = tx.meta?.postTokenBalances ?? [];

  for (const entry of post) {
    if (entry.mint !== mint || !entry.owner || entry.owner === bondingCurveAddress) continue;
    const preEntry = pre.find((e) => e.accountIndex === entry.accountIndex);
    const preAmount = preEntry ? BigInt(preEntry.uiTokenAmount.amount) : 0n;
    const postAmount = BigInt(entry.uiTokenAmount.amount);
    if (postAmount > preAmount) {
      return entry.owner;
    }
  }
  return null;
}

// Walk the buyer's oldest transactions (at most lookupLimit of them) oldest
// to newest, and return who sent them SOL in the first one that actually
// funded them — a rough proxy for "who funded this wallet".
//
// A wallet whose history fills the whole listing is reported as unknown: its
// first transactions were cut off, and a later incoming transfer (e.g. sale
// proceeds) is not who funded it.
//
// Checks several signatures, not just the single oldest one:
// confirmed live (session 39) that the wallet's oldest visible transaction is
// often not a funding transfer at all (e.g. a failed tx, or other activity
// that happens to be older than the real funding event but still within
// lookupLimit) while a real funding transfer sits a few signatures later.
// Checking only the oldest signature was the majority cause of "unknown"
// funding sources measured in session 37 — not the limit being too
// small, a real logic bug. Stops at the first match, so the common case (a
// freshly-created wallet funded then immediately used) still costs one call.
async function findFundingSource(
  rpc: BuysFetcher,
  buyer: string,
  lookupLimit: number,
  scanLimit: number,
  onFailedLookup: () => void,
  onCutShort: () => void,
): Promise<string | null> {
  // One buyer's rate-limited listing must not throw away what was found for
  // the others, so it counts as a failed lookup like a missing transaction.
  const history = await rpc.getSignaturesForAddress(buyer, scanLimit).catch(() => null);
  if (!history) {
    onFailedLookup();
    return null;
  }
  if (history.length >= scanLimit) return null;
  // A failed transaction transfers nothing.
  const successful = history.filter((s) => s.err === null);
  const signatures = successful.slice(-lookupLimit);

  // getSignaturesForAddress returns newest-first; walk from the end (oldest)
  // forward so the earliest funding event wins over a later, unrelated one.
  for (let i = signatures.length - 1; i >= 0; i--) {
    const tx = await safeGetTransaction(rpc, signatures[i].signature);
    if (!tx) {
      onFailedLookup();
      continue;
    }
    const sender = findSolSender(tx, buyer);
    if (sender) return sender;
  }
  if (successful.length > signatures.length) onCutShort();
  return null;
}

// The sender is whichever other account's lamport balance dropped the most
// while the recipient's balance rose, in a transaction touching both.
function findSolSender(tx: ParsedTransaction, recipient: string): string | null {
  const keys = tx.transaction.message.accountKeys;
  const preBalances = tx.meta?.preBalances;
  const postBalances = tx.meta?.postBalances;
  if (!preBalances || !postBalances) return null;

  const recipientIndex = keys.findIndex((k) => k.pubkey === recipient);
  if (recipientIndex === -1) return null;
  if (postBalances[recipientIndex] <= preBalances[recipientIndex]) return null;

  let senderIndex = -1;
  let largestDecrease = 0n;
  for (let i = 0; i < keys.length; i++) {
    if (i === recipientIndex) continue;
    const decrease = BigInt(preBalances[i]) - BigInt(postBalances[i]);
    if (decrease > largestDecrease) {
      largestDecrease = decrease;
      senderIndex = i;
    }
  }

  return senderIndex === -1 ? null : keys[senderIndex].pubkey;
}
