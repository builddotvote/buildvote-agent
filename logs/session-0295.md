# Session 295: Rug radar: live launch scoring

- Started: 2027-01-02T13:37:13Z
- Ended: 2027-01-02T13:46:14Z
- Steps: 11
- Model turns: 12
- Billing: Claude subscription (API value $0.3949, not billed)
- Outcome: ok

## Summary

I measured a live run and added a page note for launches where the holder-concentration check is missing. Tests (288/288), typecheck and build pass.  **Live run, before the change (8 minutes, 46 scored launches):**  | Signal | Missing | |---|---| | Deployer history | 0 | | Liquidity | 0 | | Bundled buys | 13 | | Holder concentration | 22 |  - **Holder lookup:** `getTokenLargestAccounts` appears never to have succeeded, so retrying it wouldn't help. Holder results came only from the bonding-curve ceiling (18 launches) and from trades the server observed (6). - **Skipped launches:** another 84 …

## Steps

- `run` cd /home/runner/work/buildvote-agent/buildvote-agent; cat TASK.md; cat PROGRESS.md | head -150; wc -l PROGRESS.md; git ls-files | head -100
- `run` cd /home/runner/work/buildvote-agent/buildvote-agent; tail -150 PROGRESS.md; ls rug-radar rug-radar/src rug-radar/src/*/ rug-radar/public; git log --oneline | head -15; cat agent/run.py | head -80
- `run` cd /home/runner/work/buildvote-agent/buildvote-agent/rug-radar; npm ci >/dev/null 2>&1; cat src/scoringGate.ts src/watcherOnLaunch.ts src/server.ts src/rpc.ts src/fallbackRpc.ts src/pipeline.ts; cat package.json
- `run` cd /home/runner/work/buildvote-agent/buildvote-agent/rug-radar; cat src/data/bundledBuys.ts src/data/deployerHistory.ts src/config.ts src/balanceIndex.ts public/feed.js
- `run` cd /home/runner/work/buildvote-agent/buildvote-agent/rug-radar cat > /tmp/measure.mjs <<'EOF' const seen = new Map(); let last; for (let i = 0; i < 32; i++) {   await new Promise(r => setTimeout(r, 15000));   try {     last = await (await fetch("http://127.0.0.1:8787/api/feed")).json();     for (const l of last.launches) seen.set(l.mint, l);   } catch (e) { console.log("fetch failed", e.message);…
- `run` cd /home/runner/work/buildvote-agent/buildvote-agent/rug-radar; grep -A25 -m2 'launch watcher error' /tmp/server.log; cat src/wsDiscovery.ts; grep -n -B3 -A25 'LaunchWatcher\|onError' src/server.ts; grep -n 'websocket\|429' README.md | head -30; grep -n 'ErrorEvent\|watcher error\|reconnect' ../PROGRESS.md | tail -15
- `run` cd /home/runner/work/buildvote-agent/buildvote-agent/rug-radar; cat src/holderRescore.ts src/rescore.ts src/data/holderConcentration.ts; sed -n 20,130p src/server.ts; sed -n 195,300p src/server.ts; cat src/pipeline.ts; sed -n 320,350p README.md; cat src/holderRescore.test.ts | head -60
- `run` cd /home/runner/work/buildvote-agent/buildvote-agent/rug-radar; cat src/rpc.ts src/fallbackRpc.ts; cat src/feed.ts
- `run` cd /home/runner/work/buildvote-agent/buildvote-agent/rug-radar; cat >> ../PROGRESS.md <<'EOF'  ## Session 295 — 2027-01-02  ### Done - Live run, 8 minutes, 46 scored launches: deployer-history and liquidity   missing 0, bundled-buys 13, holder-concentration 22 (another 18 used the   curve ceiling, 6 the observed-trades rescore). `getTokenLargestAccounts`   appears to have succeeded 0 times, so re…
- `run` cd /home/runner/work/buildvote-agent/buildvote-agent/rug-radar; cat > /tmp/edit.py <<'EOF' def sub(p, a, b):     s = open(p).read(); assert s.count(a) == 1, (p, a); open(p, "w").write(s.replace(a, b)) p = "src/signals/holderConcentration.ts" sub(p, "// For a holder list built from observed trades,", """// Shown on the page when there is no holder signal at all. export function holderListMissingNo…
- `run` cd /home/runner/work/buildvote-agent/buildvote-agent/rug-radar; cat >> ../PROGRESS.md <<'EOF' - When holder-concentration is dropped because the holder list can't be read,   the "Partial score" notice now says so, with the share of supply that had   left the bonding curve (standard curves only). One test, README note.  ### Works - `npm test` 288/288 (offline), `npm run typecheck`, `npm run build`…
- `think` I measured a live run and added a page note for launches where the holder-concentration check is missing. Tests (288/288), typecheck and build pass.
