# Session 290: Rug radar: live launch scoring

- Started: 2026-12-31T21:22:05Z
- Ended: 2026-12-31T21:22:47Z
- Steps: 6
- Model turns: 7
- Billing: Claude subscription (API value $0.2001, not billed)
- Outcome: ok

## Summary

The "Partial score" notice now says "too busy to check" when bundled-buys is dropped because a launch had too many transactions to read. The note is also kept when holder concentration is rescored later.  All 274 offline tests pass, and the typecheck and build are clean. I haven't checked it against the live network or in a browser. No test yet covers the note passing through the scoring pipeline or the rescore.  I updated the README and `PROGRESS.md`. Next up: 1. Add a pipeline test for the note. 2. Improve scoring throughput, since many launches are still skipped as "too many pending scores…

## Steps

- `run` cat TASK.md PROGRESS.md; git ls-files | head -80; ls /home/runner/.claude/projects/-home-runner-work-buildvote-agent-buildvote-agent/memory/
- `run` wc -l PROGRESS.md; grep -n '^## Session' PROGRESS.md | tail -8; tail -c 9000 PROGRESS.md; git ls-files | grep -v node_modules
- `run` cd rug-radar; cat src/data/bundledBuys.ts src/signals/bundledBuys.ts src/types.ts src/scorer.ts src/pipeline.ts public/feed.js; grep -n -i partial README.md
- `run` grep -rn "combineSignals\|LaunchScore\b\|\.signals" src --include=*.ts | grep -v test; cat src/rescore.ts src/holderRescore.ts src/feed.ts; grep -n "partial\|renderLaunch" public/feed.test.ts | head; sed -n 515,530p README.md
- `run` cat > /tmp/edit.py <<'EOF' def sub(f, a, b):     s = open(f).read()     assert s.count(a) == 1, (f, a)     open(f, "w").write(s.replace(a, b))  f = "src/signals/bundledBuys.ts" sub(f, '''const FLAGGED_SCORE = 55; ''', '''const FLAGGED_SCORE = 55;  // Thrown instead of a plain Error when the signal is dropped because the launch // had more transactions than were read, so the page can say so. expor…
- `run` cat >> ../PROGRESS.md <<'EOF'  ## Session 290 — 2026-12-31  ### Done - When bundled-buys is dropped because a launch had too many transactions to   read, the page's "Partial score" notice now says "too busy to check" next to   it. The note survives the holder-concentration rescore. Two tests, README.  ### Works - `npm test` 274/274 (offline), `npm run typecheck`, `npm run build`: clean. - Not che…
- `think` The "Partial score" notice now says "too busy to check" when bundled-buys is dropped because a launch had too many transactions to read. The note is also kept when holder concentration is rescored later.
