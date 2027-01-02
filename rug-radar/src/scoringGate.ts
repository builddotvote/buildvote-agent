// Caps how many launches can be scoring at once. A launch beyond the cap is
// dropped, not queued — queuing would just grow an unbounded backlog against
// a rate-limited scoring RPC (confirmed live, session 20: with no cap, a
// burst of launches from the websocket watcher all started scoring at once,
// all contending for the scoring client's maxConcurrent:2 HTTP slots, and
// none completed within a 100s window). The live feed already tolerates a
// missed launch, so dropping is a safe failure mode here.
import { RecentMints } from "./recentMints.js";

export { RECENT_WINDOW_MS as SKIPPED_WINDOW_MS } from "./recentMints.js";

export class ScoringGate {
  private inFlight = 0;
  private readonly skipped = new RecentMints();

  constructor(private readonly maxConcurrent: number) {}

  // Returns true if the caller should proceed with scoring (a slot was
  // reserved); false if the gate is full and this launch should be skipped.
  // Every true result must be paired with a later release() call.
  tryAcquire(mint?: string, now: number = Date.now()): boolean {
    if (this.inFlight >= this.maxConcurrent) {
      if (mint !== undefined) this.skipped.add(mint, now);
      return false;
    }
    if (mint !== undefined) this.skipped.delete(mint);
    this.inFlight++;
    return true;
  }

  release(): void {
    this.inFlight--;
  }

  // Launches turned away in the last SKIPPED_WINDOW_MS and not scored since.
  skippedCount(now: number = Date.now()): number {
    return this.skipped.count(now);
  }
}
