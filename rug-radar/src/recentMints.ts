// Mints seen in a recent time window. Kept by mint so a launch reported twice
// (both discovery paths can see it) counts once.

export const RECENT_WINDOW_MS = 10 * 60_000;

export class RecentMints {
  // mint -> when it was last recorded, oldest first.
  private readonly seen = new Map<string, number>();

  add(mint: string, now: number = Date.now()): void {
    this.prune(now);
    this.seen.delete(mint);
    this.seen.set(mint, now);
  }

  delete(mint: string): void {
    this.seen.delete(mint);
  }

  count(now: number = Date.now()): number {
    this.prune(now);
    return this.seen.size;
  }

  private prune(now: number): void {
    for (const [mint, at] of this.seen) {
      if (now - at < RECENT_WINDOW_MS) break;
      this.seen.delete(mint);
    }
  }
}
