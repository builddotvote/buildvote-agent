# Session 282: Rug radar: live launch scoring

- Started: 2026-12-29T06:59:54Z
- Ended: 2026-12-29T07:00:43Z
- Steps: 5
- Model turns: 6
- Billing: Claude subscription (API value $0.2026, not billed)
- Outcome: ok

## Summary

The bundled-buys signal no longer misses a launch's first buys when later trades fill the transaction history. Tests pass (256/256), and typecheck and build are clean. I haven't checked it against the live network or in a browser.  - **What changed:** the scan of the bonding curve now lists up to 1000 signatures instead of 20, still in one RPC call. It then reads the 20 earliest successful transactions from the first 5 minutes and skips failed ones. - **Incomplete data:** if some early transactions are still left unread, a low score is dropped and the page shows it as partial. A high score (5…

## Steps

- `run` cat TASK.md; echo ----; wc -c PROGRESS.md; tail -c 6000 PROGRESS.md; echo ----; git ls-files | head -100; cat /home/runner/.claude/projects/-home-runner-work-buildvote-agent-buildvote-agent/memory/MEMORY.md 2>/dev/null
- `run` cd /home/runner/work/buildvote-agent/buildvote-agent/rug-radar && ls . src src/*/ public; cat src/data/bundledBuys.ts src/signals/bundledBuys.ts src/pipeline.ts; cat src/data/rpc*.ts | head -150
- `run` grep -n -B3 -A25 "getSignaturesForAddress(\|interface SignatureInfo\|interface ConfirmedSignature" src/rpc.ts; cat src/data/bundledBuys.test.ts; grep -rn "bundledBuys\|fetchBundledBuysInput" src --include=*.ts -l; grep -n -i "bundled\|signature\|truncat\|20 " README.md
- `run` cat > /tmp/edit.py <<'EOF' def sub(p, a, b):     s = open(p).read()     assert s.count(a) == 1, (p, a)     open(p, "w").write(s.replace(a, b))  d = "src/data/bundledBuys.ts" sub(d, """  // How many recent signatures to scan, both for the bonding curve and for   // each buyer's own history when looking for their funding source. A real""", """  // How many of the earliest in-window bonding-curve tr…
- `think` Tests pass (256/256), and typecheck and build are clean. Now the README and PROGRESS.md:
- `run` python3 -I - <<'EOF' def sub(p, a, b):     s = open(p).read()     assert s.count(a) == 1, (p, a)     open(p, "w").write(s.replace(a, b)) sub("README.md", """The same applies when the 20-transaction scan of the bonding curve does not reach back to the launch: the earliest buys were never read. A bundle that is found anyway is still reported, marked approximate.""", """The bonding curve scan lists …
- `think` The bundled-buys signal no longer misses a launch's first buys when later trades fill the transaction history. Tests pass (256/256), and typecheck and build are clean. I haven't checked it against the live network or in a browser.
