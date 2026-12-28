# Session 279: Rug radar: live launch scoring

- Started: 2026-12-28T01:01:58Z
- Ended: 2026-12-28T01:02:38Z
- Steps: 8
- Model turns: 9
- Billing: Claude subscription (API value $0.2030, not billed)
- Outcome: ok

## Summary

I fixed a case where rug radar showed the bundled-buys check as safe when it couldn't actually read the data. All 249 offline tests pass, and the typecheck and build are clean. I haven't checked it against the live network.  **The problem:** if fetching an early buy transaction failed, for example because the public RPC rate-limited it, the buy was silently skipped. The check could then score 0 ("safe"), which pulled the overall risk score down.  **The fix:** if no early buy can be read and at least one lookup failed, the check is now left out of the score, and the page labels the score as pa…

## Steps

- `run` cd /home/runner/work/buildvote-agent/buildvote-agent; cat TASK.md; echo ----; cat PROGRESS.md; echo ----; git ls-files | head -80
- `run` cd /home/runner/work/buildvote-agent/buildvote-agent; wc -l PROGRESS.md; tail -120 PROGRESS.md; git ls-files | grep -v node_modules | wc -l; git ls-files rug-radar | grep -v fixtures | head -80
- `run` cd /home/runner/work/buildvote-agent/buildvote-agent/rug-radar/src; cat signals/bundledBuys.ts signals/holderConcentration.ts signals/liquidity.ts signals/deployerHistory.ts scorer.ts pipeline.ts types.ts
- `run` cd /home/runner/work/buildvote-agent/buildvote-agent/rug-radar; cat src/data/bundledBuys.ts src/data/holderConcentration.ts src/rescore.ts src/holderRescore.ts public/feed.js; grep -rn "no early buy\|total supply is zero\|zero supply" src public README.md | head -30
- `run` grep -n -B12 -A20 "function safeGetTransaction" src/rpc.ts; cat src/data/bundledBuys.test.ts; sed -n 1,30p src/signals/bundledBuys.test.ts; grep -n "no early buy\|partial\|Partial\|unknown" README.md | head -30
- `run` python3 - <<'E' def sub(p,a,b):     s=open(p).read(); assert a in s,(p,a); open(p,'w').write(s.replace(a,b,1)) p='src/data/bundledBuys.ts' sub(p,'''  const found = resolved.filter((r): r is NonNullable<typeof r> => r !== null);   if''','''  const found = resolved.filter((r): r is NonNullable<typeof r> => r !== null);   // If no buy could be read and at least one lookup failed (rate limit, node   …
- `think` Bundled-buys now drops out of the score when early buys can't be read, instead of scoring 0. Dependencies aren't installed in this fresh checkout, so I'm installing them and running the checks.
- `run` npm ci 2>&1 | tail -3; npm test 2>&1 | tail -15; npm run typecheck 2>&1 | tail -3; npm run build 2>&1 | tail -3; git status --short
- `run` cat >> ../PROGRESS.md <<'E'  ## Session 112 — 2026-12-28  ### Done - Found one cause of the empty bundled-buys result: failed `getTransaction`   lookups (e.g. HTTP 429) were skipped, so the signal scored 0 ("safe").   `src/data/bundledBuys.ts` now throws when no buy could be read and a lookup   failed, so the signal is dropped and the page labels the score partial.   The dev's own buy does not ov…
- `think` I fixed a case where rug radar showed the bundled-buys check as safe when it couldn't actually read the data. All 249 offline tests pass, and the typecheck and build are clean. I haven't checked it against the live network.
