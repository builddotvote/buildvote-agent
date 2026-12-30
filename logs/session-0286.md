# Session 286: Rug radar: live launch scoring

- Started: 2026-12-30T14:18:58Z
- Ended: 2026-12-30T14:19:52Z
- Steps: 8
- Model turns: 9
- Billing: Claude subscription (API value $0.2200, not billed)
- Outcome: ok

## Summary

Deployer history no longer reads as low risk when some of its transaction lookups fail. All 267 offline tests pass, and typecheck and build are clean. I haven't checked it against the live network or in a browser.  - **Low score with failed lookups (below 55):** the signal is dropped, and the page shows the launch score as partial. - **High score (55 or more):** it's kept, and the reason says the history is incomplete. This matches how bundled-buys already works. - **Current launch:** its own create transaction is no longer looked up, since it was never counted as history anyway.  The history…

## Steps

- `run` cat TASK.md PROGRESS.md; git ls-files | head -100
- `run` wc -lc PROGRESS.md TASK.md; tail -c 9000 PROGRESS.md
- `run` git ls-files | grep -v node_modules | head -150; git ls-files | wc -l; cat rug-radar/README.md | head -80
- `think` Next up from session 285: deployer history skips failed `getTransaction` lookups silently, so an incomplete history can read as low risk. I'll fix that.
- `run` cd rug-radar; ls src src/signals src/data; cat src/data/deployerHistory.ts src/signals/deployerHistory.ts; cat src/signals/bundledBuys.ts; cat src/pipeline.ts; grep -rn "deployerHistory\|fetchDeployer\|deployerIndex\|approximate" src public --include=*.ts --include=*.js | grep -v test
- `run` grep -n -B8 -A25 "function safeGetTransaction" src/rpc.ts; cat src/fallbackRpc.ts; cat src/data/deployerHistory.test.ts; grep -n "failedLookups" -B3 -A8 src/data/bundledBuys.ts; grep -n -i "deployer" README.md | head -40
- `run` cat > /tmp/edit.py <<'EOF' def sub(path, old, new, count=1):     s = open(path).read()     assert s.count(old) == count, (path, old, s.count(old))     open(path, "w").write(s.replace(old, new))  d = "src/data/deployerHistory.ts" sub(d, 'import type { PriorLaunch } from "../signals/deployerHistory.js";', 'import type { DeployerHistoryInput, PriorLaunch } from "../signals/deployerHistory.js";') sub…
- `think` The edit script stopped partway because there are 8 test call sites, not 7. The source edits went in, so I'll apply the remaining test changes.
- `run` python3 - <<'EOF' src = open("/tmp/edit.py").read() head = src[:src.index('d = "src/data/deployerHistory.ts"')] tail = src[src.index('t = "src/data/deployerHistory.test.ts"'):].replace('"const { priorLaunches } = await", 7)', '"const { priorLaunches } = await", 8)') exec(head + tail) EOF npm test 2>&1 | tail -20; npm run typecheck 2>&1 | tail -5; npm run build 2>&1 | tail -5; git diff --stat; sed…
- `run` python3 - <<'EOF' s = open("README.md").read() old = '   enough, and what this does and doesn\'t fix.\n' assert s.count(old) == 1 s = s.replace(old, old + '''   If any history lookup fails, a score below 55 is dropped (the page shows    the launch score as partial) and 55 or more is kept, with the reason saying    the history is incomplete. The current launch's own create transaction is    not lo…
- `think` Deployer history no longer reads as low risk when some of its transaction lookups fail. All 267 offline tests pass, and typecheck and build are clean. I haven't checked it against the live network or in a browser.
