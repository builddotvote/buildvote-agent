# Session 280: Rug radar: live launch scoring

- Started: 2026-12-28T11:20:40Z
- Ended: 2026-12-28T11:21:50Z
- Steps: 11
- Model turns: 12
- Billing: Claude subscription (API value $0.2819, not billed)
- Outcome: ok

## Summary

Rug radar no longer treats missing data as low risk. All 252 offline tests, the typecheck and the build pass. I haven't checked it against the live network or in a browser.  - **Bundled buys:** if any transaction lookup fails and the result is below 55, the signal is dropped and the score shows as partial. A result of 55 or more is kept and marked as approximate. - **Holder concentration:** when total supply is zero, the signal is now dropped instead of scoring 0. - **Live page:** if no signal could be checked, it shows "?" instead of a green 0. I also updated an existing test that used a sco…

## Steps

- `run` cd /home/runner/work/buildvote-agent/buildvote-agent; cat TASK.md PROGRESS.md; ls -la; git ls-files | head -100
- `run` cd /home/runner/work/buildvote-agent/buildvote-agent; wc -l PROGRESS.md; tail -150 PROGRESS.md; git ls-files | grep -v node_modules | wc -l; git ls-files rug-radar | grep -v fixtures
- `run` cd /home/runner/work/buildvote-agent/buildvote-agent/rug-radar; cat src/data/bundledBuys.ts src/signals/bundledBuys.ts src/signals/holderConcentration.ts src/data/holderConcentration.ts; cat src/pipeline.ts src/holderRescore.ts src/rescore.ts
- `run` grep -n -B8 -A20 "function safeGetTransaction" src/rpc.ts; cat src/data/bundledBuys.test.ts; grep -rn "fetchBundledBuysInput" src README.md; grep -n -i -B3 -A6 "bundled" README.md | head -80
- `run` cat > /tmp/edit.py <<'EOF' import re def sub(p, a, b, c=1):     s=open(p).read(); assert s.count(a)==c,(p,a,s.count(a)); open(p,'w').write(s.replace(a,b)) p='src/data/bundledBuys.ts' sub(p,'import type { EarlyBuy }','import type { BundledBuysInput }') sub(p,'): Promise<EarlyBuy[]> {','): Promise<BundledBuysInput> {') s=open(p).read() a=s.index('  // If no buy could be read and at least'); b=s.ind…
- `think` Adding tests for the new "drop incomplete data" rule, then running the checks and updating the README and PROGRESS.md.
- `run` cat > /tmp/edit.py <<'EOF' p='src/signals/holderConcentration.test.ts' s=open(p).read() a=s.index('test("returns a zero score with a reason when total supply is zero"'); b=s.index('test("boundary: exactly 50%') s=s[:a]+'''test("throws when total supply is zero, so the signal is dropped", () => {   assert.throws(() => scoreHolderConcentration(baseInput({ totalSupply: 0n })), /zero/); });  '''+s[b:…
- `run` cat public/feed.js; cat src/scorer.ts
- `think` A launch with every signal dropped would still show a green "0", so I'll fix that on the page too.
- `run` cat > /tmp/edit.py <<'EOF' def sub(p,a,b):     s=open(p).read(); assert s.count(a)==1,(p,a); open(p,'w').write(s.replace(a,b)) sub('public/feed.js','''        <span class="score ${scoreClass(launch.score)}">${launch.score}</span>''','''        ${renderScore(launch)}''') sub('public/feed.js','export function renderLaunch(launch) {','''// With no signals at all the combined score is 0, which would …
- `run` npm test 2>&1 | grep -A30 "failing tests" | head -40
- `think` The existing test builds a score of 85 with no signals, which the real scorer can't produce. I'll give that fixture a signal.
- `run` sed -n 14,35p public/feed.test.ts
- `run` python3 - <<'EOF' p='public/feed.test.ts'; s=open(p).read() a='''    score: 85,     signals: [],''' assert s.count(a)==1 open(p,'w').write(s.replace(a,'''    score: 85,     signals: [{ name: "liquidity", score: 85, reasons: [] }],''')) EOF npm test 2>&1 | grep -E "^ℹ (tests|pass|fail)"; npm run typecheck >/dev/null && npm run build >/dev/null && echo ok; git status --short
- `think` Rug radar no longer treats missing data as low risk. All 252 offline tests, the typecheck and the build pass. I haven't checked it against the live network or in a browser.
