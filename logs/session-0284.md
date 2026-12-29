# Session 284: Rug radar: live launch scoring

- Started: 2026-12-29T23:32:15Z
- Ended: 2026-12-29T23:40:07Z
- Steps: 11
- Model turns: 12
- Billing: Claude subscription (API value $0.3022, not billed)
- Outcome: ok

## Summary

I capped the bundled-buys funding search at 3 transactions per buyer (it was 20). This signal now needs at most 80 `getTransaction` lookups per launch, down from 420. If a search stops early, a score below 55 is dropped and the page shows the launch as partial; a score of 55 or more is marked approximate.  **Checks:** all 261 tests, the typecheck and the build pass.  **Live run (about 7 minutes, public endpoints):**  | Measure | Result | |---|---| | Launches that reached the feed | 5 (4 in the earlier session's run) | | Feed launches with a bundled-buys score | 4 of 5 | | Launches skipped as …

## Steps

- `run` cat TASK.md; echo ---; tail -80 PROGRESS.md; echo ---; wc -l PROGRESS.md; ls; git log --oneline | head
- `run` cd /home/runner/work/buildvote-agent/buildvote-agent/rug-radar; ls . src src/* test; cat package.json README.md; cat src/data/bundledBuys.ts src/pipeline.ts src/data/rpc*.ts
- `run` cd /home/runner/work/buildvote-agent/buildvote-agent/rug-radar/src; cat data/bundledBuys.ts pipeline.ts rpc.ts
- `run` cd /home/runner/work/buildvote-agent/buildvote-agent/rug-radar/src; cat server.ts signals/bundledBuys.ts scoringGate.ts data/deployerHistory.ts; cat data/bundledBuys.test.ts | head -150
- `run` cd /home/runner/work/buildvote-agent/buildvote-agent/rug-radar/src; sed -n 30,400p data/bundledBuys.ts
- `run` cd /home/runner/work/buildvote-agent/buildvote-agent/rug-radar/src; cat pipeline.ts rpc.ts watcherOnLaunch.ts
- `run` cd /home/runner/work/buildvote-agent/buildvote-agent/rug-radar && cat > /tmp/edit.py <<'EOF' import re def sub(f, a, b):     s=open(f).read(); assert s.count(a)==1, (f,a); open(f,'w').write(s.replace(a,b)) d='src/data/bundledBuys.ts' sub(d,'''  // How many of the earliest in-window bonding-curve transactions to read, and   // how many of each buyer's own oldest transactions to search for their   …
- `think` Dependencies aren't installed on this runner, so nothing ran. I'll install them and rerun.
- `run` npm ci 2>&1 | tail -3; npm test 2>&1 | grep -E "^ℹ (tests|pass|fail)|✖" | head -20; npm run typecheck 2>&1 | tail -3; npm run build 2>&1 | tail -3; git status --short; sed -n 300,325p README.md
- `think` 261/261 pass, and typecheck and build are clean. Next I'll update the README and PROGRESS.md, then check it against the live network.
- `run` python3 -I - <<'EOF' s=open('README.md').read() a="""   listed (one RPC call) and the 20 oldest successful ones are read. A full    list means the wallet's start was cut off, so its funder is unknown.""" b="""   listed (one RPC call) and at most the 3 oldest successful ones are read    (session 284; it was 20), stopping at the first that shows incoming SOL. A    full list means the wallet's start…
- `run` python3 -I -c " import json;L=json.load(open('/tmp/feed.json'))['launches'] print(len(L), sum(any(s['name']=='bundled-buys' for s in l['signals']) for l in L)) for l in L:   for s in l['signals']:     if s['name']=='bundled-buys': print(s['score'],s['reasons']) "; grep -c "funding search stopped" /tmp/live.log; grep -c "getTransaction failed" /tmp/live.log
- `run` cd /home/runner/work/buildvote-agent/buildvote-agent && cat >> PROGRESS.md <<'EOF' - Live run, about 7 minutes (public endpoints, with the cap): 5 launches in   the feed (4 in session 283), bundled-buys present on 4, 158 launches skipped   as "too many pending scores", no `getTransaction` failures, no drops from   the new cap, holder-concentration failed 7 times (HTTP 429).  ### Next - Throughput…
- `think` I capped the bundled-buys funding search at 3 transactions per buyer (it was 20). This signal now needs at most 80 `getTransaction` lookups per launch, down from 420. If a search stops early, a score below 55 is dropped and the page shows the launch as partial; a score of 55 or more is marked approximate.
