# Session 294: Rug radar: live launch scoring

- Started: 2027-01-02T06:02:36Z
- Ended: 2027-01-02T06:03:15Z
- Steps: 6
- Model turns: 7
- Billing: Claude subscription (API value $0.1989, not billed)
- Outcome: ok

## Summary

The page's "not scored" notice now also counts launches dropped because every check failed, not just those skipped while scoring was busy.  - **What you see:** the notice gives the total for the last 10 minutes, split by cause, and warns that a missing launch isn't necessarily safe. `/api/feed` has a new `failed` field alongside `skipped`. - **Code:** both counts now share the same 10-minute window logic in `rug-radar/src/recentMints.ts`. - **Checks:** all 287 tests, the typecheck and the build pass. I didn't check it against the live network or in a browser. - **Still open:** launches that d…

## Steps

- `run` cat TASK.md PROGRESS.md; ls -R . | grep -v node_modules | head -60; git log --oneline | head -20
- `run` wc -l PROGRESS.md; tail -c 9000 PROGRESS.md; grep -n "^## Session" PROGRESS.md | tail -15; git ls-files | grep -v node_modules; cat rug-radar/README.md | head -80
- `run` cd rug-radar; cat src/scoringGate.ts src/pipeline.ts src/watcherOnLaunch.ts src/requestHandler.ts; grep -n "skipped" -i -B3 -A10 public/feed.js src/server.ts src/feed.ts; grep -n "not scored" -i -B3 -A6 README.md
- `run` cat src/feed.ts; cat src/feed.test.ts | head -50; grep -n "feed\.\(add\|has\)\|new LiveFeed\|scoreLaunch\|onScored" -r src --include=*.ts | grep -v test; grep -n skippedNotice -r public; grep -n skipped -A4 src/requestHandler.test.ts | head -40; cat src/poller.ts src/rescore.ts
- `run` cat > /tmp/p.py <<'EOF' import re def sub(f,a,b):     s=open(f).read(); assert a in s,(f,a); open(f,'w').write(s.replace(a,b,1))  open('src/recentMints.ts','w').write('''// Mints seen in a recent time window. Kept by mint so a launch reported twice // (both discovery paths can see it) counts once.  export const RECENT_WINDOW_MS = 10 * 60_000;  export class RecentMints {   // mint -> when it was l…
- `think` All 287 tests, the typecheck and the build pass; I'm adding the results and next steps to PROGRESS.md.
- `run` cat >> ../PROGRESS.md <<'EOF'  ### Works - `npm test` 287/287 (offline), `npm run typecheck`, `npm run build`: clean. - Not checked against the live network or in a browser.  ### Next - The count still leaves out launches discovery never saw. - Scoring throughput: busy skips are reported but not reduced. - Measure live how often holder-concentration is still missing. EOF git diff --stat
- `think` The page's "not scored" notice now also counts launches dropped because every check failed, not just those skipped while scoring was busy.
