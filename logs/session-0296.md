# Session 296: Rug radar: live launch scoring

- Started: 2027-01-02T19:58:26Z
- Ended: 2027-01-02T20:07:32Z
- Steps: 12
- Model turns: 13
- Billing: Claude subscription (API value $0.2741, not billed)
- Outcome: ok

## Summary

I stopped the scanner from retrying a lookup that the official Solana endpoint has switched off. I haven't shown that this gets more launches scored.  **The change:** the lookup for a token's largest holders (`getTokenLargestAccounts`) comes back with a limit of 0, checked on three tokens. The client now fails that call at once and doesn't send it again for 10 minutes. This saves up to two rate-limited requests per launch. A custom `SOLANA_RPC_URL` that supports the lookup still works as before.  **Checks:** all 289 offline tests, the type check and the build pass.  **Live runs, about 4 minut…

## Steps

- `run` cat PROGRESS.md TASK.md; ls; git log --oneline | head
- `run` cat TASK.md; echo ----; tail -c 9000 PROGRESS.md; echo ----; wc -c PROGRESS.md TASK.md; ls . rug-radar rug-radar/src rug-radar/public
- `run` cd rug-radar; cat src/pipeline.ts; ls src/signals src/data; cat src/signals/holderConcentration*.ts | head -400; grep -rn "getTokenLargestAccounts" src --include=*.ts | grep -v test
- `run` cd rug-radar; cat src/rpc.ts src/scoringGate.ts src/server.ts src/config.ts
- `run` cat src/server.ts; cat src/config.ts; sed -n 150,200p src/rpc.ts; sed -n 360,385p src/rpc.ts; cat src/data/holderConcentration.ts; grep -n "getTokenLargestAccounts" ../PROGRESS.md | tail -30
- `run` for m in EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v DezXAZ8z7PnrnRJjz3wXBoRgixCA6xjnB7YaB1pPB263 So11111111111111111111111111111111111111112; do curl -s -i -m 20 https://api.mainnet-beta.solana.com -H 'Content-Type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"getTokenLargestAccounts","params":["'$m'"]}' | grep -iE '^HTTP|ratelimit|retry-after|^\{' | cut -c1-300; echo; sleep 12; done
- `run` sed -n 200,362p src/rpc.ts; sed -n 1,80p src/rpc.test.ts; grep -n "Known limitations" -A30 README.md | head -60; grep -n "getTokenLargestAccounts" README.md
- `run` python3 -I - <<'EOF' p='src/rpc.ts' s=open(p).read() def rep(a,b):     global s     assert s.count(a)==1,a     s=s.replace(a,b) rep('const DEFAULT_MIN_INTERVAL_MS = 0;\n','''const DEFAULT_MIN_INTERVAL_MS = 0; // How long to stop calling a method the endpoint says it allows zero of. const METHOD_BLOCKED_MS = 10 * 60_000; ''') rep('  private readonly methodMaxRetries: Record<string, number>;\n\n  c…
- `run` npm ci 2>&1 | tail -2; npm test 2>&1 | grep -E "^ℹ (tests|pass|fail)"; npm run typecheck 2>&1 | tail -3; npm run build 2>&1 | tail -3 python3 -I - <<'EOF' p='README.md' s=open(p).read() a="- **`getTransaction` has its own, much slower pacer lane**" s=s.replace(a,'''  Update (session 296): the official endpoint answers this method with   `x-ratelimit-method-limit: 0`, so it is switched off there. …
- `think` Tests, typecheck and build pass. Next, a short live run to check the change against the real endpoint.
- `run` PORT=8799 timeout 240 npm start > /tmp/rr.log 2>&1 & sleep 230; curl -s -m 10 localhost:8799/api/feed > /tmp/feed.json; node -e ' const f=require("/tmp/feed.json");const l=f.launches; console.log("scored",l.length,"skipped",f.skipped,"failed",f.failed); const m={};let ceil=0;for(const x of l){const n=x.signals.map(s=>s.name);for(const k of ["deployer-history","bundled-buys","holder-concentration"…
- `think` The method is no longer being retried, but this run scored only 9 launches and skipped 135. That's far worse than session 295's 46 and 84, so I'll check whether my change caused it.
- `run` sed -E 's/[1-9A-HJ-NP-Za-km-z]{32,}/X/g; s/[0-9]+/N/g' /tmp/rr.log | sort | uniq -c | sort -rn | head -25 git stash -q && (PORT=8798 timeout 240 npm start > /tmp/rr0.log 2>&1 & sleep 230; curl -s -m 10 localhost:8798/api/feed | node -e 'const f=JSON.parse(require("fs").readFileSync(0));console.log("BASELINE scored",f.launches.length,"skipped",f.skipped,"failed",f.failed)'); git stash pop -q; git …
- `run` python3 -I - <<'EOF' p='../PROGRESS.md' s=open(p).read() s=s.replace('''- Offline tests, typecheck and build (see below for the live check).  ### Next - Measure live whether busy skips drop. ''','''- `npm test` 289/289 (offline), `npm run typecheck`, `npm run build`: clean. - Live, about 4 minutes each, run one after the other: with the change 9   scored, 135 busy skips; without it 6 scored, 185 …
- `think` I stopped the scanner from retrying a lookup that the official Solana endpoint has switched off. I haven't shown that this gets more launches scored.
