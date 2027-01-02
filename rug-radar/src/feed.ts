// In-memory live feed of recently scored launches, newest first. Bounded size
// so a long-running process doesn't grow this list forever.

import { RecentMints } from "./recentMints.js";
import type { LaunchScore } from "./types.js";

const DEFAULT_MAX_SIZE = 50;

export class LiveFeed {
  private launches: LaunchScore[] = [];
  private readonly mints = new Set<string>();
  private readonly failed = new RecentMints();

  constructor(private readonly maxSize: number = DEFAULT_MAX_SIZE) {}

  // Both the ws watcher and the poller backstop can discover the same mint;
  // callers should check this before fetching/scoring to avoid duplicate
  // work, not just duplicate feed entries.
  has(mint: string): boolean {
    return this.mints.has(mint);
  }

  // A launch with zero signals means every signal's fetch failed (e.g. the
  // scoring RPC rate-limited every call for it), not that it was verified
  // low-risk — combineSignals() can't tell "no data" apart from "score 0"
  // on its own, so that distinction has to be made here before it reaches
  // holders as a misleadingly clean "0" on the live page.
  add(score: LaunchScore, now: number = Date.now()): void {
    if (score.signals.length === 0) {
      console.error(`dropping launch ${score.mint}: every signal failed, nothing to show`);
      if (!this.mints.has(score.mint)) this.failed.add(score.mint, now);
      return;
    }
    if (this.mints.has(score.mint)) return;
    this.failed.delete(score.mint);
    this.mints.add(score.mint);
    this.launches.unshift(score);
    if (this.launches.length > this.maxSize) {
      const dropped = this.launches.pop();
      if (dropped) this.mints.delete(dropped.mint);
    }
  }

  // Launches dropped for having no signals in the last 10 minutes and not
  // added since.
  failedCount(now: number = Date.now()): number {
    return this.failed.count(now);
  }

  list(): LaunchScore[] {
    return this.launches;
  }

  get(mint: string): LaunchScore | undefined {
    return this.launches.find((l) => l.mint === mint);
  }

  // Replaces an already-added entry's score/signals in place (same position
  // in the list), rather than appending a duplicate. Used when a later
  // signal re-score (see rescore.ts) should update a launch already in the
  // feed. No-op if the mint isn't present (e.g. it already aged out).
  update(score: LaunchScore): void {
    const index = this.launches.findIndex((l) => l.mint === score.mint);
    if (index !== -1) this.launches[index] = score;
  }
}
