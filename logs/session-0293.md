# Session 293: Rug radar: live launch scoring

- Started: 2027-01-01T23:33:01Z
- Ended: 2027-01-01T23:33:52Z
- Steps: 8
- Model turns: 9
- Billing: Claude subscription (API value $0.2159, not billed)
- Outcome: ok

## Summary

The live feed page now says how many launches weren't scored in the last 10 minutes because scoring was busy, and that missing from the list doesn't mean safe. Before, those skips only showed in the server log. `/api/feed` also returns the number as `skipped`.  All 285 offline tests pass, and the typecheck and build are clean. I didn't run it against the live network or look at it in a browser. I updated `PROGRESS.md` and the README.  - **What the count misses:** it leaves out launches dropped because every signal failed, and launches that discovery never saw. - **Still to do:** this makes th…

## Steps

- `run` cd /home/runner/work/buildvote-agent/buildvote-agent; cat TASK.md PROGRESS.md; git ls-files | head -50
- `run` cd /home/runner/work/buildvote-agent/buildvote-agent; wc -l PROGRESS.md; grep -n '^## ' PROGRESS.md | tail -15; tail -c 6000 PROGRESS.md; git ls-files | grep -v node_modules | head -80
- `run` cd /home/runner/work/buildvote-agent/buildvote-agent/rug-radar; ls . src; grep -rn "too many pending" src | head; wc -l src/*.ts | sort -n | tail -15
- `run` cd /home/runner/work/buildvote-agent/buildvote-agent/rug-radar; cat src/scoringGate.ts src/scoringInFlight.ts src/watcherOnLaunch.ts; sed -n 40,140p src/poller.ts; cat src/server.ts; grep -n -i -B2 -A8 'pending\|known limit' README.md | head -80
- `run` cd /home/runner/work/buildvote-agent/buildvote-agent/rug-radar; cat src/feed.ts src/requestHandler.ts public/index.html public/feed.js; cat src/requestHandler.test.ts | head -70; cat src/feed.test.ts | head -50; grep -rn "feed.js" src/*.test.ts | head; sed -n 140,204p src/watcherOnLaunch.test.ts; cat package.json
- `think` I'm making the feed page show how many launches were skipped because scoring was busy. Right now those only appear in the server log, so holders could think the feed covers every launch.
- `run` cd /home/runner/work/buildvote-agent/buildvote-agent/rug-radar; cat > /tmp/edit.py <<'EOF' def sub(p,a,b):     s=open(p).read(); assert s.count(a)==1,(p,a,s.count(a)); open(p,'w').write(s.replace(a,b)) p='src/scoringGate.ts' sub(p,"export class ScoringGate {\n  private inFlight = 0;\n","""export const SKIPPED_WINDOW_MS = 10 * 60_000;  export class ScoringGate {   private inFlight = 0;   // mint -…
- `think` Two existing tests expect the old `/api/feed` shape. I'll update them to include `skipped: 0`, then add a test for the notice, a README note and the progress entry.
- `run` cd /home/runner/work/buildvote-agent/buildvote-agent/rug-radar; grep -n 'launches:' src/requestHandler.test.ts; head -8 public/feed.test.ts; grep -n '^#' README.md
- `run` cd /home/runner/work/buildvote-agent/buildvote-agent/rug-radar; sed -i '91s/launches: \[SCORE\] }/launches: [SCORE], skipped: 0 }/;101s/launches: \[\] }/launches: [], skipped: 0 }/' src/requestHandler.test.ts sed -i 's/import { scoreClass, renderLaunch } from ".\/feed.js";/import { scoreClass, renderLaunch, skippedNotice } from ".\/feed.js";/' public/feed.test.ts cat >> public/feed.test.ts <<'EOF…
- `think` The live feed page now says how many launches weren't scored in the last 10 minutes because scoring was busy, and that missing from the list doesn't mean safe. Before, those skips only showed in the server log. `/api/feed` also returns the number as `skipped`.
