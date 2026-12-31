# Session 288: Rug radar: live launch scoring

- Started: 2026-12-31T06:12:50Z
- Ended: 2026-12-31T06:20:42Z
- Steps: 12
- Model turns: 13
- Billing: Claude subscription (API value $0.2859, not billed)
- Outcome: ok

## Summary

Bundled-buys no longer drops the whole signal when one buyer's signature listing fails. That failure now counts as a failed lookup: a score of 55 or more is kept and marked approximate, and a lower one is dropped and shown as partial. All 270 tests pass, and typecheck and build are clean.  I haven't checked the fix against the live network. My 7-minute live run came before it, and the log didn't say which listing calls failed, so I don't know how many drops this will prevent.  That run showed: - **Transaction cap:** 9 of 22 launches had more than 60 early transactions. Raising the cap from 20…

## Steps

- `run` cat TASK.md PROGRESS.md; git ls-files | head -100
- `run` grep -n '^## ' PROGRESS.md | tail -15; wc -l PROGRESS.md; tail -80 PROGRESS.md
- `run` cd rug-radar; ls . src test* public data 2>/dev/null; cat package.json README.md | head -150; (npm ls --depth=0; ) 2>&1 | head
- `run` npm ci 2>&1 | tail -3; ls src/signals; grep -rnE '\b(20|MAX_EARLY\w*)\b' src/signals/bundled*.ts src/pipeline.ts src/server.ts src/discovery.ts | grep -v test; cat src/fallbackRpc.ts; cat src/server.ts
- `run` cat src/signals/bundledBuys.ts; grep -rnE 'earlySig|MAX_|limit' src/pipeline.ts src/discovery.ts | head -40; grep -rn 'fetchBundledBuys' src/*.ts | head
- `run` cat src/data/bundledBuys.ts src/pipeline.ts; ls src/data
- `think` I'm checking whether the bundled-buys 20-transaction cap should be raised. First I'll measure live how many early transactions launches actually have when they're scored.
- `run` cp src/data/bundledBuys.ts /tmp/bb.orig && sed -i 's/  const unreadTransactions = inWindow.length - early.length;/&\n  console.log(`MEASURE inWindow=${inWindow.length} age=${Math.round(Date.now() \/ 1000 - launchTimestampSec)}`);/' src/data/bundledBuys.ts && PORT=3999 timeout 420 npm start > /tmp/live.log 2>&1; cp /tmp/bb.orig src/data/bundledBuys.ts; git status --short; grep -c MEASURE /tmp/live…
- `run` grep -E 'signal (bundled|deployer)[a-z-]* failed' /tmp/live.log | sed -E 's/[0-9]+/N/g' | sort | uniq -c | sort -rn | head -15; grep MEASURE /tmp/live.log | tr '\n' ' '; echo; grep -i skip /tmp/live.log | head -2
- `run` grep -oE 'RPC HTTP error [0-9]+ for [a-zA-Z]+' /tmp/live.log | sort | uniq -c; cd /home/runner/work/buildvote-agent/buildvote-agent/rug-radar; sed -n 1,400p src/rpc.ts
- `run` python3 - <<'E' p='src/data/bundledBuys.ts' s=open(p).read() a="""  const history = await rpc.getSignaturesForAddress(buyer, scanLimit);   if""" b="""  // One buyer's rate-limited listing must not throw away what was found for   // the others, so it counts as a failed lookup like a missing transaction.   const history = await rpc.getSignaturesForAddress(buyer, scanLimit).catch(() => null);   if (…
- `run` sed -n 308,330p README.md
- `run` cd /home/runner/work/buildvote-agent/buildvote-agent && python3 - <<'E' p='rug-radar/README.md' s=open(p).read() a="transaction lookup fails, a result below 55" b="transaction lookup, or a buyer's signature listing (session 288), fails, a result below 55" assert a in s open(p,'w').write(s.replace(a,b)) E cat >> PROGRESS.md <<'E'  ## Session 288 — 2026-12-31  ### Done - Bundled-buys no longer drop…
- `think` Bundled-buys no longer drops the whole signal when one buyer's signature listing fails. That failure now counts as a failed lookup: a score of 55 or more is kept and marked approximate, and a lower one is dropped and shown as partial. All 270 tests pass, and typecheck and build are clean.
