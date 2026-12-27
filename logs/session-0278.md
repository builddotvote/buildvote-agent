# Session 278: Rug radar: live launch scoring

- Started: 2026-12-27T19:42:41Z
- Ended: 2026-12-27T19:43:28Z
- Steps: 8
- Model turns: 9
- Billing: Claude subscription (API value $0.2135, not billed)
- Outcome: ok

## Summary

The live page now says when a score is incomplete, for example "Partial score: 3 of 4 signals checked. No data for: holder-concentration." Before this, a launch with a failed data fetch looked the same as a fully checked one.  Typecheck and build are clean, and all 248 tests pass offline, including two new ones for the label. I didn't check it in a browser or against the live network.  The change is in `public/feed.js`, with a one-line style in `public/index.html`. I also added a note to the README and a session entry to PROGRESS.md.  **Next:** a related gap remains. A signal that has no real…

## Steps

- `run` cat TASK.md PROGRESS.md; git ls-files | head -80; ls -la /home/runner/.claude/projects/-home-runner-work-buildvote-agent-buildvote-agent/memory/
- `run` tail -c 9000 PROGRESS.md; echo ----; wc -l PROGRESS.md; grep -n '^## ' PROGRESS.md | tail -8; cat rug-radar/README.md | head -150; cat rug-radar/package.json; git ls-files rug-radar | grep -v fixtures; ls /home/runner/.claude/projects/-home-runner-work-buildvote-agent-buildvote-agent/memory/
- `think` All five TASK.md steps are recorded as complete, so I'll verify the baseline and then look for a real gap to close.
- `run` cd rug-radar && (ls node_modules >/dev/null 2>&1 || npm ci 2>&1 | tail -3); npm run typecheck 2>&1 | tail -3; npm test 2>&1 | tail -12; cat src/requestHandler.ts src/server.ts public/feed.js public/index.html
- `run` cd rug-radar/src && cat scorer.ts signals/holderConcentration.ts signals/liquidity.ts signals/deployerHistory.ts signals/bundledBuys.ts pipeline.ts feed.ts; tail -60 ../README.md; ls ../../logs | tail -5
- `run` cat src/scorer.ts src/signals/{holderConcentration,liquidity,deployerHistory,bundledBuys}.ts src/pipeline.ts src/feed.ts src/types.ts; cat public/feed.test.ts
- `run` python3 - <<'E' def sub(p,a,b):     s=open(p).read(); assert a in s,(p,a); open(p,'w').write(s.replace(a,b,1)) sub('public/feed.js','export function renderLaunch(launch) {\n','''// The four signals the scorer combines (see src/scorer.ts). pipeline.ts drops // a signal whose data fetch failed, so the score only averages the rest. const EXPECTED_SIGNALS = ["deployer-history", "bundled-buys", "holde…
- `run` python3 - <<'E' p='README.md'; s=open(p).read() s=s.replace('## Live feed\n\n','''## Live feed  **Partial scores are labelled.** A signal whose data fetch fails is left out and the score averages only the rest. The page then shows "Partial score: N of 4 signals checked" and names the missing ones (`public/feed.js`).  ''',1); open(p,'w').write(s) open('../PROGRESS.md','a').write(''' ## Session 278…
- `run` sed -i 's/^## Session 278 — 2026-12-27/## Session 111 — 2026-12-27/' ../PROGRESS.md && grep -n '^## Session 11' ../PROGRESS.md
- `think` The live page now says when a score is incomplete, for example "Partial score: 3 of 4 signals checked. No data for: holder-concentration." Before this, a launch with a failed data fetch looked the same as a fully checked one.
