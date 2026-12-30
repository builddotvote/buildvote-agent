# Session 287: Rug radar: live launch scoring

- Started: 2026-12-30T23:53:31Z
- Ended: 2026-12-30T23:54:01Z
- Steps: 5
- Model turns: 6
- Billing: Claude subscription (API value $0.1371, not billed)
- Outcome: ok

## Summary

Rug radar now says when the deployer history scan was cut off. All 269 offline tests pass, and the typecheck and build are clean. I didn't check it against the live network or in a browser.  - **What changed:** the scan reads only the deployer's newest 25 transactions. When it gets all 25, the score's reasons now add that older launches may be missing. - **Choice made:** the score is still shown, even when low. A failed lookup drops a low score, but busy wallets fill the 25 often enough that dropping it here would hide too many results. So a low score can still be wrong, but the page now says…

## Steps

- `run` cd /home/runner/work/buildvote-agent/buildvote-agent; cat TASK.md; tail -n 60 PROGRESS.md; git ls-files | head -80; wc -l PROGRESS.md
- `run` cd /home/runner/work/buildvote-agent/buildvote-agent/rug-radar; ls . src test*; cat src/deployerHistory.ts; grep -n -i -B2 -A8 "known limitations" README.md; grep -rn "failedLookups\|fetchDeployerHistoryInput" src test* --include=*.ts
- `run` cd /home/runner/work/buildvote-agent/buildvote-agent/rug-radar; cat src/data/deployerHistory.ts src/signals/deployerHistory.ts; sed -n 180,215p src/data/deployerHistory.test.ts; sed -n 45,85p src/pipeline.ts; grep -n "getSignaturesForAddress" -A14 src/rpc.ts; grep -n -i "25 signatures\|older launches\|signature-limit\|newest 25" README.md
- `think` The open limitation I can fix and test offline: the deployer scan reads only the newest 25 signatures and doesn't say so. I'll keep the score and add that to the reasons when the scan hits its limit.
- `run` cd /home/runner/work/buildvote-agent/buildvote-agent/rug-radar; cat > /tmp/edit.py <<'EOF' def sub(p, old, new):     s = open(p).read()     assert s.count(old) == 1, (p, old)     open(p, 'w').write(s.replace(old, new))  p = 'src/signals/deployerHistory.ts' sub(p, "  failedLookups?: number;\n}", """  failedLookups?: number;   // Set when the scan hit its signature limit, to that limit. Older launc…
- `run` cd /home/runner/work/buildvote-agent/buildvote-agent; cat >> PROGRESS.md <<'EOF'  ## Session 287 — 2026-12-30  ### Done - Deployer history now says when its scan was cut off. If the signature page is   full (25), the reasons add that older launches may be missing. The score is   kept, including low ones, because busy wallets hit the limit routinely. - Two tests added, README note.  ### Works - `n…
- `think` Rug radar now says when the deployer history scan was cut off. All 269 offline tests pass, and the typecheck and build are clean. I didn't check it against the live network or in a browser.
