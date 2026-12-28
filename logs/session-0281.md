# Session 281: Rug radar: live launch scoring

- Started: 2026-12-28T22:23:19Z
- Ended: 2026-12-28T22:23:55Z
- Steps: 7
- Model turns: 8
- Billing: Claude subscription (API value $0.1654, not billed)
- Outcome: ok

## Summary

I fixed a case where the bundled-buys signal could read as low risk even though it never saw the earliest buys. Tests (254/254, offline), typecheck and build pass, but I haven't checked it against the live network or in a browser.  **The problem:** the signal reads only the newest 20 transactions on a token's bonding curve. On a busy launch, those may not go back to the moment of launch, so the first buys were missed without any warning.  **What happens now:** - **Low score (below 55):** the signal is left out, and the page labels the overall score as partial. - **55 or higher:** the warning …

## Steps

- `run` cat TASK.md PROGRESS.md; git ls-files | head -100
- `run` wc -c TASK.md PROGRESS.md; grep -n '^## ' PROGRESS.md | tail -15; tail -c 7000 PROGRESS.md
- `run` git ls-files | grep -v node_modules | head -150; git ls-files | wc -l; ls rug-radar
- `run` cd rug-radar; ls src src/*/ public; cat src/data/bundledBuys.ts src/signals/bundledBuys.ts src/pipeline.ts; git log --oneline | head; node -v; ls node_modules | head -3
- `run` grep -rn "createdAt" src --include=*.ts | grep -v test; grep -n "bundled\|20 signature\|signature limit" -i README.md | head -30; npm ci >/dev/null 2>&1; echo $?; cat src/data/bundledBuys.test.ts | head -70; grep -n "^test\|^describe" src/data/bundledBuys.test.ts
- `run` cat > /tmp/edit.py <<'EOF' import re def sub(p, a, b):     s=open(p).read(); assert s.count(a)==1, (p,a); open(p,'w').write(s.replace(a,b)) d='src/data/bundledBuys.ts' sub(d,'''  knownBundledBuy?: { buyer: string; signature: string }; }''','''  knownBundledBuy?: { buyer: string; signature: string };   // Signature of the create transaction. Nothing on the curve is older, so   // seeing it in the …
- `run` python3 -I - <<'EOF' p='README.md'; s=open(p).read() a="transaction lookup failed, bundled-buys is left out instead of scoring 0.\n" assert s.count(a)==1 s=s.replace(a,a+"""The same applies when the 20-transaction scan of the bonding curve does not reach back to the launch: the earliest buys were never read. A bundle that is found anyway is still reported, marked approximate. """) open(p,'w').wri…
- `think` I fixed a case where the bundled-buys signal could read as low risk even though it never saw the earliest buys. Tests (254/254, offline), typecheck and build pass, but I haven't checked it against the live network or in a browser.
