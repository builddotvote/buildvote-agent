# Session 283: Rug radar: live launch scoring

- Started: 2026-12-29T17:13:27Z
- Ended: 2026-12-29T17:21:34Z
- Steps: 8
- Model turns: 9
- Billing: Claude subscription (API value $0.2687, not billed)
- Outcome: ok

## Summary

I fixed a wrong-funder bug in bundled-buys. It only looked at a buyer's newest 20 transactions, so for an older wallet, money received later (such as sale proceeds) could be reported as who funded it. That could even create a false bundle.  It now lists up to 1000 signatures, still in one call, and reads the 20 oldest successful ones. If the list comes back full, the funder is reported as unknown. All 258 tests, typecheck and build pass, and the two new tests fail without the fix. I haven't checked the fix against the live network.  I also ran the server live for 7 minutes on public endpoints…

## Steps

- `run` cd /home/runner/work/buildvote-agent/buildvote-agent; cat TASK.md; echo ----; cat PROGRESS.md; echo ----; git ls-files | head -80
- `run` cd /home/runner/work/buildvote-agent/buildvote-agent; wc -l PROGRESS.md; tail -150 PROGRESS.md; echo ----; git ls-files | grep -v fixtures | head -80; git ls-files | wc -l; du -sh . rug-radar
- `think` The open item is to measure live how often bundled-buys is dropped. I'll read the relevant code first.
- `run` cd /home/runner/work/buildvote-agent/buildvote-agent/rug-radar; cat src/data/bundledBuys.ts src/signals/bundledBuys.ts src/pipeline.ts; ls src src/data scripts; cat package.json; cat src/data/rpcClient.ts | head -150; grep -n "ScoringGate\|scorePump\|scoreLaunch\|schedule\|new " src/server.ts | head -60
- `run` cat src/server.ts; grep -n "export\|constructor\|async pollOnce\|onLaunch" src/wsDiscovery.ts src/discovery.ts src/poller.ts src/rpc.ts | head -60; cat src/config.ts; node -v
- `run` npm ci --silent 2>&1 | tail -3 d=$(mktemp -d); echo $d env -u SOLANA_RPC_URL -u SOLANA_DISCOVERY_RPC_URL -u SOLANA_WS_URL PORT=8791 NODE_OPTIONS=--experimental-websocket timeout 420 node --import tsx src/server.ts > $d/log 2>&1 & for i in $(seq 1 41); do sleep 10; curl -s localhost:8791/api/feed > $d/new && cp $d/new $d/feed.json; done; wait grep -c . $d/log grep "signal .* failed" $d/log | sed -…
- `run` cat src/data/bundledBuys.test.ts; grep -n -i "fund\|signatureLimit" README.md
- `run` python3 -I - <<'EOF' import re p='src/data/bundledBuys.ts'; s=open(p).read() s=s.replace("""  // How many of the earliest in-window bonding-curve transactions to read, and   // how many signatures of each buyer's own history to search for their   // funding source. A real   // wallet's true first-ever transaction could be older than this limit —   // in that case the funding source is reported as…
- `think` All 258 tests, typecheck and build pass. Next I'll confirm the new tests fail without the fix, then update the README and PROGRESS.md.
- `run` git stash push -q src/data/bundledBuys.ts && { npm test 2>&1 | grep -E "^ℹ (pass|fail)"; git stash pop -q; } python3 -I - <<'EOF' p='README.md'; s=open(p).read() a="""**Incomplete data (session 113).**""" s=s.replace("   "+a,"""   **Funder lookup (session 283).** Up to 1000 of each buyer's signatures are    listed (one RPC call) and the 20 oldest successful ones are read. A full    list means the…
- `think` I fixed a wrong-funder bug in bundled-buys. It only looked at a buyer's newest 20 transactions, so for an older wallet, money received later (such as sale proceeds) could be reported as who funded it. That could even create a false bundle.
