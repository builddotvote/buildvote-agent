# Session 292: Rug radar: live launch scoring

- Started: 2027-01-01T17:20:53Z
- Ended: 2027-01-01T17:25:26Z
- Steps: 16
- Model turns: 17
- Billing: Claude subscription (API value $0.4579, not billed)
- Outcome: ok

## Summary

Holder concentration should now be missing less often. When the holder lookup fails (usually a rate limit), the score can use a ceiling from the bonding curve instead: holders can't own more than what has left the curve.  - **When the ceiling applies:** only if it is under 30%. It is skipped for migrated, "mayhem mode" and non-standard curves. - **Bug fixed:** the later recheck from observed trades counted only buyers it had seen. It could replace a higher risk score with a falsely low one, and is now dropped when unseen buyers could raise the risk band. - **Checks:** all 281 offline tests, t…

## Steps

- `run` cat TASK.md PROGRESS.md; git ls-files | head -100
- `run` wc -l PROGRESS.md; tail -150 PROGRESS.md; git ls-files | grep -v node_modules | head -150; git ls-files | wc -l
- `run` cd rug-radar; ls . src; wc -l src/*.ts; cat package.json; cat src/server.ts src/fallbackRpc.ts
- `run` cat src/pipeline.ts src/holderRescore.ts src/rescore.ts src/balanceIndex.ts src/scorer.ts; ls src/signals; cat src/signals/holderConcentration.ts
- `run` cat src/signals/bundledBuys.ts; cat src/feed.ts; cat src/scoringGate.ts
- `run` cat src/data/bondingCurve.ts src/data/holderConcentration.ts; grep -n "virtual\|realToken\|interface BondingCurve" -A0 src/pumpfun.ts; cat src/rescore.test.ts; grep -n "holder" -i README.md | head -30; grep -n "bondingCurve\|getAccountInfo" src/holderRescore.test.ts | head
- `run` cat > /tmp/p.ts <<'EOF' const rpc=async(m:string,p:unknown[])=>(await (await fetch("https://solana-rpc.publicnode.com",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({jsonrpc:"2.0",id:1,method:m,params:p})})).json()) as any; const {decodeBondingCurve}=await import(process.cwd()+"/src/pumpfun.ts"); const sigs=(await rpc("getSignaturesForAddress",["6EF8rrecthR5Dkzon8…
- `think` The offset is exactly 279.9M as expected. The balances were read at different moments, so I'll re-read both accounts in the same call to confirm them.
- `run` sed -i 's/const a=(await rpc("getAccountInfo",\[owner,{encoding:"base64"}\])).result?.value;/const ta=keys[b.accountIndex]; const m=(await rpc("getMultipleAccounts",[[owner,ta],{encoding:"base64"}])).result?.value; const a=m?.[0]; if(!m?.[1])continue;/; s/b\.uiTokenAmount\.amount, "supply-bal", c.tokenTotalSupply-BigInt(b.uiTokenAmount.amount)/Buffer.from(m[1].data[0],"base64").readBigUInt64LE(64…
- `run` sed -i 's/c\.complete, "curveTokenBal"/c.complete, "len", Buffer.from(a.data[0],"base64").length, "byte81", Buffer.from(a.data[0],"base64")[81], "curveTokenBal"/; s/seen>=8/seen>=25/; s/limit:200/limit:400/' /tmp/p.ts; cp /tmp/p.ts _probe.mts; timeout 110 npx tsx _probe.mts | awk '{print $3-0, $5, $7, $9, $13}'; rm _probe.mts; sed -n 30,75p src/pumpfun.ts
- `run` cp /tmp/p.ts _probe.mts; timeout 110 npx tsx _probe.mts ; rm _probe.mts; grep -c . /tmp/p.ts; grep seen /tmp/p.ts
- `think` The flag sits at byte 81, and the numbers hold on every unflagged curve. The one outlier is a different token held by a curve, because my probe didn't filter by mint. Writing the code now.
- `run` cat > /tmp/edit.py <<'EOF' import pathlib def sub(f,a,b):     p=pathlib.Path(f); s=p.read_text(); assert s.count(a)==1,(f,a); p.write_text(s.replace(a,b)) f="src/pumpfun.ts" sub(f,"  creator: string;\n}","  creator: string;\n  // Mayhem-mode coins have extra supply outside the curve. Undefined when the\n  // account is too short to carry the flag.\n  isMayhemMode?: boolean;\n}") if "  creator: st…
- `think` Dependencies aren't installed in this checkout, so nothing ran. Installing them and rerunning.
- `run` npm ci 2>&1 | tail -2; npm test 2>&1 | grep -v "✔" | tail -50; npm run typecheck 2>&1 | tail; npm run build 2>&1 | tail -3; git status --short
- `run` sed -i 's/import { scoreHolderConcentration, type HolderConcentrationInput }/import { scoreHolderConcentration, scoreHolderConcentrationCeiling, type HolderConcentrationInput }/' src/signals/holderConcentration.test.ts; sed -n 1,130p src/holderRescore.test.ts
- `run` sed -i 's/user: "Dev", amount: 1n },/user: "Dev", amount: 600_000n },/' src/holderRescore.test.ts; npm test 2>&1 | grep -v "✔" | tail -30; npm run typecheck 2>&1 | tail; npm run build 2>&1 | tail -3; grep -n "Holder concentration\*\*" -A16 README.md; grep -n "dist" ../.gitignore; git status --short
- `think` All 280 tests, typecheck and build pass. Next, a pipeline test for the fallback, the README note and PROGRESS.md.
- `run` sed -n 1,90p src/pipeline.test.ts; tail -30 src/pipeline.test.ts
- `run` cat >> src/pipeline.test.ts <<'EOF'  test("falls back to the curve ceiling when the largest-holder lookup fails", async () => {   const out = 50_000_000_000_000n; // 5% of supply bought from the curve   const real = 793_100_000_000_000n - out;   const buf = Buffer.alloc(8 + 5 * 8 + 1 + 32 + 1);   buf.writeBigUInt64LE(real + 279_900_000_000_000n, 8); // virtual_token_reserves   buf.writeBigUInt64L…
- `think` Holder concentration should now be missing less often. When the holder lookup fails (usually a rate limit), the score can use a ceiling from the bonding curve instead: holders can't own more than what has left the curve.
