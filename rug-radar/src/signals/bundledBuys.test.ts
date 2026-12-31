import assert from "node:assert/strict";
import { test } from "node:test";
import { scoreBundledBuys, TooBusyError } from "./bundledBuys.js";
import type { EarlyBuy } from "./bundledBuys.js";

function buy(buyer: string, fundedBy: string | null, secondsAfterLaunch: number): EarlyBuy {
  return { buyer, fundedBy, secondsAfterLaunch };
}

test("returns a zero score with a reason when there are no early buys", () => {
  const result = scoreBundledBuys({ earlyBuys: [] });
  assert.equal(result.score, 0);
  assert.match(result.reasons[0], /no early buys seen/);
});

test("scores high risk when most early buyers share one funding source", () => {
  const result = scoreBundledBuys({
    earlyBuys: [
      buy("buyerA", "funder1", 10),
      buy("buyerB", "funder1", 20),
      buy("buyerC", "funder1", 30),
      buy("buyerD", "funder2", 40),
    ],
  });
  assert.equal(result.score, 90);
  assert.match(result.reasons[0], /3 of 4 early buyers/);
});

test("scores moderate risk in the 30-50% band", () => {
  const result = scoreBundledBuys({
    earlyBuys: [
      buy("buyerA", "funder1", 10),
      buy("buyerB", "funder1", 20),
      buy("buyerC", "funder2", 30),
      buy("buyerD", "funder3", 40),
      buy("buyerE", "funder4", 50),
    ],
  });
  assert.equal(result.score, 55);
});

test("ignores buys outside the early window", () => {
  const result = scoreBundledBuys({
    earlyBuys: [
      buy("buyerA", "funder1", 10),
      buy("buyerB", "funder1", 20),
      buy("buyerC", "funder1", 9999), // outside default window
    ],
    windowSeconds: 300,
  });
  // Only 2 buys are early, both from funder1 -> high risk.
  assert.equal(result.score, 90);
  assert.match(result.reasons[0], /2 of 2 early buyers/);
});

test("a single buyer funded by a unique source is not a bundle", () => {
  const result = scoreBundledBuys({
    earlyBuys: [buy("buyerA", "funder1", 10), buy("buyerB", "funder2", 20)],
  });
  assert.equal(result.score, 0);
  assert.match(result.reasons[0], /no common funding source/);
});

test("buyers with no traceable funding source do not count toward a bundle", () => {
  const result = scoreBundledBuys({
    earlyBuys: [buy("buyerA", null, 10), buy("buyerB", null, 20), buy("buyerC", null, 30)],
  });
  assert.equal(result.score, 0);
  assert.match(result.reasons[0], /no common funding source/);
});

test("the same buyer address funded twice by the same source only counts once", () => {
  const result = scoreBundledBuys({
    earlyBuys: [
      buy("buyerA", "funder1", 10),
      buy("buyerA", "funder1", 15),
      buy("buyerB", "funder2", 20),
    ],
  });
  // distinct buyers: buyerA, buyerB -> largest bundle is 1 (funder1 has only buyerA)
  assert.equal(result.score, 0);
});

test("boundary: a buy exactly at the window edge still counts as early", () => {
  const result = scoreBundledBuys({
    earlyBuys: [buy("buyerA", "funder1", 300), buy("buyerB", "funder1", 50)],
  });
  // default window is 300s; secondsAfterLaunch === 300 should still be included.
  assert.equal(result.score, 90);
  assert.match(result.reasons[0], /2 of 2 early buyers/);
});

test("boundary: exactly 50% share counts as high risk", () => {
  const result = scoreBundledBuys({
    earlyBuys: [
      buy("buyerA", "funder1", 10),
      buy("buyerB", "funder1", 20),
      buy("buyerC", "funder2", 30),
      buy("buyerD", "funder3", 40),
    ],
  });
  assert.equal(result.score, 90);
  assert.match(result.reasons[0], /2 of 4 early buyers.*>= 50%/);
});

test("a buyer repeat-buying early does not dilute the share via buy-event count", () => {
  const result = scoreBundledBuys({
    earlyBuys: [
      buy("buyerA", "funder1", 10),
      buy("buyerA", "funder1", 11),
      buy("buyerA", "funder1", 12),
      buy("buyerA", "funder1", 13),
      buy("buyerA", "funder1", 14),
      buy("buyerB", "funder1", 20),
      buy("buyerC", "funder2", 30),
      buy("buyerD", "funder2", 40),
    ],
  });
  // 4 distinct buyers (A, B, C, D); 2 of them (A, B) share funder1 -> 50%,
  // not diluted down by buyerA's 5 separate early buy events.
  assert.equal(result.score, 90);
  assert.match(result.reasons[0], /2 of 4 early buyers.*>= 50%/);
});

test("boundary: exactly 30% share counts as moderate risk", () => {
  const result = scoreBundledBuys({
    earlyBuys: [
      buy("buyerA", "funder1", 10),
      buy("buyerB", "funder1", 20),
      buy("buyerC", "funder1", 30),
      buy("buyerD", "funder2", 40),
      buy("buyerE", "funder3", 50),
      buy("buyerF", "funder4", 60),
      buy("buyerG", "funder5", 70),
      buy("buyerH", "funder6", 80),
      buy("buyerI", "funder7", 90),
      buy("buyerJ", "funder8", 100),
    ],
  });
  assert.equal(result.score, 55);
  assert.match(result.reasons[0], /3 of 10 early buyers.*30-50%/);
});

test("throws on a low score when lookups failed", () => {
  assert.throws(
    () => scoreBundledBuys({ earlyBuys: [buy("buyerA", null, 10)], failedLookups: 1 }),
    /incomplete early buy data/,
  );
});

test("keeps a flagged bundle when lookups failed, and says it is approximate", () => {
  const result = scoreBundledBuys({
    earlyBuys: [buy("buyerA", "funder1", 10), buy("buyerB", "funder1", 20)],
    failedLookups: 1,
  });
  assert.equal(result.score, 90);
  assert.match(result.reasons[1], /approximate/);
});

test("drops a low score when the scan was truncated", () => {
  assert.throws(
    () => scoreBundledBuys({ earlyBuys: [], truncated: true }),
    /did not reach back to the launch/,
  );
});

test("drops a low score when early transactions were left unread", () => {
  assert.throws(
    () => scoreBundledBuys({ earlyBuys: [], unreadTransactions: 3 }),
    /3 later early transaction\(s\) not read/,
  );
});

test("a cut-short funding search drops a low score instead of reading as low risk", () => {
  assert.throws(
    () => scoreBundledBuys({ earlyBuys: [], cutShortFundingSearches: 2 }),
    /funding search stopped early for 2 buyer/,
  );
});

test("scoreBundledBuys: unread or cut-off history is reported as too busy", () => {
  for (const input of [{ unreadTransactions: 13 }, { truncated: true }]) {
    assert.throws(
      () => scoreBundledBuys({ earlyBuys: [], ...input }),
      (e) => e instanceof TooBusyError && e.pageNote.startsWith("too busy to check"),
    );
  }
  assert.throws(
    () => scoreBundledBuys({ earlyBuys: [], failedLookups: 1 }),
    (e) => !(e instanceof TooBusyError),
  );
});
