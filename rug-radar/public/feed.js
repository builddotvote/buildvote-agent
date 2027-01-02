// Client-side rendering for the live feed page (index.html). A plain ES
// module, not compiled from TypeScript — served as-is to the browser, and
// imported directly by feed.test.ts for offline unit tests (see server.ts /
// requestHandler.ts for how it's served, same injected-reader pattern as
// index.html).

export function scoreClass(score) {
  if (score >= 70) return "high";
  if (score >= 40) return "medium";
  return "low";
}

// The four signals the scorer combines (see src/scorer.ts). pipeline.ts drops
// a signal whose data fetch failed, so the score only averages the rest.
const EXPECTED_SIGNALS = ["deployer-history", "bundled-buys", "holder-concentration", "liquidity"];

// Says so next to the number when the score is missing checks, so a partial
// score doesn't read as a full one.
function renderMissing(signals, notes = {}) {
  const present = new Set(signals.map((s) => s.name));
  const missing = EXPECTED_SIGNALS.filter((name) => !present.has(name));
  if (missing.length === 0) return "";
  const checked = EXPECTED_SIGNALS.length - missing.length;
  const names = missing.map((name) => (notes[name] ? `${name} (${notes[name]})` : name));
  return `<div class="partial">Partial score: ${checked} of ${EXPECTED_SIGNALS.length} signals checked. No data for: ${names.join(", ")}.</div>`;
}

// With no signals at all the combined score is 0, which would look "safe".
function renderScore(launch) {
  if (launch.signals.length === 0) return `<span class="score unknown">?</span>`;
  return `<span class="score ${scoreClass(launch.score)}">${launch.score}</span>`;
}

// The feed only lists launches that were scored. Says how many were not, so
// it doesn't read as every new launch.
export function skippedNotice(skipped, failed) {
  const parts = [];
  if (skipped) parts.push(`${skipped} because scoring was busy`);
  if (failed) parts.push(`${failed} because every check failed`);
  if (parts.length === 0) return "";
  const total = (skipped || 0) + (failed || 0);
  const what = total === 1 ? "1 launch was" : `${total} launches were`;
  return `${what} not scored in the last 10 minutes: ${parts.join(", ")}. Missing from this list does not mean safe.`;
}

export function renderLaunch(launch) {
  const signalsHtml = launch.signals
    .map(
      (s) => `
        <div class="signal">
          <span class="signal-name">${s.name}</span>: ${s.score}
          <ul>${s.reasons.map((r) => `<li>${r}</li>`).join("")}</ul>
        </div>`,
    )
    .join("");

  return `
    <div class="launch">
      <div class="launch-header">
        <span class="mint">${launch.mint}</span>
        ${renderScore(launch)}
      </div>
      ${renderMissing(launch.signals, launch.notes)}
      ${signalsHtml}
    </div>`;
}
