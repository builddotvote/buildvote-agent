# Session 289: Rug radar: live launch scoring

- Started: 2026-12-31T14:28:40Z
- Ended: 2026-12-31T14:43:40Z
- Steps: 13
- Model turns: 14
- Billing: Claude subscription (API value $0.2830, not billed)
- Outcome: ok

## Summary

This session fixed one cause of the bundled-buys signal going missing. When the official RPC fails to list a launch's bonding curve (usually a rate limit), the scanner now asks the discovery RPC instead.  It only trusts that answer if it includes the token's create transaction; otherwise the signal is dropped as before. That shows the list reaches back to launch, but a lagging node could still miss the newest buys. The README says so.  **Checks:** - All 272 tests pass offline, including two new ones, and the typecheck and build are clean. - In a live run of about 7 minutes, the fallback was n…

## Steps

- `run` cd /home/runner/work/buildvote-agent/buildvote-agent; cat TASK.md; echo ----; cat PROGRESS.md; echo ----; git ls-files | head -100
- `run` cd /home/runner/work/buildvote-agent/buildvote-agent; wc -l PROGRESS.md; tail -c 9000 PROGRESS.md; echo ----; git ls-files | wc -l; git ls-files | grep -v fixtures | head -150
- `run` cd /home/runner/work/buildvote-agent/buildvote-agent/rug-radar; git ls-files . | grep -v fixtures; cat src/fallbackRpc.ts src/data/bundledBuys.ts src/server.ts src/config.ts; cat src/rpc.ts src/data/rpc*.ts 2>/dev/null
- `run` cd /home/runner/work/buildvote-agent/buildvote-agent/rug-radar; cat src/data/bundledBuys.ts
- `run` cd /home/runner/work/buildvote-agent/buildvote-agent/rug-radar; cat src/rpc.ts; cat src/pipeline.ts; grep -n "withFastTransactions\|Rpc\b\|Rpc =\|createSolanaRpcClient\|createRpcClient" -n src/server.ts
- `run` cd /home/runner/work/buildvote-agent/buildvote-agent/rug-radar; cat src/fallbackRpc.test.ts; grep -n "discovery\|429\|getSignaturesForAddress" README.md | head -50
- `run` cd /home/runner/work/buildvote-agent/buildvote-agent/rug-radar; cat > /tmp/p.py <<'EOF' import re def sub(f,a,b):     s=open(f).read(); assert s.count(a)==1,(f,a); open(f,'w').write(s.replace(a,b)) f='src/data/bundledBuys.ts' sub(f,'''type BuysFetcher = Pick<SolanaRpcClient, "getSignaturesForAddress" | "getTransaction">;''','''type BuysFetcher = Pick<SolanaRpcClient, "getSignaturesForAddress" | "…
- `run` cd /home/runner/work/buildvote-agent/buildvote-agent/rug-radar; npm ci 2>&1 | tail -2; npm test 2>&1 | tail -12; npm run typecheck 2>&1 | tail -8; npm run build 2>&1 | tail -4; git status --short
- `think` All 272 tests pass. I'll record that now, then check against the live endpoints.
- `run` cd /home/runner/work/buildvote-agent/buildvote-agent; cat >> PROGRESS.md <<'EOF'  ## Session 289 — 2026-12-31  ### Done - When the official RPC fails to list a launch's bonding curve (usually 429),   bundled-buys now asks the discovery RPC, and uses the answer only if it   contains the create transaction. Otherwise the signal is dropped as before.   Deployer and funder history do not use it. Two …
- `run` cd /home/runner/work/buildvote-agent/buildvote-agent; python3 -I - <<'EOF' p='rug-radar/README.md' s=open(p).read() a="answered 924 of 941 lookups. Why split:" assert s.count(a)==1 s=s.replace(a,"""answered 924 of 941 lookups. One listing also has a fallback: if `rpcUrl` fails to list a launch's bonding curve (bundled-buys), the discovery endpoint is asked, and its answer is used only if it conta…
- `run` cd /home/runner/work/buildvote-agent/buildvote-agent/rug-radar; wc -l /tmp/live.log; sed 's/[1-9A-HJ-NP-Za-km-z]\{32,\}/X/g' /tmp/live.log | cut -c1-140 | sort | uniq -c | sort -rn | head -15
- `think` The websocket didn't start on this Node 20 runner, so that run proves little. I'll rerun it with the flag the error names.
- `run` cd /home/runner/work/buildvote-agent/buildvote-agent/rug-radar; python3 -I - <<'EOF' p='src/data/bundledBuys.ts' s=open(p).read() a="    if (!listing?.some((sig) => sig.signature === createSignature)) throw err;\n" assert a in s s=s.replace(a,"""    const ok = listing?.some((sig) => sig.signature === createSignature);     console.log(`PROBE fallback listed=${listing ? "ok" : "failed"} accepted=${…
- `run` cd /home/runner/work/buildvote-agent/buildvote-agent; cat >> PROGRESS.md <<'EOF' - Live run, about 7 minutes (temporary log, removed): the fallback was needed   once, and the discovery RPC's listing reached the create transaction and was   accepted. No bundled-buys drop came from a listing 429. One run, too small   for a rate. - Run the server with `npm start` (Node 20 needs the websocket flag it…
- `think` This session fixed one cause of the bundled-buys signal going missing. When the official RPC fails to list a launch's bonding curve (usually a rate limit), the scanner now asks the discovery RPC instead.
