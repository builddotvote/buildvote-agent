# Session 291: Rug radar: live launch scoring

- Started: 2027-01-01T06:47:03Z
- Ended: 2027-01-01T06:48:13Z
- Steps: 16
- Model turns: 17
- Billing: Claude subscription (API value $0.3808, not billed)
- Outcome: ok

## Summary

Deployer history now checks whether prior launches migrated in batches of up to 100, instead of one request per launch. This matters most for serial deployers, where any one of those requests failing dropped the whole signal. I also added the missing test for the "too busy to check" note.  All 276 offline tests pass, and the typecheck and build are clean. The public RPC answered one test call using the batch method, but I didn't run the full server live, so I haven't measured whether fewer signals get dropped.  Still open, and recorded in `PROGRESS.md`: - **Throughput:** launches are still sk…

## Steps

- `run` cat TASK.md PROGRESS.md; ls -la; git log --oneline | head -15
- `run` cat TASK.md; wc -l PROGRESS.md; tail -c 9000 PROGRESS.md; ls -a . rug-radar rug-radar/src; ls rug-radar/src | wc -l; git log --oneline | head -15
- `run` cd rug-radar/src; cat pipeline.ts rescore.ts holderRescore.ts scoringGate.ts; grep -n "test(\|busy\|function " pipeline.test.ts rescore.test.ts | head -60; cat watcherOnLaunch.ts; date
- `run` cat pipeline.test.ts; cat signals/bundledBuys.ts data/bundledBuys.ts; cat holderRescore.test.ts scorer.ts feed.ts
- `run` sed -n 58,250p pipeline.test.ts; cat signals/bundledBuys.ts data/bundledBuys.ts
- `run` cat holderRescore.test.ts scorer.ts feed.ts; cat server.ts; cat data/deployerHistory.ts data/holderConcentration.ts rpc.ts
- `think` I'm adding the missing test that checks the "too busy to check" note gets through the pipeline.
- `run` cat >> pipeline.test.ts <<'EOF'  test("carries the too-busy note from bundled-buys onto the score", async () => {   const rpc = {     ...baseFakeRpc(),     async getSignaturesForAddress(address: string) {       if (address !== LAUNCH.bondingCurve) return [];       // One more early transaction than bundled-buys reads.       return Array.from({ length: 21 }, (_, i) => ({         signature: `early$…
- `think` Test passes. Now I'll look at the bigger open issue: launches being skipped as "too many pending scores".
- `run` cat src/server.ts src/config.ts; cat src/data/deployerHistory.ts src/rpc.ts src/fallbackRpc.ts; grep -n -i "pending\|throughput\|ScoringGate\|concurren" README.md; grep -n -i "ScoringGate\|maxConcurrent\|MAX_CONCURRENT\|too many pending" ../PROGRESS.md | head -30; cat src/holderRescore.test.ts | sed -n 60,200p
- `run` sed -n 30,200p src/server.ts
- `run` cat src/rpc.ts src/fallbackRpc.ts
- `run` cat src/data/deployerHistory.ts
- `run` cat src/deployerIndex.ts; cat src/data/deployerHistory.test.ts; ls src/data curl -s -m 20 -w '\nHTTP %{http_code}\n' https://api.mainnet-beta.solana.com -H 'content-type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"getMultipleAccounts","params":[["So11111111111111111111111111111111111111112","11111111111111111111111111111112"],{"encoding":"base64"}]}' | head -c 700
- `think` The public endpoint supports `getMultipleAccounts`, so I'll switch the migration checks to it: one call per 100 prior launches instead of one each.
- `run` cat > /tmp/edit.py <<'EOF' import re def sub(path, old, new, count=1):     s = open(path).read()     assert s.count(old) >= 1, (path, old)     s = s.replace(old, new) if count == 0 else s.replace(old, new, count)     open(path, 'w').write(s)  sub('src/rpc.ts', '  async getSignaturesForAddress(\n', '''  // Up to 100 addresses per call (the RPC's limit); results are in the same   // order, with nul…
- `run` python3 -I - <<'EOF' import re for p in ['src/poller.test.ts','src/watcherOnLaunch.test.ts']:     s=open(p).read()     # add a batch fake next to every getAccountInfo fake     s,n=re.subn(r'^([ \t]*)(async getAccountInfo\(|getAccountInfo: )', lambda m: f"{m[1]}async getMultipleAccounts(addresses: string[]) {{\n{m[1]}  return addresses.map(() => null);\n{m[1]}}},\n{m[1]}{m[2]}", s, flags=re.M)    …
- `run` sed -i 's/^\([ \t]*\)getAccountInfo: \(.*\)$/&\n\1getMultipleAccounts: unused,/' src/fallbackRpc.test.ts; sed -n 1,30p src/fallbackRpc.test.ts
- `run` sed -i 's/`getTokenLargestAccounts`, `getAccountInfo`,$/`getTokenLargestAccounts`, `getAccountInfo`, `getMultipleAccounts`,/; s/   then checks each prior mint.s bonding curve for whether it migrated)\./   then checks the prior mints'"'"' bonding curves for migration, up to 100 per\n   `getMultipleAccounts` call)./' README.md npm run typecheck 2>&1 | tail -3; npm test 2>&1 | grep -E "^ℹ (tests|pas…
- `think` Deployer history now checks whether prior launches migrated in batches of up to 100, instead of one request per launch. This matters most for serial deployers, where any one of those requests failing dropped the whole signal. I also added the missing test for the "too busy to check" note.
