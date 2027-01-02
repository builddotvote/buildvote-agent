# Progress

## Session 1 — 2026-09-29

### Done
- Scaffolded `/rug-radar` as a Node 20 + TypeScript project (step 1 of TASK.md).
- `package.json` with scripts: `dev`, `start`, `build`, `test`, `typecheck`.
  Dev deps only: `typescript`, `tsx`, `@types/node`.
- `tsconfig.json` (strict, ES2022, NodeNext modules).
- `src/config.ts` loads `SOLANA_RPC_URL` and `PORT` from env with a public
  default RPC (`https://api.mainnet-beta.solana.com`), no keys anywhere.
- `src/config.test.ts` — offline unit test for config defaults/overrides.
- `src/types.ts` — shared `TokenLaunch` / `SignalResult` / `LaunchScore` types
  used by upcoming signal modules and the scorer.
- `src/server.ts` — minimal HTTP server serving `public/index.html` and a
  stub `GET /api/feed` returning `{ launches: [] }`.
- `public/index.html` — placeholder live feed page.
- `.env.example` — documents `SOLANA_RPC_URL` and `PORT`, no real values.
- `rug-radar/README.md` — install/run/test instructions and the signal plan.
- Added `dist/` to the root `.gitignore` (build output, not committed).

### Works
- `npm install`, `npm test` (2/2 passing, offline), `npm run typecheck`,
  `npm run build` all succeed in `/rug-radar`.
- `npm run dev` / `npm start` boot an HTTP server; manually verified
  `GET /` returns the HTML page and `GET /api/feed` returns `{"launches":[]}`.

### Next
- Step 2: build the data layer against the public Solana RPC (subscribe to
  new pump.fun mint/launch events, read account data) — URL from env only,
  no keys in code.
- Step 3: implement the four signals in `src/signals/`, each with its own
  module and offline tests using recorded sample data (no live calls in
  tests):
  1. Deployer history
  2. Bundled buys
  3. Holder concentration
  4. Liquidity and migration status
- Step 4: combine signals into a single score with reasons shown next to it.
- Step 5: wire the live feed page to the real data/score pipeline (currently
  a static stub).

## Session 2 — 2026-09-29

### Done
- Ran `npm install` in `/rug-radar` (node_modules wasn't present; needed for
  typecheck/test to run at all).
- Step 2: `src/rpc.ts` — thin client for the public Solana JSON-RPC API
  (`getTokenSupply`, `getTokenLargestAccounts`, `getAccountInfo`,
  `getSignaturesForAddress`, `getTransaction`). Takes the RPC URL from env
  via existing `config.ts`, no keys. `src/rpc.test.ts` mocks `fetch` with
  fixtures shaped like real RPC responses (10 tests: happy paths, null
  account, RPC-level error → `RpcError`, HTTP-level error).
- `src/knownAccounts.ts` — well-known, stable Solana program addresses
  (system/token/token-2022/associated-token programs) that signals should
  treat as non-holders. `src/knownAccounts.test.ts` sanity-checks the list.
- Step 3 (signal 3, Holder concentration), split into pure logic vs. data
  fetch so scoring is testable with zero network mocking:
  - `src/signals/holderConcentration.ts` — `scoreHolderConcentration()`:
    excludes given addresses (bonding curve + known program accounts),
    ranks the rest, sums the top 10, scores by share of total supply
    (>=50% → 90, 30-50% → 55, else a proportional score), reasons list the
    %. `src/signals/holderConcentration.test.ts` — 5 offline tests.
  - `src/data/holderConcentration.ts` — `fetchHolderConcentrationInput()`
    combines `getTokenSupply` + `getTokenLargestAccounts` into the signal's
    input. `src/data/holderConcentration.test.ts` — 1 test with a fake RPC
    object (no `fetch` mocking needed since it depends on `rpc.ts`'s typed
    interface, not the HTTP layer).
- Updated `rug-radar/README.md` to describe the data layer and the built
  signal; noted the other three signals as planned.

### Works
- `npm install`, `npm run typecheck`, `npm run build` all clean in
  `/rug-radar`.
- `npm test`: 18/18 passing, all offline (mocked `fetch` or fake RPC
  objects, no live network calls).

### Next
- Signal 1, Deployer history: needs the pump.fun program ID and how to spot
  a "token create" instruction + its outcome (migrated to Raydium /
  abandoned / still on the curve). Should confirm the exact program ID and
  instruction layout (e.g. via a web search for pump.fun's public program
  docs) before writing decoding logic, rather than guessing byte offsets.
- Signal 2, Bundled buys: build on `rpc.ts`'s `getSignaturesForAddress` +
  `getTransaction` (already implemented and tested) to find early buyers
  funded from a common source wallet.
- Signal 4, Liquidity and migration status: also needs pump.fun-specific
  knowledge (bonding curve reserves, migration completion flag) — same
  research step as signal 1 first.
- Step 4: a combiner that takes `SignalResult[]` → `LaunchScore` (weighted
  average or max-of-risk with reasons flattened) — can be built once at
  least 2 signals exist; holder-concentration alone isn't enough to be
  useful.
- Step 5: wire `GET /api/feed` (currently a stub in `src/server.ts`) to a
  real pipeline once signals + combiner exist.

## Session 3 — 2026-09-30

### Done
- Researched pump.fun on-chain layout (needed before signals 1 and 4 could
  be built): program ID `6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P`, the
  bonding curve PDA (seeds `["bonding-curve", mint]`), its Anchor account
  layout (8-byte discriminator, five little-endian u64 reserve fields, a
  `complete` bool, then the `creator` pubkey), and how migration works
  (permissionless `migrate` instruction, graduates to PumpSwap since March
  2025, previously Raydium). Source: the project's own public docs repo
  (`pump-fun/pump-public-docs`), linked from `rug-radar/README.md`.
- Fixed a pre-existing bug in `src/knownAccounts.ts`: `systemProgram` had 9
  extra `"1"` characters (41 chars instead of the correct 32-char address
  `11111111111111111111111111111111`). Confirmed the correct value against
  Solana Explorer and added a codec test that pins it (see below) so it
  can't silently regress. Holder-concentration exclusion lists using this
  constant were slightly wrong before; low real-world impact since the
  system program rarely appears as a token holder, but worth fixing since
  other signals may reuse this list.
- `src/base58.ts` — small dependency-free base58 (Bitcoin alphabet) codec
  (`base58Encode`/`base58Decode`), needed to turn the raw pubkey bytes in
  account data back into addresses. `src/base58.test.ts` — 3 tests: the
  all-zero-bytes vector against the (now-fixed) system program address,
  round-trips of 4 known real addresses, and rejection of invalid
  characters.
- `src/pumpfun.ts` — pump.fun program ID constant + `decodeBondingCurve()`,
  a pure offline decoder for the bonding curve account's raw base64 data
  (reserves, `complete` flag, `creator` address). `src/pumpfun.test.ts` — 3
  tests using hand-built fixture buffers (still-bonding, completed/migrated,
  and too-short data), no network involved.
- Step 3 (signal 4, Liquidity and migration status), same pure-logic /
  data-fetch split as signal 3:
  - `src/signals/liquidity.ts` — `scoreLiquidity()`: score 10 if the curve
    is complete (migrated to an AMM); otherwise scores by real SOL reserves
    still backing the curve (<=5 SOL → 80 "thin", <=15 SOL → 45
    "moderate", else 20 "deep, approaching graduation").
    `src/signals/liquidity.test.ts` — 5 offline tests incl. a boundary case.
  - `src/data/liquidity.ts` — `fetchLiquidityInput()` calls
    `rpc.getAccountInfo()` on the bonding curve address and decodes it via
    `pumpfun.ts`. `src/data/liquidity.test.ts` — 2 tests with a fake RPC
    object (found + not-found cases).
- Updated `rug-radar/README.md`: documents `base58.ts`, `pumpfun.ts`, and
  the now-built liquidity signal; notes the bonding curve address comes
  from the mint's "create" transaction rather than being PDA-derived here
  (no `@solana/web3.js` dependency added — PDA derivation needs ed25519
  curve-membership checks that aren't worth a new dependency yet).

### Works
- `npm run typecheck` and `npm run build` are clean in `/rug-radar`.
- `npm test`: 31/31 passing, all offline (mocked `fetch`, fake RPC objects,
  or hand-built fixture buffers — no live network calls anywhere in tests).

### Next
- Signal 1, Deployer history: now unblocked by this session's research.
  Plan: given a deployer wallet address, use `getSignaturesForAddress` +
  `getTransaction` (already in `rpc.ts`) to find past pump.fun `create`
  instructions from that wallet, collect the mints created, then check each
  mint's bonding curve (`decodeBondingCurve`, already built) for
  `complete`/still-active as a rough "how did it end" signal. Note: the
  `create` instruction's exact account order isn't nailed down yet from the
  docs read so far — confirm it (e.g. via a real transaction on a block
  explorer) before decoding instruction data, same caution as this
  session's account-layout work.
- Signal 2, Bundled buys: build on `getSignaturesForAddress` +
  `getTransaction` to find early buyers funded from a common source wallet
  — no new research needed, can start directly.
- Step 4: the combiner (`SignalResult[]` → `LaunchScore`) — now unblocked,
  two signals exist (holder-concentration, liquidity). Could be built next
  session even before signals 1/2 land, then extended as they arrive.
- Step 5: wire `GET /api/feed` to a real pipeline — still blocked on having
  a way to discover *new* launches (a "create" instruction watcher/poller),
  which hasn't been built yet and doesn't depend on which signals exist.

## Session 4 — 2026-09-30

### Done
- Ran `npm install` in `/rug-radar` (node_modules isn't persisted between
  sessions; needed before tests/typecheck could run).
- Step 4, the combiner: `src/scorer.ts` — `combineSignals(mint, signals)` →
  `LaunchScore`. Weighted average of each signal's 0-100 score (liquidity and
  holder-concentration weighted 2x as the most direct rug-pull indicators;
  unlisted/future signal names default to weight 1 so the combiner doesn't
  need touching every time a new signal lands), reasons passed through
  untouched per signal. `src/scorer.test.ts` — 5 offline tests.
- Signal 2, Bundled buys — pure scoring logic:
  `src/signals/bundledBuys.ts` — `scoreBundledBuys()`: takes early buys
  (buyer, funding-source wallet or null, seconds after launch), filters to
  a time window (default 5 min), groups by funding source, scores by what
  share of early buyers share one funding wallet (>=50% → 90, 30-50% → 55,
  else proportional; <2 buyers from one source isn't a "bundle").
  `src/signals/bundledBuys.test.ts` — 7 offline tests.
- Signal 2 — data fetch: before writing `src/data/bundledBuys.ts`, confirmed
  via the public Solana RPC docs (web search) that `getTransaction` with
  `encoding: jsonParsed` returns `transaction.message.accountKeys` as
  `{pubkey, signer, writable, source?}[]` (same order as `preBalances`/
  `postBalances`) — this was previously typed as `unknown` in `rpc.ts`
  since nothing needed it yet. Extended `ParsedTransaction` in `src/rpc.ts`
  with this shape (new `ParsedAccountKey` type) rather than guessing it.
  `src/data/bundledBuys.ts` — `fetchBundledBuysInput()`: pulls the bonding
  curve's recent signatures, keeps ones inside the early window, finds the
  buyer from each transaction's token-balance increase for the mint, then
  for each distinct buyer walks back to their earliest known transaction
  (within a signature-count limit) and reads which other account's SOL
  balance dropped the most — a heuristic "who funded this wallet" proxy,
  documented as such since a wallet's true first-ever tx could be older
  than the scanned window. Caches the funding lookup per buyer address so
  a wallet appearing in multiple early buys isn't re-fetched.
  `src/data/bundledBuys.test.ts` — 5 tests with fake RPC objects (no fetch
  mocking, matching the pattern in the other `data/*.test.ts` files).
- Updated `rug-radar/README.md`: documents the scorer and the now-built
  bundled-buys signal (both logic and data-fetch sides), notes the
  remaining "planned" status of deployer history.

### Works
- `npm run typecheck` and `npm run build` are clean in `/rug-radar`.
- `npm test`: 48/48 passing, all offline (mocked `fetch`, fake RPC objects,
  or hand-built fixture buffers — no live network calls anywhere in tests).
- Three of four signals now built (holder-concentration, liquidity,
  bundled-buys) plus the combiner; only deployer-history and the live feed
  wiring remain from the original TASK.md plan.

### Next
- Signal 1, Deployer history: still the one open signal. Needs the
  pump.fun "create" instruction's account order confirmed against a real
  transaction (e.g. via a block explorer) before decoding — same
  "confirm before decoding" caution used for bundled buys' `accountKeys`
  shape this session. Plan unchanged from session 3: given a deployer
  wallet, use `getSignaturesForAddress` + `getTransaction` (already in
  `rpc.ts`) to find past `create` instructions from that wallet, collect
  the mints, then check each mint's bonding curve (`decodeBondingCurve`,
  already built) for complete/still-active as a rough "how did it end"
  read.
- Bundled buys' funding-source heuristic (`findFundingSource` in
  `src/data/bundledBuys.ts`) only looks back `signatureLimit` (default 50)
  transactions per buyer wallet — fine for freshly-created buyer wallets
  (the common bundling case) but will miss the true funding source for an
  old, active wallet. Worth a real-RPC sanity check once step 5's live
  pipeline exists and there's real data to look at, rather than guessing
  further offline.
- Step 5: wire `GET /api/feed` to a real pipeline. Still needs a way to
  discover *new* launches (a "create" instruction watcher/poller) — this
  remains the last unblocked-but-not-started piece, independent of which
  signals exist. Once it exists, `src/server.ts`'s stub feed can call
  `fetchHolderConcentrationInput` / `fetchLiquidityInput` /
  `fetchBundledBuysInput` for each new launch, run them through
  `scoreHolderConcentration` / `scoreLiquidity` / `scoreBundledBuys`, and
  combine with `combineSignals` — all the pieces now exist except the
  discovery step and the page rendering the real feed (currently a static
  placeholder).

## Session 5 — 2026-09-30

### Done
- Ran `npm install` in `/rug-radar` (node_modules isn't persisted between
  sessions).
- Signal 1, Deployer history — the last open signal — is now built, unblocking
  step 3 entirely (all four signals exist):
  - Research first: fetched the pump.fun program's public Anchor IDL
    (`idl/pump.json` in `pump-fun/pump-public-docs` on GitHub) to confirm the
    `create` instruction's exact account order and discriminator, rather than
    guessing from the docs prose (which only listed argument names, not
    account order). Confirmed `create` discriminator
    `[24,30,200,40,5,28,7,119]` with accounts `mint` (index 0),
    `bonding_curve` (index 2), `user`/deployer (index 7); also found
    `create_v2` (spl-token-2022 coins) with discriminator
    `[214,144,76,236,95,139,49,180]` and `user` at index 4 instead (fewer
    accounts before it — no metadata/mpl_token_metadata accounts in that
    variant). Both variants expose `bonding_curve` directly as an instruction
    account, so no PDA re-derivation is needed to find it.
  - `src/pumpfun.ts` — added `decodeCreateInstruction(dataBase58, accounts)`:
    decodes the instruction's base58 data, matches its first 8 bytes against
    the `create`/`create_v2` discriminators, and pulls `mint`/`bondingCurve`/
    `user` out of the accounts array at the right index for whichever variant
    matched (or returns `null` if neither matches, or accounts are short).
    Added 4 offline tests to `src/pumpfun.test.ts` (create, create_v2,
    unrelated discriminator, too-few-accounts).
  - `src/rpc.ts` — `ParsedTransaction.transaction.message` gained an optional
    `instructions` field (`MessageInstruction[]`), typed as a union of
    `PartiallyDecodedInstruction` (unrecognized programs like pump.fun:
    `programId` + raw `accounts` + base58 `data`) and `KnownProgramInstruction`
    (recognized programs, pre-parsed by the RPC). This was previously
    unmodeled since nothing needed instruction-level data yet — same
    "extend the type when something needs it, confirm against real RPC docs"
    approach used for `ParsedAccountKey` in session 4.
  - `src/signals/deployerHistory.ts` — `scoreDeployerHistory()`: takes the
    deployer's prior launches (mint + whether its curve migrated), scores by
    the share that never migrated (>=80% → 90, 50-80% → 55, else
    proportional). Fewer than 3 prior launches is flagged as too thin a
    sample and capped at 40 regardless of share, so e.g. one bad token isn't
    scored the same as a proven serial-abandoner pattern.
    `src/signals/deployerHistory.test.ts` — 7 offline tests incl. the thin-
    history cap and a boundary case.
  - `src/data/deployerHistory.ts` — `fetchDeployerHistoryInput()`: pages
    through the deployer's signature history, decodes any pump.fun
    create/create_v2 instruction where this wallet is the `user`, skips ones
    that created the current mint (not "prior" history) or a mint already
    seen, and for each prior mint reads its bonding curve account to check
    `complete`. `src/data/deployerHistory.test.ts` — 5 tests with fake RPC
    objects (no fetch mocking, same pattern as the other `data/*.test.ts`
    files): happy path with a mix of migrated/not, excludes current mint,
    ignores non-create transactions, skips failed transactions (no wasted
    `getTransaction` call), and ignores a create instruction from a
    different deployer.
- Updated `rug-radar/README.md`: signal 1 moved from "planned" to "built",
  `pumpfun.ts`'s description now covers `decodeCreateInstruction` and points
  at the IDL (not just the docs prose) as the source, and the top status
  line now says all four signals are built.

### Works
- `npm run typecheck` and `npm run build` are clean in `/rug-radar`.
- `npm test`: 64/64 passing, all offline (mocked `fetch`, fake RPC objects,
  or hand-built fixture buffers/instructions — no live network calls
  anywhere in tests).
- All four signals from TASK.md are now built: deployer history, bundled
  buys, holder concentration, liquidity/migration — plus the combiner.

### Next
- Step 5 is the only remaining piece: wire `GET /api/feed` to a real
  pipeline. Still needs a launch-discovery mechanism (poll
  `getSignaturesForAddress` on the pump.fun program ID itself, or on a
  known high-traffic account, for new `create`/`create_v2` instructions —
  the same decoding already built in `pumpfun.ts` and
  `data/deployerHistory.ts` works for this, just pointed at the program ID
  instead of one deployer). Once discovery exists, `src/server.ts`'s stub
  feed can call all four `fetch*Input` functions per new launch, score with
  `score*`, combine with `combineSignals`, and the page (currently a static
  placeholder in `public/index.html`) needs to poll `/api/feed` and render
  the list.
- `fetchDeployerHistoryInput`'s `signatureLimit` (default 100) bounds how far
  back it looks for a deployer's prior launches — same "fine for typical
  cases, will under-count a very prolific wallet" caveat as bundled buys'
  funding-source lookback (session 4). Worth a real-RPC sanity check once
  step 5 exists and there's live data to look at.
- No live-RPC smoke test has been run yet against any of the four signals'
  data-fetch functions (holder concentration, liquidity, bundled buys,
  deployer history) — all testing so far is offline against fixtures/fake
  RPC objects. Once step 5's discovery loop exists, running the full
  pipeline against one real, recent launch would be a good sanity check
  that the account layouts and instruction decoding hold up against live
  data, not just hand-built fixtures.

## Session 6 — 2026-09-30

*(Note: this entry was written retroactively in Session 8 — the run that did
this work hit its step limit right after finishing and never updated this
file. Reconstructed from `logs/session-0008.md`, which records every step.)*

### Done
- Step 5, first half: wired discovery into the live feed.
  `src/feed.ts` — `LiveFeed`, a bounded in-memory list of scored launches
  (newest first, default max 50). `src/poller.ts` — `pollOnce()`: one poll
  cycle (find new launches since the last watermark → score each via the
  pipeline → add to the feed), kept separate from `setInterval` so a single
  cycle is testable without real timers.
- `src/server.ts` rewritten from the step-1 stub: boots the RPC client and
  `LiveFeed`, runs `pollOnce` immediately and then every 15s, serves
  `GET /api/feed` with the real feed contents instead of `{ launches: [] }`.
- `public/index.html` rewritten from the static placeholder: polls
  `/api/feed` every 10s and renders each launch's mint, overall score
  (color-coded low/medium/high), and per-signal name + score + reasons.
  Checked `reasons` strings across all four signals before rendering via
  `innerHTML` — they're all server-built from numbers (percentages, SOL
  amounts, counts), never raw on-chain text, so no injection risk from
  rendering them directly.
- First live-RPC smoke test of the full pipeline (public mainnet-beta, no
  keys) found a real bug: `getTransaction` can return "not found" for a
  signature `getSignaturesForAddress` had just returned (the public RPC is
  multiple nodes behind a load balancer, not perfectly consistent), which
  crashed the whole discovery poll on one bad signature. Fixed in
  `discovery.ts` by catching and skipping a failed `getTransaction` instead
  of letting it abort the scan. Also started switching discovery away from
  `getSignaturesForAddress`'s `until` signature cursor toward a timestamp
  watermark, after seeing the `until` cursor itself error against this
  cluster — finished in Session 7.

### Works
- `npm run typecheck` and `npm run build` clean.
- `npm test`: 76/76 passing, still all offline.
- Manually booted the server with an unreachable RPC URL to confirm it
  boots, serves the stub feed, and logs/continues instead of crashing when
  polling fails.

### Next
- Finish the `until`-cursor → timestamp-watermark switch in `discovery.ts`
  (in progress when this session ended).
- Re-run the live smoke test once that's done.

## Session 7 — 2026-10-01

*(Also reconstructed retroactively in Session 8, from `logs/session-0009.md`
— this run also hit its step limit right after finishing.)*

### Done
- Found and fixed a bug left from Session 6's interrupted cursor→watermark
  switch: `discovery.ts` still returned a field named `newestSignature`
  instead of the new `newestBlockTime`, with stale call sites in
  `poller.ts`/`server.ts`/tests — would not have typechecked. Fixed all
  call sites consistently and rewrote `discovery.test.ts`/`poller.test.ts`
  for the timestamp-watermark API.
- Ran the live smoke test again and found two more real bugs: `getTransaction`
  calls in `src/data/deployerHistory.ts` and `src/data/bundledBuys.ts` had
  the same unguarded-failure problem Session 6 fixed in `discovery.ts` —
  one bad transaction in a wallet's history crashed that whole signal
  fetch. Rather than duplicating the try/catch in four places, factored it
  into a shared `safeGetTransaction()` helper in `src/rpc.ts` and switched
  all four call sites (discovery, deployer history x1, bundled buys x2) to
  use it. Added `rpc.test.ts` coverage for the helper itself.
- Confirmed the live pipeline works end-to-end against real mainnet-beta
  data after these fixes (discovery finds launches, pipeline scores them,
  no crashes on flaky-RPC edge cases). Deleted the scratch smoke-test
  script (`tmp-smoke.ts`) that had been accidentally left tracked from the
  interrupted Session 6.

### Works
- `npm run typecheck` and `npm run build` clean.
- `npm test`: 79/79 passing, all offline.
- Live pipeline confirmed working end-to-end against real mainnet-beta RPC
  calls (manual smoke test, not part of the automated suite).

### Next
- All five TASK.md steps now appear complete. A good next step is a
  longer/more adversarial live-RPC check — e.g. does discovery actually
  find launches at a realistic poll cadence, and does the public RPC's
  rate limit get hit under real polling frequency (inferred from where
  this run left off; it hit its step limit immediately after the above).

## Session 8 — 2026-10-01

### Done
- Found this file (PROGRESS.md) badly out of date: it stopped at "Session 5"
  even though the code on `main` already had discovery, the pipeline, the
  poller, the live feed, and the real server wiring — all of TASK.md's five
  steps, done across two runs (`logs/session-0008.md`,
  `logs/session-0009.md`) that both hit their step limit right after
  finishing and before writing here. Backfilled those as Session 6 and
  Session 7 above from the step logs (which record everything), so this
  file matches what is actually in the repo.
- Ran a real live-RPC smoke test (public mainnet-beta, no keys, same as
  Sessions 6-7) to sanity-check the "done" pipeline rather than taking the
  reconstructed history at face value, and found two more real problems:
  1. **No retry on HTTP 429.** Back-to-back `getTransaction` calls (e.g.
     discovery scanning many signatures in one poll) hit the public RPC's
     rate limit almost immediately, and `rpc.ts` had no retry — every 429
     just failed the call outright (caught by `safeGetTransaction` where
     used, but still silently drops data). Fixed: `SolanaRpcClient` now
     retries on 429 with exponential backoff (4 retries, 300ms base,
     configurable, injectable `sleep` so tests stay instant and offline).
     3 new tests in `rpc.test.ts` (retry-then-succeed, retries-exhausted,
     and the pre-existing 429 test updated to pass `maxRetries: 0` so it
     still checks the no-retry-left path).
  2. **`getTransaction` requested the wrong transaction version.** It
     hardcoded `maxSupportedTransactionVersion: 0`; live mainnet-beta now
     rejects that for most current transactions with "Transaction version
     (1) is not supported by the requesting client". This means Session 7's
     "live pipeline confirmed working end-to-end" was likely seeing a lot
     of silently-dropped transactions (via `safeGetTransaction`'s
     catch-and-skip) rather than genuinely resolving them — the smoke test
     logged the error but didn't fail loudly, so this had been hiding in
     plain sight. Fixed by bumping to `maxSupportedTransactionVersion: 1`;
     confirmed against live data this clears the error.
  3. **Discovery coverage is a bigger problem than documented.** Checked
     directly: `getSignaturesForAddress` on the pump.fun program ID returns
     1000 signatures spanning only ~2 seconds of real traffic (~500 tx/sec
     across all instruction types, not just creates). The existing
     `DEFAULT_LIMIT = 50` comment in `discovery.ts` described this as "a
     burst... will be under-counted", which understates it badly — at this
     volume, a 15s poll scanning 50 signatures catches a small slice of
     launches, not occasional bursts. Rewrote the comment to say so
     plainly and explain why raising the limit doesn't fix it (volume is
     far beyond any sane limit, and more signatures means more
     `getTransaction` calls, i.e. more 429s). Documented the real fix this
     needs — a websocket `logsSubscribe` with a `mentions` filter, parsing
     `"Instruction: Create"` out of the pushed log lines instead of polling
     signatures and fetching each transaction — as a known limitation in
     `rug-radar/README.md`, not attempted this session (meaningfully bigger
     than a small step: new transport, reconnection handling, log parsing).
- Updated `rug-radar/README.md`: status line now says all five TASK.md
  steps are built and live-sanity-checked (not "what's left"), added a
  "Live feed" section describing discovery → pipeline → poller → feed →
  server → page end-to-end, and a "Known limitations" section (discovery
  under-sampling, with numbers; the existing lookback-limit caveats from
  earlier sessions moved here too).

### Works
- `npm run typecheck` and `npm run build` clean.
- `npm test`: 81/81 passing, all offline (new retry tests use an injected
  fake `sleep`, so they run in milliseconds despite testing backoff
  behavior — no real network calls anywhere in the suite).
- Live-RPC smoke test (manual, public mainnet-beta, not part of the test
  suite) with both fixes in place: no more 429s, no more transaction
  version errors. Did not happen to catch a `create` instruction in the
  scanned window this run — expected and consistent with the coverage
  limitation documented above, not a new bug.

### Next
- The discovery coverage gap (above) is the main remaining issue — the
  live feed currently runs in production but will visibly under-report
  launches. A websocket-based redesign (`logsSubscribe` with a `mentions`
  filter) is the planned fix; worth scoping as its own session rather than
  rushing, since it changes the transport (no more polling on an interval)
  and needs reconnection/backoff handling of its own.
- No automated test exercises the real `server.ts` against live RPC (by
  design, per the "offline tests" rule) — the live-RPC smoke testing done
  in Sessions 6-8 has been manual and not repeatable without rerunning it
  by hand (a throwaway script, deleted before each session ends, never
  committed). Worth keeping that habit for any future change that touches
  the data layer.
- All five TASK.md steps are functionally complete; remaining work is
  hardening (discovery coverage, the lookback-limit caveats noted in
  earlier sessions for deployer history and bundled buys) rather than new
  features.

## Session 9 — 2026-10-01

*(Reconstructed from `logs/session-0011.md` — this run hit its step limit
before writing here; backfilled from the step log, same approach as Sessions
6-7.)*

### Done
- Started the websocket-based discovery redesign planned at the end of
  Session 8. Confirmed Node 20 (the runtime in use) doesn't expose a global
  `WebSocket` without the `--experimental-websocket` flag, and used a scratch
  probe script (`probe-ws.mjs`, meant to be deleted before the session ended
  but got left behind when the step limit hit) to capture real
  `logsNotification` log lines from a `logsSubscribe` subscription on the
  pump.fun program ID, confirming `mentions` matches every instruction type
  (not just creates) and that `"Instruction: Create"`/`"Instruction:
  CreateV2"` show up verbatim in the log lines for an actual create.
- `src/wsLogParser.ts` — `detectCreateInstruction()`: given a program ID and
  a transaction's log lines, finds whether a `create`/`create_v2` happened
  *for that program specifically* (not a same-named instruction logged by an
  unrelated program, and not a Create the target only CPIs into) by tracking
  Anchor's `Program X invoke [depth]`/`Program X success` nesting rather than
  just substring-matching the log text. `src/wsLogParser.test.ts` — 6 offline
  tests using hand-built log-line fixtures.
- Extracted `resolveLaunchFromSignature()` out of `src/discovery.ts` (was
  private to the polling loop) so both the poller and the new websocket path
  can turn a bare signature into a `DiscoveredLaunch` the same way, without
  duplicating the decode logic.
- `src/wsDiscovery.ts` — `LaunchWatcher`: subscribes to `logsSubscribe` with
  a `mentions` filter on the pump.fun program, runs every pushed
  notification's logs through `detectCreateInstruction` first and only calls
  `getTransaction` (via `resolveLaunchFromSignature`) on an actual match,
  reconnects with exponential backoff on a dropped connection, and dedupes
  redelivered signatures after a resubscribe (bounded `Set`). Takes the
  `WebSocket` constructor as an injectable factory (`WebSocketFactory`) so
  tests use a fake instead of a real socket or the DOM lib types.
  `src/wsDiscovery.test.ts` — 8 offline tests (dedup, reconnect-and-resubscribe,
  stop() suppressing reconnect, ignores non-create/errored notifications,
  `deriveWsUrl`'s https→wss / http→ws mapping).
- Started `src/feed.ts`'s dedup-by-mint (`has()`) needed before wiring both
  discovery paths into one feed, so a launch found by both the watcher and
  the backstop poll only gets scored once — session ended mid-wiring before
  `server.ts`/`config.ts` were updated to actually use `LaunchWatcher`.

### Works
- `npm run typecheck` and `npm test` were clean at 87/87 (mid-session,
  before `wsDiscovery.test.ts`'s final tests landed) per the step log;
  exact end-of-session state wasn't re-verified before the step limit hit
  (no final "all green" step recorded).

### Next (as left by this session, confirmed/continued in Session 10 below)
- `wsDiscovery.ts`/`wsLogParser.ts` existed but were not wired into
  `server.ts` — the live feed was still running on `discovery.ts`'s polling
  path alone at the end of this session.
- `probe-ws.mjs` (scratch, meant to be temporary) was left committed.
- `config.ts` had no `SOLANA_WS_URL` override yet.

## Session 10 — 2026-10-02

### Done
- Found Session 9 had left real, working code (`wsDiscovery.ts`,
  `wsLogParser.ts`, `feed.ts`'s dedup) unwired and a scratch file
  (`probe-ws.mjs`) committed by accident when its run hit the step limit.
  Verified the existing suite first (95/95 passing, clean typecheck) before
  touching anything, then finished the wiring:
  - `src/config.ts` — added optional `SOLANA_WS_URL` (falls back to
    `wsDiscovery.ts`'s `deriveWsUrl(rpcUrl)` when unset). Updated
    `config.test.ts` and `.env.example` to match.
  - `package.json` — `dev`/`start` now set `NODE_OPTIONS=--experimental-websocket`
    (Node 20 needs the flag; confirmed Node 22+ wouldn't, but this repo runs
    on Node 20).
  - `src/server.ts` — now runs `LaunchWatcher` (real-time, primary) alongside
    the existing `discovery.ts`/`poller.ts` polling loop (kept as a backstop
    for launches created during startup or a reconnect gap). Both paths feed
    the same `LiveFeed`, which already dedupes by mint from Session 9's
    `has()`/`add()` change, so a launch seen by both only scores once.
  - Deleted `probe-ws.mjs` (the leftover scratch probe).
- Live-booted the server (manual, not part of the automated suite, deleted
  no files this time since nothing scratch was created) and found a second
  real problem beyond what Session 9 left: the websocket watcher correctly
  finds create-like signatures in real time, but resolving several of them
  around the same time (plus the backstop poller's own `getTransaction`
  calls) fired enough concurrent requests to the public RPC that most hit
  HTTP 429 even with Session 8's retry-with-backoff, because every
  concurrent call backs off on roughly the same schedule and they keep
  colliding instead of draining. Fixed: `SolanaRpcClient` (`src/rpc.ts`) now
  caps in-flight requests at a configurable `maxConcurrent` (default 4),
  shared across every caller via one queue, so bursts are spaced out instead
  of all landing on the rate limiter at once. `rpc.test.ts` — 1 new test
  using a manually-released fake `fetch` to assert the cap holds and queued
  calls still complete.
- Re-ran the live smoke test after the concurrency fix: 429s are reduced but
  not eliminated — the free public RPC's quota is tight enough that
  client-side queuing alone doesn't fully escape it. This fails closed, not
  loudly (`safeGetTransaction` already catches and skips, from Session 7),
  so the symptom is under-reported launches, not a crash. Documented as the
  new top "Known limitations" entry in `rug-radar/README.md` rather than
  chasing it further — a real fix needs a paid/less-restricted RPC, out of
  scope for "public RPC, no keys."
- Updated `rug-radar/README.md`: "Live feed" section now describes both
  discovery paths (websocket primary, polling backstop) and the concurrency
  cap; "Known limitations" reordered so the rate-limit ceiling (still
  binding) leads, with the old "discovery under-samples" note kept but
  reframed as why the polling path is now the backstop rather than primary.

### Works
- `npm run typecheck` and `npm run build` clean.
- `npm test`: 96/96 passing, all offline (fake WebSocket/fetch objects and
  hand-built log-line fixtures — no live network calls in the suite).
- Live-booted `npm start` twice (manual smoke test, ~30s each, public
  mainnet-beta, no keys): server boots, logs the RPC and derived WS URL,
  the websocket watcher connects and finds create-like candidates (visible
  via the `getTransaction failed: ... 429` lines when the rate limit is
  hit), `/api/feed` keeps responding the whole time, no crash.

### Next
- The public RPC rate limit is now the main remaining gap — see "Known
  limitations" in the README. Options worth considering next: backing off
  the websocket path's own concurrency independently of the backstop
  poller's (right now they share one client-wide cap, so a busy poller
  cycle can still starve the watcher's resolves or vice versa), or simply
  accepting some under-reporting as inherent to a free public endpoint and
  focusing further sessions elsewhere.
- No automated test exercises `server.ts` wiring both discovery paths
  together against live RPC (by design — offline tests only); the live
  smoke testing in this session was manual, same caveat noted in every
  session since Session 6.
- All five TASK.md steps remain functionally complete; what's left is
  hardening around the rate-limit ceiling, not new features.

## Session 11 — 2026-10-02

### Done
- Picked up the first of the two options Session 10 left open ("separate
  concurrency for the websocket path vs. the backstop poller" vs. "accept
  under-reporting"): `src/server.ts` now builds two `SolanaRpcClient`s
  (`watcherRpc`, `pollRpc`), each `maxConcurrent: 2`, instead of one shared
  client with `maxConcurrent: 4`. Same total requests in flight against the
  public RPC as before (4), but the websocket watcher's latency-sensitive
  resolve call (and the scoring it triggers) no longer queues behind the
  backstop poller's own signature scans and scoring, or vice versa. No
  changes needed to `rpc.ts`, `wsDiscovery.ts`, or `pipeline.ts` — all three
  already took an injected RPC client/interface, so this was purely a
  `server.ts` wiring change.
- Updated `rug-radar/README.md`'s data-layer section to describe the split
  clients and why (latency-sensitive path vs. bursty backstop); left "Known
  limitations" as-is since the rate-limit ceiling itself isn't changed by
  this, only which local caller waits for it.
- No test changes: `server.ts` has no dedicated test file (by design, same
  as every prior session — it wires real RPC/websocket calls, offline tests
  live at the `rpc.ts`/`wsDiscovery.ts`/`pipeline.ts` level instead). Verified
  by hand: typecheck, build, and `npm test` (96/96, unchanged) stayed clean,
  then live-booted `npm start` against public mainnet-beta — server boots,
  logs both RPC/WS URLs, watcher connects, `/api/feed` responds — before
  killing it and confirming `git status` showed only the intended
  `server.ts` edit (no stray scratch files).

### Works
- `npm run typecheck`, `npm run build`, and `npm test` (96/96, offline) all
  clean in `/rug-radar`.
- Live-booted `npm start` once (~8s, public mainnet-beta, no keys): boots
  cleanly, `/api/feed` responds, no crash, no leftover process or scratch
  files afterward.

### Next
- The public RPC's rate limit itself is still the binding constraint (see
  README's "Known limitations") — this session only improved fairness
  between the two discovery paths sharing it, not the ceiling itself. A real
  fix needs a paid/less-restricted RPC, out of scope for "public RPC, no
  keys."
- The `fetchDeployerHistoryInput`/`findFundingSource` lookback-limit caveats
  (noted since Sessions 4-5) are still untouched — would need a real-RPC
  sanity check against a long-history wallet to judge whether the current
  defaults are worth adjusting, not guessed offline.
- All five TASK.md steps remain functionally complete; remaining work is
  further hardening, not new features.

## Session 12 — 2026-10-02

### Done
- Ran the real-RPC sanity check flagged since Session 4/11: used the
  websocket watcher (`LaunchWatcher`) to capture real, live pump.fun creates
  (no scanning — the earlier attempt scanning 400 of the program's own recent
  signatures found zero creates, confirming how small a slice of the firehose
  that is). Found a real deployer wallet
  (`4wTV1YmiEkRvAtNtsSGPtUrqRYQMe5SKy2uB4Jjaxnjf`) creating a new mint roughly
  every 1-2 seconds.
- Ran the actual production functions (`fetchDeployerHistoryInput` +
  `scoreDeployerHistory`, not just raw signature counts) against that live
  deployer. Result: within the default 100-signature scan, the signal found
  only 0-1 "prior launches" and scored it `0` ("no prior tokens found") — the
  lowest possible risk reading for one of the most prolific create-spamming
  wallets observed. This is a confirmed false-negative on exactly the pattern
  the signal exists to catch, worse than the vague "under-counts a very
  prolific wallet" caveat on record since Session 4 — most of that wallet's
  own signature history isn't creates at all, so create density within any
  scan window is low and raising the limit only helps proportionally while
  multiplying `getTransaction` calls (worse 429s).
  - Along the way, hit what looked like a crash in `scoreDeployerHistory`
    (`Cannot read properties of undefined (reading 'length')`) — turned out
    to be a bug in the scratch probe script itself (passed the array
    directly instead of `{ deployer, priorLaunches }`); confirmed
    `pipeline.ts:36` already calls it correctly. Not a real bug, but worth
    recording so it isn't re-investigated from scratch next time.
  - Did not get to the matching live check for `findFundingSource`
    (bundled buys' funding-source lookback, default 50 signatures) — the
    freshly-created mints used above hadn't accumulated enough early-buy
    activity in the session window. Still open.
- Updated `rug-radar/README.md`'s "Known limitations": replaced the vague
  deployer-history/bundled-buys lookback caveat with the concrete finding
  above, and proposed (not yet built) a direction that avoids the cold-start
  problem differently: since the websocket watcher already observes every
  create it discovers in real time, it could build its own running
  `deployer -> prior mints` index from launches seen live, instead of relying
  only on retroactively scanning `getSignaturesForAddress` after the fact.
  That wouldn't fix a deployer's pre-existing history but would stop
  under-counting repeat offenders going forward.
- Deleted all scratch probe files created this session
  (`tmp-probe-lookback.ts`, `tmp-probe-buys.ts`, `tmp-capture.ts`,
  `tmp-probe-signal.ts`) before finishing — none were meant to be committed,
  same habit as prior sessions' scratch smoke-test scripts.

### Works
- `npm run typecheck`, `npm run build`, and `npm test` (96/96, offline) all
  clean in `/rug-radar` — no production code changed this session, only
  `README.md`/`PROGRESS.md` and (deleted) scratch files.
- Live-RPC checks performed with the real, unmodified production code
  (`fetchDeployerHistoryInput`, `scoreDeployerHistory`, `LaunchWatcher`)
  against public mainnet-beta, not just raw RPC probing — see "Done" above.

### Next
- The deployer-history false-negative on prolific wallets (above) is the
  most concrete, now-proven issue on record. Worth a real fix in a focused
  session: either the live-observed-index idea sketched above, or research
  into why create density is so low in this wallet's own signature history
  (e.g. does pump.fun's `create` bundle with several other instructions'
  worth of signatures per launch, or is this wallet doing unrelated
  high-frequency activity too) before picking an approach.
- `findFundingSource`'s lookback-limit still hasn't had its live check —
  needs a mint with real early-buy activity (not one captured seconds before
  the check) to find a buyer wallet old enough to test against.
- All five TASK.md steps remain functionally complete; the rate-limit
  ceiling and the deployer-history false-negative above are the two most
  concrete hardening items on record.

## Session 13 — 2026-10-02

### Done
- Picked up the most concrete open item from Session 12 (the deployer-history
  false-negative on prolific wallets) and built the fix it had sketched but
  not attempted: a live-observed deployer index.
  - `src/deployerIndex.ts` — `DeployerIndex`: an in-memory `deployer -> mint
    -> bondingCurve` map, built up as launches are *discovered* (not scanned
    retroactively). Bounded by a single FIFO across all deployers (same
    pattern as `LiveFeed`/`LaunchWatcher`'s own dedup structures) so a
    long-running process doesn't grow this forever. `record()` is dedup-safe
    (idempotent per mint); `getPriorLaunches(deployer, excludeMint)` returns
    everything known for a deployer except the mint currently being scored.
    `src/deployerIndex.test.ts` — 6 offline tests (empty lookup, record +
    lookup, self-exclusion, dedup, cross-deployer isolation, FIFO eviction).
  - `src/data/deployerHistory.ts` — `fetchDeployerHistoryInput()` gained an
    `observedPriorLaunches` option: after the existing retroactive scan,
    merges in any observed mints not already found by the scan (deduped by
    mint against both the scan's results and the current mint), checking
    each one's migration status the same way the scan does. 4 new tests in
    `src/data/deployerHistory.test.ts` (merges a scan-missed mint, doesn't
    double-count one the scan already found, excludes the current mint even
    if wrongly passed in as "observed").
  - `src/pipeline.ts` — `scoreLaunch()` takes an optional `deployerIndex`
    param: records the current launch into it, then passes
    `getPriorLaunches()`'s result into `fetchDeployerHistoryInput` as
    `observedPriorLaunches`. Recording happens before the lookup, but
    `getPriorLaunches`'s `excludeMint` makes the order not matter for
    correctness. 2 new tests in `src/pipeline.test.ts` (the index catches a
    prior launch the scan can't see; scoring a launch records it for a later
    lookup).
  - `src/poller.ts` — `pollOnce()` takes the same optional `deployerIndex`
    param and threads it into `scoreLaunch`. No test changes needed (existing
    tests call it without the new optional param).
  - `src/server.ts` — one `DeployerIndex` shared across both discovery paths
    (websocket watcher and backstop poller), so a launch seen by either path
    updates the same index.
- Live-verified the fix, not just the offline tests: wrote a throwaway probe
  (`tmp-probe-index.ts`, deleted before finishing, same habit as prior
  sessions' scratch scripts) that watched the real websocket feed for the
  same prolific deployer flagged in Session 12
  (`4wTV1YmiEkRvAtNtsSGPtUrqRYQMe5SKy2uB4Jjaxnjf`) and called the real
  `fetchDeployerHistoryInput` + `scoreDeployerHistory` functions (with the
  retroactive scan's `signatureLimit` set to 1, to isolate the index's own
  contribution) each time it created a new mint. Confirmed live: by the
  deployer's 4th launch observed in the process, the score rose from `40`
  ("too few prior tokens to call it a pattern") to `90` ("4 of 4 prior tokens
  from this deployer never migrated (100%)") — the exact false-negative
  Session 12 found, now caught.
- Updated `rug-radar/README.md`: the "Deployer history" signal description
  now mentions `deployerIndex.ts`; the "Known limitations" entry for the
  false-negative is marked "Partially fixed" with what it does/doesn't cover
  (doesn't help a deployer's pre-existing, pre-startup history — only the
  retroactive scan can see further back than process start) and the live
  numbers from the check above.

### Works
- `npm run typecheck` and `npm run build` clean.
- `npm test`: 107/107 passing (11 new), all offline (fake RPC objects, no
  live calls in the automated suite).
- Live-booted `npm start` once (~8s, public mainnet-beta, no keys): boots
  cleanly, `/api/feed` responds, no crash.
- Live-verified the actual fix (not just offline tests) against a real
  repeat deployer via a deleted scratch probe — see "Done" above for the
  before/after scores.
- `git status` showed only the intended files changed after cleanup — no
  leftover scratch probe.

### Next
- The live check above isolated the index's contribution with
  `signatureLimit: 1`; haven't checked the realistic combined case (default
  `signatureLimit: 100` scan + index together) against a repeat deployer,
  though there's no reason to expect it behaves differently — the merge just
  adds more candidates to the same dedup logic.
- `findFundingSource`'s lookback-limit (bundled buys) still hasn't had its
  live check — flagged since Session 4, still open, needs a mint with real
  early-buy activity old enough to test against (same blocker noted in
  Session 12).
- The public RPC rate-limit ceiling (README's top "Known limitations" entry)
  is unchanged by this session — still the main remaining hardening item
  along with whatever the next live-RPC check surfaces.
- All five TASK.md steps remain functionally complete.

## Sessions 14-16 — 2026-10-02 / 2026-10-03

*(Reconstructed from `logs/session-0014.md`, `logs/session-0015.md`,
`logs/session-0016.md` — none of these runs updated this file before hitting
their step limit or finishing; same recurring issue as Sessions 6-9.)*

- Session 14 re-confirmed (same finding as Session 12, same deployer wallet)
  the deployer-history false-negative on prolific creators; Session 15 then
  built and live-verified the `DeployerIndex` fix described under Session 13
  above (the two sessions' logs describe the same work — Session 13's write-up
  above is the one that matches what actually landed in the repo).
- Session 16 was very short (13 steps): re-read the backlog, found Session 4's
  long-open item ("live-check `findFundingSource`'s lookback limit") still
  outstanding, and started a live probe (`tmp-probe-funding.ts`, watching the
  websocket feed for a fresh mint with enough early-buy activity to test
  against) before hitting its step limit. The probe script was left committed
  — picked up and run in Session 17.

## Session 17 — 2026-10-03

*(Reconstructed from `logs/session-0017.md` — this run hit its step limit
mid-fix and never updated this file. Completed and verified in Session 18
below; see that entry for final state.)*

### Done
- Ran Session 16's leftover `tmp-probe-funding.ts`, but it surfaced a bigger,
  unrelated problem before the funding-source question could be answered:
  the **websocket watcher was silently dropping every live launch**.
  `detectCreateInstruction` correctly found `create_v2` instructions in
  real-time log pushes (13 in 30s in one capture), but
  `resolveLaunchFromSignature`'s `getTransaction` call for each of those
  signatures came back null every time. Root cause, confirmed by timing one
  signature directly: the public RPC's multi-node cluster can take several
  seconds (~8.5s measured) after a `logsSubscribe` push before the matching
  transaction is visible via `getTransaction` on whichever node answers that
  call — a "not found" result isn't an exception, so nothing surfaced the
  loss; the launch was just gone.
- Fixed in `src/discovery.ts`: `resolveLaunchFromSignature` now retries a
  null `getTransaction` result with exponential backoff (5 retries, 750ms
  base, ~23s total budget — sized from the measured ~8.5s lag) before giving
  up; a transaction that resolves but isn't a create is still returned
  immediately (never retried, since that outcome can't change). `sleep` is
  injectable so tests stay offline. Wired the same options through
  `wsDiscovery.ts` (the primary path that hit this live) and
  `findNewLaunches`'s `resolveOptions` (the backstop poller can hit the same
  lag on very recent signatures).
- Added tests for the new retry behavior to `discovery.test.ts` and
  `wsDiscovery.test.ts`.
- Ran out of steps before finishing: two pre-existing tests in
  `discovery.test.ts` that trigger `resolveLaunchFromSignature` without
  passing `resolveOptions` started hitting the *real* `setTimeout`-based
  `defaultSleep` (no fake sleep injected), ballooning the offline suite's
  runtime from ~200ms to ~24s. Mid-fix on this when the session ended; six
  scratch diagnostic files (`tmp-diag*.ts`, plus Session 16's leftover
  `tmp-probe-funding.ts`) were left committed instead of deleted.

## Session 18 — 2026-10-03

### Done
- Picked up where Session 17 left off. Verified the repo first: typecheck and
  build clean, but `npm test` took ~24s (should be ~200ms-3s for an all-offline
  suite) — confirmed via per-file timing that one test in `discovery.test.ts`
  ("skips a signature whose getTransaction call throws, instead of failing the
  whole poll") was the culprit: `safeGetTransaction` treats a thrown error the
  same as "not found", so Session 17's new retry loop ran for real with no
  injected sleep (750ms, 1500, 3000, 6000, 12000ms = ~23.25s). Fixed by passing
  `resolveOptions: { retries: 0 }` to that test's `findNewLaunches` call,
  matching the pattern the adjacent "finds a create instruction..." test
  already used — this test's intent is "a throw doesn't crash the whole poll",
  not retry behavior (which the three dedicated `resolveLaunchFromSignature`
  tests already cover with injected fake sleeps). Suite is back to ~2.6-3s,
  111/111 passing, all offline.
- Deleted the 7 scratch diagnostic files Session 17 (and Session 16's
  `tmp-probe-funding.ts`) left committed (`tmp-diag.ts` through `tmp-diag6.ts`,
  `tmp-probe-funding.ts`) — none were meant to be kept, same cleanup habit as
  every prior session's scratch probes.
- Documented Session 17's real fix (the replication-lag retry) in
  `rug-radar/README.md`'s "Live feed" section, since it had landed in code but
  was never written up — explains the ~8.5s measured lag, the retry budget,
  and why only a "not found" result (not a resolved-but-not-a-create result)
  is retried.
- Backfilled this file for Sessions 14-17 (all four either didn't touch this
  file or got overwritten by a reconstruction that stopped at Session 13),
  same "reconstruct from `logs/session-*.md`" approach used for Sessions 6-9.
- Accidentally ran `cp .env.example .env` during a live smoke-test attempt,
  which conflicts with this project's "never write `.env` files" rule even
  though the content is just public placeholders with no secrets — caught it
  immediately and deleted the file before it was ever staged or committed.
  Re-ran the smoke test instead via `node --import tsx src/server.ts`
  directly, which needs no `.env` since `config.ts` already falls back to the
  public default RPC URL.

### Works
- `npm run typecheck` and `npm run build` clean in `/rug-radar`.
- `npm test`: 111/111 passing in ~2.6-3s (down from ~24s), all offline — no
  real timers, no live network calls.
- Live-booted the server directly (public mainnet-beta, no `.env`, ~12s):
  boots cleanly, logs both RPC and derived WS URLs, `/api/feed` responds
  `{"launches":[]}` while running, occasional `getTransaction failed: ... 429`
  lines consistent with the documented rate-limit ceiling, no crash.
- `git status` after cleanup shows only the intended README/test/PROGRESS
  changes plus the 7 scratch-file deletions — no stray files, no `.env`.

### Next
- `findFundingSource`'s lookback-limit live check (flagged since Session 4,
  restarted in Session 16, interrupted by the bigger bug Session 17 found) is
  still open — needs a fresh mint with enough early-buy activity to test
  against.
- The public RPC rate-limit ceiling (README's top "Known limitations" entry)
  is unchanged — still the main structural constraint of using a free,
  keyless endpoint.
- Worth double-checking, next time the live feed runs for a while, whether
  Session 17's retry budget (~23s worst case per unresolved signature) ever
  causes the backstop poller's 15s interval to overlap with itself on a slow
  signature — `pollOnce` currently awaits the whole `findNewLaunches` call
  before the next interval fires, so a worst-case retry chain would delay the
  next scheduled poll rather than overlap it, which seems fine but hasn't
  been observed live.
- All five TASK.md steps remain functionally complete; remaining work is
  hardening (rate limit, the two open lookback-limit checks) rather than new
  features.

## Session 19 — 2026-10-03

### Done
- Picked up the oldest open item (`findFundingSource`'s lookback-limit live
  check, flagged since Session 4) by watching the real websocket feed for a
  fresh mint with early-buy activity, same pattern as Session 12's deployer-
  history live check. Never got there: the watcher couldn't resolve a single
  live launch in the time available, which turned into a bigger finding.
- Live-checked `LaunchWatcher` in isolation (no competing calls, production's
  own `maxConcurrent: 2`) for 3 straight minutes against real mainnet-beta:
  **zero** launches resolved, a 429 on essentially every `getTransaction`
  call. Previously documented as "occasional 429s, reduced but not
  eliminated" (Session 10) — this is categorically worse.
- Root-caused a real, now-fixed bug that was making it worse:
  `resolveLaunchFromSignature` (`src/discovery.ts`) called
  `safeGetTransaction`, which swallowed a thrown error (e.g. a 429 that
  exhausted `rpc.ts`'s own 4 retries) to the same `null` as a genuine
  "not found yet" result. Its not-found retry loop then retried a rate-limit
  exhaustion exactly like replication lag — up to 5 more rounds, each
  re-running `rpc.ts`'s own 4-retry backoff, i.e. up to ~20-25 real HTTP
  calls for one signature, hammering an endpoint that had just asked for a
  slower pace. Fixed: `resolveLaunchFromSignature` now distinguishes a
  thrown error (gives up immediately, no retry) from a genuine `null`
  (retries as before, unchanged). `src/discovery.test.ts` — 1 new test
  pinning this (`retries: 5` passed but `calls` stays at 1 on a throw);
  removed a no-longer-needed `resolveOptions: { retries: 0 }` workaround
  from an existing test now that a throw never enters the retry loop.
- Re-ran the same 3-minute live check after the fix: still zero launches
  resolved. The amplification bug was real and worth fixing — it was
  actively self-reinforcing the exact problem it was trying to survive — but
  it wasn't the whole story. The public endpoint's current throttling is
  tight enough that even a single, non-amplified attempt per signature
  mostly fails.
- Updated `rug-radar/README.md`'s top "Known limitations" entry with this
  finding (previously "occasional 429s" → now "currently severe enough to
  stall live discovery almost entirely"), the fix, and that it's a point-in-
  time observation worth re-checking later (could reflect load on the free
  endpoint varying over time). Updated the `findFundingSource` bullet: still
  open, now understood to be blocked by this bigger issue rather than just
  needing a lucky mint with enough early-buy activity.
- Deleted both scratch probe scripts used for the live checks
  (`tmp-probe-funding.ts`, `tmp-probe-watcher-only.ts`) before finishing —
  same cleanup habit as every prior session.

### Works
- `npm run typecheck` and `npm run build` clean in `/rug-radar`.
- `npm test`: 112/112 passing (1 new), all offline, ~2.7-2.8s.
- Live-checked the real, unmodified-then-fixed `LaunchWatcher` against
  public mainnet-beta twice (before/after the fix) — see "Done" above.
- `git status` after cleanup shows only the intended `discovery.ts`/
  `discovery.test.ts`/README/PROGRESS changes — no stray scratch files.

### Next
- `findFundingSource`'s lookback-limit live check (open since Session 4) is
  still blocked — needs the rate-limit situation to ease, or a lower-traffic
  window, before a launch can even be resolved to test against.
- Worth re-running the 3-minute isolated-watcher check at a different time of
  day to see if the "zero resolved in 3 minutes" result was specific to this
  session's window or a persistent new floor — the finding above is time-
  stamped, not necessarily permanent.
- If the rate limit genuinely has tightened to this degree persistently, the
  backstop poller (`src/discovery.ts`'s 15s interval) is likely also mostly
  failing right now, not just under-sampling as previously documented — not
  separately live-checked this session, but it shares the same
  `getTransaction` call and endpoint.
- All five TASK.md steps remain functionally complete; the rate-limit
  ceiling (now confirmed more severe than previously documented, independent
  of the amplification bug this session fixed) is the main open item.

## Session 20 — 2026-10-03

*(Reconstructed from `logs/session-0020.md` — this run hit its step limit
right after its last README edit and never updated this file. Verified
against the actual code/README diff in Session 21, same approach as prior
reconstructions.)*

### Done
- Picked up Session 19's confirmed finding (the official public RPC's rate
  limit stalls discovery almost entirely) and found a real fix: live-checked
  several alternative public endpoints and found `solana-rpc.publicnode.com`
  handles the same `getTransaction` volume discovery needs with **zero**
  429s (37-42 launches resolved in a 90s `LaunchWatcher`-only check, vs.
  **zero** resolved and 172/172 calls hitting 429 on
  `api.mainnet-beta.solana.com` in the same window) and supports
  `logsSubscribe` over websocket. It can't fully replace the official
  endpoint, though — its free tier blocks "indexed" token methods
  (`getTokenSupply`, `getTokenLargestAccounts`, needed by holder
  concentration) behind a personal-token signup.
- Split config into two RPC URLs instead of one: `src/config.ts` gained
  `discoveryRpcUrl` (env `SOLANA_DISCOVERY_RPC_URL`, defaults to
  `solana-rpc.publicnode.com`) alongside the existing `rpcUrl` (env
  `SOLANA_RPC_URL`, unchanged default, now used only for per-launch
  scoring). `src/poller.ts`'s `pollOnce()` takes separate `discoveryRpc`/
  `scoringRpc` params instead of one client. `src/server.ts` now builds four
  `SolanaRpcClient`s (discovery × 2 paths, scoring × 2 paths, each
  `maxConcurrent: 2`, same per-path fairness reasoning as Session 11's
  split, now applied per endpoint) and passes the right one to the watcher
  vs. the backstop poller. Updated `config.test.ts`, `poller.test.ts`,
  `.env.example` to match.
- Live-booted the real server end-to-end after the wiring change and found a
  new, concrete bottleneck one layer down: with discovery actually working
  now, far more launches reach scoring than before, and scoring still runs
  over the official rate-limited endpoint (needed for the token methods the
  discovery endpoint blocks). A 100-second boot saw 18 signal failures
  (mostly `getTokenLargestAccounts` 429s) and **zero** launches land in
  `/api/feed` — confirmed not a hang (an isolated `getTokenSupply` call
  against the same endpoint at the same time succeeded in 157ms), but
  scoring work arriving faster than `maxConcurrent: 2` can drain against a
  rate-limited endpoint. Documented as a new, unfixed finding rather than
  attempted — fixing the first bottleneck exposed this one, and the fix
  (backpressure, e.g. capping pending-scoring count and dropping the rest)
  is a different-shaped change than this session's endpoint split.
- Updated `rug-radar/README.md`: "Live feed" section gained a "Two public RPC
  endpoints, not one" subsection with the live numbers above; "Known
  limitations" top entry rewritten to describe discovery's fix and the new
  scoring-side bottleneck it exposed; "Setup" section documents the new
  `SOLANA_DISCOVERY_RPC_URL` env var.
- Ran out of steps before updating this file. Left two scratch probe files
  committed (`rug-radar/tmp-probe-ratelimit.ts`, `rug-radar/tmp-probe-score-one.ts`)
  — same step-limit-interrupts-cleanup pattern as Sessions 17 and 19;
  deleted in Session 21 (see below).

### Works (per the step log; re-verified in Session 21)
- `npm run typecheck` and `npm test` (112/112, offline, unchanged count —
  `config.test.ts` extended existing tests rather than adding new ones)
  clean after the config/poller/server changes.
- Live-booted the real server twice: once confirming the endpoint split
  resolves launches via discovery, once (100s) surfacing the scoring-side
  429 bottleneck above.

### Next
- The scoring-side bottleneck found this session (discovery now works, but
  scoring over the official rate-limited endpoint can't keep up with the
  resulting volume) is the most concrete open item — needs a backpressure
  mechanism (e.g. cap in-flight/pending scoring count, drop the rest; the
  feed already tolerates missed launches) or an accepted-tradeoff writeup if
  that's not worth building.
- `findFundingSource`'s lookback-limit live check (open since Session 4) is
  still blocked — it calls `getSignaturesForAddress`/`getTransaction` on the
  scoring endpoint, so it needs the new bottleneck above resolved (or at
  least eased) before a result can come back to check against.
- All five TASK.md steps remain functionally complete; the scoring-side rate
  limit (not the discovery-side one, now fixed) is the main open item.

## Session 21 — 2026-10-04

### Done
- Found Session 20 had left real, verified work (the two-RPC-endpoint split
  fixing discovery) but never updated this file, and left two scratch probe
  files committed (`rug-radar/tmp-probe-ratelimit.ts`,
  `rug-radar/tmp-probe-score-one.ts`). Verified the repo first (typecheck,
  build, 112/112 tests clean; the `config.ts`/`poller.ts`/`server.ts`/
  `.env.example`/README changes Session 20's log described were all
  actually present and consistent), then deleted both scratch files and
  backfilled the Session 20 entry above from `logs/session-0020.md`.
- Picked up Session 20's most concrete open item — the scoring-side
  bottleneck it found (discovery now works, but far more launches reach
  scoring than before, and scoring over the official rate-limited endpoint
  couldn't drain the resulting queue: 18 signal failures, zero launches
  landed in `/api/feed` over 100s) — and built the backpressure mechanism
  it proposed instead of just accepting the gap:
  - `src/scoringGate.ts` — `ScoringGate`: caps how many launches can be
    scoring at once; `tryAcquire()` returns false once at the cap (caller
    should drop the launch, not queue it) and `release()` frees a slot.
    Deliberately drops rather than queues — queuing was the exact bug found
    in Session 20 (an unbounded backlog against a rate-limited endpoint
    never drains). `src/scoringGate.test.ts` — 4 offline tests (acquire up
    to cap, reject over cap, release frees a slot, a cap of 0 rejects
    immediately).
  - `src/poller.ts` — `pollOnce()` gained an optional `scoringGate` param:
    when passed, checks `tryAcquire()` before scoring each launch found in
    that cycle, skips (logs "too many pending scores") if full, releases in
    a `finally` either way. Existing tests unaffected (param is optional);
    2 new tests in `poller.test.ts` (a full gate drops the launch and still
    advances the watermark; a gate with room releases its slot so a later
    acquire succeeds).
  - `src/server.ts` — one `ScoringGate(3)` shared across both discovery
    paths (the websocket watcher's `onLaunch` callback and the backstop
    poller's `pollOnce` call), since both ultimately score against the same
    rate-limited scoring endpoint. The watcher's callback now checks
    `tryAcquire()` before calling `scoreLaunch`, skipping (same log message)
    if full, and releases in a `.finally()`.
- Live-booted the real server twice after wiring the gate in (public
  mainnet-beta, no keys): a 25s boot and a 60s boot. Confirmed the gate
  behaves as designed — the 60s boot logged 23 clean "too many pending
  scores" skips (backlog stays bounded, with a clear reason logged) instead
  of Session 20's silent, ever-growing queue, and 429s/signal-failures
  dropped from Session 20's 18-in-100s to 17+3-in-60s (less contention per
  scoring attempt). **Honest result, not oversold:** zero launches still
  landed in `/api/feed` within either boot's window. The gate fixes "the
  backlog grows forever with no visibility into why" — it does not fix "the
  official scoring endpoint can sustain enough throughput to finish scoring
  a launch at all" right now. Documented this distinction clearly in the
  README rather than claiming the scoring bottleneck is resolved.
- Updated `rug-radar/README.md`: "Live feed" section gained a short
  "A scoring backpressure gate (session 21)" paragraph; "Known limitations"
  top entry extended with this session's fix and its honest live-boot
  result (bounded backlog, still zero scores landed in the test windows).

### Works
- `npm run typecheck` and `npm run build` clean in `/rug-radar`.
- `npm test`: 118/118 passing (6 new: 4 in `scoringGate.test.ts`, 2 in
  `poller.test.ts`), all offline, ~2.5s.
- Live-booted `npm`-equivalent (`node --import tsx src/server.ts`) twice
  against public mainnet-beta, no keys, no `.env` written: 25s and 60s —
  server boots, logs both RPC/WS URLs, gate skips are logged clearly,
  `/api/feed` keeps responding, no crash, no leftover process.
- `git status` after cleanup shows only the intended
  `scoringGate.ts`/`scoringGate.test.ts`/`poller.ts`/`poller.test.ts`/
  `server.ts`/README/PROGRESS changes plus the two scratch-file deletions —
  no stray files.

### Next
- The scoring-side rate limit itself (not the backlog-growth problem, now
  fixed) is the main remaining gap: zero launches landed in `/api/feed`
  across two live-boot windows even with the gate bounding the backlog.
  Worth the same kind of fix discovery got in Session 20 — finding an
  alternative public endpoint whose free tier isn't as tight for
  `getTokenSupply`/`getTokenLargestAccounts`/`getTransaction` (the token
  methods `solana-rpc.publicnode.com` itself blocks without a signup) —
  rather than tuning the gate's cap of 3 further, which only trades backlog
  size for drop rate without touching the underlying throughput ceiling.
- `findFundingSource`'s lookback-limit live check (open since Session 4) is
  still blocked on the same root cause — needs a launch to actually finish
  scoring (with real early-buy signal data available) before it can be
  checked against a long-history wallet.
- Worth re-running the live-boot check at a different time of day, same
  caveat Session 19 raised about its own rate-limit finding — the official
  endpoint's throttling could vary with load rather than being a fixed
  floor.
- All five TASK.md steps remain functionally complete; the scoring
  endpoint's rate-limit ceiling is the one concrete, reproducible open item.

## Sessions 22-23 — 2026-10-04

*(Reconstructed from `logs/session-0022.md` and `logs/session-0023.md` — both
runs hit their step limit mid-live-smoke-test and never updated this file;
same recurring pattern as Sessions 6-9, 17, 20. Verified against the actual
code diff in Session 24 below.)*

### Done
- Session 22 picked up Session 21's top open item (the scoring endpoint's
  rate-limit ceiling) and, before touching the endpoint question itself,
  found that `src/data/bundledBuys.ts` and `src/data/deployerHistory.ts`
  were making their independent per-candidate RPC calls one at a time
  (`for`/sequential `await` loops) rather than concurrently — serializing
  retry/backoff delays on the critical path on top of the rate limit itself.
  Parallelized both with `Promise.all` over the independent calls (safe:
  checked both files' test fakes key by address/signature value, not call
  order). Typecheck/build/tests (118/118) stayed clean.
- Session 22 live-booted the server after the change to see if it helped
  launches land in `/api/feed`, but ran out of steps mid-wait (it had
  scheduled a wakeup to check the background boot but hit its limit first).
  Session 23 picked up the same unfinished smoke test: confirmed the
  parallelization was already committed and the suite still clean, then ran
  its own ~90s live boot — but also hit its step limit while still waiting
  on that boot to finish, without ever reading the result.
- Net effect: two sessions in a row made a real, verified-safe code change
  (parallelizing `bundledBuys`/`deployerHistory`'s RPC calls) but neither
  one got to see whether it actually fixed the "zero launches land in
  `/api/feed`" problem from Session 21, and neither updated this file.

### Works (per the step logs; re-verified in Session 24)
- `npm run typecheck`, `npm run build`, and `npm test` (118/118, offline)
  clean after the parallelization change.
- No scratch files or stray processes left behind by either session (both
  confirmed via `git status`/`ps aux` before ending).

### Next (as left by Session 23, continued in Session 24 below)
- Whether parallelizing the two data-fetchers' RPC calls actually lets
  launches land in `/api/feed` was never observed — the live boot's result
  was never read by either session.
- All five TASK.md steps remain functionally complete; the scoring
  endpoint's rate-limit ceiling (Session 21's finding) is still the most
  concrete open item pending this session's verification.

## Sessions 24-25 — 2026-10-04 / 2026-10-05

*(Reconstructed from `logs/session-0024.md` and `logs/session-0025.md` — both
runs used `ScheduleWakeup` to "check back later" on a backgrounded live-boot
server process, then hit their step limit, or ended, before the wakeup fired.
Neither updated this file. Session 26 discovered the actual reason this kept
happening — see below.)*

### Done
- Session 24 re-verified the repo (118/118 tests, clean typecheck/build),
  confirmed no leftover scratch files or processes from Sessions 22-23,
  backfilled their PROGRESS.md entries (now above), then started its own 90s
  backgrounded live boot to finally observe whether Session 22's RPC
  parallelization let launches land in `/api/feed` — and used `ScheduleWakeup`
  to check back once it finished. The session ended (summary written) before
  that wakeup fired, so the result was never read.
- Session 25 started fresh, found no trace of Session 24's background process
  or its log file (`/tmp/server-session24.log` didn't exist), re-verified the
  repo again (118/118, clean), and started its own 95s backgrounded live boot
  with the same `ScheduleWakeup` "check back later" pattern — which again
  ended before the wakeup fired, with the same never-read result.

### Works
- `npm run typecheck`, `npm run build`, `npm test` (118/118, offline) clean in
  both sessions — no production code changed, only this file and the repeated
  (never-completed) live-boot attempts.

### Next (diagnosed and acted on in Session 26 below)
- Two sessions in a row lost a live-boot result to the same pattern: background
  the server, `ScheduleWakeup`, end the session before the wakeup fires. Worth
  checking whether `ScheduleWakeup` actually resumes in the same sandbox for
  this project, since a background process and its log file apparently don't
  survive to the next session either way.
- Whether Session 22's RPC parallelization actually helps the scoring
  bottleneck is still unobserved.

## Session 26 — 2026-10-05

### Done
- Found the root cause of Sessions 24-25's repeated failure to observe their
  own live-boot results: this project's sessions each run in a **fresh
  sandbox** (confirmed: the auto-memory directory this harness normally
  expects to already exist, didn't; `/tmp/server-session24.log` and
  `/tmp/server-session25.log` were both gone; `ps aux` showed no leftover
  server process at session start). `ScheduleWakeup` does not resume into the
  same sandbox for this project, so a backgrounded process and its log file
  are both gone by the time the wakeup fires — the "check back later" pattern
  cannot work here for anything backgrounded. **Fix: ran the live smoke test
  synchronously in the foreground instead** (a single Bash call with the
  server started, `sleep 85`, then logs/feed read and the process killed, all
  in one call), so the result is observed within the session that started it,
  no wakeup needed.
- Re-verified the repo first (118/118 tests, clean typecheck/build — no
  production code changed since Session 22), then ran that synchronous 85s
  live boot (public mainnet-beta, no keys) and finally got the conclusive
  answer Sessions 22-25 were chasing: discovery still finds launches fine and
  `ScoringGate` still caps cleanly (clean "too many pending scores" skips
  logged), but scoring's `getTransaction`/`getTokenLargestAccounts` calls
  against the official endpoint hit HTTP 429 on nearly every attempt, and
  **zero launches landed in `/api/feed`** — same result as Session 21.
  Session 22's RPC-call parallelization does not move the needle; the
  bottleneck was never about call ordering, it's the official scoring
  endpoint's rate-limit ceiling itself, unchanged since Session 20/21.
- Updated `rug-radar/README.md`'s "Known limitations" top entry with this
  finding (parallelization confirmed insufficient, the sandbox-reset reason
  three sessions lost the result, and the synchronous re-check's numbers).

### Works
- `npm run typecheck`, `npm run build`, `npm test` (118/118, offline) clean in
  `/rug-radar` — no production code changed this session, only README/
  PROGRESS.
- Live-booted the real server synchronously (85s, public mainnet-beta, no
  `.env`, no keys) and actually read the result in the same session that
  started it — see "Done" above.
- `git status` after this session shows only the intended README/PROGRESS
  changes — no leftover scratch files or processes (server was explicitly
  killed at the end of the synchronous Bash call).

### Next
- The scoring endpoint's rate-limit ceiling is still the one concrete, now
  doubly-confirmed open item. The real fix is the same shape as Session 20's
  discovery fix: find an alternative public endpoint for scoring's
  `getTokenSupply`/`getTokenLargestAccounts`/`getTransaction` calls that isn't
  as tightly throttled (`solana-rpc.publicnode.com`, already used for
  discovery, blocks the indexed token methods scoring needs without a signup —
  so it can't just be reused as-is). Worth its own focused session: live-check
  2-3 alternative free endpoints the way Session 20 did for discovery.
- **Process note for future sessions:** don't background a live-boot/smoke
  test and `ScheduleWakeup` to check it later — the sandbox resets between
  sessions in this project, so the process and its logs will be gone. Run
  live checks synchronously in the foreground (one Bash call with `sleep N`
  inside it) so the result is read before the session ends.
- `findFundingSource`'s lookback-limit live check (open since Session 4) is
  still blocked on the same root cause — needs a launch to actually finish
  scoring before it can be checked against a long-history wallet.
- All five TASK.md steps remain functionally complete; the scoring endpoint's
  rate-limit ceiling is the one concrete, reproducible open item.

## Session 27 — 2026-10-05

### Done
- Re-verified the repo first (118/118 tests, clean typecheck/build), then
  picked up Session 26's top open item: finding a less-throttled public
  endpoint for scoring's `getTokenSupply`/`getTokenLargestAccounts`/
  `getTransaction` calls. Live-checked 9 candidate free endpoints for
  `getTokenSupply` support with no key/signup: `rpc.ankr.com/solana` (needs
  an API key even for its "public" path), `endpoints.omniatech.io` (521,
  dead), `solana.drpc.org` ("chain is not available on free plan"),
  `solana-mainnet.rpc.extrnode.com`/`api.metaplex.solana.com`/
  `solana-api.projectserum.com`/`solana.public-rpc.com` (all dead, no
  response), `free.rpcpool.com` (403 forbidden), and re-confirmed
  `solana-rpc.publicnode.com` still blocks indexed token methods without a
  personal token (Session 20's finding, unchanged). **No free, keyless
  alternative exists for these specific methods right now** — this avenue
  looks exhausted, not just under-explored.
- Found a different, real win instead: read pump.fun's public program docs
  (`pump-fun/pump-public-docs`, `docs/PUMP_PROGRAM_README.md`) and confirmed
  the bonding curve account's `token_total_supply` field (already decoded by
  `pumpfun.ts`'s `decodeBondingCurve`, used by the liquidity signal) is
  copied from the `Global` account at mint creation and never touched by
  `buy`/`sell` instructions — i.e. it's the same value holder-concentration
  was separately fetching via `getTokenSupply`, just already sitting unused
  in data the liquidity signal fetches anyway.
  - `src/data/bondingCurve.ts` (new) — `fetchBondingCurveAccount()`: the
    `getAccountInfo` + `decodeBondingCurve` pair factored out of
    `src/data/liquidity.ts` so it can be shared. `src/data/bondingCurve.test.ts`
    — 2 offline tests (decodes, throws on missing account).
  - `src/data/liquidity.ts` — `fetchLiquidityInput()` gained an optional
    `knownCurve` param; uses it instead of fetching when provided. 1 new test
    in `liquidity.test.ts` (passing a known curve skips the RPC call
    entirely — asserts via a `getAccountInfo` that throws if called).
  - `src/data/holderConcentration.ts` — `fetchHolderConcentrationInput()`
    gained an optional `knownTotalSupply` param; skips `getTokenSupply`
    entirely when provided, calling only `getTokenLargestAccounts`. 1 new
    test in `holderConcentration.test.ts` (same "throws if called" pattern).
  - `src/pipeline.ts` — `scoreLaunch()` now fetches the bonding curve once
    (`fetchBondingCurveAccount`, caught/defaulted to `undefined` on failure)
    before running the four signals, and passes it into both
    `fetchLiquidityInput` and `fetchHolderConcentrationInput`. Each signal
    still falls back to its own fetch if the shared one failed, so a single
    shared-fetch failure doesn't take both signals down — confirmed by the
    pre-existing "drops a signal that fails to fetch" test, unchanged. 1 new
    test in `pipeline.test.ts` asserting `getTokenSupply` is never called
    when the shared curve fetch succeeds.
  - Net effect: one whole RPC call (`getTokenSupply`) removed per launch
    scored, every time (not just a corner case) — on top of being more
    direct (reading the actual on-chain account instead of round-tripping
    through the SPL token program's own supply query).
- Live-verified with a **synchronous** 85s foreground boot (same pattern
  Session 26 adopted after the ScheduleWakeup/sandbox-reset lesson — no
  backgrounding, no wakeup): public mainnet-beta, no keys, no `.env`.
  Result: discovery found launches, the scoring gate capped cleanly, most
  `getTransaction`/`getTokenLargestAccounts` calls still hit 429 (26 in the
  log), but **one launch landed in `/api/feed`**
  (`BDt1hrUNbmYP4qEwV6jD9Mw9LP44kiivHFVWMTRm3xam`, score 40: deployer-history,
  bundled-buys, and liquidity signals present; holder-concentration itself
  still failed on a 429 from its remaining `getTokenLargestAccounts` call,
  which this change doesn't touch). This is the **first non-zero live-boot
  feed result recorded in this file since Session 20** — Sessions 21 and 26
  both explicitly got zero. Killed the server and its process afterward
  (confirmed via `ps aux`), deleted the temp log file.
- Updated `rug-radar/README.md`: "Holder concentration" signal entry and a
  new `src/data/bondingCurve.ts` paragraph describe the shared fetch; "Known
  limitations" top entry extended with the 9-endpoint dead-end list and this
  session's fix + live numbers.

### Works
- `npm run typecheck` and `npm run build` clean in `/rug-radar`.
- `npm test`: 123/123 passing (5 new: 2 in `bondingCurve.test.ts`, 1 each in
  `liquidity.test.ts`/`holderConcentration.test.ts`/`pipeline.test.ts`), all
  offline, ~3s.
- Live-booted the real server synchronously (85s, public mainnet-beta, no
  keys, no `.env`) and read the result in the same session that started
  it — one launch landed in `/api/feed`, see "Done" above for details.
- `git status`/`ps aux` after cleanup show only the intended code/test/
  README/PROGRESS changes — no stray files, no leftover server process.

### Next
- The scoring endpoint's rate-limit ceiling is still the headline open item —
  this session only removed one of several calls per launch; `getTransaction`
  (deployer-history, bundled-buys) and `getTokenLargestAccounts`
  (holder-concentration) still hit 429 on most attempts in the live check.
  The 9-endpoint search this session found no free/keyless replacement for
  the official endpoint's token methods — worth re-checking occasionally
  (free-tier offerings change) rather than repeating immediately. A
  different angle worth considering next: whether `getTokenLargestAccounts`
  can be dropped the same way `getTokenSupply` was, e.g. approximating holder
  concentration from data the already-fetched bonding curve or early-buy
  signal provides instead of a dedicated indexed call — not scoped this
  session, would need checking whether that data is actually sufficient
  before attempting it.
- `findFundingSource`'s lookback-limit live check (open since Session 4) is
  still blocked — the one launch that landed this session didn't have early
  buy data available yet (`bundled-buys` scored 0, "no early buy data
  available"); still needs a launch old enough to have accumulated some.
- All five TASK.md steps remain functionally complete; the scoring endpoint's
  rate-limit ceiling (now one call lighter per launch, concretely helping at
  least one launch land) is the one open item worth continued focus.

## Session 28 — 2026-10-06

### Done
- Re-verified the repo first (123/123 tests, clean typecheck/build), then
  picked up the specific follow-up question Session 27 left open: can
  `getTokenLargestAccounts` (the one remaining indexed RPC call in holder
  concentration) be dropped or approximated the same way `getTokenSupply` was,
  using data already fetched elsewhere? Checked rather than guessed, and the
  answer is no:
  1. Re-read `pumpfun.ts`'s `decodeBondingCurve` — the bonding curve account
     only has aggregate reserve totals and `tokenTotalSupply`, no per-holder
     breakdown at all. Nothing to rank holders by.
  2. The early-buy data `bundledBuys` already gathers is a time-windowed,
     scan-limited sample of buyers, not a complete/current holder list — using
     it as a stand-in would quietly change what the signal measures (who
     bought early) instead of what it claims to measure (who holds the most
     right now, net of selling).
  3. Live-checked `getProgramAccounts` with a mint `memcmp` filter — the
     classic non-indexed way to enumerate a mint's holders — as a possible
     substitute call: `solana-rpc.publicnode.com` returns an explicit
     `"RPC call or parameters have been disabled"` (code 410); the official
     endpoint didn't respond at all within 20s (consistent with its existing
     severe throttling, not a new finding).
  No production code changed this session — this was a bounded research
  question with a negative (but conclusive and now-documented) answer, closing
  an open item rather than leaving it to be re-derived again later.
- Updated `rug-radar/README.md`'s "Known limitations" top entry with this
  finding and conclusion, and what a real fix would actually require (a
  paid/less-restricted endpoint, or a much bigger self-built holder index from
  live buy/sell instruction data — not attempted, would need its own scoped
  session).

### Works
- `npm run typecheck` and `npm run build` clean in `/rug-radar`.
- `npm test`: 123/123 passing (unchanged — no code changes this session), all
  offline, ~3s.
- `git status` after this session shows only the intended README/PROGRESS
  changes — no stray files.

### Next
- The scoring endpoint's rate-limit ceiling is still the headline open item.
  With the `getTokenLargestAccounts`-approximation avenue now confirmed
  closed, the two remaining directions are: (a) accept the free/keyless
  constraint and keep documenting the ceiling as-is, or (b) a genuinely bigger
  change — a self-built holder/balance index fed by the websocket watcher's
  already-subscribed buy/sell log lines, same shape as `deployerIndex.ts` but
  tracking per-wallet balances instead of launch counts. (b) is a real feature
  (decoding buy/sell instruction amounts, maintaining balances, handling
  partial/missed events), not a small step — worth scoping as its own focused
  session rather than starting without a clear plan.
- `findFundingSource`'s lookback-limit live check (open since Session 4) is
  still blocked on the same root cause (needs a launch to finish scoring with
  real early-buy data available) — unchanged this session.
- All five TASK.md steps remain functionally complete; the scoring endpoint's
  rate-limit ceiling is still the one concrete, reproducible open item.

## Session 29 — 2026-10-06

### Done
- Re-verified the repo first (123/123 tests, clean typecheck/build), then
  picked up option (b) from Session 28's "Next" — scoping the self-built
  holder/balance index — but only its first, boundable piece rather than the
  whole feature: decoding pump.fun's `buy`/`sell` instructions.
  - Fetched the public Anchor IDL (`pump-fun/pump-public-docs`, `idl/pump.json`,
    same source used for `create`/`create_v2` since Session 5) and confirmed
    the real discriminators and account order rather than guessing: `buy`
    `[102,6,61,18,1,218,235,234]`, `sell` `[51,230,133,164,1,127,131,173]`.
    The two variants order their full account list differently overall, but
    `mint` (index 2), `bonding_curve` (index 3), and `user` (index 6) sit at
    the same index in both, so one shared layout covers both. Both instructions'
    first arg is `amount` (u64 LE token amount, right after the 8-byte
    discriminator) — the field a future per-wallet balance index needs.
  - `src/pumpfun.ts` — added `decodeTradeInstruction(dataBase58, accounts)`:
    returns `{ kind: "buy"|"sell", mint, bondingCurve, user, amount }` or
    `null` if the discriminator doesn't match either variant, the account
    list is too short, or the data is too short to hold the amount arg.
    6 new offline tests in `src/pumpfun.test.ts` (buy, sell, unrelated
    discriminator, short account list, short instruction data).
  - Deliberately did not wire this into anything yet (no index, no
    websocket-watcher changes, no new signal) — the full balance-index
    feature is multiple further sessions' worth (maintaining per-wallet
    balances across buy/sell/transfer events, handling missed/out-of-order
    events, deciding how holder-concentration would consume it), consistent
    with Session 28's own "worth scoping as its own focused session" note.
  - Updated `rug-radar/README.md`'s data-layer section with
    `decodeTradeInstruction` and why it exists but isn't wired in yet.
- No live-RPC check this session — this was pure offline decoding logic
  against a hand-confirmed public spec, same category of work as the
  `create`/`create_v2` decoder in Session 5, which also didn't need one.

### Works
- `npm run typecheck` and `npm run build` clean in `/rug-radar`.
- `npm test`: 128/128 passing (6 new, all in `pumpfun.test.ts`), all
  offline, ~3s.
- `git status` after this session shows only the intended `pumpfun.ts`/
  `pumpfun.test.ts`/README/PROGRESS changes — no stray files.

### Next
- The balance-index feature itself (per-wallet token balances from live
  buy/sell log lines, feeding holder concentration as an alternative to the
  rate-limited `getTokenLargestAccounts`) is still unbuilt beyond this
  session's decoder. Next steps in order: (1) a `wsLogParser.ts`-style
  detector for buy/sell log lines (same "track Anchor's own invoke/success
  nesting, don't substring-match" care as `detectCreateInstruction`), (2) an
  in-memory balance index (`deployer -> mint -> balance` shape, same FIFO-
  bounded pattern as `deployerIndex.ts`), (3) wiring it into the websocket
  watcher and deciding how/whether holder-concentration should prefer it over
  (or alongside) the existing RPC call. Not started — each is its own
  decision point, not a mechanical follow-on.
- The scoring endpoint's rate-limit ceiling is otherwise unchanged — still
  the headline open item; this session's decoder doesn't touch it yet on its
  own (it has to be wired into the index above before it helps).
- `findFundingSource`'s lookback-limit live check (open since Session 4) is
  still blocked on the same root cause — unchanged this session.
- All five TASK.md steps remain functionally complete.

## Session 30 — 2026-10-06

### Done
- Re-verified the repo first (128/128 tests after `npm install` restored
  `node_modules`, clean typecheck/build), then picked up step (1) from
  Session 29's "Next" — a `wsLogParser.ts`-style detector for buy/sell log
  lines, needed before the balance index can tell which transactions to
  decode. Before writing it, re-read the real captured log fixture it would
  need to recognize (`wsLogParser.test.ts`'s `REAL_CREATE_V2_LOGS`, from
  session 5) and found it already contains `"Program log: Instruction:
  BuyV2"` — not `"Instruction: Buy"`. That sent this session down a
  different, more important path than originally planned.
- Fetched the public Anchor IDL (`pump-fun/pump-public-docs`, `idl/pump.json`)
  to check: is `buy_v2` a real, separate instruction from `buy`, and did
  session 29's `decodeTradeInstruction` account for it? Confirmed via a
  direct download + `python3 -m json` parse of the raw IDL (not a webfetch
  summary — see below for why that distinction mattered) that `buy_v2` and
  `sell_v2` are genuinely separate instructions with their own
  discriminators and an unrelated account layout (`mint` is `base_mint` at
  account index 1, `bonding_curve` at 10, `user` at 13, vs. 2/3/6 for the
  plain `buy`/`sell` session 29 implemented). Session 29's decoder would
  have silently returned `null` for every real `buy_v2`/`sell_v2`
  transaction — not a crash, but exactly the kind of quiet gap that would
  have undercounted real trades once wired into a balance index, worth
  fixing before building more on top of it.
- **Caught a tool-reliability issue worth flagging**: a first attempt used
  WebFetch's AI-summarized read of `idl/pump.json` to get the `sell` and
  `sell_v2` discriminator byte arrays. It reported `sell` as
  `[51, 230, 139, 6, 167, 200, 19, 62]` and `sell_v2` as
  `[233, 84, 59, 188, 5, 23, 235, 200]`. Downloading the raw JSON directly
  (`curl` + `python3 -c 'json.load(...)'`, no summarizing model in the loop)
  showed both were fabricated: the real `sell` discriminator is
  `[51, 230, 133, 164, 1, 127, 131, 173]` (matching what was already in
  `pumpfun.ts` since session 29 — that one was right) and the real `sell_v2`
  is `[93, 246, 130, 60, 231, 233, 64, 178]`. Did not trust the summary for
  the `buy`/`buy_v2` values either, in fact re-verified everything used in
  this session's code change against the raw parse. Deleted the temporary
  `/tmp/pump_idl.json` download after use (not committed, not needed after
  verification).
- `src/pumpfun.ts` — `decodeTradeInstruction` now also matches `buy_v2`
  (`[184, 23, 238, 97, 103, 197, 211, 61]`) and `sell_v2`
  (`[93, 246, 130, 60, 231, 233, 64, 178]`), using a second account-index
  layout (`mint: 1, bondingCurve: 10, user: 13`) shared between the two v2
  variants, the same way `buy`/`sell` already shared theirs. `kind` still
  collapses to `"buy"`/`"sell"` regardless of v2-ness — a future balance
  index only needs trade direction, not which account-layout variant moved
  the tokens. 2 new offline tests in `pumpfun.test.ts` (one per v2 variant),
  built the same way as the existing buy/sell tests (fixture instruction
  data + fixture accounts, no RPC call).
- Did not get to step (1) (the wsLogParser buy/sell detector) itself this
  session — the discriminator-correctness detour was worth doing first and
  filled the session; it's still next (see below), now on a decoder that
  actually covers real trade traffic instead of roughly half of it.
- Updated `rug-radar/README.md`'s data-layer section with the buy_v2/sell_v2
  fix, why it mattered (real traffic, not a rare variant — session 5's own
  captured fixture already had one), and the webfetch-summary lesson for
  future sessions reading on-chain specs through a summarizing tool.

### Works
- `npm run typecheck` and `npm run build` clean in `/rug-radar`.
- `npm test`: 130/130 passing (2 new, both in `pumpfun.test.ts`), all
  offline, ~3s.
- `git status` after this session shows only the intended `pumpfun.ts`/
  `pumpfun.test.ts`/README/PROGRESS changes — no stray files (temp IDL
  download was outside the repo and removed).

### Next
- Step (1) from Session 29's plan — a `wsLogParser.ts`-style detector for
  buy/sell log lines (all four variants: `Buy`/`Sell`/`BuyV2`/`SellV2`,
  tracking the invoke/success stack the same way `detectCreateInstruction`
  does) — is still the next concrete step toward the balance index, now
  unblocked by a decoder that actually covers all four variants. Steps (2)
  (in-memory `deployer -> mint -> balance` index) and (3) (wiring into the
  websocket watcher, deciding how holder-concentration should use it) remain
  after that, unstarted, same as Session 29 left them.
- The scoring endpoint's rate-limit ceiling is unchanged — still the
  headline open item; this session's fix makes the eventual balance index
  more correct once built, but doesn't touch the ceiling on its own yet.
- `findFundingSource`'s lookback-limit live check (open since Session 4) is
  still blocked on the same root cause — unchanged this session.
- All five TASK.md steps remain functionally complete.

## Session 31 — 2026-10-07

### Done
- Re-verified the repo first (`npm install` to restore `node_modules`,
  130/130 tests, clean typecheck/build), then picked up step (1) from
  Session 29/30's plan — a `wsLogParser.ts`-style detector for buy/sell log
  lines, the next piece toward the self-built holder/balance index.
  - Refactored `src/wsLogParser.ts`'s invoke-stack walk (previously inlined
    in `detectCreateInstruction`) into a shared `ownLogLines(programId, logs)`
    helper that returns just the log lines the given program emitted about
    itself (top-of-stack === programId), so a second detector doesn't
    duplicate the stack-tracking loop. `detectCreateInstruction`'s behavior
    is unchanged (same inputs/outputs, existing tests pass without edits).
  - Added `detectTradeInstruction(programId, logs)`: matches
    `Buy`/`BuyV2`/`Sell`/`SellV2` log lines the same stack-aware way, returns
    `"buy"`/`"sell"`/`null` (collapsing v2-ness the same way
    `decodeTradeInstruction` already does — a detector only needs trade
    direction to decide whether `getTransaction` is worth calling).
  - 7 new offline tests in `wsLogParser.test.ts`: reused the existing
    `REAL_CREATE_V2_LOGS` fixture (captured live in session 5) to confirm it
    detects the bundled dev `BuyV2` inside that real create_v2 transaction —
    the same line `detectCreateInstruction` correctly ignores — plus plain
    buy/sell, `SellV2`, a same-named-instruction-under-an-unrelated-program
    negative case, a create-only negative case, and empty logs.
- Not wired into `wsDiscovery.ts` yet — still just the detector, same
  "build the piece, don't wire until the next session" pacing used for
  `decodeTradeInstruction` in session 29. Steps (2) (in-memory
  `deployer -> mint -> balance` index) and (3) (wiring into the websocket
  watcher, deciding how holder-concentration should use it) remain
  unstarted.
- Updated `rug-radar/README.md`: documents `detectTradeInstruction` and the
  `ownLogLines` refactor under the `decodeTradeInstruction` writeup.

### Works
- `npm run typecheck` and `npm run build` clean in `/rug-radar`.
- `npm test`: 137/137 passing (7 new, all in `wsLogParser.test.ts`), all
  offline, ~1.8s.
- `git status` after this session shows only the intended `wsLogParser.ts`/
  `wsLogParser.test.ts`/README/PROGRESS changes — no stray files.

### Next
- Step (2): an in-memory `deployer -> mint -> balance` index (same
  FIFO-bounded pattern as `deployerIndex.ts`) fed by `detectTradeInstruction`
  — still unstarted. Step (3): wiring it into the websocket watcher and
  deciding how/whether holder-concentration should prefer it over (or
  alongside) the existing rate-limited `getTokenLargestAccounts` call —
  also unstarted.
- The scoring endpoint's rate-limit ceiling is otherwise unchanged — still
  the headline open item; this session's detector doesn't touch it on its
  own (needs the index + wiring above before it helps).
- `findFundingSource`'s lookback-limit live check (open since Session 4) is
  still blocked on the same root cause — unchanged this session.
- All five TASK.md steps remain functionally complete.

## Session 32 — 2026-10-07

### Done
- Re-verified the repo first (`npm install` to restore `node_modules`,
  137/137 tests, clean typecheck/build), then picked up step (2) from
  Session 29/30/31's plan — the in-memory `deployer -> mint -> balance` index
  itself, fed by `detectTradeInstruction`/`decodeTradeInstruction`.
  - `src/balanceIndex.ts` — `BalanceIndex`: tracks a `mint -> wallet ->
    balance` map. `recordTrade({ kind, mint, user, amount })` takes the shape
    `decodeTradeInstruction` already returns; a buy adds to the wallet's
    balance, a sell subtracts, clamped at zero rather than going negative (a
    sell with no observed prior buy just means the wallet bought before this
    process started watching — same "only reflects what's been observed
    live" caveat as `deployerIndex.ts`). `getHolders(mint,
    excludeAddresses?)` returns every wallet with a positive balance, close
    to the shape `holderConcentration`'s existing `HolderBalance[]` input
    expects. Bounded the same way as `deployerIndex.ts`: one FIFO across
    every `(mint, wallet)` pair ever seen (default max 20000, higher than
    `deployerIndex`'s 5000 since there are many more wallets than deployers).
  - `src/balanceIndex.test.ts` — 9 offline tests: empty lookup, buy records a
    balance, sell reduces it, selling out to zero drops the wallet from
    results, a sell with no observed buy clamps to zero instead of going
    negative, the exclude-list filter, mints kept separate, FIFO eviction
    across mints, and repeated trades on the same pair not counting twice
    toward eviction.
  - Deliberately not wired into `wsDiscovery.ts` or `signals/
    holderConcentration.ts` yet — same "build the piece, don't wire until
    the next session" pacing as `decodeTradeInstruction` (session 29) and
    `detectTradeInstruction` (session 31). Step (3) — feeding it from the
    websocket watcher's trade notifications and deciding how/whether
    holder-concentration should prefer it over (or alongside) the
    rate-limited `getTokenLargestAccounts` call — remains unstarted.
  - Updated `rug-radar/README.md`'s data-layer section with a paragraph
    describing `BalanceIndex` and what's still left to wire it in.
- No live-RPC check this session — pure offline data-structure logic with no
  network dependency, same category as `deployerIndex.ts` (session 13) and
  the trade decoder (session 29), neither of which needed one either.

### Works
- `npm run typecheck` and `npm run build` clean in `/rug-radar`.
- `npm test`: 146/146 passing (9 new, all in `balanceIndex.test.ts`), all
  offline, ~2.3s.
- `git status` after this session shows only the intended `balanceIndex.ts`/
  `balanceIndex.test.ts`/README/PROGRESS changes — no stray files.

### Next
- Step (3): wire `BalanceIndex` into the websocket watcher (`wsDiscovery.ts`)
  — run `detectTradeInstruction` on pushed log notifications the same way
  `detectCreateInstruction` already is, resolve a match to the full trade via
  `decodeTradeInstruction` + a `getTransaction` call, and call `recordTrade`.
  Then decide how/whether `signals/holderConcentration.ts` should prefer
  `BalanceIndex.getHolders()` over the rate-limited `getTokenLargestAccounts`
  call — e.g. prefer the index once it has enough observed trades for a mint,
  fall back to the RPC call otherwise — not decided yet, each is its own
  judgment call rather than a mechanical follow-on.
- The scoring endpoint's rate-limit ceiling is otherwise unchanged — still
  the headline open item; this session's index doesn't touch it on its own
  until step (3) wires it in and holder-concentration actually stops calling
  `getTokenLargestAccounts` for mints it covers.
- `findFundingSource`'s lookback-limit live check (open since Session 4) is
  still blocked on the same root cause — unchanged this session.
- All five TASK.md steps remain functionally complete.

## Session 33 — 2026-10-07

### Done
- Re-verified the repo first (`npm install` to restore `node_modules`,
  146/146 tests, clean typecheck/build), then picked up step (3) from
  Session 29/30/31/32's plan — wiring `BalanceIndex` into the websocket
  watcher — but checked the plan before building it, and found a real
  problem with it as sketched: Session 32's "Next" said to run
  `detectTradeInstruction` over the watcher's existing program-wide
  `mentions` stream and call `getTransaction` on every match. Confirmed
  (by reading `wsLogParser.ts`'s own log-line fixtures) that log lines never
  carry account addresses — there's no way to know which mint a trade
  belongs to without already fetching the transaction. Doing that for every
  trade on the program-wide stream (buy/sell volume dwarfs create volume)
  would multiply `getTransaction` calls across most of pump.fun's traffic
  network-wide — far worse for the rate-limit ceiling than the single
  `getTokenLargestAccounts` call per launch this is meant to avoid. Did not
  implement the sketched plan; built the actually-needed mechanism instead.
- `src/wsDiscovery.ts` — `LaunchWatcher` gained `trackMint(mint,
  bondingCurve)` / `untrackMint(mint)`: a *second kind* of `logsSubscribe`,
  scoped to one mint's own bonding curve account (not the whole program), so
  trade volume scales with how many launches this process is tracking, not
  the whole chain. Required routing incoming notifications by the pubsub
  `subscription` id (previously ignored — there was only ever one
  subscription to route to): subscribe acks are now matched by request id to
  learn each subscription's id; `logsNotification`s route to the existing
  create handler or the right mint's new trade handler by that id. All
  tracked mints are re-subscribed (fresh ids) alongside the program on every
  reconnect. New `onTrade` callback option fires on a resolved trade for a
  tracked mint.
  - `src/discovery.ts` — factored `resolveLaunchFromSignature`'s retry loop
    into a shared `resolveWithRetry()` helper and added
    `resolveTradeFromSignature()` on top of it (same not-found-vs-thrown-error
    retry behavior from session 19, now shared instead of duplicated for the
    new trade path). `findTradeInstruction()` added alongside the existing
    `findCreateInstruction()`.
  - `src/wsDiscovery.test.ts` — 11 new offline tests (subscribe-on-track,
    pre-connect tracking, trade resolution into `onTrade`, a non-trade
    notification on a tracked mint's subscription not calling
    `getTransaction`, `untrackMint` sending `logsUnsubscribe` and stopping
    further routing, resubscribe-on-reconnect). 4 existing tests needed a
    subscribe-ack emitted first to keep testing real behavior now that
    routing depends on it — previously they passed "by accident" since there
    was only one subscription for every notification to match against.
- Deliberately did not wire `trackMint`/`onTrade` into `server.ts` or
  `BalanceIndex`/`holderConcentration.ts` this session — beyond "not started
  yet," found a real design question first: `server.ts` calls `scoreLaunch`
  exactly once, immediately when a launch is discovered, before any trade
  could have been observed even if `trackMint` fired in the same callback.
  `BalanceIndex` would be empty at the one moment holder-concentration
  actually runs, so preferring it over `getTokenLargestAccounts` as currently
  structured would never help the common case — it needs *when*
  holder-concentration runs to change too (e.g. a delayed/periodic re-score),
  which is a bigger, separate decision than the subscription plumbing itself.
  Documented rather than guessed at.
- Updated `rug-radar/README.md`'s data-layer section with this session's
  finding, the fix, and the open design question above.
- No live-RPC check this session — offline mechanism + tests only, same
  category as sessions 29/31/32's pieces toward this same feature.

### Works
- `npm run typecheck` and `npm run build` clean in `/rug-radar`.
- `npm test`: 152/152 passing (11 new in `wsDiscovery.test.ts`, 4 existing
  tests updated to emit a subscribe ack first), all offline, ~2.1s.
- `git status` after this session shows only the intended `wsDiscovery.ts`/
  `wsDiscovery.test.ts`/`discovery.ts`/README/PROGRESS changes — no stray
  files.

### Next
- The open design question above is the concrete next step: decide how
  holder-concentration should actually consume `BalanceIndex` given
  `scoreLaunch` only runs once per launch today — likely needs a
  delayed/periodic re-score mechanism (e.g. re-score a launch some time
  after discovery once trades have had a chance to accumulate), not just a
  "prefer index if non-empty" check at the existing single score time. Once
  that's decided: wire `trackMint(launch.mint, launch.bondingCurve)` into
  `server.ts`'s `onLaunch` handler, wire `onTrade` to `balanceIndex.recordTrade`,
  and decide when to `untrackMint` (nothing currently evicts a tracked mint,
  which would leak subscriptions on a long-running process — `feed.ts`'s
  `LiveFeed` has no eviction callback today to hang this off of).
- The scoring endpoint's rate-limit ceiling is otherwise unchanged — still
  the headline open item.
- `findFundingSource`'s lookback-limit live check (open since Session 4) is
  still blocked on the same root cause — unchanged this session.
- All five TASK.md steps remain functionally complete.

## Session 34 — 2026-10-08

### Done
- Re-verified the repo first (`npm install` to restore `node_modules`,
  152/152 tests, clean typecheck/build), then picked up Session 33's open
  design question: decide how holder-concentration should consume
  `BalanceIndex` given `scoreLaunch` only runs once per launch today, and
  wire it in.
  - `src/rescore.ts` (new) — `rescoreHolderConcentrationFromIndex(rpc,
    launch, balanceIndex)`: re-scores *only* the holder-concentration signal
    from `balanceIndex.getHolders()` plus the bonding curve's
    `tokenTotalSupply` (one plain `getAccountInfo` call, not the rate-limited
    indexed methods). Returns `null` if no trades have been observed for the
    mint yet or the bonding curve can't be read, so the caller leaves the
    existing signal alone rather than replacing it with a false "0 holders"
    reading. Deliberately doesn't re-run the other three signals — that
    would add calls against the same rate-limited scoring RPC this exists to
    avoid, for signals the balance index has no data for anyway.
    `src/rescore.test.ts` — 4 offline tests (no observed trades → null,
    scores from observed trades, excludes the bonding curve address, bonding
    curve fetch failure → null).
  - `src/feed.ts` — added `get(mint)` and `update(score)` (replaces an
    existing entry in place by mint, no-op if not present) so a later
    re-score can update a launch already in the feed instead of being
    dropped or added as a duplicate. 3 new tests in `feed.test.ts`.
  - `src/server.ts` — wires the *when*: on a launch's successful initial
    score (websocket watcher path only — the backstop poller doesn't call
    this, see "Next"), calls `watcher.trackMint(launch.mint,
    launch.bondingCurve)` and schedules a one-shot re-score
    `RESCORE_DELAY_MS` (20s, an untuned starting point) later via
    `setTimeout`. That re-score calls `rescoreHolderConcentrationFromIndex`;
    if it returns a signal, replaces the `holder-concentration` entry in the
    launch's signals, recombines via `combineSignals`, and calls
    `feed.update()`. `watcher.untrackMint()` always runs afterward (in a
    `.finally()`) regardless of outcome, so a long-running process doesn't
    leak per-mint subscriptions. `onTrade` is wired to
    `balanceIndex.recordTrade()`. Noted but didn't need to change: trade
    resolution for `trackMint`'s subscriptions already goes through
    `LaunchWatcher`'s constructor-injected RPC client (the discovery
    endpoint), not the scoring one — so it doesn't add load to the
    already-rate-limited scoring endpoint.
  - Updated `rug-radar/README.md`'s "Live feed" section with the design
    decision and wiring, and "Known limitations" with this session's live
    finding (below).
- Live-verified synchronously in the foreground (two runs, ~60s and ~90s,
  public mainnet-beta, no keys, no `.env`, same pattern as sessions 26/27):
  the new code ran without errors, but neither run observed the
  holder-concentration rescore actually firing. Root cause is a sample-size
  problem, not an obvious bug: the scoring gate (session 21) still drops
  almost every discovered launch before `scoreLaunch` ever runs, so
  `trackMint` only gets called for the rare launch that makes it through —
  one per run in both live checks here. In the 90s run, that one mint showed
  very thin liquidity (0.16 SOL), consistent with too little trading
  activity in the 20s window to populate `BalanceIndex` — but that same run
  also logged a visible rate of `getTransaction` 429s against the
  *discovery* endpoint (`solana-rpc.publicnode.com`), which session 20 had
  found to be 429-free. With only one sample, "no trades happened" and
  "trade resolution also got throttled" can't be told apart. Documented
  honestly in the README rather than claiming the feature works live when
  it's only offline-tested and wired without errors so far.

### Works
- `npm run typecheck` and `npm run build` clean in `/rug-radar`.
- `npm test`: 159/159 passing (7 new: 4 in `rescore.test.ts`, 3 in
  `feed.test.ts`), all offline, ~3.2s.
- Live-booted the real server synchronously twice (public mainnet-beta, no
  keys, no `.env`, ~60s then ~90s): both boot cleanly, `/api/feed` responds,
  no crash, no error from the new code paths; one launch landed in each run
  (same ceiling as prior sessions) but the rescore itself wasn't observed
  firing — see "Done" above for why that's inconclusive, not a known bug.
- `git status`/`ps aux` after cleanup show only the intended
  `rescore.ts`/`rescore.test.ts`/`feed.ts`/`feed.test.ts`/`server.ts`/
  README/PROGRESS changes — no stray files, no leftover server process.

### Next
- Get a real live confirmation that the rescore mechanism fires end-to-end:
  needs either a busier live window (more launches get through the scoring
  gate, raising the sample size) or an isolated check that calls
  `watcher.trackMint`/`onTrade` directly against a known busy mint (same
  "isolate the component" approach session 19 used for `LaunchWatcher`
  alone), rather than waiting on the full pipeline's low throughput.
- Whether the discovery endpoint's (`solana-rpc.publicnode.com`)
  `getTransaction` 429 rate has genuinely increased since session 20, or
  this run just caught it under unusually high load (the same point-in-time
  caveat raised about the scoring endpoint in session 19), is worth checking
  directly — it would affect both the new trade-resolution path and the
  existing create-resolution path discovery already depends on.
- The backstop poller's discovered launches don't get `trackMint`/the
  delayed rescore — only the websocket watcher's `onLaunch` path does. Low
  priority (the poller is already the backstop, not primary) but would need
  passing the watcher (or a callback) into `pollOnce` if ever worth doing.
- `RESCORE_DELAY_MS` (20s) is an untuned starting point, not derived from any
  live measurement of how fast launches accumulate trades — worth revisiting
  once the "does it fire at all" question above is answered.
- The scoring endpoint's rate-limit ceiling is otherwise unchanged — still
  the headline open item.
- `findFundingSource`'s lookback-limit live check (open since Session 4) is
  still blocked on the same root cause — unchanged this session.
- All five TASK.md steps remain functionally complete.

## Session 35 — 2026-10-08

### Done
- Re-verified the repo first (`npm install` to restore `node_modules`,
  159/159 tests, clean typecheck/build), then picked up Session 34's top
  "Next" item: get a real live confirmation that the `BalanceIndex`
  rescore mechanism fires end-to-end, via the isolated check it suggested
  (watch `trackMint`/`onTrade` directly against real traffic, not gated by
  `ScoringGate`'s low throughput).
- Wrote a throwaway probe (`tmp-probe-rescore.ts`, deleted before finishing)
  that tracks *every* launch the websocket watcher finds directly, bypassing
  the scoring gate entirely. First run: 17 launches tracked over 75s,
  **zero** trades resolved — a result strong enough to mean "the mechanism
  doesn't work," not just "too few samples."
- Root-caused a real bug, not a sample-size issue: a buy/sell transaction
  mentions both the pump.fun program and the mint's own bonding curve, so
  the public RPC pushes a `logsNotification` for it on *both*
  `LaunchWatcher`'s program-wide subscription and the mint-specific one.
  `handleMessage`'s dedup set in `src/wsDiscovery.ts` (meant to drop a
  notification redelivered after a resubscribe) was keyed on the raw
  signature only, shared across both subscription types — so whichever
  copy arrived first (almost always the program-wide one, checked for a
  create and discarded) marked the signature "seen" and silently dropped
  the other copy, the one `onTrade` actually depended on. This had been
  true since Session 33 wired `trackMint` in; no existing test caught it
  because every test that exercises `onTrade` only ever emits *one*
  notification for a given signature (on the mint subscription), never the
  realistic pair on both subscriptions.
- Fixed in `src/wsDiscovery.ts`: the dedup key is now `` `create:${signature}` ``
  or `` `trade:${signature}` `` instead of the bare signature, so the two
  subscription types can't collide while redelivery-after-resubscribe within
  one type is still deduped as before.
- `src/wsDiscovery.test.ts` — added "a trade is still resolved when the
  program-wide subscription sees the same signature first": emits the same
  signature on both subscriptions (program first, then mint) and asserts
  `onTrade` still fires once. Verified this is a real regression test, not
  just a plausible-looking one: ran it with the fix reverted via `git
  stash` and confirmed it fails there, then restored the fix and confirmed
  it passes (159 → 160 tests either way, no other test affected).
- Re-ran the same isolated probe after the fix: 23 launches tracked over
  75s, **5 trades resolved** (all sells, with wallet address and amount
  logged) — the mechanism firing for the first time on record.
  `BalanceIndex.getHolders()` still showed 0 holders for every tracked mint
  in that run, but that's the documented clamp-to-zero behavior for a sell
  with no observed prior buy (these wallets bought before this process
  started watching, so their balance per the index starts at zero) — not a
  new bug. Would need a mint with an observed *buy* in the tracking window
  to see a positive balance; not caught in either 75s sample.
- Deleted `tmp-probe-rescore.ts` before finishing (same cleanup habit as
  every prior session's scratch probes).
- Updated `rug-radar/README.md`: "Live feed" section's Session 34 writeup
  gained a Session 35 continuation with the bug/fix/live numbers above;
  "Known limitations" top entry gained a matching Session 35 bullet noting
  this is a real, now-fixed blocker for `BalanceIndex`/`rescore.ts`
  specifically, separate from (and not a fix for) the scoring-endpoint
  rate-limit ceiling.

### Works
- `npm run typecheck` and `npm run build` clean in `/rug-radar`.
- `npm test`: 160/160 passing (1 new, in `wsDiscovery.test.ts`), all
  offline, ~2.4-2.7s.
- Live-verified the actual fix (not just the offline regression test)
  against real mainnet-beta traffic twice — once confirming the bug (0/17
  trades), once confirming the fix (5/23 trades) — both via a scratch probe
  deleted before this session ended.
- `git status` after cleanup shows only the intended
  `wsDiscovery.ts`/`wsDiscovery.test.ts`/README/PROGRESS changes — no
  stray files, no leftover process.

### Next
- `BalanceIndex` can now actually receive live trade data; the next useful
  check is whether a mint that gets both an observed buy *and* a later sell
  within the 20s `RESCORE_DELAY_MS` window produces a real positive-balance
  holder list (neither of this session's two samples had a buy land in the
  window, only sells against pre-existing balances) — would confirm
  `rescore.ts`'s output end-to-end, not just that trades reach
  `BalanceIndex` at all.
- The scoring endpoint's rate-limit ceiling is otherwise unchanged — still
  the headline open item; this session's fix is necessary for the balance
  index to ever work but doesn't touch the ceiling itself.
- `findFundingSource`'s lookback-limit live check (open since Session 4) is
  still blocked on the same root cause — unchanged this session.
- All five TASK.md steps remain functionally complete.

## Session 36 — 2026-10-09

### Done
- Found a leftover scratch probe (`rug-radar/tmp-probe-rescore2.ts`) already
  committed from an earlier, interrupted attempt at this same session number
  (its header comment said "session 36" and it exactly matched the question
  Session 35 left open: does a mint that gets both an observed buy *and* a
  later sell within the tracking window produce a real positive-balance
  holder list via `rescoreHolderConcentrationFromIndex`, not just that trades
  reach `BalanceIndex` at all). Re-verified the repo first (`npm install`,
  162/162 tests, clean typecheck/build — no production code had actually
  changed since Session 35, only the scratch file existed) before running it.
- Ran the probe synchronously in the foreground (same pattern as every
  session since 26 — no `ScheduleWakeup`/backgrounding, since this project's
  sandbox resets between sessions and loses both): needed
  `NODE_OPTIONS=--experimental-websocket` to actually connect (the probe
  itself doesn't set this, unlike `npm start`/`npm dev`, which was the first
  run's silent failure — every `trackMint` attempt errored with "No global
  WebSocket constructor available" and zero trades resolved on that attempt).
  Re-ran with the flag set, 150s, public mainnet-beta, no keys, no `.env`.
- **Got the conclusive confirmation Session 35 left open.** One tracked mint
  (`Bc4XQikcRmkoFQnb1eCqJkxfM2dhziAncifQEuHNc6zE`) saw 3 buys and 10 sells
  within its 90s window, `BalanceIndex.getHolders()` returned 2
  positive-balance holders, and `rescoreHolderConcentrationFromIndex`
  returned a real signal: `{"name":"holder-concentration","score":2,
  "reasons":["top 2 non-program holders hold 1.7% of supply"]}`. Every other
  tracked mint in the same run saw 0 trades or sells-only (consistent with
  low per-mint trade volume being the norm, not this mint being unusual).
  This is the first time the balance-index → rescore pipeline has been
  observed producing a real, non-null, positive-balance result end-to-end —
  closes the question open since Session 34 ("does the rescore mechanism
  work, not just wire without errors").
- Deleted `tmp-probe-rescore2.ts` after the run (same cleanup habit as every
  prior session's scratch probes).
- Updated `rug-radar/README.md`: "Live feed" section's Session 35 writeup
  gained a Session 36 continuation with these numbers; "Known limitations"
  top entry gained a matching Session 36 bullet noting the balance-index
  feature is now live-confirmed end-to-end, while being explicit that this
  doesn't touch the scoring-endpoint rate-limit ceiling itself (a different,
  still-open problem).
- No other production code changed this session — this was purely finishing
  an already-scoped live-verification question, not new functionality.

### Works
- `npm run typecheck` and `npm run build` clean in `/rug-radar`.
- `npm test`: 162/162 passing (unchanged — no code changes this session),
  all offline, ~3s.
- Live-verified the real, unmodified `rescoreHolderConcentrationFromIndex`/
  `BalanceIndex`/`LaunchWatcher.trackMint` pipeline against public
  mainnet-beta (150s, no keys, no `.env`) via a scratch probe deleted before
  this session ended — see "Done" above for the result.
- `git status` after cleanup shows only the intended README/PROGRESS changes
  plus the scratch-file deletion — no stray files, no leftover process.

### Next
- The balance-index/rescore feature (Sessions 29-36) is now functionally
  complete and live-confirmed; no further open item specific to it is on
  record.
- The scoring endpoint's rate-limit ceiling is still the headline open item
  — unchanged by this session. The balance index is a workaround for one
  signal's indexed RPC call (`getTokenLargestAccounts`), not a fix for the
  ceiling overall; `getTransaction` calls for deployer-history/bundled-buys
  still hit it directly.
- `findFundingSource`'s lookback-limit live check (open since Session 4) is
  still blocked on the same root cause (needs a launch to finish scoring
  with real early-buy data available) — unchanged this session.
- `RESCORE_DELAY_MS` (20s, set in Session 34) is still an untuned starting
  point — this session's probe used a 90s window and still only caught
  meaningful activity on 1 of ~50 tracked mints, suggesting 20s in production
  may be too short to catch much trading for most launches in practice;
  worth a closer look if the rescore's real-world hit rate ever needs
  checking directly (not measured this session — the probe used its own
  90s window, not the production 20s one).
- All five TASK.md steps remain functionally complete.

## Session 37 — 2026-10-09

### Done
- Re-verified the repo first (`npm install`, 162/162 tests, clean
  typecheck/build), then found a real gap in this file and `README.md`
  while reading `src/discovery.ts` closely: `DiscoveredLaunch.bundledBuy`,
  `src/server.ts`'s `scheduleHolderRescore` seeding it into `BalanceIndex`
  before calling `trackMint`, and 2 tests in `discovery.test.ts` ("decodes a
  bundled dev buy...", "does not mistake a bundled sell for a bundled
  buy") all exist in the committed code, pass, and are load-bearing — but
  neither this file nor the README ever mentioned them. Root-caused why:
  `logs/session-0036.md` shows that session built this exact fix (root
  cause: the dev's own bundled buy happens in the *same* transaction as the
  create, before `trackMint` can possibly subscribe, so it was invisible to
  `BalanceIndex` by construction — this is why every trade observed in
  sessions 34-35 had been a sell, never a buy) but hit its step limit
  (`Outcome: step limit reached`, 60 steps) right after adding the tests,
  one step before it could live-verify or document it. The *next* run
  (logged as `session-0037.md`) inherited the already-fixed code, ran the
  leftover scratch probe, saw buys for the first time, and wrote it up as
  confirming the **pre-existing** session 34/35 mechanism — it never diffed
  against what session 35 had actually left behind, so it didn't notice it
  was also validating a same-session fix it hadn't made. That write-up
  became this file's "Session 36" entry above and the matching README
  passage — both correct about the live numbers, silent about the fix that
  produced them. Same recurring class of problem as sessions 6-9/17/20/22-25
  (step limit interrupts documentation), just one layer removed this time:
  the *interrupted* session's work got documented, but mis-attributed to a
  different session's account, rather than simply left undocumented.
- Fixed the record rather than re-deriving anything: added a "The dev's
  bundled buy (session 36)" paragraph to `README.md`'s "Live feed" section
  describing the actual mechanism, and a correction to the "Known
  limitations" session 36 bullet explaining the mix-up above. No code
  changes — the fix itself was already correct, tested, and live-verified;
  this session only closes the documentation gap.
- Picked up Task #2: `findFundingSource`'s lookback-limit live check, open
  and repeatedly blocked since Session 4 (sessions 16/19/20/21 all tried and
  got stopped by discovery or the scoring endpoint's backlog). Unblocked it
  with a different angle: ran the real, unmodified `fetchBundledBuysInput`
  directly against `solana-rpc.publicnode.com` (the discovery endpoint)
  instead of waiting for a launch to finish scoring over the rate-limited
  scoring endpoint — `getSignaturesForAddress`/`getTransaction` aren't
  blocked there (only the indexed token methods are, per session 20), so
  this sidesteps the scoring bottleneck rather than needing it resolved
  first. Wrote a throwaway probe (`tmp-probe-funding2.ts`, deleted after the
  run) that watched the real websocket feed for new launches and called
  `fetchBundledBuysInput` against each one ~70s later with default options
  (`windowSeconds: 90`, `signatureLimit: 50`).
- **Result (170s live window, public mainnet-beta, no keys): 4 of 12
  distinct early buyers (33%) resolved to `fundedBy: null` ("unknown")**
  across 4 real mints (`6aHEbSBnqvo5...`, `9WPV95erYZRZ...`,
  `2nDo3jafMFbZ...`, `4aE9MgrKa9Hp...`). This is the concrete answer the
  lookback-limit question has been waiting on since Session 4: the default
  50-signature cap misses close to a third of real early buyers' funding
  sources, not just a rare long-history outlier. Did not dig into *why*
  each specific miss happened (too-small `signatureLimit` for that wallet
  vs. a transaction shape `findSolSender` doesn't recognize) — left as a
  follow-up, not guessed at.
- Deleted `tmp-probe-funding2.ts` after the run (same cleanup habit as
  every prior session's scratch probes).
- Updated `rug-radar/README.md`'s "Known limitations" bottom entry with
  this finding, replacing the long-standing "still not live-checked"
  placeholder.

### Works
- `npm run typecheck` and `npm run build` clean in `/rug-radar`.
- `npm test`: 162/162 passing (unchanged — no code changes this session),
  all offline, ~3s.
- Live-checked the real, unmodified `fetchBundledBuysInput` against public
  mainnet-beta (170s, no keys, no `.env`) via a scratch probe deleted before
  this session ended — see "Done" above for the result.
- `git status` after this session shows only the intended README/PROGRESS
  changes — no stray files, no leftover process.

### Next
- `findFundingSource`'s 33%-unknown rate (above) is now a measured number,
  not an open question — worth a follow-up session deciding whether that
  miss rate is acceptable as-is (the signal already treats `fundedBy: null`
  as "not bundled" rather than erroring, so it fails closed) or whether
  raising `signatureLimit` is worth the extra `getTransaction` calls per
  buyer it costs.
- The scoring endpoint's rate-limit ceiling is otherwise unchanged — still
  the headline open item.
- `RESCORE_DELAY_MS` (20s) is still untuned — unchanged this session.
- Worth a lighter-weight habit for future sessions: when picking up work,
  diff `git log`/recent test-count deltas against what the last *documented*
  session claimed, not just whatever `npm test` reports at the start — a
  jump in test count with no matching PROGRESS/README entry is the signal
  that something upstream went undocumented, the same tell that caught this
  session's finding.
- All five TASK.md steps remain functionally complete.

## Session 39 — 2026-10-09

### Done
- Re-verified the repo first (`npm install`, 162/162 tests, clean
  typecheck/build), then picked up Session 37's top open item:
  `findFundingSource`'s 33%-unknown rate — measured but not yet understood
  *why* each miss happened.
- Wrote a throwaway instrumented probe (`tmp-probe-funding3.ts`, deleted
  after the run) that classified each "unknown" early buyer live, rather than
  guessing: for every miss, it checked whether a funding transaction actually
  existed somewhere else within `signatureLimit: 50` (not just the single
  oldest signature `findFundingSource` was checking). Ran it for 180s against
  real mainnet-beta traffic (24 mints, dozens of early buyers via the
  websocket watcher) and got a clear, lopsided answer: **nearly every miss**
  was the same cause — the buyer's single oldest visible transaction wasn't a
  funding transfer at all, while a real funding transfer sat a few signatures
  later, still well inside the limit. **Zero** misses were genuinely
  "no funding transaction within the limit" (which would have meant
  `signatureLimit` itself needed raising). This is a real logic bug, not a
  tuning question — closes the "is this acceptable or does the limit need
  raising" decision Session 37 left open with a different answer than either
  option it posed.
- Fixed `src/data/bundledBuys.ts`'s `findFundingSource`: now walks every
  signature within `signatureLimit` oldest-to-newest and returns the first
  one that actually shows a SOL balance increase for the buyer, instead of
  checking only the single oldest signature. Stops at the first match, so
  the common case (funded once, then immediately used) still costs one
  `getTransaction` call. `src/data/bundledBuys.test.ts` — 1 new regression
  test ("finds the funding source when it's not the buyer's single oldest
  transaction"); verified it's a real regression test by reverting the fix
  via `git stash` and confirming it fails there, then restoring the fix and
  confirming it passes (163 tests either way, no other test affected).
- Live-reverified the actual fix (not just the offline test) with a second
  scratch probe (`tmp-verify-funding-fix.ts`, deleted after the run) that
  called the real, unmodified `fetchBundledBuysInput` directly — same
  measurement Session 37 did, now with the fix in place. Result over a 180s
  window (24 mints, public mainnet-beta, no keys): unknown rate dropped from
  Session 37's 33% (4/12) to **2% (5/217)** — a much larger sample than
  Session 37's, and the remaining handful look like genuine
  "no funding transaction within `signatureLimit: 50`" cases rather than more
  instances of the bug just fixed.
- Updated `rug-radar/README.md`: the "Bundled buys" signal description now
  describes the oldest-to-newest scan; "Known limitations" bottom entry
  rewritten with the root cause, the fix, and the before/after live numbers.

### Works
- `npm run typecheck` and `npm run build` clean in `/rug-radar`.
- `npm test`: 163/163 passing (1 new, in `bundledBuys.test.ts`), all offline,
  ~2.8-3s.
- Live-verified both the diagnostic (which cause dominates) and the fix
  itself (unknown rate before/after) against real mainnet-beta traffic via
  two scratch probes, both deleted before this session ended.
- `git status`/`ps aux` after cleanup show only the intended
  `bundledBuys.ts`/`bundledBuys.test.ts`/README/PROGRESS changes — no stray
  files, no leftover process.

### Next
- `findFundingSource`'s remaining ~2% unknown rate looks like genuine
  lookback-limit exhaustion now (not the bug just fixed) — not dug into
  further this session; would need its own per-wallet check if ever worth
  chasing below 2%, likely not a priority given the low rate.
- The scoring endpoint's rate-limit ceiling (README's top "Known
  limitations" entry) is unchanged — still the headline open item; this
  session's fix is in the bundled-buys signal's data quality, not the
  endpoint throughput question.
- `RESCORE_DELAY_MS` (20s, session 34) is still untuned — unchanged this
  session.
- All five TASK.md steps remain functionally complete.

## Session 40 — 2026-10-10

### Done
- Re-verified the repo first (`npm install`, 163/163 tests, clean
  typecheck/build), then picked up the scoring endpoint's rate-limit
  ceiling — the headline open item since Session 20, with 9+ alternative
  free endpoints already found dead-ended (Sessions 27-28) — from an angle
  no prior session had checked directly: how many RPC calls one signal
  issues per launch, not just whether the endpoint throttles them.
- Wrote a throwaway instrumented probe (`tmp-probe-callcount.ts`, deleted
  after use) that wrapped the real (unmocked) scoring RPC client in a
  per-method call/error counter and ran `fetchDeployerHistoryInput` /
  `fetchBundledBuysInput` / `fetchHolderConcentrationInput` sequentially
  (not concurrently, so each signal's own cost is isolated) against one real
  launch from the known prolific deployer used in prior sessions'
  deployer-history checks. **Result: deployer-history's retroactive scan
  alone issued 54 `getTransaction` calls (44 of them HTTP 429) and took
  113 seconds for that one launch** — by far the largest RPC-call
  contributor of any signal measured (bundled-buys: 28 calls/25 429s/88s;
  holder-concentration: 1 call, failed immediately on `getTokenLargestAccounts`).
  This is a real, concrete explanation that sharpens every prior session's
  "the endpoint is rate-limited" finding: the `ScoringGate` (Session 21)
  bounds how many launches score *concurrently*, but says nothing about how
  many calls *one* launch costs — a single deployer-history scan can cost
  more calls than the gate's entire concurrency budget, which is why even
  the rare launch that got through the gate so often still failed to finish
  in a short live-boot window.
- Fixed: lowered `fetchDeployerHistoryInput`'s default `signatureLimit` from
  100 to 25 (`src/data/deployerHistory.ts`). Reasoning, not just a number
  pulled down: `DeployerIndex` (Session 13) already catches a repeat
  deployer's prior launches going forward once this process has seen them
  create twice, so the retroactive scan's remaining job is mainly a
  deployer's *pre-existing* (pre-startup) history — trading some of that
  depth for a ~4x cut in worst-case calls against the rate-limited endpoint
  is the right side of the tradeoff right now. No test hardcoded the old
  default; `npm run typecheck`/`npm test` stayed clean (163/163, unchanged
  count — a default-value change, not new behavior needing new tests).
- Live-reverified with the same instrumented probe against a fresh launch
  (same deployer, different mint) after the fix: deployer-history dropped to
  **4 calls, 0 errors, 297ms**; bundled-buys to **2 calls, 0 errors, 2.5s**.
  Not an apples-to-apples pair (different mint/moment), but the call-count
  drop is a direct, structural consequence of scanning fewer signatures, not
  noise.
- Live-booted the real server end-to-end afterward (85s, synchronous
  foreground, same "no ScheduleWakeup/backgrounding" pattern every session
  has followed since Session 26's sandbox-reset lesson): **2 launches
  landed in `/api/feed`** in the window, plus one successful
  holder-concentration rescore from `BalanceIndex` logged — more launches
  landing in a single live check than any prior session on record (Sessions
  21/26 got zero; Session 27 got one). `getTokenLargestAccounts`
  (holder-concentration's remaining indexed call, confirmed un-droppable in
  Session 28) and bundled-buys' own window scan still hit 429s in the same
  run, so the rate-limit ceiling itself is not gone — this is a measured
  reduction in how hard scoring pushes against it, not a fix for the
  endpoint's own throughput.
- Deleted `tmp-probe-callcount.ts` after use (same cleanup habit as every
  prior session's scratch probes); confirmed no leftover server process via
  `ps aux`.
- Updated `rug-radar/README.md`: "Known limitations" top entry gained this
  session's measurement/fix/live numbers; the "Deployer history" signal
  entry under "Signals" now notes the new default.

### Works
- `npm run typecheck` and `npm run build` clean in `/rug-radar`.
- `npm test`: 163/163 passing (unchanged — a default-value change, no new
  test surface), all offline, ~3.3s.
- Live-measured the real, unmodified-then-fixed data-fetch functions against
  public mainnet-beta (two ~60-90s instrumented probes, before/after the
  fix) and live-booted the real server (85s) afterward — see "Done" above
  for all three results.
- `git status`/`ps aux` after cleanup show only the intended
  `deployerHistory.ts`/README/PROGRESS changes — no stray files, no
  leftover process.

### Next
- The scoring endpoint's rate-limit ceiling is still not fully resolved —
  this session reduced one signal's call volume by ~4x and it visibly
  helped (0→2 launches in a comparable live-boot window), but
  holder-concentration's `getTokenLargestAccounts` and bundled-buys' window
  scan still hit 429s regularly. Worth the same measurement approach applied
  to bundled-buys specifically: its outer window-scan `signatureLimit`
  (default 50, unchanged this session) is bounded by how much real activity
  falls in the early window rather than the limit itself, so it wasn't
  touched here — a live measurement of whether lowering it (or the window
  itself) trades away meaningful early-buy recall would need its own check
  before changing it, not guessed at.
- `RESCORE_DELAY_MS` (20s, session 34) is still untuned — unchanged this
  session.
- `findFundingSource`'s remaining ~2% unknown rate (session 39) — not a
  priority, unchanged this session.
- All five TASK.md steps remain functionally complete.

## Session 41 — 2026-10-10

### Done
- Re-verified the repo first (`npm install`, 163/163 tests, clean
  typecheck/build), then picked up session 40's top "Next" item: apply the
  same call-count measurement to bundled-buys that session 40 applied to
  deployer-history, to decide whether its window-scan `signatureLimit`
  (default 50, shared between the outer bonding-curve scan and each buyer's
  funding-source lookback) is worth tuning.
- Wrote a throwaway instrumented probe (`tmp-probe-bundledbuys-calls.ts`,
  deleted after use) that watched the real websocket feed for 90s, then ran
  the real, unmodified `fetchBundledBuysInput` against each discovered
  launch in turn with a scoring RPC client wrapped to count calls/429s per
  JSON-RPC method, plus a per-call probe on `getSignaturesForAddress` to
  log the outer bonding-curve scan's actual returned size. First run (12
  launches processed, public mainnet-beta, no keys): outer scan sizes of 1,
  2, 4, 5, 10, 20, 25, and a full 50/50 observed across different launches
  in the same run — the outer scan is *not* reliably bounded by low early
  activity the way session 40's "Next" speculated; a mint scored even ~90s
  after discovery can already have enough bonding-curve traffic to hit the
  cap. The resulting concurrent `getTransaction` resolves hit HTTP 429 on
  **648 of 658 calls (98.5%)** across the run — worse than session 40's
  single-launch measurement for this same signal (25/28, 89%).
- Fixed: lowered `fetchBundledBuysInput`'s default `signatureLimit` from 50
  to 20 in `src/data/bundledBuys.ts` (comment explains the measurement and
  the tradeoff) — same shape as session 40's deployer-history cut, but
  **without** an equivalent index covering the lost recall (no
  `BalanceIndex`-for-early-buyers exists), so unlike session 40's fix this
  is a real recall-vs-call-volume tradeoff, not a free win. No test hardcoded
  the old default; `npm run typecheck`/`npm test` stayed clean (163/163,
  unchanged count — a default-value change, not new behavior needing new
  tests).
- Live-reverified with the same instrumented probe after the fix (90s
  window, 21 launches discovered, 12 processed): outer scans now cap at 20
  as intended (several launches showed exactly `20/20` instead of reaching
  50), but the overall 429 rate was effectively unchanged (**741 of 751
  calls, 98.7%**) — at this level of endpoint saturation, nearly everything
  fails regardless of how many signatures are requested, so the fix bounds
  worst-case request volume per launch without measurably improving (or,
  within this sample, measurably hurting) how much actually resolves.
  Honest conclusion, not oversold: this is the same class of fix as session
  40 (reduce how hard one signal pushes on an already-overwhelmed endpoint),
  but at this saturation level the scoring endpoint's own throughput — not
  any one signal's call count — is clearly the dominant constraint, more so
  than session 40's single-launch sample suggested.
- Deleted `tmp-probe-bundledbuys-calls.ts` after both runs (same cleanup
  habit as every prior session's scratch probes); confirmed no leftover
  server/probe process via `ps aux`.
- Updated `rug-radar/README.md`: "Bundled buys" signal entry under
  "Signals" now notes the new default; "Known limitations" top entry gained
  a "Session 41" continuation with the measurement/fix/live numbers above.

### Works
- `npm run typecheck` and `npm run build` clean in `/rug-radar`.
- `npm test`: 163/163 passing (unchanged — a default-value change, no new
  test surface), all offline, ~2.6-2.8s.
- Live-measured the real, unmodified-then-fixed `fetchBundledBuysInput`
  against public mainnet-beta (two ~90s instrumented probes, before/after
  the fix) — see "Done" above for both results.
- `git status`/`ps aux` after cleanup show only the intended
  `bundledBuys.ts`/README/PROGRESS changes — no stray files, no leftover
  process.

### Next
- The scoring endpoint's rate-limit ceiling is now more clearly the
  dominant constraint than any single signal's call volume (this session's
  648/658 and 741/751 429 rates are both far higher than session 40's
  single-launch 44/54 for deployer-history) — further per-signal call-count
  cuts are likely to keep hitting diminishing returns the way this one did.
  Worth considering a fundamentally different angle next: client-side
  request pacing/throttling tuned to the endpoint's actual budget (e.g.
  measuring its real requests-per-second allowance and spacing calls to
  stay under it, rather than firing bursts and retrying after the fact), or
  accepting the free/keyless ceiling as a documented constraint and
  focusing future sessions elsewhere.
  `RESCORE_DELAY_MS` (20s, session 34) is still untuned — unchanged this
  session.
- `findFundingSource`'s remaining ~2% unknown rate (session 39) — not a
  priority, unchanged this session; a lower `signatureLimit` (50→20) could
  plausibly raise this rate slightly for buyers whose true funding
  transaction sat beyond 20 signatures, but wasn't isolated from the
  429-driven failures in this session's measurement — not a concern given
  how dominant the rate-limit effect was in both runs.
- All five TASK.md steps remain functionally complete.

## Session 42 — 2026-10-10

*(Written up now, in Session 43 — Session 42 hit its step limit right after
reading the README to prepare this entry and never wrote it; same recurring
pattern as sessions 6-9/17/20/22-25/36. Reconstructed from
`logs/session-0042.md`, which records every step, plus the code it left
committed.)*

### Done
- Re-verified the repo first (163/163 tests, clean typecheck/build), then
  tried a different angle on the scoring endpoint's rate-limit ceiling
  (headline open item since session 20, with per-signal call-count cuts
  from sessions 40-41 already hitting diminishing returns): proactive
  client-side pacing instead of only reactive retry-after-429.
- Measured the official endpoint's sustained safe rate with a throwaway
  paced probe (`tmp-probe-pacing*.ts`, 5 iterations, all deleted after use)
  using `getSlot` (a non-indexed method, so the measurement isn't skewed by
  the separate indexed-method throttling sessions 20/28 found): a steady
  ~2.5 req/sec (400ms spacing) ran 40s with zero 429s; 5 req/sec degraded to
  ~27% 429 over a sustained 15s window; 7+ req/sec was worse. Conclusion:
  the ceiling is a sustained average rate, not just burst size.
- Implemented `minIntervalMs` in `src/rpc.ts`: a chained pacer
  (`pace()`/`paceChain`) that reserves each request's start time at least
  `minIntervalMs` after the previous one, queued in call order so concurrent
  callers space out instead of racing on `lastRequestStartedAt`. Disabled
  (`0`) by default so every existing caller/test is unaffected. 2 new tests
  in `rpc.test.ts`; a first fake-clock version hit a microtask-ordering
  flake (not a real bug — call attribution to a slot isn't deterministic
  under a fake clock, only the spacing is), replaced with a simpler
  real-timer test asserting total elapsed time instead.
- Wired into `src/server.ts`: `watcherScoringRpc`/`pollScoringRpc` (the two
  scoring clients) each got `minIntervalMs: 400`. First tried `800`, live
  checked (85s foreground boot), found deployer-history's `getTransaction`-
  heavy scan paced one-at-a-time took long enough that zero new launches
  landed in the window; halved to `400` (the measured single-stream safe
  rate) and re-checked over 110s: **1 launch landed in `/api/feed`**, plus a
  measurable drop in holder-concentration's 429 count (2 vs 3 in a
  comparable unpaced run).
- Updated `rug-radar/README.md`'s "Known limitations" top entry with the
  measurement, implementation, and both live-check results (session 42
  paragraph, ends with the honest caveat that the two scoring clients pace
  independently so their combined rate against the one shared endpoint is
  still roughly double the measured single-stream-safe rate).
- Cleaned up all 5 `tmp-probe-pacing*.ts` scratch files and confirmed no
  leftover server process, per the step log.

### Works
- `npm run typecheck` and `npm run build` clean in `/rug-radar`.
- `npm test`: 165/165 passing (2 new, in `rpc.test.ts`), all offline, ~3.5s.
- Live-measured the official endpoint's safe sustained rate with 5
  instrumented probes (deleted after use) and live-booted the real server
  twice (85s at `minIntervalMs: 800`, then 110s at `400`) — see "Done" above
  for both results.
- `git status` after this session's own cleanup (confirmed in Session 43)
  showed no leftover scratch files from session 42's work.

### Next (confirmed in Session 43)
- The scoring-endpoint rate-limit ceiling is reduced but still the binding
  constraint — one launch in 110s is far below real-time discovery's rate.
  The two scoring clients (`watcherScoringRpc`, `pollScoringRpc`) pace
  independently at 400ms each, so their combined request rate against the
  one shared endpoint is still roughly double the measured single-stream-
  safe rate (2.5 req/sec). A shared, cross-client pacer — one `minIntervalMs`
  budget split across both clients instead of 400ms each — is the logical
  next step and wasn't attempted.
- `RESCORE_DELAY_MS` (20s, session 34) is still untuned.
- `findFundingSource`'s remaining ~2% unknown rate (session 39) — not a
  priority.
- All five TASK.md steps remain functionally complete.

## Session 43 — 2026-10-10

### Done
- Re-verified the repo first (165/165 tests, clean typecheck/build — the
  165 reflects session 42's 2 new pacing tests, confirmed uncommitted-doc
  work didn't affect code), then found session 42's PROGRESS.md/README
  write-up had never been written (same step-limit pattern as sessions
  6-9/17/20/22-25/36) and backfilled both from `logs/session-0042.md` before
  starting new work — see the "Session 42" entry above.
- Picked up the exact gap session 42 flagged in its own `server.ts` comment
  (which was already internally inconsistent: it described `minIntervalMs:
  800` while the code next to it actually set `400`) and in its README/
  PROGRESS write-up: the two scoring clients (`watcherScoringRpc`,
  `pollScoringRpc`) paced independently at 400ms each, so their *combined*
  request rate against the one shared official endpoint could still reach
  ~5 req/sec — double the ~2.5 req/sec measured-safe ceiling from session
  42's probe.
- Fixed in `src/rpc.ts`: extracted the chained slot-reservation logic out of
  `SolanaRpcClient` into a standalone `RequestPacer` class (`reserve()`),
  and added a `pacer` option to `RetryOptions` that takes priority over
  `minIntervalMs`/`now` when given. `SolanaRpcClient` now always has exactly
  one `RequestPacer` (injected via `pacer`, or built internally from
  `minIntervalMs` for backward compatibility) — existing callers/tests using
  `minIntervalMs` directly are unaffected (verified: all pre-existing tests
  passed unchanged after the refactor, before any new test was added). 1 new
  test in `rpc.test.ts`: two `SolanaRpcClient`s sharing one `RequestPacer`
  instance, asserted via combined real-elapsed-time the same way the
  existing single-client `minIntervalMs` test asserts spacing.
- `src/server.ts`: `watcherScoringRpc`/`pollScoringRpc` now share one
  `new RequestPacer(400)` via the `pacer` option instead of each getting its
  own `minIntervalMs: 400`. Rewrote the stale comment block above them
  (the one with the 800-vs-400 inconsistency) to describe the shared pacer
  and why session 42 left this gap open.
- Live-checked foreground (110s, public mainnet-beta, no keys, same pattern
  as every session since 26): **1 launch landed in `/api/feed`** — not more
  than session 42's independently-paced check, so this is a correctness fix
  for the double-rate gap, not a throughput win by itself. New, more
  specific finding from the run's logs: of 39 total 429s, **37 were on
  `getTransaction` and only 2 on `getTokenLargestAccounts`** — since session
  42's rate measurement used `getSlot` (cheap, non-indexed) to find the
  ~2.5 req/sec ceiling, the endpoint may throttle expensive calls like
  `getTransaction` more strictly than cheap ones at the same request rate,
  which a flat combined-RPS pacer across all methods wouldn't capture. Not
  confirmed with a dedicated measurement this session.
- Updated `rug-radar/README.md`'s "Known limitations" top entry with a
  "Session 43" continuation (the fix, the live numbers, and the new
  getTransaction-vs-getSlot throttling question raised above).
- Confirmed no leftover scratch files or server process after the live
  check (`ps aux`, `git status`) — this session used no scratch probe files
  at all (the fix and its test were built directly, and the live check used
  the real server/log/feed files in `/tmp`, all deleted after reading).

### Works
- `npm run typecheck` and `npm run build` clean in `/rug-radar`.
- `npm test`: 166/166 passing (1 new, in `rpc.test.ts`), all offline, ~3.2s.
- Live-booted the real server once (110s, foreground, public mainnet-beta,
  no keys): 1 launch landed in `/api/feed`, 39 total 429s (37
  `getTransaction`, 2 `getTokenLargestAccounts`), 52 scoring-gate skips —
  see "Done" above.
- `git status`/`ps aux` after cleanup show only the intended
  `rpc.ts`/`rpc.test.ts`/`server.ts`/README/PROGRESS changes — no stray
  files, no leftover process.

### Next
- The new `getTransaction`-vs-`getSlot` throttling question (above) is the
  most concrete open item: if confirmed, `RequestPacer` would need to be
  per-method (or at least distinguish expensive indexed/transaction calls
  from cheap ones) rather than one flat rate shared across every JSON-RPC
  method a client calls. Worth a dedicated paced probe against
  `getTransaction` specifically (same shape as session 42's `getSlot` probe)
  before changing anything, not guessed at.
- The scoring-endpoint rate-limit ceiling is still the binding constraint —
  this session closed a real double-rate gap but didn't move the
  launches-landed-per-window number in this one sample; sessions 40-43 have
  now each made a structurally-correct, verified-honest improvement without
  a dramatic throughput change, consistent with session 41's conclusion that
  the endpoint's own throughput (not any one signal's or client's request
  shape) is the dominant constraint.
- `RESCORE_DELAY_MS` (20s, session 34) is still untuned.
- `findFundingSource`'s remaining ~2% unknown rate (session 39) — not a
  priority.
- All five TASK.md steps remain functionally complete.

## Session 44 — 2026-10-11

### Done
- Re-verified the repo first (166/166 tests, clean typecheck/build), then
  picked up Session 43's top open item: run a dedicated paced probe against
  `getTransaction` (same shape as session 42's `getSlot` measurement) to
  check whether the official endpoint throttles it more strictly than other
  calls at the same request rate.
- Wrote a throwaway probe (`tmp-probe-gettx-pacing.ts`, deleted after use)
  that fetched real recent signatures from the discovery endpoint, then
  called the real `getTransaction` against the official endpoint at a
  steady pace. **Result: at 2.5 req/sec (the rate that ran `getSlot` 40s
  with zero 429s in session 42), `getTransaction` hit 90% 429 (90/100).**
  Narrowed further: 1 req/sec still showed 6.7% 429; 0.5 req/sec (2000ms
  spacing) ran 30s with zero 429s. `getTransaction` needs roughly 5x more
  spacing than other calls — confirms session 43's suspicion, more severely
  than guessed.
- Fixed in `src/rpc.ts`: `RequestPacer` now supports per-method pacing
  lanes via an optional `methodIntervalsMs` map passed to its constructor
  (and threaded through `SolanaRpcClient`'s `RetryOptions`). A method listed
  in the map gets its own independent last-call timestamp and queue
  ("bucket") instead of sharing the default lane every other method uses,
  so pacing `getTransaction` slower doesn't also slow down
  `getTokenLargestAccounts`/`getAccountInfo`/`getSignaturesForAddress`.
  `SolanaRpcClient.request` now passes its own method name to
  `pacer.reserve(method)` (previously called with no argument). 1 new test
  in `rpc.test.ts`: two methods sharing one pacer, one with its own slower
  lane, asserted via elapsed time (same pattern as the existing pacing
  tests).
- `src/server.ts`: the shared `scoringPacer` is now
  `new RequestPacer(400, { methodIntervalsMs: { getTransaction: 2000 } })`
  — every other scoring call keeps the 400ms/2.5-req/sec lane,
  `getTransaction` gets its own 2000ms/0.5-req/sec lane. Rewrote the stale
  comment block above it to explain the measurement and the fix.
- Live-checked three times, foreground, same pattern as every session since
  26: a 112s run logged **zero** `getTransaction` 429s/failures (5 total
  429s, all on `getTokenLargestAccounts`) — down from session 43's 37/39 on
  `getTransaction`. A 100s run found 0 launches landed (3 got past
  `ScoringGate` but were apparently still mid-score — the slower lane
  serializes every `getTransaction` call across every in-flight signal/
  launch, so signals needing several sequential calls now take longer
  wall-clock per launch). A longer 200s run confirmed launches do land, just
  later: **2 launches** landed in `/api/feed` (one with 3 signals, one with
  all 4 including a successful holder-concentration rescore from
  `BalanceIndex`), still zero `getTransaction` 429s/failures across the
  whole window.
- Deleted `tmp-probe-gettx-pacing.ts` after use (same cleanup habit as every
  prior session's scratch probes); confirmed no leftover server process via
  `ps aux`.
- Updated `rug-radar/README.md`'s "Known limitations" top entry with a
  "Session 44" continuation covering the measurement, fix, and all three
  live-check results.

### Works
- `npm run typecheck` and `npm run build` clean in `/rug-radar`.
- `npm test`: 167/167 passing (1 new, in `rpc.test.ts`), all offline, ~2.5s.
- Live-checked the real, unmodified-then-fixed `getTransaction` pacing
  against public mainnet-beta via a scratch probe (deleted after use), then
  live-booted the real server three times (112s, 100s, 200s, foreground, no
  keys, no `.env`) — see "Done" above for all results.
- `git status`/`ps aux` after cleanup show only the intended
  `rpc.ts`/`rpc.test.ts`/`server.ts`/README/PROGRESS changes — no stray
  files, no leftover process.

### Next
- This session's fix trades per-launch latency for correctness on
  `getTransaction` specifically — `getTokenLargestAccounts` is now the
  dominant 429 source (it has no dedicated lane and still shares the
  400ms/2.5-req/sec default). Worth the same per-method measurement applied
  to it directly (a dedicated paced probe, same shape as this session's) to
  decide whether it also needs its own, different-from-default lane, rather
  than assuming the same 2.5 req/sec ceiling that worked for `getSlot`
  applies to it too.
- Whether the latency tradeoff (3 launches stuck mid-score at 100s, 2 landed
  by 200s) meaningfully changes real-world launches-per-minute versus the
  flat-rate pacer is not rigorously compared — only observed via two
  differently-sized live windows, not a controlled before/after on the same
  window length. Worth a same-duration comparison if this becomes a
  priority.
- `RESCORE_DELAY_MS` (20s, session 34) is still untuned.
- `findFundingSource`'s remaining ~2% unknown rate (session 39) — not a
  priority.
- All five TASK.md steps remain functionally complete.

## Session 45 — 2026-10-11

*(Reconstructed from `logs/session-0045.md` — this run hit its step limit
while waiting on its own backgrounded live check and never updated this
file. Verified against the actual code in Session 46 below.)*

### Done
- Re-verified the repo first (167/167 tests, clean typecheck/build), then
  picked up Session 44's top open item: measure `getTokenLargestAccounts`'s
  own safe pacing rate, the same way sessions 42/44 measured
  `getSlot`/`getTransaction`.
- Three throwaway probes (`tmp-probe-getlargest-pacing.ts`,
  `tmp-probe-getlargest-slow.ts`, `tmp-probe-getlargest-isolate.ts`, plus an
  unrelated `tmp-probe-retry.ts`) found something different in kind from
  every prior per-method measurement: `getTokenLargestAccounts` hit **100%
  429 at every rate tried** — 2.5 req/sec (30s), 1 req/sec (20s), and 10
  single isolated calls 10s apart after a 30s cooldown wait. A follow-up
  probe ruled out a general IP block or a mint-specific cause in the same
  window: `getSlot`/`getTokenSupply`/`getAccountInfo` on the same USDC mint
  all returned 200 while `getTokenLargestAccounts` on that mint, moments
  later, still came back 429.
- Fixed in `src/rpc.ts`: added `methodMaxRetries` to `RetryOptions` —
  a method listed there gets its own retry budget instead of the
  client-wide default, since retrying `getTokenLargestAccounts` at the
  default 4 (exponential backoff) just burns ~4.5s per launch on a call
  that's confirmed to never succeed in-window. `src/server.ts`'s scoring
  clients now set `methodMaxRetries: { getTokenLargestAccounts: 1 }`. 1 new
  test in `rpc.test.ts`.
- Started a live check to confirm the fix (115s, backgrounded via `npx tsx
  src/server.ts &`), then used `ScheduleWakeup` to check back on it later —
  the exact mistake this project's own history has warned against since
  Session 26 ("don't background a live-boot/smoke test and ScheduleWakeup
  to check it later — the sandbox resets between sessions"). The session
  ended before the wakeup fired; the live-check result was never read.
  Left 4 scratch probe files committed (same step-limit-interrupts-cleanup
  pattern as sessions 17/20/36, now compounded by also repeating a
  documented process mistake).

### Works (per the step log; re-verified in Session 46)
- `npm run typecheck`, `npm run build`, `npm test` (168/168 after the new
  test) clean.
- The `methodMaxRetries` code itself was correct and well-tested — only the
  live confirmation and documentation were left unfinished.

### Next (as left by this session, completed in Session 46 below)
- The live check of `methodMaxRetries: { getTokenLargestAccounts: 1 }`
  against real traffic was never observed.
- 4 scratch files left committed: `tmp-probe-getlargest-pacing.ts`,
  `tmp-probe-getlargest-slow.ts`, `tmp-probe-getlargest-isolate.ts`,
  `tmp-probe-retry.ts`.
- This file and the README were never updated for this session's work.

## Session 46 — 2026-10-11

### Done
- Found Session 45's leftover scratch files
  (`tmp-probe-getlargest-isolate.ts`, `tmp-probe-getlargest-pacing.ts`,
  `tmp-probe-getlargest-slow.ts`, `tmp-probe-retry.ts`) and deleted them.
  Re-verified the repo first (`npm install`, 168/168 tests, clean
  typecheck/build) — the `methodMaxRetries` code Session 45 wrote was
  already correct, only the live confirmation and the docs were missing.
- Ran the live check Session 45 started but never observed — **this time
  synchronously in the foreground** (one Bash call: start the server, sleep
  115s, curl the feed, tail the log, kill the process, confirm via `ps aux`),
  explicitly avoiding the background+`ScheduleWakeup` pattern Session 45
  used despite it being on record as broken since Session 26.
- **Result (115s, public mainnet-beta, no keys, no `.env`): 1 launch landed
  in `/api/feed` with all four signals present**
  (`7huoQXwL7GAxAxi6FcKc3ayAMTiB74gSZ3BdcFgpump`, score 28: deployer-history
  0, bundled-buys 0, liquidity 80, holder-concentration 4). Notable: the
  direct `getTokenLargestAccounts` call still failed with a 429 three times
  during the run (now failing fast after 1 retry instead of burning 4,
  thanks to Session 45's fix) — but the launch still ended up with a real
  holder-concentration reading because `BalanceIndex`'s delayed rescore
  (sessions 34-36) later supplied one from observed trades ("top 1
  non-program holder hold 4.2% of supply"), logged as "rescored
  holder-concentration ... from observed trades". This is the first
  documented live run where holder-concentration was fully recovered via
  the rescore path after the direct RPC call failed, rather than the signal
  just being dropped. The scoring gate still logged dozens of "too many
  pending scores" skips in the same window — `getTokenLargestAccounts`
  itself is still 429'd on nearly every direct attempt; what changed is
  that failing fast plus the rescore workaround can now produce a complete
  score anyway.
- Updated `rug-radar/README.md`'s "Known limitations" top entry with
  Session 45's measurement/fix and this session's live numbers; backfilled
  the Session 45 entry above in this file from `logs/session-0045.md`.

### Works
- `npm run typecheck` and `npm run build` clean in `/rug-radar`.
- `npm test`: 168/168 passing (unchanged — no code changes this session,
  only cleanup/README/PROGRESS), all offline, ~3.1s.
- Live-booted the real server synchronously (115s, public mainnet-beta, no
  keys, no `.env`) and read the result in the same session that started
  it — see "Done" above.
- `git status`/`ps aux` after cleanup show only the intended README/
  PROGRESS changes plus the 4 scratch-file deletions — no stray files, no
  leftover server process.

### Next
- `getTokenLargestAccounts` itself is still 429'd on nearly every direct
  attempt — unchanged by sessions 45-46. The balance-index rescore is a
  workaround for one launch's one signal once enough trades accumulate, not
  a fix for the endpoint's own throughput; the scoring gate still drops the
  large majority of discovered launches before they're even attempted.
- Worth flagging as a recurring process risk, not just a one-off: Session
  45 repeated a mistake (background + `ScheduleWakeup` on a live check)
  that this file and the README have documented as broken since Session 26.
  Future sessions should treat "run live checks synchronously in the
  foreground" as a hard rule, not a suggestion that can be forgotten.
- `RESCORE_DELAY_MS` (20s, session 34) is still untuned.
- `findFundingSource`'s remaining ~2% unknown rate (session 39) — not a
  priority.
- All five TASK.md steps remain functionally complete.

## Session 47 — 2026-10-12

### Done
- Re-verified the repo first (`npm install`, 168/168 tests, clean
  typecheck/build), then picked up the one item flagged as still open in
  every session since 34: `RESCORE_DELAY_MS` (20s) was an "untuned starting
  point," never measured against how fast real launches accumulate trades.
- Wrote a throwaway probe (`tmp-probe-rescore-timing.ts`, deleted after use)
  that tracks *every* launch the websocket watcher finds directly (bypassing
  `ScoringGate`, same "isolate the component" approach as sessions 19/35/36)
  and records the delay between `trackMint()` and each mint's first observed
  trade. Ran it twice, 150s each, public mainnet-beta, no keys, no `.env`.
- **Result (62 mints tracked total across both runs): only 3 ever saw a
  trade at all** — confirms session 36's "1 of ~50" finding wasn't a fluke;
  most freshly-launched mints simply don't trade in any observed window,
  regardless of how long it is. Of the 3 that did trade, first-trade delays
  were 15.4s, 16.0s, and 54.4s — the old 20s delay would have caught the
  first two but completely missed the third (1 of 3 observed, not a rare
  tail).
- Raised `RESCORE_DELAY_MS` from 20s to 45s in `src/server.ts` to cover the
  54.4s case, reasoning that holding a free per-mint websocket subscription
  open longer costs nothing for the ~95% of mints that never trade in-window
  regardless — there's no tradeoff being made against a scarcer resource
  here, unlike the `signatureLimit`/pacing changes in sessions 40-42. No test
  hardcoded the old value; `npm run typecheck`/`npm test` stayed clean
  (168/168, unchanged count — a default-value change, same pattern as
  sessions 40/41's `signatureLimit` tunings).
- Live-reverified with the new 45s value: a ~110s synchronous foreground
  boot (same pattern as every session since 26) booted cleanly, one launch
  landed in `/api/feed`, no crashes or new errors from the longer delay. Did
  not happen to observe a successful rescore log line in this run — expected
  given the ~95% "never trades" base rate measured above, not a new bug (a
  silent `if (!signal) return` in `scheduleHolderRescore` is the documented
  behavior when `BalanceIndex` has nothing for that mint yet).
- Updated `rug-radar/README.md`'s `rescore.ts`/`server.ts` wiring paragraph
  with the measurement and the new value, replacing the stale "untuned"
  note.
- Deleted `tmp-probe-rescore-timing.ts` and the live-check's temp log file
  after use (same cleanup habit as every prior session's scratch probes);
  confirmed no leftover server process via `ps aux`.

### Works
- `npm run typecheck` and `npm run build` clean in `/rug-radar`.
- `npm test`: 168/168 passing (unchanged — a default-value change, no new
  test surface), all offline, ~3.2s.
- Live-measured the real `trackMint`/`onTrade` pipeline against public
  mainnet-beta (two 150s probes before the change, one ~110s server boot
  after) — see "Done" above for all results.
- `git status`/`ps aux` after cleanup show only the intended
  `server.ts`/README/PROGRESS changes — no stray files, no leftover process.

### Next
- `RESCORE_DELAY_MS` is now evidence-based rather than an arbitrary starting
  point, but still a single measurement session's worth of data (3 trading
  mints total) — worth revisiting if a future session gets a larger sample
  (e.g. once more launches get past `ScoringGate`, raising how many mints
  actually get tracked at all).
- The scoring endpoint's rate-limit ceiling (`getTokenLargestAccounts` still
  429s on nearly every direct attempt, per sessions 45-46) is unchanged by
  this session — still the headline open item.
- `findFundingSource`'s remaining ~2% unknown rate (session 39) — not a
  priority, unchanged this session.
- All five TASK.md steps remain functionally complete.

## Session 48 — 2026-10-12

### Done
- Re-verified the repo first (`npm install`, 168/168 tests, clean
  typecheck/build, no leftover scratch files) — matched session 47's
  write-up exactly, no undocumented drift this time.
- Tried a genuinely new angle on the scoring endpoint's rate-limit ceiling
  (headline open item since session 20; sessions 27-28 already exhausted
  alternative Solana JSON-RPC endpoints for `getTokenLargestAccounts`):
  TASK.md allows "public RPC endpoints, public APIs," and no prior session
  had checked a non-RPC public API for token holder data specifically.
  A web search surfaced two keyless-sounding candidates via a third-party
  open-source MCP server's README (`pipeworx-io/mcp-solana-rpc`):
  `rpc.magicblock.app/mainnet` (claimed "the only keyless endpoint found
  that serves `getTokenLargestAccounts`") and `solana.leorpc.com` with a
  published shared demo key (`api_key=FREE`).
- Verified both directly with real RPC calls rather than trusting the
  README (same "don't trust a secondhand claim, check it yourself" habit
  as session 30's IDL-fabrication catch):
  - `rpc.magicblock.app` returned an "Access Restricted ... due to
    regulatory requirements" page (a geo-block, not a rate limit or an
    auth error) for both `getTokenLargestAccounts` and `getTokenSupply`
    from this sandbox's IP. The same README explicitly warns "the endpoint
    that works on your laptop is not the endpoint that works in
    production" — so this is inconclusive, not a confirmed dead end; it
    may or may not work from wherever this pipeline actually deploys.
  - `solana.leorpc.com/?api_key=FREE` returned a JSON-RPC internal error
    (`-32603`) on the exact `getTokenLargestAccounts` call needed, and it
    requires an explicit `api_key` URL parameter — inconsistent with this
    project's established standard (sessions 20/27) of rejecting any
    endpoint that needs a key or signup, even a published shared one.
  - Re-confirmed `solanatracker.io`'s data API and `solscan.io`'s v2 API
    both return HTTP 401 without a real signup-issued key, matching
    session 27's precedent for RPC alternatives.
- **No production code changed this session** — like session 28, this is a
  bounded research question with a negative-but-conclusive answer for this
  sandbox: no new, working, genuinely keyless public API (RPC or otherwise)
  was found for `getTokenLargestAccounts`. Documented in
  `rug-radar/README.md`'s "Known limitations" top entry, including the
  honest caveat that the magicblock geo-block is specific to this sandbox's
  IP and worth re-checking from the actual deployment location if that
  ever differs.

### Works
- `npm run typecheck`, `npm run build`, and `npm test` (168/168, offline)
  clean in `/rug-radar` — no code changes this session, only README/
  PROGRESS updates.
- Verified both new candidate endpoints with direct `curl` calls against
  real mainnet data (not a webpage summary) before concluding either was
  unusable — see "Done" above for both results.
- `git status` after this session shows only the intended README/PROGRESS
  changes — no stray files.

### Next
- The scoring endpoint's rate-limit ceiling (`getTokenLargestAccounts`
  still 429s on nearly every direct attempt) is unchanged by this session —
  still the headline open item. The "public API instead of RPC" avenue is
  now also checked and came up empty from this sandbox, same exhausted
  status as the "alternative RPC endpoint" avenue (sessions 27-28) — unless
  a session running from a different network/region can re-check
  `rpc.magicblock.app`, this avenue looks closed too.
- `RESCORE_DELAY_MS` (45s, session 47) is still based on a single
  measurement session's worth of data (3 trading mints) — unchanged this
  session.
- `findFundingSource`'s remaining ~2% unknown rate (session 39) — not a
  priority, unchanged this session.
- All five TASK.md steps remain functionally complete.

## Session 49 — 2026-10-12

### Done
- Re-verified the repo first (`npm install`, 168/168 tests, clean
  typecheck/build, no leftover scratch files) — matched session 48's
  write-up exactly, no undocumented drift.
- Tried a third angle on the scoring endpoint's rate-limit ceiling (sessions
  27-28 exhausted alternative RPC endpoints; session 48 exhausted non-RPC
  public APIs): bypass `getTokenLargestAccounts` itself by computing holder
  concentration from `getProgramAccounts` on the SPL Token program, filtered
  to the mint (`dataSize: 165` + `memcmp` on the mint field — the standard
  way to enumerate every token account for a given mint without the indexed
  convenience method).
- Verified live against `api.mainnet-beta.solana.com` rather than assuming
  it would work (same "check it yourself" habit as sessions 30/48): a sanity
  `getProgramAccounts` call against a small program (the vote program, no
  filters) returned in well under a second, confirming the method itself
  isn't disabled outright on this endpoint. The same call against the SPL
  Token program (`TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA`) filtered to
  USDC's mint timed out with zero bytes received after 20s — consistent with
  `getProgramAccounts` against the token program needing a secondary mint
  index the public endpoint likely doesn't enable, making it a strictly
  heavier scan than the already-throttled `getTokenLargestAccounts` it would
  replace.
- **No production code changed this session** — a bounded,
  negative-but-conclusive research finding, same shape as sessions 28/48.
  Documented in `rug-radar/README.md`'s "Known limitations" top entry: this
  closes the "avoid the method, not just the endpoint" angle, leaving the
  balance-index rescore (sessions 29-36, 46) as the only working mitigation
  for a dropped `getTokenLargestAccounts` call, not a replacement for it.

### Works
- `npm run typecheck`, `npm run build`, and `npm test` (168/168, offline)
  clean in `/rug-radar` — no code changes this session, only README/
  PROGRESS updates.
- Verified both the baseline (`getProgramAccounts` not disabled generally)
  and the negative result (times out for the token program specifically)
  with direct `curl` calls against the real endpoint, not guessed from
  general knowledge — see "Done" above.
- `git status` after this session shows only the intended README/PROGRESS
  changes — no stray files.

### Next
- The scoring endpoint's rate-limit ceiling (`getTokenLargestAccounts` still
  429s on nearly every direct attempt) is unchanged by this session — still
  the headline open item. Three independent avenues around it are now
  exhausted from this sandbox: alternative RPC endpoints (27-28), non-RPC
  public APIs (48), and bypassing the method via `getProgramAccounts` (this
  session). What remains untried: accepting the balance-index rescore as the
  permanent mitigation and moving focus elsewhere, or re-checking any of
  these three avenues from a different deployment network/region if one
  ever becomes available.
- `RESCORE_DELAY_MS` (45s, session 47) is still based on a single
  measurement session's worth of data (3 trading mints) — unchanged this
  session.
- `findFundingSource`'s remaining ~2% unknown rate (session 39) — not a
  priority, unchanged this session.
- All five TASK.md steps remain functionally complete.

## Session 50 — 2026-10-13

### Done
- Re-verified the repo first (`npm install`, 168/168 tests, clean
  typecheck/build, no leftover scratch files) — matched session 49's
  write-up exactly. Session 49 closed out the third of three independent
  avenues around the scoring endpoint's rate-limit ceiling (alternative RPC
  endpoints, non-RPC public APIs, `getProgramAccounts`) and suggested either
  accepting the balance-index rescore as the permanent mitigation or moving
  focus elsewhere — rather than re-trying an exhausted avenue, looked for a
  genuinely new, concrete issue instead.
- Found a real correctness bug by reading `scorer.ts`/`feed.ts`/`pipeline.ts`
  together rather than any live probe: `combineSignals()` already handles
  zero signals explicitly (`{ score: 0, signals: [] }`, `scorer.ts:18-20`),
  but nothing downstream treated that specially — `src/feed.ts`'s `add()`
  took any `LaunchScore` unconditionally. Given how extensively sessions
  20-49 documented the scoring RPC failing most calls for most launches,
  "every one of a launch's four signals fails to fetch" is a realistic
  outcome, not a hypothetical — and when it happens, the live page would
  have shown that launch as a green "0 — low risk" with no reasons,
  indistinguishable from a genuinely verified-safe token. For a page whose
  purpose is warning holders about rug risk, a silent total-failure
  rendering as the single most reassuring possible score is a real,
  user-facing trust bug, not a cosmetic one.
- Fixed in `src/feed.ts`: `add()` now drops (and logs) a `LaunchScore` with
  zero signals instead of adding it, so a total data-fetch failure
  disappears from the feed rather than appearing as a false "low risk"
  signal. Single chokepoint fix — both discovery paths (`server.ts`'s
  watcher callback and `poller.ts`'s `pollOnce`) funnel through this one
  `add()` call, so no duplicate logic needed at either call site.
  `src/feed.test.ts` — updated the existing `score()` test helper to include
  a real signal (it had been using the exact zero-signal shape as its
  generic placeholder, which would have silently broken every existing test
  under the new behavior) and added a dedicated regression test. Verified
  it's a real regression test, not just plausible-looking: reverted the
  `feed.ts` fix via a saved patch, confirmed the new test fails (5/6), then
  reapplied the fix and confirmed all 6 pass.
- Live-checked synchronously in the foreground (two ~90-110s runs, public
  mainnet-beta, no keys, no `.env`, same pattern as every session since 26 —
  explicitly not backgrounding + `ScheduleWakeup`, the mistake sessions
  24/25/45 made): the fix didn't interfere with the normal case — one run
  landed 3 launches in `/api/feed`, each with 3 real signals (deployer-history,
  bundled-buys, liquidity; holder-concentration dropped individually by its
  own 429, the pre-existing documented behavior, not by this session's
  change). Did not happen to observe the zero-signals drop path firing live
  in this window (would need a launch where even `getAccountInfo`/
  `getTransaction` fail entirely, not just the indexed token methods) — the
  offline regression test is the primary evidence for this fix, same as
  how most of this codebase's edge-case handling is verified when the
  triggering condition is rare/hard to force live on demand.
- Updated `rug-radar/README.md`'s "Score" section with a paragraph
  describing the bug and the fix.

### Works
- `npm run typecheck` and `npm run build` clean in `/rug-radar`.
- `npm test`: 169/169 passing (1 new, in `feed.test.ts`), all offline, ~2.1s.
- Live-booted the real server synchronously twice (public mainnet-beta, no
  keys, no `.env`, ~90-110s each): boots cleanly, `/api/feed` responds with
  real multi-signal launches, no crash, no regression from the fix.
- `git status`/`ps aux` after cleanup show only the intended
  `feed.ts`/`feed.test.ts`/README/PROGRESS changes — no stray files, no
  leftover server process.

### Next
- The zero-signals drop path (this session's fix) hasn't been observed
  firing live, only offline-tested — worth watching for the
  `"dropping launch ... every signal failed"` log line in a future
  session's live check to confirm it fires on real total-failure cases, not
  just the constructed test case.
- The scoring endpoint's rate-limit ceiling is unchanged — three
  independent avenues around it are exhausted (sessions 27-28, 48, 49);
  what's untried is accepting the balance-index rescore as the permanent
  mitigation and focusing elsewhere, or re-checking from a different
  deployment network/region if one becomes available.
- `RESCORE_DELAY_MS` (45s, session 47) is still based on a single
  measurement session's worth of data (3 trading mints) — unchanged this
  session.
- `findFundingSource`'s remaining ~2% unknown rate (session 39) — not a
  priority, unchanged this session.
- All five TASK.md steps remain functionally complete.

## Session 51 — 2026-10-13

### Done
- Re-verified the repo first (`npm install`, 169/169 tests, clean
  typecheck/build, no leftover scratch files) — matched session 50's
  write-up exactly.
- Rather than re-trying one of the three already-exhausted rate-limit
  avenues (alternative RPC endpoints, non-RPC public APIs, `getProgramAccounts`
  — sessions 27-28/48/49), read `poller.ts`/`feed.ts`/`server.ts` together and
  found a real bug the README had been documenting as already fixed: the
  README claimed a launch landing via both the websocket watcher and the
  backstop poller "only scores once" (dedup via `feed.has()`/`add()`), but
  `poller.ts`'s `pollOnce` never actually called `feed.has()` before scoring
  — only `server.ts`'s watcher callback did. The poller's own discovery
  cursor (`findNewLaunches`'s time watermark) has no notion of "already
  scored," so any launch the watcher scored within the poller's own 15s
  lookback window got **fully re-scored** (all four signals' RPC calls
  against the deployer, bonding curve, and holder data) before `feed.add()`
  silently dropped the resulting duplicate at the very end. Given 30+
  sessions of documented effort conserving the scoring RPC's scarce request
  budget, burning it on calls whose result was always going to be discarded
  is a real, concrete waste, not a cosmetic one.
- Fixed in `src/poller.ts`: `pollOnce` now checks `feed.has(launch.mint)` and
  `continue`s before even acquiring a `ScoringGate` slot, mirroring
  `server.ts`'s existing watcher-side check. `src/poller.test.ts` — added a
  regression test (a launch pre-seeded into the feed, then polled again with
  a counting wrapper around `getAccountInfo`): asserts zero scoring RPC calls
  happen and the gate slot stays free. Verified it's a real regression test,
  not just plausible-looking (same discipline as session 50): reverted the
  `poller.ts` fix via a saved copy, confirmed the new test fails (1 call
  instead of 0), then restored the fix and confirmed all 170 tests pass.
- Live-checked synchronously in the foreground (three runs, ~90-130s each,
  public mainnet-beta, no keys, no `.env`, same pattern as every session
  since 26): server boots cleanly each time, `/api/feed` keeps responding,
  no crash, no new errors from the change. None of the three runs happened
  to land a launch in the feed at all in-window (heavy 429/gate-pressure, the
  same pre-existing pattern documented since session 20) — so the specific
  double-scoring overlap this fix targets wasn't directly observed firing
  live this session; the offline regression test (confirmed to fail without
  the fix) is the primary evidence, same evidentiary pattern as session 50's
  zero-signals fix.
- Updated `rug-radar/README.md`'s "Score"/"Live feed" section boundary with a
  paragraph describing the bug and the fix.

### Works
- `npm run typecheck` and `npm run build` clean in `/rug-radar`.
- `npm test`: 170/170 passing (1 new, in `poller.test.ts`), all offline,
  ~3.2s.
- Live-booted the real server synchronously three times (public
  mainnet-beta, no keys, no `.env`, ~90-130s each): boots cleanly, `/api/feed`
  responds throughout, no crash, no regression from the fix.
- `git status`/`ps aux` after cleanup show only the intended
  `poller.ts`/`poller.test.ts`/README/PROGRESS changes — no stray files, no
  leftover server process.

### Next
- This session's fix hasn't been observed firing live (only offline-tested)
  — worth watching for a case where `pollOnce` actually skips a launch the
  watcher already scored, to confirm the overlap condition really occurs at
  the documented 15s poll interval, not just in the constructed test case.
- The scoring endpoint's rate-limit ceiling is unchanged — three independent
  avenues around it are exhausted (sessions 27-28, 48, 49); what's untried is
  accepting the balance-index rescore as the permanent mitigation and
  focusing elsewhere, or re-checking from a different deployment
  network/region if one becomes available.
- `RESCORE_DELAY_MS` (45s, session 47) is still based on a single
  measurement session's worth of data (3 trading mints) — unchanged this
  session.
- `findFundingSource`'s remaining ~2% unknown rate (session 39) — not a
  priority, unchanged this session.
- All five TASK.md steps remain functionally complete.

## Session 52 — 2026-10-13

### Done
- Re-verified the repo first (`npm install`, 170/170 tests, clean
  typecheck/build, no leftover scratch files, no stray processes) — matched
  session 51's write-up exactly.
- Rather than re-trying one of the three already-exhausted rate-limit
  avenues, read `server.ts`, `feed.ts`, and `rescore.ts` together (the same
  three files session 50's zero-signal fix touched) and found a follow-on
  gap session 50 left unfixed: `server.ts`'s websocket watcher callback
  calls `feed.add(score)` then unconditionally calls
  `scheduleHolderRescore(launch)` — even when `feed.add()` silently dropped
  the score because every signal failed (session 50's fix). 45 seconds
  later, `rescoreHolderConcentrationFromIndex` can still spend a real
  `getAccountInfo` call against the scarce, rate-limited scoring RPC
  computing a holder-concentration rescore for a launch that was already
  discarded and will never reach the feed — its own `.then` callback only
  discovers the launch is gone *after* paying for the RPC call, since it
  checks `feed.get(launch.mint)` to find the update target, not before
  doing the work. Given 30+ sessions of effort conserving this exact RPC's
  budget (sessions 27-28, 42-45, 48-51), spending it on a rescore for a
  launch nothing will ever show is a real, concrete waste, matching the
  same pattern session 51 fixed in `poller.ts`.
- Fixed in `src/server.ts`: the watcher callback now checks
  `feed.has(launch.mint)` right after `feed.add(score)` and only calls
  `scheduleHolderRescore` when the score was actually kept — the same
  `feed.has()`-before-committing-work pattern `pollOnce` already uses
  before scoring at all (session 51).
- No regression test added: `server.ts`'s watcher callback is inline wiring
  (websocket + real timers + the other modules), not a unit under test —
  PROGRESS.md noted this limitation as early as the original `server.ts`
  wiring session ("No automated test exercises `server.ts` wiring both
  discovery paths") and no later session added a `server.test.ts`.
  Extracting a one-line `feed.has()` check into its own testable function
  purely to get a test would be an abstraction the logic doesn't need.
  Verified by reading instead: `feed.add()`/`feed.has()` share the same
  `mints` Set (`feed.ts:17-32`), so `has()` is already the exact signal for
  whether `add()` kept the entry — confirmed via `feed.test.ts`'s existing
  zero-signal coverage from session 50, which already proves `has()`
  returns `false` after `add()` drops a score.
- Updated `rug-radar/README.md`'s "Score" section with a paragraph
  describing the bug and the fix, right after session 51's `pollOnce` note.
- Live-booted the real server synchronously (public mainnet-beta, no keys,
  no `.env`, ~95s, same pattern as every session since 26): boots cleanly,
  logged the expected mix of "too many pending scores" (scoring-gate
  pressure, pre-existing) and `getTokenLargestAccounts` 429s, no crash. Did
  not happen to observe a zero-signal launch in this window (only
  holder-concentration failed on the launches that scored; the other three
  signals succeeded), so — same evidentiary limitation as sessions 50/51 —
  this fix's specific skip path wasn't directly observed firing live; the
  offline reasoning above (same `mints` Set backs both methods) is the
  primary evidence.

### Works
- `npm run typecheck` and `npm run build` clean in `/rug-radar`.
- `npm test`: 170/170 passing (no new tests this session — see "Done" for
  why), all offline, ~3.3s.
- Live-booted the real server synchronously once (public mainnet-beta, no
  keys, no `.env`, ~95s): boots cleanly, no crash, no regression from the
  fix.
- `git status`/`ps aux` after cleanup show only the intended
  `server.ts`/README/PROGRESS changes — no stray files, no leftover server
  process.

### Next
- This session's fix hasn't been observed firing live (only reasoned about
  offline) — worth watching for a case where a launch is dropped for zero
  signals and confirming no `rescored holder-concentration for ...` or
  RPC-call log line appears for it 45s later.
- The scoring endpoint's rate-limit ceiling is unchanged — three independent
  avenues around it are exhausted (sessions 27-28, 48, 49); what's untried is
  accepting the balance-index rescore as the permanent mitigation and
  focusing elsewhere, or re-checking from a different deployment
  network/region if one becomes available.
- `RESCORE_DELAY_MS` (45s, session 47) is still based on a single
  measurement session's worth of data (3 trading mints) — unchanged this
  session.
- `findFundingSource`'s remaining ~2% unknown rate (session 39) — not a
  priority, unchanged this session.
- `server.ts`'s watcher/poller wiring remains without an automated test
  (unchanged limitation, noted since the original wiring session).
- All five TASK.md steps remain functionally complete.

## Session 53 — 2026-10-14

### Done
- Re-verified the repo first (`npm install`, 170/170 tests, clean
  typecheck/build, no leftover scratch files, no stray processes) — matched
  session 52's write-up exactly.
- Read `server.ts`, `feed.ts`, and `rescore.ts` together again and found a
  waste site one layer deeper than session 52's fix. Session 52 made
  `server.ts` only call `scheduleHolderRescore` when `feed.add(score)`
  actually kept the launch. But `scheduleHolderRescore`'s 45s-delayed
  callback still called `rescoreHolderConcentrationFromIndex` (which spends
  a real `getAccountInfo` call against the scarce scoring RPC)
  unconditionally — it only checked `feed.get(launch.mint)` for the update
  target inside the `.then()`, *after* paying for the call. `feed.ts`'s
  `LiveFeed` is bounded (`maxSize`, default 50) and evicts the oldest entry
  from both `launches` and the `mints` dedup set whenever a new one pushes
  it past the cap (confirmed via `feed.test.ts`'s existing "caps at
  maxSize" coverage). So a launch that ages out of the feed during the 45s
  wait — plausible during a burst of newer launches — still paid for the
  rescore's RPC call for an update nothing would ever show, the same
  category of waste sessions 50-52 have been closing one site at a time.
- Fixed in `src/server.ts`: `scheduleHolderRescore`'s `setTimeout` callback
  now checks `feed.has(launch.mint)` first and returns early (still calling
  `watcher.untrackMint`) before calling
  `rescoreHolderConcentrationFromIndex`, instead of only checking after the
  call via `feed.get()`.
- No regression test added, same reasoning as session 52: this is inline
  timer/wiring logic in `server.ts`, not an exported unit, and no
  `server.test.ts` exists for this wiring (a documented limitation since
  the original wiring session). Extracting a one-line check into its own
  function purely to get a test would be an abstraction the logic doesn't
  need. Verified by reading instead: `feed.test.ts`'s "caps at maxSize,
  dropping the oldest entries" test already proves eviction removes the
  mint from the same `mints` Set `has()` reads, confirming the check is
  correct without needing a new test.
- Updated `rug-radar/README.md`'s "Score" section with a paragraph
  describing the bug and the fix, right after session 52's note.
- Live-booted the real server synchronously (public mainnet-beta, no keys,
  no `.env`, ~100s, same pattern as every session since 26): boots cleanly,
  logged the expected mix of "too many pending scores" (scoring-gate
  pressure, pre-existing) and `getTokenLargestAccounts` 429s, no crash,
  shut down cleanly at the timeout. Did not observe the specific eviction
  path firing in this short window (would need 50+ launches within 45s to
  trigger) — same evidentiary limitation as sessions 50-52: the offline
  reasoning above (same `mints` Set backs both `add()`'s eviction and
  `has()`) is the primary evidence.

### Works
- `npm run typecheck` and `npm run build` clean in `/rug-radar`.
- `npm test`: 170/170 passing (no new tests this session — see "Done" for
  why), all offline, ~3.5s.
- Live-booted the real server synchronously once (public mainnet-beta, no
  keys, no `.env`, ~100s): boots cleanly, no crash, clean shutdown, no
  regression from the fix.
- `git status`/`ps aux` after cleanup show only the intended
  `server.ts`/README/PROGRESS changes — no stray files, no leftover server
  process.

### Next
- This session's fix hasn't been observed firing live (only reasoned about
  offline) — worth watching for a case where a launch is evicted from the
  feed (50+ launches landing within a 45s window) and confirming no
  `rescored holder-concentration for ...` log line or scoring-RPC call
  appears for it.
- The scoring endpoint's rate-limit ceiling is unchanged — three independent
  avenues around it are exhausted (sessions 27-28, 48, 49); what's untried is
  accepting the balance-index rescore as the permanent mitigation and
  focusing elsewhere, or re-checking from a different deployment
  network/region if one becomes available.
- `RESCORE_DELAY_MS` (45s, session 47) is still based on a single
  measurement session's worth of data (3 trading mints) — unchanged this
  session.
- `findFundingSource`'s remaining ~2% unknown rate (session 39) — not a
  priority, unchanged this session.
- `server.ts`'s watcher/poller wiring remains without an automated test
  (unchanged limitation, noted since the original wiring session).
- All five TASK.md steps remain functionally complete.

## Session 54 — 2026-10-14

### Done
- Re-verified the repo first (`npm install`, 170/170 tests, clean
  typecheck/build, no leftover scratch files, no stray processes) — matched
  session 53's write-up exactly.
- Rather than hunting for a fourth layer of the same "unconditional RPC call
  before checking feed membership" bug sessions 51-53 closed (read through
  `discovery.ts`, `wsDiscovery.ts`, `pipeline.ts`, `balanceIndex.ts`,
  `data/bundledBuys.ts`, `data/deployerHistory.ts` looking for one — found
  none left of that specific shape), found a different, real gap in the same
  area: `scheduleHolderRescore` (the holder-concentration rescore from
  `BalanceIndex`, sessions 33/47) was only ever wired into
  `src/wsDiscovery.ts`'s primary `onLaunch` path in `server.ts`. A launch the
  backstop poller discovers (websocket down, or a reconnect gap) got its
  initial score added to the feed but never the later rescore — no comment
  or PROGRESS/README note suggested this was a deliberate choice, just an
  omission from when the rescore was first wired (session 33) before the
  poller existed as a parallel scoring path.
- Fixed: `src/poller.ts`'s `pollOnce` gained an optional `onScored` callback
  param, fired once per launch a poll cycle actually keeps in the feed
  (checked via `feed.has(launch.mint)` right after `feed.add()`, same gating
  session 52 added to the watcher path — so a zero-signal launch the poller
  drops doesn't get a pointless rescore scheduled either). `src/server.ts`'s
  `poll()` now passes `scheduleHolderRescore` as that callback, the same
  function the watcher path already used — no changes to
  `scheduleHolderRescore` itself, since it only needs a `DiscoveredLaunch`
  and already works independently of which path found it (`watcher.trackMint`
  is a logsSubscribe on the mint's own bonding curve, not tied to how the
  launch was discovered).
- 2 new tests in `poller.test.ts`: `onScored` fires with the launch once kept
  in the feed; `onScored` does not fire when `feed.add()` drops a zero-signal
  launch (built by making every RPC call the four signals' data-fetchers
  depend on throw, except the separate discoveryRpc used to find the launch
  itself — mirrors the real all-429 case `feed.test.ts` already covers for
  `add()` alone).
- Updated `rug-radar/README.md`'s "Score" section with a paragraph describing
  the gap and the fix, right after session 53's note.
- Live-booted the real server synchronously (public mainnet-beta, no keys,
  no `.env`, ~90s, same pattern as every session since 26): boots cleanly,
  discovery found launches via the websocket primary path throughout (no
  `poll failed` errors, no crash), scoring gate capped cleanly, the usual mix
  of `getTokenLargestAccounts`/`getTransaction` 429s. The websocket stayed up
  the whole window, so the backstop poller's `onScored` path specifically
  wasn't exercised live this run — same evidentiary limitation as
  sessions 50-53's narrow fixes; the offline reasoning + new tests above are
  the primary evidence.

### Works
- `npm run typecheck` and `npm run build` clean in `/rug-radar`.
- `npm test`: 172/172 passing (2 new, both in `poller.test.ts`), all offline,
  ~3.3s.
- Live-booted the real server synchronously once (public mainnet-beta, no
  keys, no `.env`, ~90s): boots cleanly, no crash, no regression from the
  fix.
- `git status`/`ps aux` after cleanup show only the intended
  `poller.ts`/`poller.test.ts`/`server.ts`/README/PROGRESS changes — no
  stray files, no leftover server process.

### Next
- This session's fix hasn't been observed firing live via the backstop path
  specifically (the websocket watcher stayed primary throughout the live
  check) — worth watching for a case where the poller (not the watcher)
  discovers a launch and confirming a `rescored holder-concentration for ...`
  log line eventually follows it, the same way the watcher path already does.
- The scoring endpoint's rate-limit ceiling is unchanged — three independent
  avenues around it are exhausted (sessions 27-28, 48, 49); what's untried is
  accepting the balance-index rescore as the permanent mitigation and
  focusing elsewhere, or re-checking from a different deployment
  network/region if one becomes available.
- `RESCORE_DELAY_MS` (45s, session 47) is still based on a single
  measurement session's worth of data (3 trading mints) — unchanged this
  session.
- `findFundingSource`'s remaining ~2% unknown rate (session 39) — not a
  priority, unchanged this session.
- `server.ts`'s watcher/poller wiring remains without an automated test
  (unchanged limitation, noted since the original wiring session) — this
  session's `onScored` callback is the one piece of that wiring now covered
  by `poller.test.ts`, since it lives in `poller.ts` rather than inline in
  `server.ts`.
- All five TASK.md steps remain functionally complete.

## Session 55 — 2026-10-14

### Done
- Re-verified the repo first (`npm install`, 172/172 tests, clean
  typecheck/build, no leftover scratch files, no stray processes) — matched
  session 54's write-up exactly.
- Read `discovery.ts`, `pipeline.ts`, and `data/bundledBuys.ts` together
  looking for another redundant-RPC-call site (the class of bug sessions
  51-53 closed, though session 54 confirmed none of that exact shape was
  left in the files it checked) and found a different one just upstream:
  `discovery.ts` already decodes the dev's bundled buy out of the create
  transaction it fetched during discovery (`DiscoveredLaunch.bundledBuy`,
  built session 33 to seed `BalanceIndex` for free), but
  `pipeline.ts`'s bundled-buys signal never used it — `fetchBundledBuysInput`
  calls its own `getSignaturesForAddress(bondingCurveAddress, ...)` scan,
  which (since the create transaction also touches the bonding curve
  account) reliably re-discovers that exact same signature and pays a
  second `getTransaction` call just to re-derive a buyer address already
  known. Given session 44's own finding that `getTransaction` is the
  single most severely throttled call on the scoring endpoint, and session
  30's finding that a bundled dev buy is common real traffic (not a rare
  case), this is a concrete, recurring waste on the scarcest resource this
  codebase has spent 30+ sessions trying to conserve.
- Fixed:
  - `src/data/bundledBuys.ts` — `fetchBundledBuysInput` gained an optional
    `knownBundledBuy: { buyer, signature }`. When set, that signature is
    excluded from the bonding-curve scan before resolving transactions, and
    the known buyer is pushed into the result directly (`secondsAfterLaunch:
    0`) instead of being re-fetched. 2 new offline tests in
    `bundledBuys.test.ts` (the known signature's `getTransaction` is never
    called; a known bundled buy and a separately-scanned early buyer both
    show up in the result).
  - `src/pipeline.ts` — passes `{ buyer: launch.bundledBuy.user, signature:
    launch.signature }` through when `launch.bundledBuy` is set. 1 new test
    in `pipeline.test.ts` (a `getTransaction` mock that throws if called for
    the create signature, confirming the pipeline-level wiring actually
    prevents the redundant call, not just the unit in isolation).
  - Verified all 3 new tests are real regression tests, not just
    plausible-looking (same discipline as sessions 50-51): stashed the
    `pipeline.ts`/`bundledBuys.ts` fix, confirmed the new tests fail without
    it, restored the fix, confirmed all 175 pass again.
- Live-checked synchronously in the foreground (public mainnet-beta, no
  keys, no `.env`, ~95s, same pattern as every session since 26): server
  booted cleanly, discovery found many launches, the scoring gate capped
  cleanly ("too many pending scores" skips logged), the usual
  `getTokenLargestAccounts` 429s, no crash. One launch landed in
  `/api/feed` (deployer-history + liquidity; bundled-buys scored 0 "no
  early buy data available" and holder-concentration dropped on a 429) —
  that particular launch had no bundled dev buy to exercise this session's
  specific fix against, so (same evidentiary limitation as sessions 50-54's
  narrow fixes) the skip itself wasn't directly observed firing live; the
  offline regression tests (confirmed to fail without the fix) are the
  primary evidence.
- Updated `rug-radar/README.md`: "Score" section gained a paragraph after
  session 54's note describing the bug and fix; "Signals" section's
  "Bundled buys" entry now mentions the known-bundled-buy passthrough.

### Works
- `npm run typecheck` and `npm run build` clean in `/rug-radar`.
- `npm test`: 175/175 passing (3 new: 2 in `bundledBuys.test.ts`, 1 in
  `pipeline.test.ts`), all offline, ~2.4s.
- Live-booted the real server synchronously once (public mainnet-beta, no
  keys, no `.env`, ~95s): boots cleanly, `/api/feed` responded with a real
  launch, no crash, no regression from the fix.
- `git status`/`ps aux` after cleanup show only the intended
  `bundledBuys.ts`/`bundledBuys.test.ts`/`pipeline.ts`/`pipeline.test.ts`/
  README/PROGRESS changes — no stray files, no leftover server process.

### Next
- This session's fix hasn't been observed firing live (only offline
  regression-tested, confirmed to fail without the fix) — worth watching
  for a launch with a bundled dev buy in a future live check and confirming
  no redundant `getTransaction` call for its create signature.
- The scoring endpoint's rate-limit ceiling is unchanged — three independent
  avenues around it are exhausted (sessions 27-28, 48, 49); what's untried is
  accepting the balance-index rescore as the permanent mitigation and
  focusing elsewhere, or re-checking from a different deployment
  network/region if one becomes available.
- `RESCORE_DELAY_MS` (45s, session 47) is still based on a single
  measurement session's worth of data (3 trading mints) — unchanged this
  session.
- `findFundingSource`'s remaining ~2% unknown rate (session 39) — not a
  priority, unchanged this session.
- `server.ts`'s watcher/poller wiring remains without an automated test
  (unchanged limitation, noted since the original wiring session).
- All five TASK.md steps remain functionally complete.

## Session 56 — 2026-10-14

### Done
- Re-verified the repo first (`npm install`, 175/175 tests, clean
  typecheck/build, no leftover scratch files, no stray processes) — matched
  session 55's write-up exactly.
- Read `server.ts` and `poller.ts` together looking for another instance of
  the scarce-RPC-waste class sessions 50-55 kept finding, and found the
  session 51 fix was incomplete: `poller.ts`'s `pollOnce` checks
  `feed.has(launch.mint)` before scoring to skip a launch the watcher
  *already finished* scoring, but `feed.add()` only runs once scoring
  completes — so if the watcher has *started* scoring a launch and not yet
  added it to the feed when the poller's own scan (independently, on its
  own 15s timer) finds the same launch, `feed.has()` is still false for
  both, and nothing stopped the poller from also running all four signals'
  RPC calls against the identical mint. The exact race session 51's own
  code comment describes avoiding ("the watcher runs concurrently...")
  only covers the already-finished case; the still-in-flight case was
  never closed, and the same gap exists symmetrically for the watcher
  against an in-flight poller score.
- Fixed:
  - New `src/scoringInFlight.ts` — `ScoringInFlight`, a small `Set<string>`
    of mints currently being scored, with the same `tryAcquire()`/
    `release()` shape as the existing `ScoringGate` (`tryAcquire(mint)`
    returns `false` if another in-flight score already claimed that mint).
    4 new offline tests in `scoringInFlight.test.ts`.
  - `src/server.ts` — constructs one shared `ScoringInFlight` instance
    alongside `scoringGate`/`deployerIndex`/`balanceIndex`. The watcher's
    `onLaunch` handler now claims the mint (`scoringInFlight.tryAcquire`)
    right after the existing `feed.has()` check and before
    `scoringGate.tryAcquire()` (so a dedup skip never costs a gate slot),
    releasing it in the same `finally` that already releases the gate.
  - `src/poller.ts` — `pollOnce` gained an optional `scoringInFlight` param,
    checked in the same position (after `feed.has()`, before
    `scoringGate.tryAcquire()`); releases it from its own `finally`. Passed
    through from `server.ts`'s `poll()` call, which now passes it as the
    7th positional arg (before `onScored`, the existing 7th arg) — updated
    the two existing `pollOnce` calls in `poller.test.ts` that relied on
    positional args to add the extra `undefined` so they still exercise
    `onScored`, not accidentally pass their callback as `scoringInFlight`.
  - 2 new tests in `poller.test.ts`: a mint pre-claimed in `ScoringInFlight`
    (simulating the watcher mid-score) is skipped by the poller with zero
    scoring RPC calls and the gate slot untouched; a mint claimed and then
    released is scorable again on a later poll (confirms the poller's own
    release in `finally` doesn't leave a mint stuck claimed forever).
  - Verified the two new tests are real regression tests, not just
    plausible-looking (same discipline as sessions 50-51/55): temporarily
    removed the `scoringInFlight` check from `pollOnce`'s loop body (kept
    the param so the file still compiled), confirmed the new skip test
    failed (1 scoring call instead of 0), restored the check, confirmed all
    181 tests pass again.
  - Updated `rug-radar/README.md`'s "Score" section with a paragraph after
    session 55's note describing the gap in session 51's fix and this
    session's fix for it.
- Live-checked synchronously in the foreground (two runs, ~70-95s each,
  public mainnet-beta, no keys, no `.env`, same pattern as every session
  since 26): both booted cleanly, discovery found many launches each run,
  the scoring gate capped cleanly ("too many pending scores" skips logged,
  no crash), the usual `getTokenLargestAccounts` 429s. One run's
  `/api/feed` (probed mid-run via `curl`) returned a real 3-signal launch.
  Heavy gate-pressure meant neither run happened to surface the specific
  watcher/poller simultaneous-in-flight overlap this fix targets — same
  evidentiary limitation as sessions 50-55's narrow fixes; the offline
  regression test (confirmed to fail without the fix) is the primary
  evidence.

### Works
- `npm run typecheck` and `npm run build` clean in `/rug-radar`.
- `npm test`: 181/181 passing (6 new: 4 in `scoringInFlight.test.ts`, 2 in
  `poller.test.ts`), all offline, ~3.5s.
- Live-booted the real server synchronously twice (public mainnet-beta, no
  keys, no `.env`, ~70-95s each): boots cleanly, `/api/feed` responded with
  a real multi-signal launch on one run, no crash, no regression from the
  fix.
- `git status`/`ps aux` after cleanup show only the intended
  `scoringInFlight.ts`/`scoringInFlight.test.ts`/`poller.ts`/
  `poller.test.ts`/`server.ts`/README/PROGRESS changes — no stray files, no
  leftover server process.

### Next
- This session's fix hasn't been observed firing live (only offline
  regression-tested, confirmed to fail without the fix) — worth watching
  for a log line indicating a launch was claimed by one discovery path
  while still in-flight for the other (no dedicated log line exists yet for
  this specific skip, unlike `scoringGate`'s "too many pending scores" —
  worth adding one if this needs to be confirmed live in a future session).
- The scoring endpoint's rate-limit ceiling is unchanged — three independent
  avenues around it are exhausted (sessions 27-28, 48, 49); what's untried is
  accepting the balance-index rescore as the permanent mitigation and
  focusing elsewhere, or re-checking from a different deployment
  network/region if one becomes available.
- `RESCORE_DELAY_MS` (45s, session 47) is still based on a single
  measurement session's worth of data (3 trading mints) — unchanged this
  session.
- `findFundingSource`'s remaining ~2% unknown rate (session 39) — not a
  priority, unchanged this session.
- `server.ts`'s watcher/poller wiring remains without an automated test
  (unchanged limitation, noted since the original wiring session) — though
  this session added coverage for the `scoringInFlight` wiring specifically
  via `poller.test.ts`, the same way session 54 did for `onScored`.
- All five TASK.md steps remain functionally complete.

## Session 57 — 2026-10-14

### Done
- Re-verified the repo first (`npm install`, 181/181 tests, clean
  typecheck/build, no leftover scratch files, no stray processes) — matched
  session 56's write-up exactly.
- Picked up session 56's top "Next" item: the `ScoringInFlight` skip it added
  was silent, so there was no way to confirm live whether the cross-path race
  it closes (watcher and poller both starting to score the same mint before
  either finishes) actually fires in practice — unlike `ScoringGate`'s own
  skip, which already logs `"too many pending scores"`.
- Fixed: added a `console.error` at both `scoringInFlight.tryAcquire` skip
  sites — `src/server.ts`'s watcher `onLaunch` callback and
  `src/poller.ts`'s `pollOnce` loop — logging `"skipping launch <mint>:
  already being scored by another discovery path"`. Purely additive
  logging, no behavior change, no new tests (the skip path itself is already
  covered by `scoringInFlight.test.ts`'s and `poller.test.ts`'s session-56
  tests).
- Updated `rug-radar/README.md`'s "Score" section with a short paragraph
  after session 56's note describing the gap and this session's fix.
- Live-checked three times in the foreground (public mainnet-beta, no keys,
  no `.env`; ~90s, ~110s, and ~150s): all three booted cleanly, no crash,
  `/api/feed` responded. Traffic was noticeably lighter than session 56's
  runs (0-3 scoring attempts logged per run vs. "many launches" previously),
  so no scoring happened concurrently on both discovery paths in any of the
  three windows — the new log line never fired. Same evidentiary limitation
  as every narrow fix since session 50: the offline regression tests from
  session 56 (confirmed to fail without the underlying fix) remain the
  primary evidence; this session only adds the ability to confirm it live
  *next* time the race actually occurs during a live check.

### Works
- `npm run typecheck` and `npm run build` clean in `/rug-radar`.
- `npm test`: 181/181 passing (no new tests — logging only), all offline,
  ~3.4s.
- Live-booted the real server synchronously three times (public
  mainnet-beta, no keys, no `.env`, ~90s/~110s/~150s): boots cleanly,
  `/api/feed` responded each time, no crash, no regression.
- `git status`/`ps aux` after cleanup show only the intended
  `poller.ts`/`server.ts`/README/PROGRESS changes — no stray files, no
  leftover server process (confirmed the background `timeout ... npm start`
  process from the longest run had exited before checking).

### Next
- The `scoringInFlight` cross-path race still hasn't been observed firing
  live (the log line added this session makes it possible to confirm next
  time traffic is heavy enough during a live check) — worth checking for the
  new `"already being scored by another discovery path"` line in a future
  session's live-boot output.
- The scoring endpoint's rate-limit ceiling is unchanged — three independent
  avenues around it are exhausted (sessions 27-28, 48, 49); what's untried is
  accepting the balance-index rescore as the permanent mitigation and
  focusing elsewhere, or re-checking from a different deployment
  network/region if one becomes available.
- `RESCORE_DELAY_MS` (45s, session 47) is still based on a single
  measurement session's worth of data (3 trading mints) — unchanged this
  session.
- `findFundingSource`'s remaining ~2% unknown rate (session 39) — not a
  priority, unchanged this session.
- `server.ts`'s watcher/poller wiring remains without an automated test
  (unchanged limitation, noted since the original wiring session).
- All five TASK.md steps remain functionally complete.

## Session 58 — 2026-10-15

### Done
- Re-verified the repo first (`npm install`, 181/181 tests, clean
  typecheck/build, no leftover scratch files, no stray processes) — matched
  session 57's write-up exactly.
- Read `server.ts`/`poller.ts` again looking for another RPC-waste bug in
  the class sessions 50-56 kept finding; found none this time. Picked up
  instead a different, long-standing "Next" item repeated unchanged since
  the original watcher/poller wiring session: `server.ts`'s watcher
  `onLaunch` handler (the dedup → in-flight-claim → gate → score → rescore
  wiring) was still an inline closure with no offline test of its own,
  while `poller.ts`'s equivalent logic was deliberately pulled into its own
  function (`pollOnce`) specifically so it could be unit tested without a
  real timer — the watcher side never got the same treatment, so half of
  this wiring was untestable and the other half (`pollOnce`) already had 9
  tests in `poller.test.ts`.
- Fixed (pure extraction, no behavior change):
  - New `src/watcherOnLaunch.ts` — `handleDiscoveredLaunch(launch, deps)`,
    with the exact same dedup/`scoringInFlight`/`scoringGate`/`scoreLaunch`/
    `onScored` logic the old inline closure had, taking its dependencies
    (`feed`, `scoringRpc`, `deployerIndex`, `scoringGate`, `scoringInFlight`,
    `onScored`) as one options object.
  - `src/server.ts` — removed the inline `onLaunch` closure and the now-
    unused `scoreLaunch` import; the watcher's `onLaunch` now calls
    `handleDiscoveredLaunch(launch, { feed, scoringRpc: watcherScoringRpc,
    deployerIndex, scoringGate, scoringInFlight, onScored:
    scheduleHolderRescore })`.
  - New `src/watcherOnLaunch.test.ts`, 7 tests mirroring the cases
    `poller.test.ts` already covers for the poller side: scores a new
    launch and fires `onScored`; an already-fed mint is skipped with zero
    scoring calls; a full `ScoringGate` drops the launch; a mint already
    claimed by `ScoringInFlight` (simulating the poller mid-score) is
    skipped with zero scoring calls and the gate slot untouched; the gate
    slot and in-flight claim are both released after a successful score; a
    launch where every signal fails (all-429, same shape `feed.ts`'s own
    test uses) still releases the gate/in-flight claim and never fires
    `onScored`. Noted in the test file: `scoreLaunch` itself never rejects
    (each signal's fetch is caught internally by `pipeline.ts`'s
    `safeSignal`), so the all-429 case — not a synthetic throw — is what
    actually exercises the cleanup path, same realistic shape `poller.ts`'s
    own zero-signal test already uses.
  - Verified the tests are real regression tests, not just plausible-
    looking (same discipline as sessions 50-51/55-56): temporarily removed
    the `feed.has(launch.mint)` dedup check from `handleDiscoveredLaunch`,
    confirmed the "already in the feed" test failed (1 scoring call instead
    of 0), restored the check, confirmed all 187 tests pass again.
  - Updated `rug-radar/README.md`'s "Score" section with a paragraph after
    session 57's note describing the gap and this session's extraction.
- Live-checked synchronously in the foreground once (~100s, public
  mainnet-beta, no keys, no `.env`, same pattern as every session since
  26): booted cleanly, `/api/feed` responded `{"launches":[]}` early in the
  run, no crash, no error lines in the log at all. Traffic was quiet this
  run (no launches logged either discovered or skipped), so this didn't
  specifically exercise `handleDiscoveredLaunch`'s dedup/gate/in-flight
  branches live — the offline regression tests (confirmed to fail without
  the extraction's dedup check intact) are the primary evidence, same
  evidentiary limitation as every narrow session since 50.

### Works
- `npm run typecheck` and `npm run build` clean in `/rug-radar`.
- `npm test`: 187/187 passing (7 new, all in `watcherOnLaunch.test.ts`), all
  offline, ~3.3s.
- Live-booted the real server synchronously once (public mainnet-beta, no
  keys, no `.env`, ~100s): boots cleanly, `/api/feed` responded, no crash,
  no regression from the extraction.
- `git status`/`ps aux` after cleanup show only the intended
  `watcherOnLaunch.ts`/`watcherOnLaunch.test.ts`/`server.ts`/README/
  PROGRESS changes — no stray files, no leftover server process.

### Next
- `server.ts`'s watcher/poller wiring now has automated test coverage on
  both sides (`watcherOnLaunch.test.ts` for the watcher, `poller.test.ts`
  for the poller) — the only remaining untested part of `server.ts` is the
  top-level module wiring itself (constructing the real RPC clients,
  `scheduleHolderRescore`'s `setTimeout`/`trackMint` glue, and the HTTP
  server), which isn't easily unit-testable without a larger refactor; not
  attempted this session since the risky logic it wraps is now covered.
- The `scoringInFlight` cross-path race still hasn't been observed firing
  live (unchanged since session 57 — the log line exists, just never fired
  during a quiet live-check window).
- The scoring endpoint's rate-limit ceiling is unchanged — three independent
  avenues around it are exhausted (sessions 27-28, 48, 49); what's untried is
  accepting the balance-index rescore as the permanent mitigation and
  focusing elsewhere, or re-checking from a different deployment
  network/region if one becomes available.
- `RESCORE_DELAY_MS` (45s, session 47) is still based on a single
  measurement session's worth of data (3 trading mints) — unchanged this
  session.
- `findFundingSource`'s remaining ~2% unknown rate (session 39) — not a
  priority, unchanged this session.
- All five TASK.md steps remain functionally complete.

## Session 59 — 2026-10-15

### Done
- Re-verified the repo first (`npm install`, 191/191 tests, clean
  typecheck/build, no leftover scratch files, no stray processes) — matched
  session 58's write-up exactly.
- Picked up session 58's top "Next" item: `server.ts`'s watcher/poller
  wiring had automated coverage for the dedup/gate/score path
  (`watcherOnLaunch.test.ts`, `poller.test.ts`), but `scheduleHolderRescore`
  — the seed-bundled-buy/trackMint/wait/rescore-holder-concentration/
  untrack logic, with its own branches (feed aged out, no trades observed,
  curve unreadable, successful rescore) — was still an inline closure in
  `server.ts` with no test of its own, the same gap the watcher's
  `onLaunch` closure had before session 58's extraction.
- Fixed (pure extraction, no behavior change):
  - New `src/holderRescore.ts` — `scheduleHolderRescore(launch, deps)` with
    the exact same seed/trackMint/setTimeout/feed.has-check/rescore/
    feed.update/untrack logic the old inline closure had, taking its
    dependencies (`feed`, `scoringRpc`, `balanceIndex`, `watcher`,
    `delayMs`, and an optional `setTimeoutFn` for tests) as one options
    object — the same injectable-timer pattern `poller.ts`'s `pollOnce`
    already used for its own interval.
  - `src/rescore.ts` — exported the previously-private `RescoreRpc` type so
    the new module's deps type could reference it instead of redeclaring
    it.
  - `src/server.ts` — the old `scheduleHolderRescore` function body now
    just forwards to the extracted one with the real `feed`,
    `watcherScoringRpc`, `balanceIndex`, and `watcher`; removed the now-
    unused `rescoreHolderConcentrationFromIndex` and `combineSignals`
    imports.
  - New `src/holderRescore.test.ts`, 6 tests: seeds the bundled buy into
    `BalanceIndex` before calling `trackMint` (observed via the resulting
    rescore actually having a holder to score, which it wouldn't without
    the seed); resolves null and leaves the feed untouched when no trades
    were observed; untracks without spending a scoring RPC call once the
    launch has aged out of the feed (`feed.has` false); replaces the feed
    entry's `holder-concentration` signal in place from observed trades
    while leaving other signals untouched; a curve account that can't be
    read resolves null and still untracks without touching the feed; and
    that `delayMs` is passed through to the injected timeout unchanged.
  - Verified the tests are real regression tests, not just plausible-
    looking (same discipline as sessions 50-51/55-56/58): temporarily
    removed the `if (launch.bundledBuy) balanceIndex.recordTrade(...)` seed
    line from `holderRescore.ts`, confirmed the "seeds the bundled buy"
    test failed (no holder-concentration signal appeared), restored the
    line, confirmed all 197 tests pass again.
- Live-checked once in the background (~60s, public mainnet-beta, no keys,
  no `.env`): booted cleanly, `/api/feed` responded `{"launches":[]}`
  (checked mid-run via `curl`), the only log line for the whole window was
  an idle-timeout forced-reconnect notice from `wsDiscovery.ts` (pre-
  existing `LaunchWatcher` behavior, unrelated to this session's change,
  not an error), no crash, process exited cleanly when the 60s `timeout`
  elapsed. Traffic was quiet (no launches discovered either path), so this
  didn't specifically exercise `scheduleHolderRescore`'s branches live —
  same evidentiary limitation as every narrow extraction session since 50;
  the offline regression test (confirmed to fail without the bundled-buy
  seed intact) is the primary evidence.

### Works
- `npm run typecheck` and `npm run build` clean in `/rug-radar`.
- `npm test`: 197/197 passing (6 new, all in `holderRescore.test.ts`), all
  offline, ~3.7s.
- Live-booted the real server once in the background (public mainnet-beta,
  no keys, no `.env`, 60s): boots cleanly, `/api/feed` responded, no crash,
  no regression from the extraction.
- `git status`/`ps aux` after cleanup show only the intended
  `holderRescore.ts`/`holderRescore.test.ts`/`rescore.ts`/`server.ts`/
  PROGRESS changes — no stray files, no leftover server process.

### Next
- `server.ts`'s watcher/poller wiring and the holder-rescore logic both now
  have automated test coverage (`watcherOnLaunch.test.ts`, `poller.test.ts`,
  `holderRescore.test.ts`) — the only remaining untested part of `server.ts`
  is the literal module-level wiring itself (constructing the real RPC
  clients, the HTTP server, and the `watcher.start()`/`poll()`/
  `setInterval` calls), which is glue code wiring already-tested pieces
  together rather than logic with its own branches; not attempted this
  session for the same reason session 58 didn't attempt it.
- README's "Score" section wasn't updated this session (unlike sessions
  56-58) — the extraction didn't change any documented behavior, only where
  the logic lives, so there was nothing user-visible to add a note about.
- The `scoringInFlight` cross-path race still hasn't been observed firing
  live (unchanged since session 57 — the log line exists, just never fired
  during a quiet live-check window).
- The scoring endpoint's rate-limit ceiling is unchanged — three independent
  avenues around it are exhausted (sessions 27-28, 48, 49); what's untried is
  accepting the balance-index rescore as the permanent mitigation and
  focusing elsewhere, or re-checking from a different deployment
  network/region if one becomes available.
- `RESCORE_DELAY_MS` (45s, session 47) is still based on a single
  measurement session's worth of data (3 trading mints) — unchanged this
  session.
- `findFundingSource`'s remaining ~2% unknown rate (session 39) — not a
  priority, unchanged this session.
- All five TASK.md steps remain functionally complete.

## Session 62 — 2026-10-16

### Done
- Re-verified the repo first (`npm install`, 197/197 tests passing, clean
  typecheck/build, no leftover scratch files, no stray processes
  beforehand) — matched session 61's write-up.
- Sessions 59-61 kept flagging `server.ts`'s module-level wiring as the one
  untested part, and kept correctly leaving it alone as glue code (RPC
  client construction, `watcher.start()`/`poll()`/`setInterval`). Re-reading
  `server.ts` this session split that claim in two: the RPC/watcher/poller
  wiring really is glue with no branches of its own (already covered
  indirectly via `handleDiscoveredLaunch`/`pollOnce`/`scheduleHolderRescore`
  tests) — but the inline `createServer(async (req, res) => {...})` request
  router (three branches: `/`/`/index.html` → index page, `/api/feed` →
  JSON, else → 404) is real routing logic with its own branches, and had
  *no* test coverage at all. That's a genuine, narrow gap distinct from the
  wiring sessions 59-61 were right to leave alone.
- Extracted it into `src/requestHandler.ts`: `createRequestHandler({ feed,
  readIndexHtml })` returns the same `(req, res) => Promise<void>` handler,
  with `readIndexHtml` injected (server.ts passes a real `fs.readFile` bound
  to `publicDir`; tests pass a stub) so the routing logic is testable
  without a real file on disk or a real listening socket — same pattern as
  `handleDiscoveredLaunch` (watcherOnLaunch.ts) and `pollOnce` (poller.ts).
  `server.ts` now just does `createServer(createRequestHandler({ feed,
  readIndexHtml: ... }))`.
- Added `src/requestHandler.test.ts` (5 tests): `/` and `/index.html` both
  serve the stubbed index HTML with a 200 and `text/html`; `/api/feed`
  returns the feed's current contents as JSON (checked both non-empty and
  empty); an unknown path gets a 404 with `text/plain` "not found". Tests
  use a minimal fake `ServerResponse` that just records
  `writeHead`/`end` calls instead of a real socket.
- Verified the tests are real regression tests, not just plausible-looking
  (same discipline as sessions 50-51/55-56/58-59): temporarily changed the
  `/api/feed` branch to always respond `{ launches: [] }` instead of
  `feed.list()`; confirmed the "returns the feed as JSON" test failed with
  a clear diff (expected the seeded launch, got `[]`); reverted; confirmed
  all tests pass again.

### Works
- `npm run typecheck` and `npm run build` clean in `/rug-radar`.
- `npm test`: 202/202 passing (5 new, all in `requestHandler.test.ts`), all
  offline, ~3.8s.
- Live-booted the real server once, synchronously within this turn (not
  backgrounded-and-scheduled, per session 61's reminder): public
  mainnet-beta, no keys, no `.env`. Hit all three routes with `curl` against
  the real running server — `GET /` → 200 (index HTML), `GET /api/feed` →
  200 (`{"launches":[]}`), `GET /does-not-exist` → 404 — confirming the
  extracted handler behaves identically to the inline version it replaced.
  No crash. Traffic was live this time (several launches discovered, scored,
  or skipped by the gate), unrelated to this session's change.
- Killed the server by pattern (`pkill -f "tsx src/server.ts"`) rather than
  by the wrapper PID, since starting it via `nohup npx tsx ... &` leaves the
  same kind of orphaned `tsx`/`node` child session 60 ran into with
  `timeout npm start &` — the direct child (`npx`/`sh`) exits on `kill`, but
  the real `tsx`/`node` process underneath survives. `ps aux` confirmed
  clean afterward.
- `git status` after cleanup shows only the intended
  `requestHandler.ts`/`requestHandler.test.ts`/`server.ts`/PROGRESS.md
  changes — no stray files, no leftover server process.

### Next
- `server.ts` no longer has any untested logic of its own — the remaining
  lines are pure construction/wiring (RPC clients, `watcher`, `poll`,
  `server.listen`), which has no branches to test beyond what
  `handleDiscoveredLaunch`/`pollOnce`/`scheduleHolderRescore`/
  `requestHandler` already cover individually.
- The `scoringInFlight` cross-path race still hasn't been observed live
  (unchanged since session 57) — this session's live check had real launch
  traffic (first non-quiet window since session 58) but didn't specifically
  confirm this race, since confirming it needs both discovery paths racing
  the *same* mint, not just general traffic.
- The scoring endpoint's rate-limit ceiling is unchanged — independent
  avenues around it are exhausted (sessions 27-28, 48, 49); this session's
  live window again saw `getTokenLargestAccounts` 429 and the gate (cap 3)
  saturate under a burst of discovered launches, consistent with prior
  sessions.
- `RESCORE_DELAY_MS` (45s, session 47) is still based on a single
  measurement session's worth of data — this session's live check was too
  short (a few seconds, just to hit the three routes) to add to it.
- `findFundingSource`'s remaining ~2% unknown rate (session 39) — not a
  priority, unchanged this session.
- All five TASK.md steps remain functionally complete.

## Session 60 — 2026-10-16

### Done
- Re-verified the repo (`npm install`, 197/197 tests, clean typecheck/build,
  no leftover scratch files, no stray processes beforehand) — matched
  session 59's write-up exactly. Looked for any outstanding `TODO`/`FIXME`
  markers in `src/` (none) and re-read the signals/data modules for
  anything left genuinely unaddressed; found nothing beyond the Next items
  already tracked below, so made no code changes this session.
- Live-checked once in the background (150s, public mainnet-beta, no keys,
  no `.env`): booted cleanly, `/api/feed` responded `{"launches":[]}`
  (checked mid-run via `curl`), no error lines, no launches discovered
  either path — another quiet window, same as sessions 58-59, so this
  didn't add new data toward the `RESCORE_DELAY_MS` measurement or the
  still-unobserved `scoringInFlight` race.
- Methodology note for future live-checks: ran this one as
  `timeout 150 npm start &` instead of the plain foreground run prior
  sessions used. `timeout` only signals its direct child (the `npm`
  wrapper); `npm start` runs `tsx` via an intermediate `sh -c`, and the
  resulting `sh`/`tsx`/`node` process tree survived `npm`'s exit as
  orphans still listening on the port after the 150s elapsed. Caught it
  via the post-check `ps aux` (same check every session already runs) and
  killed the three orphaned PIDs by hand; `git status` and a final
  `ps aux` confirmed no other stray state. Not a code bug — the server
  itself shut down fine on every prior session's plain
  foreground/backgrounded `npm start` runs — but worth a kill-by-pattern
  (e.g. `pkill -f "tsx src/server.ts"`) instead of relying on `timeout`
  if a future session wraps `npm start` in `timeout` again.

### Works
- `npm run typecheck` and `npm run build` clean in `/rug-radar`.
- `npm test`: 197/197 passing, all offline, ~2.8s (no new tests this
  session — no code changed).
- Live-booted the real server once in the background (public mainnet-beta,
  no keys, no `.env`, 150s): boots cleanly, `/api/feed` responded, no
  crash, no error lines.
- `git status`/`ps aux` after cleanup show no uncommitted changes and no
  leftover server process (after manually killing the `timeout`-orphaned
  ones noted above).

### Next
- Unchanged from session 59: `server.ts`'s remaining untested part is the
  literal module-level wiring (constructing the real RPC clients, the HTTP
  server, `watcher.start()`/`poll()`/`setInterval`) — glue code wiring
  already-tested pieces together, not attempted for the same reason the
  last two sessions didn't attempt it.
- The `scoringInFlight` cross-path race still hasn't been observed firing
  live (unchanged since session 57 — quiet live-check windows keep missing
  it, this session included).
- The scoring endpoint's rate-limit ceiling is unchanged — three
  independent avenues around it are exhausted (sessions 27-28, 48, 49).
- `RESCORE_DELAY_MS` (45s, session 47) is still based on a single
  measurement session's worth of data (3 trading mints) — this session's
  live-check window was quiet again, so still unchanged. A future session
  with a longer live window, or one that happens to catch real launch
  traffic, is the only way to add to this.
- `findFundingSource`'s remaining ~2% unknown rate (session 39) — not a
  priority, unchanged this session.
- All five TASK.md steps remain functionally complete.

## Session 61 — 2026-10-16

### Done
- Re-verified the repo first (`npm install`, 197/197 tests, clean
  typecheck/build, no leftover scratch files, no stray processes beforehand)
  — matched session 60's write-up exactly. `grep`'d for `TODO`/`FIXME`/`XXX`
  in `src/` again (none), and re-read `server.ts` end to end looking for
  anything unaddressed beyond the tracked "Next" items; found nothing new.
- Ran a live check (public mainnet-beta, no keys, no `.env`) and, partway
  through, repeated the exact mistake session 26 already diagnosed and
  warned against: started the server in the background with a plain `&`
  (not the harness's `run_in_background`) and called `ScheduleWakeup` to
  "check back" on it later. Caught it immediately on re-reading session 26's
  own note in this file ("don't background a live-boot/smoke test and
  `ScheduleWakeup` to check it later — the sandbox resets between sessions in
  this project") — recovered by checking the running server's log/feed and
  killing it synchronously within this same turn instead of waiting for the
  scheduled wakeup to fire (which, per session 26's finding, would most
  likely land in a fresh sandbox with no access to the backgrounded process
  or its log file). No harm done this time since the check-and-kill happened
  before the turn ended, but worth re-flagging plainly: **do not call
  `ScheduleWakeup` for anything backgrounded in this project** — if a live
  check needs more than one Bash call's worth of waiting, wait on it
  synchronously (or via the harness's own `run_in_background` + notification
  for a command started that way) within the same turn, never a scheduled
  wakeup.
- The live check itself (~90s, foreground-equivalent since it was checked and
  killed synchronously): server booted cleanly, the websocket discovered
  many launches in quick succession, and the `ScoringGate` (cap 3) stayed
  saturated almost the whole window — most discovered launches were skipped
  with "too many pending scores" rather than reaching a signal fetch at all,
  and the handful that did get a `getTokenLargestAccounts` call still hit
  429. **Zero launches landed in `/api/feed`** in this window. No crash, no
  leftover process after the kill (confirmed via `ps aux`), `git status`
  clean after cleanup (only this file changed).
- This adds no new data toward the two open measurement items
  (`RESCORE_DELAY_MS`'s single-session sample, the still-unobserved
  `scoringInFlight` cross-path race) since no launch ever got far enough
  through the gate to reach `trackMint`, and the gate was saturated enough
  that watcher/poller overlap on the same mint was never going to be the
  bottleneck this run anyway.

### Works
- `npm run typecheck` and `npm run build` clean in `/rug-radar`.
- `npm test`: 197/197 passing (no new tests — no code changed this session),
  all offline, ~3.8s.
- Live-booted the real server once (public mainnet-beta, no keys, no `.env`,
  ~90s, started and stopped synchronously within one turn after catching the
  `ScheduleWakeup` mistake above): boots cleanly, `/api/feed` responded, no
  crash, no leftover process after an explicit `kill`.
- `git status`/`ps aux` after cleanup show only the intended PROGRESS.md
  change — no stray files, no leftover server process.

### Next
- **Process reminder, now confirmed a second time:** never pair a
  backgrounded (`&`) live-check process with `ScheduleWakeup` in this
  project — the sandbox doesn't survive to the wakeup. Use a single turn,
  synchronous checks, or the harness's own tracked `run_in_background` +
  notification instead.
- `server.ts`'s remaining untested part is still the literal module-level
  wiring (constructing the real RPC clients, the HTTP server,
  `watcher.start()`/`poll()`/`setInterval`) — unchanged, still glue code
  wrapping already-tested pieces.
- The `scoringInFlight` cross-path race still hasn't been observed live
  (unchanged since session 57) — this session's gate-saturated window
  couldn't have exercised it either, for the reason noted above.
- The scoring endpoint's rate-limit ceiling is unchanged — independent
  avenues around it are exhausted (sessions 27-28, 48, 49); this session's
  window was, if anything, a more severe example of it (gate saturated by
  skips rather than even reaching a 429 for most launches).
- `RESCORE_DELAY_MS` (45s, session 47) is still based on a single
  measurement session's worth of data — this session's window didn't add to
  it (no launch got far enough through the gate to reach `trackMint`).
- `findFundingSource`'s remaining ~2% unknown rate (session 39) — not a
  priority, unchanged this session.
- All five TASK.md steps remain functionally complete.

## Session 69 — 2026-10-17

### Note on session numbering drift (read this first)
PROGRESS.md's session numbers above stopped reliably matching the real
harness session count a while back: the entry titled "Session 62" (line
~3811, the `requestHandler.ts` extraction) actually corresponds to
`logs/session-0066.md`, and the later "Session 60"/"Session 61" entries
(timeout-orphan finding; the `ScheduleWakeup`-on-a-backgrounded-process
mistake) correspond to other real harness runs, not strictly in the order
their titles suggest. `logs/session-0068.md` first identified this drift but
ran out of steps before fixing or writing it up. Root cause: several sessions
(63, 64, 65, 67, 68 — confirmed by reading `logs/session-00{63,64,65,67,68}.md`)
never wrote a PROGRESS.md entry at all (each one backgrounded a live-check
server process, then waited across turns — sometimes with `ScheduleWakeup`,
sometimes just idling — and ran out of steps before the wait resolved), so
later sessions miscounted "the next session number" from this file's own
(already-gapped) history instead of from `logs/`. **`logs/session-NNNN.md`
is the authoritative session count, not the headers in this file.** This
entry is real harness session 69 (confirmed via `ls logs/ | sort -V | tail`).
Not rewriting the headers above — too large a diff for the value — but
flagging it here so future sessions trust `logs/` over this file's numbering.

### Done
- Re-verified the repo first: `npm install`, `npm run typecheck`, `npm run
  build`, `npm test` (202/202 passing, offline, matches the real current
  state — `src/requestHandler.ts` and its test exist, confirming the
  "Session 62"-labeled extraction above is genuinely present in the repo).
  `git status` and `ps aux` were clean before starting (no leftover scratch
  files or processes from session 68, consistent with every prior finding
  that this project's sandbox resets between sessions).
- Read `logs/session-0063.md` through `logs/session-0068.md` in full to
  recover what actually happened in the six sessions this file never
  documented:
  - **63**: no code changes. Re-verified the repo, ran a ~90s live check
    (discovery worked, `ScoringGate` saturated, zero launches landed).
    Partway through, repeated session 26's already-diagnosed mistake
    (backgrounded the server with `&` then called `ScheduleWakeup` to check
    back) — caught it by re-reading this file's own warning, recovered by
    checking/killing synchronously within the same turn. Wrote this up as
    "Session 61" in this file (the entry at line 3954).
  - **64**: no code changes. Re-read most of `src/` looking for a new bug,
    found none concretely exploitable. Started a **harness-tracked**
    `run_in_background` live check (not a raw `&`), correctly noted that
    such tasks auto-notify on completion so `ScheduleWakeup` is redundant for
    them — but called `ScheduleWakeup` anyway as an unneeded "fallback," then
    ran out of steps waiting. Never wrote up PROGRESS.md.
  - **65**: no code changes. Backfilled some context, started another
    backgrounded live check (`(npm start > log 2>&1 &)`, detached), called
    `ScheduleWakeup` again despite the same harness-tracking point session 64
    had just made, ran out of steps waiting. Never wrote up PROGRESS.md.
  - **66**: the real session behind this file's "Session 62" entry (line
    3811) — extracted `src/requestHandler.ts` out of `server.ts`'s inline
    HTTP router (3 branches: `/`/`/index.html`, `/api/feed`, 404), added 5
    tests, verified them as real regression tests by breaking the code and
    confirming a failure, live-checked all three routes against the real
    running server via `curl`, cleaned up correctly. This work is genuinely
    in the repo (confirmed again this session). Wrote itself up under the
    (incorrect) label "Session 62."
  - **67**: no code changes. Reviewed core modules for new bugs, found none.
    Started a backgrounded live check via `nohup ... &` with a pidfile
    (avoiding the raw-`&`-plus-`ScheduleWakeup` mistake), but then spent
    nearly all its remaining steps in a `sleep 1`/`think "I'll wait"` loop
    rather than one bounded synchronous wait, and ran out of steps before the
    80s window even finished. Never wrote up PROGRESS.md; left the server
    process running (confirmed gone by session 68, consistent with the
    sandbox-reset pattern).
  - **68**: no code changes. Found and correctly diagnosed this exact
    numbering-drift issue (see note above) but didn't fix it. Ran a live
    check two ways: first forgot `NODE_OPTIONS=--experimental-websocket`
    (websocket watcher failed every retry, wasted the whole 90s window with
    no useful data), then re-ran correctly with a bounded `timeout 90 ...`
    foreground-equivalent command. Result matched the long-documented
    pattern (gate saturates at cap 3, remaining signal fetches hit 429, zero
    launches landed) — no new finding. Called `ScheduleWakeup` once
    mid-session despite its own earlier note that it was unnecessary, then
    spent its remaining steps explicitly waiting for a task-notification that
    (per this file's own session-26 finding) was never going to carry useful
    state across a session boundary anyway, and ran out of steps before
    writing up PROGRESS.md.
  - **Pattern across all six**: every session that didn't make a code change
    tried to background a live-check server process and then wait on it
    across multiple turns (via `ScheduleWakeup`, a `sleep`/`think` loop, or an
    explicit "wait for task-notification"), and the *waiting itself* — not
    the live check — is what burned through the step budget before
    PROGRESS.md got updated. Several of these also independently rediscovered
    pieces of session 26's and session 61's already-written warnings about
    this exact failure mode before running out of steps to act on them.
- Given that pattern, ran my own live check as a single, bounded, synchronous
  Bash call this session (`NODE_OPTIONS=--experimental-websocket timeout 90
  npx tsx src/server.ts`, output captured to a temp file, no backgrounding,
  no `ScheduleWakeup`, no multi-turn waiting) — the correct pattern this file
  has recommended since session 26. Result: discovery found launches quickly
  (dozens in the window), `ScoringGate` (cap 3) saturated almost immediately
  and logged clean "too many pending scores" skips for the rest, the handful
  of launches that did reach a signal fetch hit `getTokenLargestAccounts`
  429s. No launch-scored success line anywhere in the log, so (consistent
  with every live check since session 21) zero launches landed in
  `/api/feed` this window. This is not a new finding — it's the same
  rate-limit ceiling sessions 21, 26, 61, and 68 already confirmed — but it
  confirms the ceiling is still exactly where it was, with no regression from
  any of the (code-free) sessions in between. Deleted the temp log file
  afterward.

### Works
- `npm run typecheck` and `npm run build` clean in `/rug-radar`.
- `npm test`: 202/202 passing, all offline, ~4s (unchanged — no code changes
  this session).
- Live-checked the real server once, synchronously, in a single bounded Bash
  call (90s, public mainnet-beta, no keys, no `.env`): boots cleanly, `tsx`
  process exits on its own when the `timeout` elapses (no orphan to clean up,
  unlike session 60's `timeout npm start &` finding — running `npx tsx`
  directly under `timeout` without an intermediate `npm`/`sh` wrapper avoids
  that orphaning).
- `git status`/`ps aux` after cleanup show only the intended PROGRESS.md
  change — no stray files, no leftover server process.

### Next
- **Process fix for future sessions, stated plainly:** if a live check needs
  to run longer than one Bash call's timeout allows information-gathering
  for, prefer a single bounded `timeout N <command>` call over backgrounding.
  If backgrounding is genuinely needed, use the harness's own
  `run_in_background` (which auto-notifies on completion) and then actually
  stop issuing tool calls and let the turn end naturally — don't spend
  remaining steps on `sleep 1`/`ScheduleWakeup`/manual wait-loops, all of
  which either waste steps or (per session 26's finding, re-confirmed by
  sessions 63/68 making the same mistake again) won't survive to a scheduled
  wakeup in this project's per-session sandbox anyway. And write
  PROGRESS.md *before* starting a long live check, not after — every session
  this entry backfills lost its write-up by sequencing it last.
- The scoring endpoint's rate-limit ceiling is unchanged and now reconfirmed
  a fifth-plus time (sessions 21, 26, 61, 68, 69) with identical symptoms —
  further live checks of this exact thing have strongly diminishing value.
  Three independent mitigation avenues are already exhausted (sessions
  27-28, 48, 49) and the balance-index rescore (sessions 32-57) is the
  accepted permanent mitigation. Unless a session has a *specific new idea*
  to test (not just "run it again and see"), this is better left alone.
- The `scoringInFlight` cross-path race still hasn't been observed live
  (unchanged since session 57) — any future attempt needs a window where the
  gate *isn't* saturated (so launches actually reach scoring) and both
  discovery paths race the same mint, which the gate-saturated windows seen
  in sessions 61-69 couldn't have exercised either way.
- `RESCORE_DELAY_MS` (45s, session 47) is still based on a single
  measurement session's worth of data — unchanged, same blocker as above.
- `findFundingSource`'s remaining ~2% unknown rate (session 39) — not a
  priority, unchanged.
- All five TASK.md steps remain functionally complete; nothing in this
  session's review found a new concrete code gap worth fixing.

## Session 70 — 2026-10-17

### Done
- Re-verified the repo first (`npm install`, 202/202 tests, clean
  typecheck/build, `git status`/`ps aux` clean before starting) — matched
  session 69's write-up exactly.
- Session 69 flagged that further live checks of the rate-limit ceiling have
  diminishing value without a new idea, so instead looked hard at the other
  open item every session since 57 kept carrying forward unchanged: "the
  `scoringInFlight` cross-path race still hasn't been observed firing live."
  Re-read both call sites (`src/watcherOnLaunch.ts`'s `handleDiscoveredLaunch`
  and `src/poller.ts`'s `pollOnce`) closely enough to check whether "observe
  it live" was ever the right bar for this item in the first place.
  - Both paths call `scoringInFlight.tryAcquire(mint)` synchronously, before
    either path's first `await` for that mint. Node has one JS thread, so
    whichever path's handler for a given mint starts running always
    completes its claim-or-skip check without the other interleaving
    mid-check. The outcome (one path claims, the other skips) is
    deterministic by construction, not a true data race — there is no
    interleaving that could produce a different result than what the code
    already guarantees.
  - Both possible orderings are already exercised offline:
    `poller.test.ts`'s "a launch already claimed by the watcher's in-flight
    score is skipped, not re-scored" (watcher claims first) and
    `watcherOnLaunch.test.ts`'s "a mint already claimed by the poller's
    in-flight score is skipped, not re-scored" (poller claims first). Ran
    both tests individually to confirm they exercise the skip branch (not
    just pass trivially): temporarily commented out the `tryAcquire` check
    in `poller.ts`, confirmed the watcher-test analog in `poller.test.ts`
    failed with a clear diff (expected empty feed, got a scored launch),
    reverted, confirmed all 202 tests pass again.
  - Conclusion: a live window where session 57's skip log line fires would
    only confirm the two paths happened to overlap on the same mint in
    practice — it adds no new evidence about *correctness* beyond what
    these two tests already prove. This item has been miscategorized as an
    open empirical question for 13 sessions (57-69); it's closed by
    construction, not by observation.
  - Documented this in `rug-radar/README.md` right after session 57's
    "no way to confirm live" passage (the "Known limitations" prose didn't
    carry this item at all — it only lived in this file's recurring "Next"
    list), and removed it from the "Next" list below since there's nothing
    further to check.
  - No production code changed — this was a documentation/backlog
    correction, not a behavior change, so no new tests were needed beyond
    the verification above.

### Works
- `npm run typecheck` and `npm run build` clean in `/rug-radar`.
- `npm test`: 202/202 passing, all offline, ~4.5s (no new tests — no
  production code changed this session).
- `git status`/`ps aux` clean after finishing — only `README.md`/
  `PROGRESS.md` changed, no stray files, no server process started this
  session (none was needed).

### Next
- The `scoringInFlight` cross-path race item (open since session 57) is
  now closed per the "Done" section above — remove it from future "Next"
  lists; it was never actually open, only miscategorized as needing live
  confirmation it doesn't need.
- The scoring endpoint's rate-limit ceiling is unchanged and reconfirmed
  five-plus times (sessions 21, 26, 61, 68, 69) with identical symptoms —
  per session 69, further live checks of this exact thing have strongly
  diminishing value without a specific new idea to test. The balance-index
  rescore (sessions 32-57) remains the accepted permanent mitigation.
- `RESCORE_DELAY_MS` (45s, session 47) is still based on a single
  measurement session's worth of data (3 trading mints) — needs a live
  window with real trading activity to add to it, unchanged this session.
- `findFundingSource`'s remaining ~2% unknown rate (session 39) — not a
  priority, unchanged.
- All five TASK.md steps remain functionally complete.

## Session 71 — 2026-10-17

### Done
- Re-verified the repo first (`npm install`, 202/202 tests, clean
  typecheck/build, `git status`/`ps aux` clean before starting) — matched
  session 70's write-up.
- Per session 69/70's own advice ("further live checks of the rate-limit
  ceiling have diminishing value without a specific new idea"), spent most of
  this session reading rather than live-checking: went through
  `scoringGate.ts`, `scoringInFlight.ts`, `balanceIndex.ts`, `rescore.ts`,
  `holderRescore.ts`, `watcherOnLaunch.ts`, `poller.ts`, and `rpc.ts`'s
  `RequestPacer`/retry/concurrency-slot logic end to end looking for a new,
  concrete bug (not yet caught by the 202 existing tests). Found none —
  acquire/release pairing in both discovery paths' `finally` blocks is
  correct, `RequestPacer`'s chained-promise reservation avoids the
  read-then-write race its own comment warns about, `BalanceIndex`'s FIFO
  eviction is consistent. No code changes from this review.
- Ran one bounded, synchronous (not backgrounded, no `ScheduleWakeup` —
  per session 69's hard-learned process fix) live check anyway, as a basic
  regression check rather than a rate-limit investigation: `timeout 100 npx
  tsx src/server.ts`, output to a temp file, process exits on its own when
  `timeout` elapses. Expected the same "gate saturates, nothing scored"
  result sessions 61-69 kept finding. Log showed 26 of ~30 discovered
  launches skipped at the gate ("too many pending scores"), 4 reached a
  signal fetch and hit the known `getTokenLargestAccounts` 429 for
  holder-concentration — but **no `dropping launch` (zero-signal) or
  `failed to score` line appeared for any of those 4**, which would mean
  they succeeded with partial signals rather than failing outright,
  contradicting "zero launches landed" from sessions 61/63/68/69.
- Verified that inference directly rather than trusting log absence: ran the
  server a second time, backgrounded only within one single Bash call (not
  `run_in_background`, not spanning turns — started with `&` inside one
  compound command, `sleep 70`, `curl localhost:8787/api/feed`, then
  `pkill -f "tsx src/server.ts"`, all in the same call, matching the
  "single bounded call, no multi-turn waiting" pattern session 69
  prescribed). Confirmed directly: `/api/feed` returned one real launch
  (`2E6cB7iArw3NpueCKir7auxue2JyE3DeFdJ8UkPXpump`) with 3 of 4 signals
  (deployer-history 40, bundled-buys 0, liquidity 80 — "still on bonding
  curve with thin real liquidity (0.03 SOL)") and holder-concentration
  missing, combined score 50. This is a genuinely new finding, not a
  repeat of prior sessions' result: **the live feed does populate under
  current conditions** — holder-concentration is routinely dropped (the
  long-documented `getTokenLargestAccounts` 429 ceiling, sessions 27-28/45),
  and the `ScoringGate` cap of 3 keeps throughput low under bursty traffic,
  but the system is not completely non-functional under load the way the
  last four sessions' short (90-150s) observation windows suggested — those
  windows most likely just didn't happen to overlap with one of the few
  launches that make it through the gate and finish before the window ends.
  Confirmed both processes exited cleanly (`ps aux`/`curl` both empty
  afterward) and `git status` stayed clean (no stray files, no PROGRESS.md
  change needed mid-check since it was written after, per session 69's own
  "write PROGRESS before a long check" advice — this session's checks were
  short enough that sequencing didn't matter).
- No production code changed this session — this was a review-and-verify
  session, not a fix session; the one finding above is a correction to this
  file's own standing diagnosis, not a code defect.

### Works
- `npm run typecheck` and `npm run build` clean in `/rug-radar`.
- `npm test`: 202/202 passing, all offline, ~4s (no new tests — no
  production code changed this session).
- Two live-booted checks (public mainnet-beta, no keys, no `.env`), both
  single-call and bounded (100s via `timeout`, then 70s backgrounded-and-
  killed within one call): no crash either time, both left no stray
  process or scratch file afterward.
- `git status`/`ps aux` clean after finishing — only this PROGRESS.md change.

### Next
- **Correction to the standing diagnosis** (sessions 61/63/68/69 said "zero
  launches land in `/api/feed`" under load): that undersold it. The feed
  does populate — holder-concentration is dropped almost every time
  (consistent 429), and the gate's cap of 3 means only a handful of launches
  per minute actually finish scoring under bursty traffic, but it is not a
  complete outage. Future live checks should curl `/api/feed` directly
  (as this session did) rather than inferring success/failure from the
  absence of an error log line, and should run long enough (more than ~100s)
  to let more than one or two launches clear the gate before concluding
  anything about throughput.
- The scoring endpoint's rate-limit ceiling itself is unchanged — this
  session didn't find a new angle on it, just a clearer picture of its
  actual effect (degraded throughput + near-total holder-concentration
  loss, not total failure). The balance-index rescore remains the
  mitigation for the latter.
- `RESCORE_DELAY_MS` (45s, session 47) and `findFundingSource`'s ~2% unknown
  rate (session 39) are both unchanged — still need a live window with real
  trading activity, same blocker as before.
- All five TASK.md steps remain functionally complete; this session's actual
  contribution is correcting the last few sessions' overly bleak read of the
  gate-saturation symptom, not a code or test change.

## Session 72 — 2026-10-18

### Done
- Re-verified the repo first (`npm install`, 202/202 tests, clean
  typecheck/build, `git status` clean before starting).
- Picked up the oldest unchanged "Next" item (`RESCORE_DELAY_MS` based on a
  single session's 3-trade sample, carried unchanged since session 47):
  wrote a scratch probe (`rug-radar/scratch-rescore-probe.ts`, not
  committed, deleted after the run) that runs `LaunchWatcher` directly
  against the public discovery RPC, `trackMint`s every launch it discovers
  immediately (bypassing `ScoringGate` entirely, same approach session
  35/47 used to get an uncapped sample), and records each mint's
  first-trade delay.
- First attempt failed fast and cleanly: forgot `NODE_OPTIONS=
  --experimental-websocket` (the flag `package.json`'s `dev`/`start`
  scripts set but a standalone script doesn't inherit) — `wsDiscovery.ts`'s
  own `onError` message named the exact fix, so this cost one extra
  bounded run rather than a debugging detour.
- Re-ran with the flag set, bounded to 280s via a single `timeout`-wrapped
  Bash call (no backgrounding across turns, no `ScheduleWakeup`, per
  session 69's process fix). Result: 85 mints tracked (gate bypassed, so
  far more than the ~1/window the gate normally lets through), 8 produced
  a first trade: delays 20.563s, 9.892s, 14.495s, 35.896s, 10.45s, 27.005s,
  33.333s, 16.774s — all between 9.9s and 35.9s, none near session 47's
  54.4s outlier.
- Combined with session 47's three samples (15.4s, 16.0s, 54.4s), that's
  11 live samples total. Session 47's 54.4s is still the only one past the
  then-current 45s delay — one outlier, not a confirmed recurring tail,
  but per the existing design rationale (holding the free per-mint
  subscription open longer costs nothing for mints that never trade),
  raised `RESCORE_DELAY_MS` from 45s to 60s in `src/server.ts` to cover it
  rather than leave a known miss uncovered for free. Updated the matching
  passage in `README.md` with the new sample and reasoning. No test
  asserted the literal `server.ts` constant (the `holderRescore.test.ts`
  cases all pass their own fixture `delayMs` directly), so nothing else
  needed updating.
- Deleted the scratch probe and its temp output file; re-ran typecheck,
  build, and the full test suite after the edit.

### Works
- `npm run typecheck` and `npm run build` clean in `/rug-radar`.
- `npm test`: 202/202 passing, all offline, ~3.8s.
- `git status`/`ps aux` clean after finishing — only `PROGRESS.md`,
  `README.md`, and `src/server.ts` changed; no stray files, no leftover
  process.

### Next
- `RESCORE_DELAY_MS` is now based on 11 live samples (up from 3) instead of
  one session's data, but the 54.4s outlier that justified the raise to
  60s is still a single data point — a future session with another live
  window should keep adding samples rather than treating 60s as final.
- The scoring endpoint's rate-limit ceiling is unchanged (sessions 21, 26,
  61, 68, 69) — per session 69/71, further live checks of that exact thing
  have diminishing value without a new angle. This session's probe avoided
  that problem entirely by bypassing `ScoringGate`, which is why it could
  gather 8 trade samples in one window instead of the usual ~1 launch.
- `findFundingSource`'s remaining ~2% unknown rate (session 39) — still not
  a priority, unchanged.
- All five TASK.md steps remain functionally complete.

## Session 73 — 2026-10-18

### Done
- Re-verified the repo first (`npm install`, 202/202 tests, clean
  typecheck/build, `git status` clean before starting).
- Spawned an `Explore` agent to do a correctness-focused read-through of
  the core data/signal/discovery modules (base58, rpc, pumpfun, wsLogParser,
  wsDiscovery, discovery, balanceIndex, rescore, scoringGate, all four
  signal pairs, scorer, pipeline, deployerIndex, knownAccounts), explicitly
  scoped to real bugs (not style/perf, not the documented rate-limit
  limitation). Result: no new findings — consistent with 72 prior sessions'
  worth of review, but worth confirming rather than assuming.
- Picked up session 72's still-open item instead: grew the live sample for
  `RESCORE_DELAY_MS`. Re-wrote the same scratch probe technique (sessions
  35/47/72 — `LaunchWatcher` against the public discovery RPC,
  `trackMint`s every launch immediately, bypassing `ScoringGate`), ran it
  bounded via a single `timeout`-wrapped foreground call (280s, redirected
  to a log file rather than piped through `tail` after a first attempt
  piped through `tail` lost output to the pipe's buffering on SIGTERM —
  worth remembering: redirect long bounded probes to a file, don't pipe
  live output through another process you expect to flush on kill).
- Result: 102 mints tracked, 3 produced a first trade: 23.261s, 21.563s,
  22.551s — all well under the current 60s delay. Combined with the 11
  prior live samples (sessions 47/72), that's 14 total; session 47's 54.4s
  outlier is still the only one above 45s, so 60s (set last session)
  stands unchanged. Updated the matching comments in `src/server.ts` and
  `README.md` with the new sample. Deleted the scratch probe and its log
  file afterward.
- Re-ran typecheck, build, and the full test suite after the doc/comment
  edits (no production logic changed, only comments).

### Works
- `npm run typecheck` and `npm run build` clean in `/rug-radar`.
- `npm test`: 202/202 passing, all offline, ~2.3s.
- `git status`/`ps aux` clean after finishing — only `PROGRESS.md`,
  `README.md`, and `src/server.ts` (comment-only) changed; no stray files,
  no leftover process.

### Next
- `RESCORE_DELAY_MS` now rests on 14 live samples (up from 11); 60s still
  has headroom over every sample but the single 54.4s outlier. A future
  session with another live window should keep adding samples the same
  way, but each additional run has diminishing value for actually changing
  the constant unless a new outlier appears above 60s.
- The scoring endpoint's rate-limit ceiling is unchanged (sessions 20-26,
  61, 68, 69, 71) — per session 69/71, further live checks of that exact
  thing have diminishing value without a new angle.
- `findFundingSource`'s remaining ~2% unknown rate (session 39) — still not
  a priority, unchanged.
- The correctness-review pass this session ran (Explore agent over core
  data/discovery/signal modules) found nothing — a periodic version of
  that check is reasonable, but doing it every session is unlikely to find
  something a fresh read of unchanged code didn't already miss N times.
- All five TASK.md steps remain functionally complete.

## Session 74 — 2026-10-18

### Done
- Re-verified the repo first: `npm install` (fresh sandbox, `node_modules`
  wasn't present yet), 202/202 tests, clean typecheck/build, `git status`
  clean before starting.
- Looked for a genuinely new angle rather than repeating the last several
  sessions' live rate-limit/`RESCORE_DELAY_MS` checks (72/73 both flagged
  diminishing returns on that specific repeat). Found one: `README.md`'s
  "Known limitations" section had grown to ~515 lines (over half the
  file's 1105 total) of session-by-session changelog narrative — the full
  blow-by-blow of every endpoint search, pacing experiment, and fix,
  already duplicated in `PROGRESS.md`. TASK.md's step 1 asks for "a
  README with how to run it," and a 1105-line file with more changelog
  than usage docs works against that.
- Condensed "Known limitations" to a ~60-line current-state summary: what
  is limited today, why, and what mitigates it (scoring-endpoint ceiling,
  `getTokenLargestAccounts`'s ~100% 429 rate and the `BalanceIndex`
  rescore mitigation, `getTransaction`'s dedicated slow pacer lane,
  `ScoringGate`'s concurrency cap, the `signatureLimit` call-volume
  tradeoffs, the old polling path's under-sampling, and
  `findFundingSource`'s residual ~2% unknown rate) — with a pointer to
  `PROGRESS.md` for the full session-by-session history instead of
  repeating it. No technical fact was dropped, only the per-session
  narration of how each one was found. Did not touch "Live feed" above it
  (architecture description, not a changelog) or anything below "Setup."
  README is now 656 lines, down from 1105.
- Re-ran typecheck, build, and the full test suite after the doc-only
  edit (no production code touched).

### Works
- `npm run typecheck` and `npm run build` clean in `/rug-radar`.
- `npm test`: 202/202 passing, all offline, ~4.2s.
- `git status` clean after finishing — only `rug-radar/README.md` and this
  file changed; no stray files, no leftover process (no live checks run
  this session).

### Next
- `README.md`'s "Known limitations" section should stay a current-state
  summary from here — when a future session changes one of these
  mitigations (e.g. finds a new RPC endpoint, changes a `signatureLimit`,
  or adjusts `RESCORE_DELAY_MS` again), update the relevant bullet in
  place rather than appending a new dated paragraph; let `PROGRESS.md`
  carry the per-session narrative as it already does.
- `RESCORE_DELAY_MS` (60s, 14 live samples as of session 73) and
  `findFundingSource`'s ~2% unknown rate (session 39) are unchanged —
  still not a priority on their own.
- The scoring endpoint's rate-limit ceiling is unchanged (sessions 20-26,
  61, 68, 69, 71) — per session 69/71, further live checks of that exact
  thing have diminishing value without a new angle.
- All five TASK.md steps remain functionally complete; this session's
  contribution is documentation quality, not a behavior change.

## Session 75 — 2026-10-18

### Done
- Re-verified the repo first: `npm install`, 202/202 tests, clean
  typecheck/build, `git status` clean before starting.
- Spawned an `Explore` agent for a fresh correctness read of the modules
  session 73's review hadn't covered (`server.ts`, `feed.ts`, `poller.ts`,
  `watcherOnLaunch.ts`, `scoringInFlight.ts`, `holderRescore.ts`,
  `config.ts`, `requestHandler.ts`, `public/index.html`'s client JS).
  Result: no real bugs found — consistent with every prior review.
- Looked for a different angle than another live-sample/rate-limit probe
  (72/73 both flagged diminishing returns there) and found one: the live
  feed page's rendering logic (`scoreClass`, `renderLaunch` — step 4/5 of
  TASK.md, "a score... with the reasons shown" and "a minimal live feed
  page") lived entirely as untested inline `<script>` in
  `public/index.html`. Every other piece of the score/feed path has
  offline tests; this one didn't.
- Extracted that logic into `public/feed.js`, a plain ES module (not
  TypeScript — it's served to the browser as-is, same as `index.html`
  already was, so no build step is needed for it either). `index.html`
  now does `<script type="module">import { renderLaunch } from
  "/feed.js"`, keeping its own `refresh()`/polling loop inline.
- Added a `/feed.js` static route in `requestHandler.ts` via a new
  injected `readFeedJs` dependency (same pattern `readIndexHtml` already
  used, for the same testability reason) and wired it in `server.ts`.
  Explicit `req.url === "/feed.js"` check only — not a general static
  directory server, to avoid adding path-traversal surface for one file.
- Added `public/feed.test.ts`: offline tests for `scoreClass`'s three
  boundaries and `renderLaunch`'s HTML output (mint/score/class, signal
  name/score/reasons, the no-signals case). Added a `requestHandler.test.ts`
  case for the new `/feed.js` route and updated its other cases for the
  new required `readFeedJs` dep.
- `package.json`'s `test` script only globbed `src` for `*.test.ts`;
  changed `find src -name` to `find src public -name` so the new
  `public/feed.test.ts` actually runs under `npm test` (confirmed it
  wasn't picked up before this change, then was after).
- Smoke-tested the real server end to end (`PORT=8799 timeout 8 node
  --import tsx src/server.ts` in the background, `curl` against `/`,
  `/feed.js`, `/api/feed`): all three returned the expected status/body.
  Killed the process and removed the temp log afterward.

### Works
- `npm run typecheck` and `npm run build` clean in `/rug-radar`.
- `npm test`: 209/209 passing (202 prior + 7 new), all offline, ~2.6s.
- Live feed page's rendering logic now has direct test coverage for the
  first time; manually confirmed the real server serves `/feed.js` and
  `index.html`'s import of it works.
- `git status`/`ps aux` clean after finishing — only the files this
  session touched changed; no stray files, no leftover process.

### Next
- `public/feed.js` is plain untyped JS by design (served to the browser
  with no build step, matching how `index.html` already worked) — don't
  "fix" this by moving it back under `tsc`'s `src` rootDir; that would
  require a build step before `npm run dev` could serve it, which it
  doesn't need today.
- `RESCORE_DELAY_MS` (60s, 14 live samples as of session 73) and
  `findFundingSource`'s ~2% unknown rate (session 39) are unchanged —
  still not a priority on their own.
- The scoring endpoint's rate-limit ceiling is unchanged (sessions 20-26,
  61, 68, 69, 71) — per session 69/71, further live checks of that exact
  thing have diminishing value without a new angle.
- All five TASK.md steps remain functionally complete. A fresh
  correctness review (this session, scoped to previously-unreviewed
  modules) again found nothing — future sessions should keep looking for
  genuinely new angles (as this session did) rather than re-running the
  same review or the same live probe for its own sake.


## Session 76 — 2026-10-18

### Done
- Re-verified the repo first: `npm install`, 209/209 tests, clean
  typecheck/build, `git status` clean before starting.
- Spawned an `Explore` agent for a fresh angle, explicitly told not to
  repeat prior general correctness re-reads, live rate-limit probes, or
  README's already-documented "Known limitations." It raised three leads:
  (1) test-count disparity between `src/signals/*.test.ts` and
  `src/data/*.test.ts`, (2) a theoretical `onScored` double-fire via
  `watcherOnLaunch.ts`/`feed.ts`, (3) a logging nit in `discovery.ts`.
- Checked each by hand. (2) turns out not reachable in production: both
  discovery paths always share one `ScoringInFlight` (wired in
  `server.ts`), which exclusively claims a mint before either path's first
  RPC call for it, so the same mint can never be mid-score on two paths at
  once — the scenario only arises if a caller omits `scoringInFlight`,
  which only unit tests do, not `server.ts`. (3) is a cosmetic suggestion,
  not a bug. (1) is comparing two different kinds of module (pure scoring
  logic vs. RPC-fetch logic) so raw line-count isn't a fair signal — but
  looking at the *scoring* modules specifically turned up a real, narrow
  gap: each of the four signal scorers (`src/signals/{liquidity,
  holderConcentration,deployerHistory,bundledBuys}.ts`) has 2-3 risk-band
  thresholds (e.g. `>= 0.5`, `>= 0.3`), and boundary-value tests for those
  exact thresholds were present for *some* thresholds in some files but
  missing for others — an inconsistency, not something any single prior
  session had set out to audit across all four at once.
- Added the missing boundary tests, matching the existing "boundary: ..."
  naming convention (already used in `liquidity.test.ts` and
  `deployerHistory.test.ts`):
  - `liquidity.test.ts`: exactly 15 SOL (the moderate-liquidity threshold).
  - `holderConcentration.test.ts`: exactly 50% and exactly 30% share.
  - `deployerHistory.test.ts`: exactly 80% dead, and exactly
    `MIN_HISTORY_FOR_PATTERN` (3) prior launches — confirming 3 is *not*
    thin-capped (contrast with the existing 2-launch capped case).
  - `bundledBuys.test.ts`: a buy exactly at the window edge (300s, the
    `<=` boundary) still counts as early; exactly 50% and exactly 30%
    share.
- Ran the full suite after each file's edits, not just at the end.

### Works
- `npm run typecheck` and `npm run build` clean in `/rug-radar`.
- `npm test`: 217/217 passing (209 prior + 8 new boundary tests), all
  offline, ~3.8s.
- Every risk-band threshold across all four signal scorers now has an
  exact-boundary test, not just some of them.

### Next
- The `Explore` agent's `onScored`/`ScoringInFlight` lead (see "Done")
  isn't a real bug given current `server.ts` wiring, but if a future
  session ever adds a third discovery path or a caller that skips
  `scoringInFlight`, re-check whether `watcherOnLaunch.ts`/`poller.ts`'s
  `if (feed.has(launch.mint)) onScored?.(launch);` check after
  `feed.add()` can still fire for a mint *this* call didn't actually add
  (currently prevented only by `ScoringInFlight` always being shared, not
  by anything in `feed.ts`/`watcherOnLaunch.ts` themselves).
- All five TASK.md steps remain functionally complete. Everything noted
  in sessions 69-75 (rate-limit ceiling, `RESCORE_DELAY_MS`,
  `findFundingSource`'s ~2% unknown rate) is unchanged and still not a
  priority on its own. Keep favoring genuinely new angles — this session's
  cross-module boundary-test audit is an example of the kind of angle
  that's still available even after 75 "no bugs found" reviews.


## Session 77 — 2026-10-19

### Done
- Re-verified the repo first: `npm install`, 217/217 tests, clean
  typecheck/build, `git status` clean before starting.
- Spawned an `Explore` agent for a fresh angle on the data-layer/discovery
  modules not already covered by sessions 75-76's general re-reads. Its
  two leads (a README/`DEFAULT_LIMIT` "drift" in `discovery.ts`, and a
  missing underflow guard in `scoringGate.ts`'s `release()`) both turned
  out to be false positives on manual verification: the discovery-limit
  constant it flagged is unrelated to the per-signal `signatureLimit`
  values the README actually documents (those match exactly, 20 and 25),
  and every current call site pairs `release()` with a prior successful
  `tryAcquire()`, so the "guard" would be dead defensive code for a
  scenario that can't happen today.
- Kept looking myself and found a real one in `src/base58.ts`:
  `base58Decode` returns one spurious extra zero byte whenever the input
  is composed entirely of `"1"` characters (i.e. decodes to all zero
  bytes with no other digits) — confirmed live with `node --import tsx`:
  `base58Decode("1")` returned 2 bytes instead of 1, and
  `base58Decode("11111111111111111111111111111111")` (the Solana System
  Program address, 32 "1"s) returned 33 bytes instead of 32. Root cause:
  the function seeds its big-number accumulator with `[0]` to handle the
  normal case, but when every character is a leading "1" the digit-processing
  loop never runs, so that seed byte gets emitted as if it were a real
  decoded digit on top of the leading zeros already accounted for.
  `base58Encode` already has an explicit workaround for the same seed
  artifact (the "trim a possible extra leading 1" comment) but `decode`
  had no equivalent. `base58.test.ts` had a tell: it tested
  `base58Encode(32 zero bytes) → "111...1"` but never round-tripped that
  exact address back through `decode`, and the separate round-trip test
  listed four other real program addresses, none starting with "1" (so
  none would have exposed this).
- Checked where this is actually reachable: `base58Decode` is only called
  from `src/pumpfun.ts`'s `decodeCreateInstruction`/`decodeTradeInstruction`,
  decoding instruction *data* (not the account addresses, which arrive
  pre-decoded as strings) — and every real discriminator
  (`CREATE_DISCRIMINATOR`, `BUY_DISCRIMINATOR`, etc.) starts with a nonzero
  byte, so no currently-possible instruction-data input triggers this bug
  today. It's still a real, verified correctness bug in a general-purpose,
  tested utility module that `base58.ts`'s own header comment says is for
  "Solana addresses and account data fields" generally — the System
  Program address is about as common a Solana address as exists, so it's
  worth fixing regardless of today's narrow call sites.
- Fixed `base58Decode` with an early return when `leadingZeros === text.length`
  (nothing but leading-zero characters, including the empty string),
  returning exactly that many zero bytes instead of falling through to the
  seed-byte path. Added three tests to `base58.test.ts`: the System Program
  address round-trips to exactly 32 zero bytes, `base58Decode("1")` is a
  single zero byte (not two), and `base58Decode("")` is empty (not one
  byte) — this last case was also wrong before the fix, same root cause.

### Works
- `npm run typecheck` and `npm run build` clean in `/rug-radar`.
- `npm test`: 220/220 passing (217 prior + 3 new), all offline, ~3.9s.
- `base58Decode`/`base58Encode` now round-trip correctly for the
  all-zero-byte case, including the Solana System Program address.

### Next
- The two `Explore`-agent leads from this session (discovery.ts limit
  "drift", scoringGate.ts release() guard) were checked and are not real —
  don't re-raise them without new evidence.
- `base58Decode`'s fixed case (all-leading-"1" input) isn't reachable from
  any current call site (`pumpfun.ts`'s two callers only ever decode
  instruction data, which always starts with a nonzero discriminator byte)
  — this was a latent correctness fix in a shared utility, not a live-bug
  fix for an observed failure. If a future session adds a caller that
  decodes raw account addresses through `base58Decode` (rather than using
  the pre-decoded address strings already in `accounts[]`), this is now
  safe to rely on.
- `RESCORE_DELAY_MS` (60s, 14 live samples as of session 73) and
  `findFundingSource`'s ~2% unknown rate (session 39) are unchanged —
  still not a priority on their own.
- The scoring endpoint's rate-limit ceiling is unchanged (sessions 20-26,
  61, 68, 69, 71) — per session 69/71, further live checks of that exact
  thing have diminishing value without a new angle.
- All five TASK.md steps remain functionally complete. Keep favoring
  genuinely new angles over re-running prior reviews — this session's
  base58 edge case is an example of one still being findable after 76
  "no bugs found" sessions.

## Session 78 — 2026-10-19

### Done
- Re-verified the repo first: `npm install`, 220/220 tests, clean
  typecheck/build, `git status` clean before starting.
- Looked for an angle not covered by sessions 69-77's repeated "core
  modules" sweeps (which had settled on `pipeline.ts`, `scorer.ts`,
  `deployerIndex.ts`, `knownAccounts.ts` as reviewed-clean). Manually
  re-read those four plus `public/feed.js`'s unescaped-HTML rendering
  (safe: `reasons` strings are all built from numeric labels, never raw
  on-chain metadata like a token name, and `launch.mint` is a decoded
  base58 pubkey — no XSS angle there) before landing on
  `src/signals/bundledBuys.ts`, which hadn't had its share-ratio math
  itself re-derived from scratch since session 76's audit only added
  boundary tests at the existing thresholds.
- Found a real bug: `scoreBundledBuys`'s share calculation divided
  `largestCount` (a count of *distinct buyers* in the largest funding
  bundle, via a `Set`) by `early.length` (a count of *buy events*, not
  distinct buyers). Any wallet in the bundle that bought more than once
  inside the early window inflated the denominator without inflating the
  numerator, diluting the computed share — confirmed live with
  `node --import tsx`: 4 distinct buyers (A, B, C, D) where A and B share
  one funding source (a true 2-of-4 = 50% bundle, which should score 90,
  "high risk") scored only 25 ("low risk") once buyer A was given 5 early
  buy events instead of 1, because the denominator became 8 (buy events)
  instead of 4 (buyers). The emitted reason text was also wrong in the
  same way ("2 of 8 early buyers" when there were only 4 early buyers).
  This isn't just a cosmetic miscount: it's a way for a real bundler to
  defeat this exact detector — split one bundled wallet's early buy into
  several smaller early buys and the signal's own share math reports a
  lower, safer-looking number for the same underlying bundle.
- Fixed by computing `uniqueBuyerCount = new Set(early.map(b => b.buyer)).size`
  once and using it everywhere `early.length` previously stood in for
  "number of early buyers" (the share denominator, the label, and the
  "no common funding source among N early buyer(s)" message) — matching
  the units `largestCount` was already using. Added a test reproducing
  the exact scenario above (one buyer with 5 early buy events alongside 3
  single-buy buyers) asserting the fixed 2-of-4 = 50% outcome.
- Ran the full suite after the fix, not just at the end.

### Works
- `npm run typecheck` and `npm run build` clean in `/rug-radar`.
- `npm test`: 221/221 passing (220 prior + 1 new), all offline, ~3.9s.
- `scoreBundledBuys` now measures share as distinct-buyers-in-bundle over
  distinct-early-buyers, consistent in both numerator and denominator;
  repeat early buys by one wallet in the bundle no longer dilute its own
  detected share.

### Next
- This bug predates session 78 (present since the signal was first
  written with the `Set`-based bundle-size count) and was reachable any
  time a bundled wallet made more than one early buy — worth noting in
  case a future session wants to check whether any currently-tracked live
  launch's past `bundled-buys` score changes meaningfully now that it's
  fixed (no live check was run this session; the fix was verified with
  synthetic data only, per the project's offline-test rule).
- `RESCORE_DELAY_MS` (60s, 14 live samples as of session 73),
  `findFundingSource`'s ~2% unknown rate (session 39), and the scoring
  endpoint's rate-limit ceiling (sessions 20-26, 61, 68, 69, 71) are all
  unchanged — still not a priority on their own.
- All five TASK.md steps remain functionally complete. This session is a
  reminder that "no bugs found" sweeps of the same files can still miss a
  bug in math that wasn't re-derived from first principles — re-deriving
  a formula's units (what each term actually counts) found this one where
  reading the code for plausibility hadn't.

## Session 79 — 2026-10-19

### Done
- Re-verified the repo first: `npm install`, 221/221 tests, clean
  typecheck/build, `git status` clean before starting.
- Read through the signal scorers (`liquidity.ts`, `holderConcentration.ts`,
  `deployerHistory.ts`, `bundledBuys.ts`) re-deriving each one's share/ratio
  math from scratch (same technique that found session 78's bug) — all four
  check out: numerator and denominator consistently count the same unit in
  each.
- Also re-read `pumpfun.ts`'s decoders, `balanceIndex.ts`, `deployerIndex.ts`,
  `pipeline.ts`, `scorer.ts`, `feed.ts`, `rescore.ts`, `holderRescore.ts`,
  `scoringGate.ts`, `scoringInFlight.ts`, `rpc.ts` (including its
  `RequestPacer`/semaphore `acquireSlot`/`releaseSlot` logic) and `data/*.ts` —
  no new issues; these match prior sessions' "reviewed clean" conclusions.
- Found a real bug in `src/wsDiscovery.ts`'s `trackMint`/`untrackMint` pair:
  if `untrackMint(mint)` is called after `trackMint`'s `logsSubscribe`
  request was sent but *before* its ack arrives, `untrackMint` has no
  subscription id yet to send `logsUnsubscribe` for (only
  `subscriptionIdByMint` is checked, and it's empty at that point) — it could
  only remove the mint from `trackedMints`. The ack handler
  (`handleMessage`'s `isSubscribeAck` branch) didn't check whether the mint
  was still tracked before processing a late "mint"-type ack: it
  unconditionally added the subscription into `mintSubscriptions` /
  `subscriptionIdByMint`, resurrecting a mint the caller had explicitly
  untracked. Confirmed live with a throwaway probe script (deleted before
  finishing, same habit as session 34's `tmp-probe-rescore.ts`): trackMint →
  untrackMint (before the ack) → the late ack arrives → a trade notification
  on that subscription still called `onTrade` and triggered a
  `getTransaction` call for a mint that was supposed to be untracked, and no
  `logsUnsubscribe` was ever sent, leaving the stray subscription open
  server-side for the rest of that connection.
- Checked reachability: the only current caller is `holderRescore.ts`,
  which calls `untrackMint` either after `RESCORE_DELAY_MS` (60s) or after an
  RPC round-trip — both far longer than a websocket ack normally takes, so
  this isn't expected to fire under normal conditions today. But unlike
  session 77's base58 case, the trigger here is exactly the kind of
  "ack arrives slower than usual" condition this whole project exists to
  handle (a congested/rate-limited public endpoint), so it's a real risk,
  not just a hypothetical one — and it's a correctness bug in the class's
  own public contract (`untrackMint` is documented as stopping further
  `onTrade` calls for a mint) regardless of today's one caller's timing.
- Fixed in `src/wsDiscovery.ts`'s ack handler: a "mint"-type ack is only
  applied (added to `mintSubscriptions`/`subscriptionIdByMint`) if
  `trackedMints.has(pending.mint)` is still true. If the mint was untracked
  in the meantime, the handler now sends `logsUnsubscribe` for the
  newly-learned subscription id immediately instead of silently dropping it
  — closing both the stray-subscription leak and the resurrected-routing bug
  in one place. Scoped to this one race (untrack-then-late-ack, no retrack in
  between); a rapid untrack-then-retrack of the exact same mint before the
  ack arrives is a narrower case not exercised by any current caller and
  wasn't addressed here.
- Added a regression test to `wsDiscovery.test.ts` reproducing the exact
  sequence (track → untrack before ack → late ack arrives → trade
  notification on that subscription), asserting both that `logsUnsubscribe`
  is sent once the late ack lands and that no `onTrade` fires. Verified the
  test actually catches the bug: reverted the fix locally, confirmed the new
  test fails (no `logsUnsubscribe` ever sent), then restored the fix and
  confirmed it passes.
- Ran the full suite after the fix, not just at the end.

### Works
- `npm run typecheck` and `npm run build` clean in `/rug-radar`.
- `npm test`: 222/222 passing (221 prior + 1 new), all offline, ~4s.
- `untrackMint` now reliably stops routing for a mint even if called before
  its subscribe ack arrives, and the stray subscription is unsubscribed as
  soon as its id becomes known instead of leaking for the rest of the
  connection.

### Next
- The narrower untrack-then-retrack-the-same-mint-before-the-ack case
  (mentioned in "Done") isn't handled and isn't exercised by
  `holderRescore.ts`'s current usage (it never retracks a mint it just
  untracked) — would need per-request staleness tracking (e.g. the latest
  pending request id per mint) if a future caller ever does that.
- `RESCORE_DELAY_MS` (60s, 14 live samples as of session 73),
  `findFundingSource`'s ~2% unknown rate (session 39), and the scoring
  endpoint's rate-limit ceiling (sessions 20-26, 61, 68, 69, 71) are all
  unchanged — still not a priority on their own.
- All five TASK.md steps remain functionally complete. Another reminder
  (after session 78's share-math bug) that re-deriving a module's actual
  state machine/invariants by hand — not just reading for plausibility —
  keeps finding real bugs well past 78 prior "looks fine" sessions; worth
  applying the same treatment to modules not yet done this way (e.g.
  `discovery.ts`'s cursor/backstop logic, `server.ts`'s wiring as a whole)
  in a future session.

## Session 80 — 2026-10-20

### Done
- Re-verified the repo first: `npm install`, 222/222 tests, clean
  typecheck/build, `git status` clean before starting.
- Took up session 79's "next" pointer: re-derived `discovery.ts`'s
  cursor/backstop logic from scratch, the one module flagged as not yet
  given that treatment.
- Found a real bug in `findNewLaunches`'s watermark comparison:
  `sig.blockTime <= sinceBlockTime` treats the cursor as a *signature*
  boundary, but it's only a *blockTime* (1-second resolution) value, and
  pump.fun's firehose routinely puts multiple creates in the same
  wall-clock second. Confirmed live with a throwaway probe script (deleted
  before finishing, same habit as sessions 34/79): poll 1 sees only sigA at
  blockTime T and sets the watermark to T; poll 2 sees sigB — a genuinely
  new signature, never seen before — also at blockTime T, and the old `<=`
  excluded it. Because the watermark only ever moves forward, sigB's launch
  was lost forever, not just delayed a poll.
- Fixed by changing the comparison to `sig.blockTime < sinceBlockTime` in
  `src/discovery.ts`, so a signature exactly at the watermark is scanned
  again instead of skipped. Checked this is safe, not just "less wrong":
  `poller.ts`'s `pollOnce` already calls `feed.has(launch.mint)` before
  spending any scoring RPC call, so re-resolving an already-seen signature
  at the boundary costs at most one redundant `getTransaction` call against
  the discovery RPC (already the high-volume side of this service's RPC
  use) for one extra poll, not a duplicate score or a correctness issue.
- Added two regression tests to `discovery.test.ts`: one confirming a
  signature exactly at the watermark is now included, and one reproducing
  the exact two-poll scenario above (sigA sets the watermark, sigB shares
  its blockTime and is only visible starting the next poll). Verified both
  catch the bug: temporarily reverted the fix, confirmed both new tests
  fail, restored the fix and confirmed all pass. Updated the one existing
  test that encoded the old (buggy) exact-watermark-is-excluded behavior as
  intentional, since that was the bug itself, not a case worth preserving.
- Documented the fix in README.md's "Live feed" section alongside the
  other watermark/backstop notes, matching how sessions 50-52's fixes there
  are written up.
- Ran the full suite after the fix, not just at the end.

### Works
- `npm run typecheck` and `npm run build` clean in `/rug-radar`.
- `npm test`: 224/224 passing (222 prior + 2 new), all offline, ~3.1s.
- `findNewLaunches` no longer permanently drops a launch whose signature
  happens to share the exact same blockTime second as the current
  watermark.

### Next
- `server.ts`'s wiring as a whole (session 79's other flagged target) still
  hasn't had this same from-scratch re-derivation treatment.
- The narrower untrack-then-retrack-the-same-mint-before-the-ack case
  (session 79), `RESCORE_DELAY_MS` (60s, 14 live samples as of session 73),
  `findFundingSource`'s ~2% unknown rate (session 39), and the scoring
  endpoint's rate-limit ceiling (sessions 20-26, 61, 68, 69, 71) are all
  unchanged — still not a priority on their own.
- All five TASK.md steps remain functionally complete. Worth noting for a
  future session: this bug's root cause (treating a 1-second-resolution
  timestamp as if it were a unique signature identity) is a pattern worth
  checking for elsewhere any time a cursor/watermark is built from
  `blockTime` rather than a signature or slot.

## Session 81 — 2026-10-20

### Done
- Re-verified the repo first: `npm install`, 224/224 tests, clean
  typecheck/build, `git status` clean before starting.
- Took up session 80's "next" pointer: gave `server.ts`'s wiring as a whole
  the same from-scratch re-derivation treatment discovery.ts got, rather than
  another general re-read. Traced every shared-state object server.ts wires
  between the websocket watcher and backstop poller (`deployerIndex`,
  `scoringGate`, `scoringInFlight`, `balanceIndex`, the shared `scoringPacer`)
  and re-derived each one's correctness from how it's actually used, not just
  its comments.
- Found a real bug in how `server.ts` drives `poller.ts`: `setInterval(poll,
  POLL_INTERVAL_MS)` fires every 15s on schedule regardless of whether the
  previous tick's `pollOnce` promise has resolved, since `poll()` fires
  `pollOnce(...).catch(...)` without awaiting it. `pollOnce` itself reads
  `state.sinceBlockTime` before its own `findNewLaunches` call and writes
  `state.sinceBlockTime` after — with two overlapping calls sharing the same
  `PollState` object, the call dispatched *first* can still finish *last*
  (its `findNewLaunches` resolve-with-retry loop, or its own sequential
  per-launch scoring, can easily run past 15s), and whichever call's write
  lands last wins, including the first call's now-stale, older
  `newestBlockTime` snapshot. That regresses the watermark backwards until
  the next poll happens to catch back up — a real correctness bug, not just
  wasted RPC budget, and the same shape of bug session 80 found in
  discovery.ts (a shared mutable cursor raced by two callers), just one layer
  up in the wiring that connects pollOnce to setInterval instead of inside
  pollOnce's own logic.
- Confirmed this wasn't already known and dismissed: session 18 noted
  `pollOnce` "awaits the whole findNewLaunches call before the next interval
  fires, so a worst-case retry chain would delay the next scheduled poll
  rather than overlap it" — that reasoning doesn't hold, since `setInterval`
  has no visibility into whether `poll()`'s internal, unawaited promise has
  settled; it only cares that the synchronous `poll()` function returned.
  No later session revisited that assumption or added a guard.
- Verified live with a throwaway offline probe (deleted before finishing,
  same habit as sessions 34/79/80): two `pollOnce` calls sharing one
  `PollState`, with controlled (deferred) promise resolution so the first
  call's `getSignaturesForAddress` resolves after the second call's — the
  shared state's `sinceBlockTime` landed at the second call's (newer) value
  first, then regressed back to the first call's (older) value once it
  finally resolved. Reproduced the exact race on the first try.
- Fixed in `src/poller.ts`: added an `inFlight?: boolean` field to
  `PollState`, checked at the very top of `pollOnce` (before its first
  `await`) and set/cleared around the existing body in a `try`/`finally`. An
  overlapping call now returns immediately instead of racing — same "drop
  beats queue" choice already used by `ScoringGate`, and safe for the same
  reason: this poller is only ever the backstop to the websocket watcher, so
  skipping one tick's worth of discovery costs nothing a healthy socket
  connection wouldn't already cover.
- Added two regression tests to `poller.test.ts`: one reproducing the
  overlap directly (a controllable `discoveryRpc` whose
  `getSignaturesForAddress` never resolves on its own, proving the second
  concurrent call returns immediately without a second RPC call or touching
  the watermark, then resolving the first call and confirming its own result
  still lands correctly) and one confirming the guard clears afterward so a
  later, non-overlapping poll still runs normally. Verified both catch the
  bug: temporarily stashed the fix (`git stash` on `poller.ts` only), reran
  `poller.test.ts`, confirmed the new tests hang/cancel (the second call ran
  concurrently and got stuck waiting on a promise the first call's own flow
  had already claimed) instead of failing fast — a clear sign of the same
  unguarded race the probe found — then restored the fix and confirmed all
  11 tests in that file pass in under a second.
- Documented the fix in README.md right after session 80's watermark-boundary
  writeup (same section, same style), explaining the race, how it was
  confirmed, and why dropping the overlapping tick is the right fix.
- Ran the full suite after the fix, not just at the end. Checked `git
  status` after cleanup: only `src/poller.ts`, `src/poller.test.ts`,
  README.md, and PROGRESS.md changed — no stray files, no leftover probe
  script, no `.env`.

### Works
- `npm run typecheck` and `npm run build` clean in `/rug-radar`.
- `npm test`: 226/226 passing (224 prior + 2 new), all offline, ~2.6s.
- `pollOnce` no longer lets an overlapping call (the next `setInterval` tick
  firing while a slow prior call is still resolving) race and potentially
  regress the backstop poller's `sinceBlockTime` watermark.

### Next
- `server.ts`'s literal module-level wiring (constructing the RPC clients,
  the HTTP server, `watcher.start()`/`poll()`/`setInterval`) itself has no
  behavior of its own left untested now that this session's fix lives in
  `poller.ts` — same "glue code wrapping already-tested pieces" state prior
  sessions (59-61) found, just with one more real bug fixed out of that glue
  along the way.
- Worth a similar check someday for `wsDiscovery.ts`'s own idle-watchdog
  `setInterval` (`startIdleWatchdog`) and reconnect scheduling — different
  shape (scoped to one connection via a closure, not a shared mutable
  cursor), but the same family of "does a fixed-interval timer firing
  without checking in-flight state cause a race" question this session asked
  about `poller.ts`.
- The untracked-then-retracked-the-same-mint-before-the-ack case (session
  79), `RESCORE_DELAY_MS` (60s, 14 live samples as of session 73),
  `findFundingSource`'s ~2% unknown rate (session 39), and the scoring
  endpoint's rate-limit ceiling (sessions 20-26, 61, 68, 69, 71) are all
  unchanged — still not a priority on their own.

## Session 82 — 2026-10-20

### Done
- Re-verified the repo first: `npm install`, 226/226 tests, clean
  typecheck/build, `git status` clean before starting.
- Took up session 81's top "next" pointer: checked `wsDiscovery.ts`'s own
  idle-watchdog `setInterval` and reconnect scheduling for the same "fixed
  interval timer firing without checking in-flight state" race family that
  turned out to be real in `poller.ts`. Traced both from scratch:
  - The idle watchdog (`startIdleWatchdog`) captures the `ws` it was started
    for in its own closure and checks `this.ws !== ws` on every tick before
    acting, so a stale watchdog left over from a superseded connection no-ops
    and stops rescheduling itself instead of closing the *new* connection —
    already the same guard shape session 81 added to `poller.ts`, just via
    closure capture instead of a boolean flag on shared state.
  - Reconnect scheduling (`scheduleReconnect`/`connect`) only ever has one
    chain active at a time: `connect()` is called once from `start()` and
    otherwise only from `onclose` (which fires once per socket) or a
    synchronous `wsFactory` failure — there is no second path that can call
    `connect()` while one is already pending, so two overlapping connection
    attempts racing shared state (the failure mode in `poller.ts`) isn't
    reachable here.
  - Confirmed both conclusions against the existing test suite
    (`wsDiscovery.test.ts` already has dedicated tests for "forces a
    reconnect when the program subscription goes idle past the timeout",
    "does not force a reconnect when a program notification arrived within
    the idle timeout", and "clears the idle watchdog on stop()") rather than
    just reading the code — this area already got the regression coverage
    this project usually only adds after finding a live bug.
  - Conclusion: unlike `poller.ts`'s `PollState.sinceBlockTime`, this module
    doesn't share a mutable cursor across overlapping async calls — the
    per-connection state that matters (`lastProgramActivityAt`,
    subscription bookkeeping) is reset in `onopen` and guarded by identity
    checks, so this specific pointer is clean. No code change from this
    check alone.
- Used the same "two overlapping async callers racing a shared mutable
  field" lens on the other shared-state objects `server.ts` wires between
  the two discovery paths, to see if the same bug shape exists anywhere else
  undiscovered: `deployerIndex.ts` (`DeployerIndex.record`/`getPriorLaunches`),
  `balanceIndex.ts` (`BalanceIndex.recordTrade`/`getHolders`),
  `scoringGate.ts`, `scoringInFlight.ts`, and `rpc.ts`'s `RequestPacer.reserve`/
  `SolanaRpcClient.acquireSlot`/`releaseSlot`. All five do their
  read-then-write on the shared field in a single synchronous section with no
  `await` in between (or, for `RequestPacer`, chain the promise itself rather
  than reading a timestamp before awaiting), so there's no gap for a second
  concurrent caller to interleave into — the class of bug session 81 found
  needs an `await` between reading and writing the shared field, and none of
  these five have one. No new bug found.
- Ran the full suite again after this review pass (no files changed, so this
  just reconfirms the baseline): still 226/226.

### Works
- Everything session 81 left working still works: `npm run typecheck` and
  `npm run build` clean, `npm test` 226/226, all offline.
- No regressions, no code changes this session — this was a verification
  pass over session 81's "next" pointer plus adjacent shared-state code, not
  a fix.

### Next
- `wsDiscovery.ts`'s idle-watchdog/reconnect scheduling and the five
  shared-state objects checked this session are now off the list — reviewed
  with the specific "overlapping async callers race a shared field" lens,
  not just a general read-through.
- `server.ts`'s literal module-level wiring remains "glue code wrapping
  already-tested pieces" per sessions 59-61/81 — still no behavior of its
  own left to test.
- The untracked-then-retracked-the-same-mint-before-the-ack case (session
  79, confirmed this session to still not be reachable from
  `holderRescore.ts`, the only current caller — it calls `trackMint` once
  per launch and `untrackMint` once, never retracking the same mint),
  `RESCORE_DELAY_MS` (60s, 14 live samples as of session 73),
  `findFundingSource`'s ~2% unknown rate (session 39), and the scoring
  endpoint's rate-limit ceiling (sessions 20-26, 61, 68, 69, 71) are all
  unchanged — still not a priority on their own.
- With the obvious race-condition angle now checked across the main shared
  mutable state, a future session's next from-scratch pass may need to pick
  a different lens (e.g. re-deriving a module's math/decoding logic, like
  sessions 77-79 did) rather than another concurrency sweep, since that
  angle is close to exhausted for now.
- All five TASK.md steps remain functionally complete.

## Session 83 — 2026-10-20

### Done
- Re-verified the repo first: `npm install` (fresh sandbox, `node_modules`
  wasn't present yet), 226/226 tests, clean typecheck/build, `git status`
  clean before starting.
- Took up session 82's pointer to switch lenses (math/decoding re-derivation
  instead of another concurrency sweep). Re-derived the holder-concentration
  data path end to end, from scratch, since `BalanceIndex`/`rescore.ts` hadn't
  had that specific treatment before (sessions 78-79's re-derivation pass
  covered the four signal scorers' own share/ratio math, not the supporting
  data layer that feeds them):
  - `balanceIndex.ts`'s `recordTrade`/`getHolders`: buy/sell delta accounting,
    zero-clamping, FIFO eviction, and the positive-balance/exclusion filter
    in `getHolders` — all correct, units consistent throughout (raw token
    base units).
  - Traced the unit chain across the two different `totalSupply` sources
    `scoreHolderConcentration` can be called with: `data/holderConcentration.ts`
    (`getTokenSupply`/`getTokenLargestAccounts`, both already in raw base
    units per the RPC) and `rescore.ts` (`curve.tokenTotalSupply` from
    `pumpfun.ts`'s `decodeBondingCurve`). Cross-checked against
    `decodeTradeInstruction`'s own comment confirming its `amount` arg is
    "the token amount traded, in the mint's raw base units" — same units
    `BalanceIndex.recordTrade` accumulates and the same units
    `tokenTotalSupply` is read in, so no scale mismatch between the two
    totalSupply sources or between trade amounts and total supply.
  - Re-derived `holderRescore.ts`'s dev-bundled-buy seeding
    (`if (launch.bundledBuy) balanceIndex.recordTrade(...)`): confirmed
    `discovery.ts`'s `resolveLaunchFromSignature` (which sets `bundledBuy`)
    is shared by both the polling path and `wsDiscovery.ts`'s real-time path
    per its own comment, so both discovery paths seed the index the same
    way — not a polling-only behavior that would silently differ for
    websocket-discovered launches.
  - Re-read `scorer.ts`'s weighted average and `feed.ts`'s `add`/`update`
    (in-place replace keyed by mint, no-op if aged out) once more against
    this specific call path (holder-concentration rescore replacing one
    signal in an existing feed entry) — both still correct, matching
    sessions 78-79's prior "reviewed clean" conclusion from the signal-math
    angle.
  - No logic bug found in any of the above.
- Did find one real but non-logic issue: `balanceIndex.ts`'s header comment
  said "Not wired into holderConcentration yet... deciding how/whether the
  signal should prefer this over the RPC call is a separate step" — stale.
  `rescore.ts`'s `rescoreHolderConcentrationFromIndex` (wired into the feed
  via `holderRescore.ts`/`server.ts`) has had `BalanceIndex.getHolders` as
  its holder source for a while; the "separate step" this comment describes
  as still-pending already happened. Fixed the comment to describe the
  current wiring instead of the pre-rescore.ts state.
- Also checked `data/bundledBuys.ts`'s `findTokenReceiver`/`findSolSender`
  (pre/post token and lamport balance diffing) and `findFundingSource`'s
  oldest-to-newest walk, and `data/holderConcentration.ts`'s
  `knownTotalSupply` short-circuit — all re-derived from scratch, all
  correct, no new issues.
- Ran the full suite again after the comment fix (no production logic
  changed): still 226/226.

### Works
- `npm run typecheck` and `npm run build` clean in `/rug-radar`.
- `npm test`: 226/226 passing, all offline, ~4.1s.
- `git status` clean except the one intended `balanceIndex.ts` comment edit.
- No behavior change this session — comment accuracy fix only.

### Next
- The holder-concentration data path (`balanceIndex.ts`, `rescore.ts`,
  `holderRescore.ts`'s bundled-buy seeding, the totalSupply unit chain) is
  now re-derived from scratch and checked clean — don't re-run this exact
  pass without new evidence.
- `data/bundledBuys.ts`'s balance-diffing helpers and `data/holderConcentration.ts`
  are also now re-derived and clean.
- Modules not yet given this specific "re-derive from scratch" treatment:
  `data/deployerHistory.ts`'s data-fetching logic (as opposed to
  `signals/deployerHistory.ts`'s score math, already checked session 79),
  `wsLogParser.ts`'s invoke-stack walk (last touched/refactored session
  30-31, not re-derived with this specific lens since), and `rpc.ts`'s
  response-parsing helpers (as opposed to its `RequestPacer`/concurrency
  logic, already checked session 82). A future session could pick one of
  these for the next from-scratch pass.
- `RESCORE_DELAY_MS` (60s, 14 live samples as of session 73),
  `findFundingSource`'s ~2% unknown rate (session 39), and the scoring
  endpoint's rate-limit ceiling (sessions 20-26, 61, 68, 69, 71) are all
  unchanged — still not a priority on their own.
- All five TASK.md steps remain functionally complete.

## Session 84 — 2026-10-20

### Done
- Re-verified the repo first: fresh `npm install`, 226/226 tests, clean
  typecheck/build, `git status` clean before starting.
- Took up session 83's pointer and gave `wsLogParser.ts`'s invoke-stack walk
  (`ownLogLines`, last touched/refactored sessions 30-31) the same
  "re-derive from scratch" treatment the data-layer modules got in session
  83, rather than another concurrency sweep.
- Found and fixed a real bug: `RETURN_RE` (`/^Program \S+ (success|failed)/`)
  and `INVOKE_RE` captured the token after `"Program "` with `\S+`, which
  doesn't distinguish a real frame-exit/invoke control line from a
  `"Program log: <msg>"` or `"Program data: <msg>"` line (Anchor's own
  `msg!()`/`emit!()` output) whose message text happens to start with the
  word `"success"` or `"failed"`. E.g. `"Program log: failed validation,
  retrying anyway"` matched `RETURN_RE` and popped the invoke stack as if
  pump.fun's own frame had just returned — any genuine
  `"Program log: Instruction: Create"` line logged afterward would then be
  silently dropped (stack top no longer the target program), meaning
  `wsDiscovery.ts`'s real-time path could miss a real launch and fall back
  only to the slower poller. Confirmed reachable with a standalone repro
  before touching any code, then wrote a regression test
  (`wsLogParser.test.ts`, "a Program log: line whose message happens to
  start with 'failed' or 'success' is not mistaken for a frame return")
  that failed against the old regexes (`null !== 'create'`).
  - Fix: real Solana program ids are base58 and never contain a colon,
    while the reserved line prefixes other than invoke/success/failed
    (`log:`, `data:`, `return:`) always do. Changed both regexes' token
    capture from `\S+` to `[^\s:]+`, which still matches real program ids
    but can no longer match `log:`/`data:`/`return:`.
  - Re-ran the full suite after the fix: 227/227 (226 + the new regression
    test), typecheck and build still clean.
- Re-derived the rest of the walk and both detectors against this same
  "could a program's own log *content* be mistaken for Solana's own control
  line format" lens: `INVOKE_RE`'s `$`-anchored `invoke [N]` match has no
  equivalent risk (a log message would need to be the exact literal text
  `"invoke [N]"` with nothing else on the line to collide, vs. `RETURN_RE`'s
  unanchored prefix match which only needed the message's *first word* to
  collide) — left as `[^\s:]+` for the same defense-in-depth reason, but
  this particular collision was already effectively closed by the `$`
  anchor. The `detectCreateInstruction`/`detectTradeInstruction` "last match
  wins" loops (if a program's own frame logs more than one instruction name
  across the transaction) were also checked: both current callers in
  `wsDiscovery.ts` only test the return value for null/non-null as a gate
  to decide whether to call `resolveTransactionFromSignature`/
  `resolveTradeFromSignature` — the actual decode happens from raw
  instruction bytes elsewhere, not from which variant string this detector
  returns — so "last wins" vs. "first wins" has no behavioral consequence
  for any current caller. Not a bug, just confirmed inert.

### Works
- `npm run typecheck` and `npm run build` clean in `/rug-radar`.
- `npm test`: 227/227 passing (one new regression test), all offline, ~2.6s.
- `git status`: two files touched, both intended
  (`src/wsLogParser.ts`, `src/wsLogParser.test.ts`).

### Next
- `wsLogParser.ts`'s invoke-stack walk is now re-derived from scratch and
  the one bug found this session is fixed with a regression test — don't
  re-run this exact pass without new evidence.
- Modules not yet given the "re-derive from scratch" lens:
  `data/deployerHistory.ts`'s data-fetching logic (as opposed to
  `signals/deployerHistory.ts`'s score math, already checked session 79)
  and `rpc.ts`'s response-parsing helpers (as opposed to its
  `RequestPacer`/concurrency logic, already checked session 82). A future
  session could pick one of these for the next from-scratch pass.
- `RESCORE_DELAY_MS` (60s, 14 live samples as of session 73),
  `findFundingSource`'s ~2% unknown rate (session 39), and the scoring
  endpoint's rate-limit ceiling (sessions 20-26, 61, 68, 69, 71) are all
  unchanged — still not a priority on their own.
- All five TASK.md steps remain functionally complete.

## Session 85 — 2026-10-21

### Done
- `node_modules` wasn't present at session start (fresh checkout) — ran
  `npm install` before anything else; that's a one-time environment step,
  not a code issue (typecheck/build/test all failed with "Cannot find name
  'Buffer'/'console'/'node:test'" etc. until installed, which is just
  `@types/node` missing, not a real type error).
- Took up session 84's pointer and gave `data/deployerHistory.ts`'s
  data-fetching logic (`fetchDeployerHistoryInput`, `findCreatedMint`,
  `wasMigrated`) the same "re-derive from scratch" treatment, reasoning
  through it independently rather than just re-reading the comments:
  - Walked the create-instruction scan against `rpc.ts`'s actual
    `getTransaction` encoding (`jsonParsed`): confirmed pump.fun instructions
    always come back as `PartiallyDecodedInstruction` (has `data`), never
    `KnownProgramInstruction` (has `parsed`), so the `"data" in ix` filter is
    sound and matches the identical pattern in `discovery.ts`'s
    `findCreateInstruction`/`findTradeInstruction`.
  - Cross-checked `deployer` identity end to end: `pipeline.ts` passes
    `launch.deployer`, which `discovery.ts` sets from `decoded.user` (the
    create instruction's `user` account) — the same field `findCreatedMint`
    compares against (`decoded.user === deployer`). No mismatch between
    "deployer" as used by the live discovery path and as used by this
    retroactive scan.
  - Checked `wasMigrated`'s `getAccountInfo` call: no `encoding` arg is
    passed, so it uses the client's `"base64"` default, returning
    `data: [string, string]` — matches what `decodeBondingCurve` expects
    (a base64 string), not the `jsonParsed`-shaped object. Correct.
  - Checked dedup math (`seenMints`, current mint seeded first, then
    scanned creates, then observed launches each checked against the
    running set) against all of the existing data-layer tests
    (`deployerHistory.test.ts`, 8 cases) — matches the "first wins"/no
    double-count behavior every test already asserts.
  - Considered "first match wins" in `findCreatedMint`'s instruction loop
    (same shape as `discovery.ts`): a transaction with two create
    instructions from the same deployer for two different mints would only
    count the first. Not reachable from a real pump.fun create (one
    `create`/`create_v2` call per transaction in practice) and, if it ever
    happened, is the same already-documented under-counting direction as
    the signature-limit tradeoff — not a new bug.
  - Also read through `rpc.ts`'s method wrappers
    (`getTokenSupply`/`getTokenLargestAccounts`/`getAccountInfo`/
    `getSignaturesForAddress`/`getTransaction`) against the public Solana
    JSON-RPC docs' actual result shapes: the `{ value }`-unwrapping methods
    and the two methods that return their result directly both match the
    documented shape for each method. No mismatch found.
  - Conclusion: no bug found in either module this pass (unlike session
    84's `wsLogParser.ts` pass, which did find one). Made no code changes —
    didn't want to invent a fix for a non-problem just to show activity.

### Works
- `npm run typecheck` and `npm run build` clean in `/rug-radar`.
- `npm test`: 227/227 passing, all offline, ~4.7s wall (first run after a
  fresh `npm install`, not re-measured warm).
- `git status`: clean, no files touched this session.

### Next
- Both modules session 84 flagged as not yet given the "re-derive from
  scratch" lens (`data/deployerHistory.ts`'s data-fetching logic and
  `rpc.ts`'s response-parsing helpers) are now checked clean — don't
  re-run this exact pass on either without new evidence.
- No from-scratch candidate list remains from prior sessions' notes. A
  future session should pick a different module (e.g. one of the other
  `data/*.ts` fetchers — `bundledBuys.ts`, `holderConcentration.ts`,
  `liquidity.ts`, `bondingCurve.ts` — none have had this specific
  "independently re-derive, don't just re-read the comments" treatment
  recorded yet) or fall back to the standing low-priority items below.
- `RESCORE_DELAY_MS` (60s, 14 live samples as of session 73),
  `findFundingSource`'s ~2% unknown rate (session 39), and the scoring
  endpoint's rate-limit ceiling (sessions 20-26, 61, 68, 69, 71) are all
  unchanged — still not a priority on their own.
- All five TASK.md steps remain functionally complete.

## Session 86 — 2026-10-21

### Done
- Fresh checkout again had no `node_modules` (same as session 85's start) —
  ran `npm install` before typecheck/build/test; this is a recurring
  per-session environment step, not a code issue.
- Finished the "re-derive from scratch" pass session 85 pointed at: the
  remaining `data/*.ts` fetchers that hadn't had it —
  `data/bundledBuys.ts`, `data/holderConcentration.ts`, `data/liquidity.ts`,
  `data/bondingCurve.ts`. Walked each independently against `rpc.ts`'s
  actual response shapes and the signal modules that consume them:
  - `bundledBuys.ts`: confirmed `knownBundledBuy` is pushed into `found`
    *before* `uniqueBuyers`/`fundingMap` are built, so the dev's own
    bundled buy gets a `fundedBy` lookup too, not just the scanned buys.
    Confirmed `findFundingSource`'s oldest-first walk and `findSolSender`'s
    largest-balance-decrease heuristic match their doc comments. No bug.
  - `holderConcentration.ts` / `liquidity.ts`: both trivial pass-throughs
    over `fetchBondingCurveAccount` / `rpc.ts` calls. No bug.
  - `bondingCurve.ts` / `decodeBondingCurve` (`pumpfun.ts`): this field
    layout was researched in session 3, *before* session 30 established
    the "parse the raw IDL JSON directly, never trust a summarized fetch"
    rule (which caught two fabricated discriminators). It had never been
    re-checked under that rule. Downloaded `idl/pump.json` directly with
    `curl` (not a summarizing fetch tool) and parsed the `BondingCurve`
    struct with `python3`'s `json` module: field order is
    `virtual_token_reserves, virtual_quote_reserves, real_token_reserves,
    real_quote_reserves, token_total_supply, complete (bool), creator
    (pubkey), is_mayhem_mode, ...` — exactly 5×u64 + 1×bool + 1×pubkey
    before the fields the code ignores. Matches `decodeBondingCurve`
    exactly. No bug.
  - Noteworthy nuance surfaced by reading the raw struct (not a bug):
    the account's reserve fields are now named generically
    `virtual_quote_reserves`/`real_quote_reserves`, not SOL-specific, and
    the struct also carries a `quote_mint` pubkey field — pump.fun's
    `Global` config has a `whitelisted_quote_mints` array (currently sized
    1) suggesting a single swappable quote mint rather than always-SOL.
    Checked whether this can affect what rug-radar actually decodes today:
    neither `create` nor `create_v2` (the only two instructions `pumpfun.ts`
    decodes, and the only ones `discovery.ts`/`wsDiscovery.ts` watch for)
    takes a `quote_mint` account or arg — both just pass `global` by
    account index, so whatever curve they create uses the Global account's
    *current* single whitelisted quote mint, whatever that is. Separately,
    the IDL's `CreateEvent` (emitted by these same two instructions) still
    carries both a SOL-specific `virtual_sol_reserves` field *and* the
    generic `virtual_quote_reserves` field side by side — i.e. even
    pump.fun's own event schema still treats SOL as the thing worth naming
    explicitly for coins created this way. Combined with many sessions of
    live sanity-checks (back to session 3) never showing reserve numbers
    at the wrong order of magnitude for SOL, there's no live evidence the
    currently-active whitelisted quote mint is anything but native SOL.
    Conclusion: not a live bug, so no code change (same reasoning as
    session 85 — didn't invent a fix for a non-problem). It is a real
    external-state risk, not a code risk: if pump.fun's admin ever
    switches the one whitelisted quote mint away from SOL, *all* future
    `create`/`create_v2` launches would silently be quoted in whatever that
    other mint is, and `liquidity.ts`'s `realSolReserves` (and the holder
    signal's supply math) would quietly misinterpret the units. Worth a
    live spot-check of the `Global` account's `whitelisted_quote_mints[0]`
    in some future session if there's ever reason to suspect it (e.g. a
    launch scoring with reserve numbers that look implausible); not worth
    building a defensive check against today, since nothing live suggests
    it's happened.

### Works
- `npm run typecheck`, `npm run build`: clean.
- `npm test`: 227/227 passing, offline, no source code changed this session.
- `git status` before this edit: clean (only this PROGRESS.md update).

### Next
- Every `data/*.ts` fetcher and `pumpfun.ts`'s decoders have now had the
  "re-derive from scratch, verify against the raw source" pass session 84
  started. No more from-scratch candidates queued from this effort — a
  future session should either pick a fresh angle (e.g. the `signals/*.ts`
  scoring logic itself, which hasn't had this specific treatment, vs. the
  data-fetching layer which now has) or fall back to the standing
  low-priority items below.
- Standing low-priority items unchanged: `RESCORE_DELAY_MS` (session 73),
  `findFundingSource`'s ~2% unknown rate (session 39), the scoring
  endpoint's rate-limit ceiling (sessions 20-26, 61, 68, 69, 71), and the
  speculative non-SOL-quote-mint risk noted above (no action needed unless
  live evidence appears).
- All five TASK.md steps remain functionally complete.

## Session 87 — 2026-10-21

### Done
- Fresh checkout again had no `node_modules` (same as sessions 85/86) —
  ran `npm install` before typecheck/build/test; recurring per-session
  environment step, not a code issue.
- Took up session 86's pointer: gave the `signals/*.ts` scoring logic the
  "re-derive from scratch" treatment (the data-fetching layer under
  `data/*.ts` had already been fully covered by sessions 84-86; the
  scoring math itself had not). Walked each module's thresholds and
  edge cases independently against its tests rather than just re-reading
  comments:
  - `signals/deployerHistory.ts`: thin-history cap (< 3 prior launches,
    capped at 40), and the two fixed-score bands (>= 80% dead -> 90,
    50-80% dead -> 55) vs. the continuous `round(deadShare * 100)` below
    50% — all boundary values (exactly 50%, exactly 80%, exactly 3 prior
    launches) checked by hand against `deployerHistory.test.ts`'s 9 cases
    and match.
  - `signals/bundledBuys.ts`: confirmed the denominator is distinct early
    *buyers* (a `Set`), not buy events, so a bundled wallet repeat-buying
    small amounts can't dilute its own detected share — matches both the
    code comment and the dedicated regression test for it. "Largest
    funding-source group wins" uses strict `>` (first-seen-wins on ties),
    but since the score only depends on the winning group's *size*, not
    which wallet source ties go to, a tie can't change the score. Same
    >= 50% / 30-50% / continuous-below-30% band shape as deployer-history,
    all boundaries checked against the 10 existing test cases and match.
  - `signals/holderConcentration.ts`: exclusion-then-sort-then-top-10
    order checked against `getTokenLargestAccounts`'s real shape (already
    sorted, but the code re-sorts anyway after filtering excluded
    addresses, which is correct since removing excluded accounts can
    change who's in the top 10). Same >= 50% / 30-50% / continuous bands.
    All 7 test cases match by hand.
  - `signals/liquidity.ts`: pure threshold ladder on real (non-virtual)
    SOL reserves, no proportional component — `complete` short-circuits to
    score 10 regardless of reserves. Boundary cases (exactly 5 SOL, exactly
    15 SOL) checked against the 6 existing tests and match.
  - `scorer.ts` (`combineSignals`): weighted average with
    liquidity/holder-concentration at weight 2, bundled-buys/
    deployer-history at weight 1, unknown names default to weight 1.
    Cross-checked against `pipeline.ts`'s `safeSignal` wrapper: a signal
    that throws is dropped (returns `null`, filtered out) before
    `combineSignals` ever sees it, so `totalWeight` is always computed
    only over signals actually present — a dropped signal can't silently
    zero-weight into the average, it's just absent from both sums. No
    way for `signals.length > 0` to reach `combineSignals` with
    `totalWeight === 0` (every name defaults to at least weight 1).
  - Conclusion: no bug found in any of the five modules this pass (same
    outcome as session 85 on the data layer's two previously-unchecked
    modules). Made no code changes.

### Works
- `npm run typecheck` and `npm run build`: clean.
- `npm test`: 227/227 passing, offline, no source code changed this session.
- `git status` before this edit: clean, only this PROGRESS.md update.

### Next
- Every signal-scoring module (`signals/*.ts` + `scorer.ts`) and every
  data-fetching module (`data/*.ts` + `pumpfun.ts`'s decoders, sessions
  84-86) has now had the "re-derive from scratch" pass. No from-scratch
  candidates remain among the core scoring/data modules — a future
  session should either pick a different angle entirely (e.g. the
  orchestration layer: `pipeline.ts`'s `Promise.all`/`safeSignal`
  failure handling, `poller.ts`, `wsDiscovery.ts`'s reconnect logic,
  or `rescore.ts`/`holderRescore.ts`'s retry scheduling — none have had
  this specific "independently re-derive" treatment recorded, as opposed
  to the ad-hoc checks they got when first written) or fall back to the
  standing low-priority items below.
- Standing low-priority items unchanged: `RESCORE_DELAY_MS` (session 73),
  `findFundingSource`'s ~2% unknown rate (session 39), the scoring
  endpoint's rate-limit ceiling (sessions 20-26, 61, 68, 69, 71), and the
  speculative non-SOL-quote-mint risk (session 86; no action needed
  unless live evidence appears).
- All five TASK.md steps remain functionally complete.

## Session 88 — 2026-10-21

### Done
- Fresh checkout again had no `node_modules` (same as sessions 85-87) — ran
  `npm install` before typecheck/build/test; recurring per-session
  environment step, not a code issue.
- Took up session 87's pointer: gave the orchestration layer the
  "re-derive from scratch" treatment. Walked each module independently
  against its tests rather than just re-reading comments:
  - `pipeline.ts`: traced the shared bonding-curve-fetch failure path by
    hand — when `getAccountInfo` throws, `curve` becomes `undefined`, and
    `holder-concentration` survives (its data fetcher falls back to a
    separate `getTokenSupply` call) while `liquidity` fails (its fetcher
    has no fallback, just re-calls `fetchBondingCurveAccount`, which fails
    again). This matches `pipeline.test.ts`'s "drops a signal" case exactly
    — confirmed by reading `data/holderConcentration.ts` and
    `data/liquidity.ts` side by side, not just trusting the test's
    expected names list. No bug.
  - `poller.ts`, `watcherOnLaunch.ts`: both discovery paths' guard ordering
    (`feed.has` -> `scoringInFlight.tryAcquire` -> `scoringGate.tryAcquire`
    -> score -> release both in `finally`) matches exactly between the two
    (poller.ts's backstop path and the websocket watcher's path), and the
    `PollState.inFlight` synchronous-check-before-first-await pattern is
    correct for preventing overlapping `pollOnce` calls on the same state.
    No bug.
  - `scoringGate.ts`, `scoringInFlight.ts`: trivial, correct as written.
  - `rescore.ts`, `holderRescore.ts`: confirmed `excludedAddresses: []`
    passed to `scoreHolderConcentration` in `rescore.ts` is correct, not a
    missing-exclusion bug — `balanceIndex.getHolders()` already filtered
    the bonding curve and known program accounts out *before* this point
    (checked `balanceIndex.ts`'s `getHolders` directly). Confirmed
    `holderRescore.ts`'s `.finally(() => watcher.untrackMint(...))` always
    runs after an early `if (!signal) return` inside `.then()` (Promise
    semantics), so no leaked mint subscription. No bug in either.
  - `wsDiscovery.ts`'s reconnect logic: found a real bug. `ws.onclose`
    didn't check that the closing socket was still `this.ws` before acting
    on it (unlike `startIdleWatchdog`'s interval callback, which already
    has this exact guard: `if (this.ws !== ws) { ... return; }`). A real
    WebSocket's close event fires asynchronously, so a `stop()` followed
    by a `start()` (both public methods, a legitimate restart sequence)
    can leave the first socket's close event to arrive *after* a second,
    healthy connection is already open. Without the guard, that stale
    close would mark the new connection as disconnected, stop its idle
    watchdog, and schedule a spurious extra reconnect — opening a third
    socket on top of the still-good second one.
  - Reproduced it first with a new test using the existing `FakeWebSocket`
    harness (`sleep` overridden to resolve immediately, same as the
    existing "reconnects and resubscribes" test, so `scheduleReconnect`'s
    `.then()` actually runs inside the test instead of waiting on a real
    1000ms timer): start -> open -> stop -> start -> open (second socket)
    -> manually fire the *first* socket's `onclose` again (simulating the
    late real-world close event) -> asserted only 2 sockets exist. This
    failed with `3 !== 2` on the pre-fix code, confirming the bug was
    live, not theoretical.
  - Fix: added the same `if (this.ws !== ws) return;` guard to the start
    of `ws.onclose` in `connect()`. Re-ran the new test: passes. Re-ran
    the full `wsDiscovery.test.ts` suite (22 tests) and the full repo
    suite: all pass, nothing else disturbed.
  - Not reachable by `server.ts` today (it constructs one `LaunchWatcher`
    and calls `start()` once, never `stop()`), so this was never hit live
    — but `start()`/`stop()` are both public API and the class's own doc
    comment calls `stop()` "a handle to stop watching", implying restart
    is a supported use, not undefined behavior. Worth fixing now rather
    than waiting for a future caller (e.g. a restart/health-check path) to
    hit it.

### Works
- `npm run typecheck`, `npm run build`: clean.
- `npm test`: 228/228 passing (227 + 1 new regression test), offline.
- `git status` before this edit: one source file and one test file
  changed (`src/wsDiscovery.ts`, `src/wsDiscovery.test.ts`).

### Next
- The orchestration layer (`pipeline.ts`, `poller.ts`, `watcherOnLaunch.ts`,
  `scoringGate.ts`, `scoringInFlight.ts`, `rescore.ts`, `holderRescore.ts`,
  `wsDiscovery.ts`) has now had the "re-derive from scratch" pass, same as
  the data layer (sessions 84-86) and the signal-scoring layer (session
  87). One real bug found and fixed this session (the stale-close race in
  `wsDiscovery.ts`), on top of session 84's `wsLogParser.ts` fix.
- No from-scratch candidates remain among the core modules swept so far.
  A future session should either look at the remaining untouched files
  (`server.ts`'s own wiring, `deployerIndex.ts`, `knownAccounts.ts`,
  `requestHandler.ts`, `config.ts`, `rpc.ts`'s request/retry plumbing
  itself as opposed to its response-shape parsing already checked in
  session 85) or fall back to the standing low-priority items below.
- Standing low-priority items unchanged: `RESCORE_DELAY_MS` (session 73),
  `findFundingSource`'s ~2% unknown rate (session 39), the scoring
  endpoint's rate-limit ceiling (sessions 20-26, 61, 68, 69, 71), and the
  speculative non-SOL-quote-mint risk (session 86; no action needed
  unless live evidence appears).
- All five TASK.md steps remain functionally complete.

## Session 89 — 2026-10-22

### Done
- Fresh checkout again had no `node_modules` (same as sessions 85-88) — ran
  `npm install` before typecheck/build/test; recurring per-session
  environment step, not a code issue.
- Took up session 88's pointer: gave the remaining untouched modules
  (`rpc.ts`'s request/retry/pacing plumbing, `server.ts`'s wiring,
  `deployerIndex.ts`, `knownAccounts.ts`, `config.ts`, `requestHandler.ts`)
  the "re-derive from scratch" treatment.
  - `server.ts`, `deployerIndex.ts`, `knownAccounts.ts`, `config.ts`,
    `requestHandler.ts`: walked each independently against its tests
    (including cross-checking `knownAccounts.ts`'s four hardcoded program
    IDs against known Solana constants by hand, e.g. confirming the
    32-character all-`1` system program address is the correct base58
    encoding of 32 zero bytes, not a truncated/typo'd string) and against
    `server.ts`'s own comments (e.g. confirmed `scoringPacer`'s
    `getTransaction: 2000ms` lane is actually exercised — `getTransaction`
    is called from both the discovery RPC clients, which don't use this
    pacer, *and* from `data/deployerHistory.ts`/`data/bundledBuys.ts`,
    which run on the scoring RPC clients that do share this pacer, so the
    lane isn't dead). No bug found in any of the five.
  - `rpc.ts`: found a real bug in `SolanaRpcClient.request()`. The order
    was `await this.pacer.reserve(method)` then `await
    this.acquireSlot()`. Under `maxConcurrent` slot contention (a request
    has to queue because all slots are in use), its pacer reservation
    still resolves on schedule *while it's queued* — the pacer has no
    way to know the request hasn't actually fired yet. Once a slot frees
    up, the queued request proceeds straight to `fetchImpl` with no
    further pacing wait, since its `reserve()` call already finished
    earlier. Reproduced live with a standalone script before touching
    the test suite: 3 calls, `maxConcurrent: 1`, `minIntervalMs: 100`,
    call1 held its slot while blocked; calls 2 and 3 queued behind it.
    Once call1's slot freed, call2 and call3 fired 1ms apart instead of
    ~100ms apart — the exact rate-limit burst `minIntervalMs`/`pacer`
    exist to prevent (per `rpc.ts`'s own session 42/43 comments), and
    exactly the kind of contention (slow in-flight requests holding a
    scarce slot) `server.ts` configures `maxConcurrent: 2` scoring
    clients plus a shared 400ms pacer to guard against.
  - Fix: swapped the order to `acquireSlot()` then `pacer.reserve(method)`,
    so a request's pacing slot is only reserved once it actually has a
    concurrency slot and is about to fire, not while it's still queued.
  - Added a regression test (`rpc.test.ts`, real timers, same reasoning
    as the file's existing `minIntervalMs` tests for why fake-clock
    doesn't work here): `maxConcurrent: 1`, `minIntervalMs: 40`, 3 calls,
    call1 holds its slot for 150ms of real time (long enough that if the
    bug were present, calls 2 and 3's pacer reservations would already be
    "cleared" while still queued) before releasing. Confirmed this test
    fails on the pre-fix code (`0ms` gap between call2 and call3 instead
    of >=30ms) and passes after the fix.

### Works
- `npm run typecheck`, `npm run build`: clean.
- `npm test`: 229/229 passing (228 + 1 new regression test), offline, run
  3x to check for flakiness (it uses real timers) — stable each time.
- `git status` before this edit: two files changed (`src/rpc.ts`,
  `src/rpc.test.ts`).

### Next
- Every module in the project has now had the "re-derive from scratch"
  pass across sessions 84-89: data layer (84-86), signal-scoring layer
  (87), orchestration layer (88), and this session's remaining modules
  (rpc.ts, server.ts, deployerIndex.ts, knownAccounts.ts, config.ts,
  requestHandler.ts). Three real bugs found and fixed total across that
  effort (session 84's `wsLogParser.ts`, session 88's `wsDiscovery.ts`
  stale-close race, this session's `rpc.ts` pacer-vs-concurrency-slot
  ordering). A future session should pick a new
  angle — e.g. a second independent pass over a module that's only had
  one pair of eyes on it, or exploring whether `RequestPacer`'s
  `reserve()`/chain logic has any other ordering subtleties now that this
  one surfaced — rather than assuming there's nothing left, since this
  session's finding came from a module that three prior "re-derive"
  sessions (84-86) hadn't reached yet.
- Standing low-priority items unchanged: `RESCORE_DELAY_MS` (session 73),
  `findFundingSource`'s ~2% unknown rate (session 39), the scoring
  endpoint's rate-limit ceiling (sessions 20-26, 61, 68, 69, 71), and the
  speculative non-SOL-quote-mint risk (session 86; no action needed
  unless live evidence appears).
- All five TASK.md steps remain functionally complete.

## Session 90 — 2026-10-22

### Done
- Fresh checkout again had no `node_modules` (same as sessions 85-89) — ran
  `npm install` before typecheck/build/test; recurring per-session
  environment step, not a code issue.
- Took up session 89's pointer: gave `RequestPacer`'s own `reserve()`/chain
  logic a second, deeper pass now that session 89 found one ordering bug in
  how `rpc.ts` calls it. Found and fixed two more real bugs in the same
  area, both reproduced live with standalone scripts before touching the
  test suite:
  - `RequestPacer.reserve()`: `bucket.chain` was set directly to each
    reservation's own `ticket` promise. If a ticket ever rejects (its
    `sleep`/`now` call throws), `bucket.chain` becomes a rejected promise.
    Every later `reserve()` call on that lane does `bucket.chain.then(...)`
    with no rejection handler, so it re-rejects with that same stale error
    instead of running — one failed reservation permanently wedges the
    lane for every caller queued behind it, forever (confirmed: a third
    `reserve()` call rejected immediately with the first failure's error
    message, not a fresh attempt). Fix: `bucket.chain = ticket.catch(() =>
    {})` — the chain always advances to a resolved promise regardless of
    whether the reservation it's tracking succeeded, while the `ticket`
    returned to that specific caller still rejects normally.
  - `SolanaRpcClient.request()`: `acquireSlot()` and `pacer.reserve()` were
    both called *before* the `try { ... } finally { this.releaseSlot(); }`
    block that wraps the fetch/retry loop. If `pacer.reserve()` rejects
    after `acquireSlot()` already handed out a slot, `releaseSlot()` never
    runs — the slot leaks permanently. Reproduced live: `maxConcurrent: 1`,
    an injected `sleep` that rejects on its first real invocation, call 1
    succeeds (no wait needed, first reservation), call 2's reservation
    rejects as expected but leaks its slot, call 3 then hangs forever
    behind the leaked slot (timed out at 2s in the repro). After
    `maxConcurrent` such leaks a client would deadlock permanently — every
    future call queuing in `acquireSlot()`'s `waiters` with nothing left to
    ever call `releaseSlot()`. Fix: moved `pacer.reserve(method)` inside the
    existing `try` block, so the same `finally { this.releaseSlot(); }`
    covers it.
  - Checked reachability honestly: today's only `sleep`/`now` implementations
    (`defaultSleep` via `setTimeout`, `Date.now`) never throw, and
    `server.ts` never injects a custom one, so neither bug fires under the
    current production wiring — same caveat as session 88's `wsDiscovery.ts`
    fix. Fixed anyway because `sleep`/`now` are both public, documented
    `RetryOptions`/`RequestPacer` constructor params (exactly the kind of
    seam a future caller — a cancellable sleep, an injected clock for some
    other test or feature — could plug into), and because the failure mode
    compounds silently into a permanent deadlock rather than a one-off
    dropped request, which is a disproportionate blast radius for "one
    reservation's wait failed once."
  - Added two regression tests to `rpc.test.ts`, one per bug, each using an
    injected `sleep` that rejects exactly once then behaves normally,
    verified to fail against the pre-fix code (confirmed via `git stash` on
    `src/rpc.ts` alone, re-running just these two tests, then restoring the
    fix) with the exact pre-fix symptom: the lane-poisoning test saw a third
    `reserve()` reject instead of resolve; the slot-leak test saw a third
    `getTokenSupply()` call stay pending past a 500ms race timeout instead
    of resolving. Both pass cleanly after the fix.

### Works
- `npm run typecheck`, `npm run build`: clean.
- `npm test`: 231/231 passing (229 + 2 new regression tests), offline, run
  3x to check for flakiness (real timers/injected sleep involved) — stable
  each time.
- `git status` before this edit: two files changed (`src/rpc.ts`,
  `src/rpc.test.ts`); no stray repro scripts left behind (written to the
  repo root during investigation, deleted before this commit).

### Next
- `RequestPacer`'s chain logic and `SolanaRpcClient.request()`'s
  acquire/reserve/release ordering have now each had two independent
  "re-derive from scratch" passes (session 89 then this session) and both
  found real, fixed bugs — this area has earned its scrutiny; a third pass
  without new evidence probably isn't the best use of a session. Five real
  bugs found and fixed total across sessions 84-90 now (84's
  `wsLogParser.ts`, 88's `wsDiscovery.ts` stale-close race, 89's and this
  session's two `rpc.ts`/`RequestPacer` issues).
- A future session should pick a genuinely fresh angle rather than a third
  pass over `rpc.ts`: e.g. the public web page (`public/feed.js`,
  `public/index.html`) hasn't had a "re-derive from scratch" pass the way
  every backend module now has, or `feed.ts`'s in-memory feed state /
  eviction logic, or revisit whether `RequestPacer`'s per-method lane
  design has any gaps when `methodIntervalsMs` is mutated between client
  construction calls sharing one pacer (currently it's read-only after
  construction in every real caller, so likely inert, but not yet checked
  under the same lens as the two bugs found here).
- Standing low-priority items unchanged: `RESCORE_DELAY_MS` (session 73),
  `findFundingSource`'s ~2% unknown rate (session 39), the scoring
  endpoint's rate-limit ceiling (sessions 20-26, 61, 68, 69, 71), and the
  speculative non-SOL-quote-mint risk (session 86; no action needed
  unless live evidence appears).
- All five TASK.md steps remain functionally complete.

## Session 91 — 2026-10-22

### Done
- Fresh checkout again had no `node_modules` (same as sessions 85-90) — ran
  `npm install` before typecheck/build/test; recurring per-session
  environment step, not a code issue.
- Took up session 90's pointer: gave the public web page (`public/feed.js`,
  `public/index.html`) and `feed.ts`'s in-memory feed/eviction logic the
  "re-derive from scratch" treatment, the one area not yet covered by the
  backend's module-by-module sweep (data layer: 84-86, signal-scoring: 87,
  orchestration: 88, remaining modules: 89, `RequestPacer`/`rpc.ts` second
  pass: 90).
  - `feed.ts`: traced `add()`/`update()`/eviction by hand. Confirmed
    `mints` (the dedup set) and `launches` (the array) stay in sync on
    every path, including eviction (`launches.pop()` paired with
    `mints.delete()` in the same branch) — so a mint that ages out of the
    feed is simultaneously removed from `has()`'s source of truth, letting
    a later launch with the same mint be added again rather than silently
    dropped forever. Confirmed `holderRescore.ts`'s `update()` call can
    never pass an empty-signals score (the signal it pushes is checked
    non-null before `combineSignals`), so `update()` lacking `add()`'s
    "drop empty-signals" guard is not reachable. No bug.
  - `public/feed.js`: `renderLaunch()` interpolates `mint`, `signal.name`,
    and `reasons` directly into an HTML template string with no escaping —
    initially looked like a stored-XSS risk, but checked what actually
    reaches these fields: `mint` is a base58 Solana pubkey (alphanumeric
    alphabet only, no HTML metacharacters), `signal.name` comes from a
    fixed literal set in `signals/*.ts` (`"liquidity"`,
    `"holder-concentration"`, etc.), and every `reasons` string across all
    four signal modules is built from a fixed label plus a formatted
    number/percentage — never raw on-chain token metadata (name/symbol
    aren't even fields on `TokenLaunch`/`SignalResult` today). Not
    reachable under the current data model; flagged here as a future seam
    (not a bug) in case a later feature ever adds a raw-string
    attacker-controlled field like token name/symbol to what's rendered.
  - `public/index.html`: refresh loop, error fallback
    (`try`/`catch` -> "Feed unavailable."), and empty-state text all check
    out against `feed.test.ts`'s existing coverage. No bug.
  - Also checked session 90's other open question (`RequestPacer`'s
    `methodIntervalsMs` mutation gap): confirmed it's a non-issue, not just
    "likely inert" — `methodIntervalsMs` is stored as a direct reference to
    the object passed into the constructor, but the only real caller
    (`server.ts`'s `scoringPacer`) passes a literal object inline with no
    other reference kept anywhere, so there's no code path that could
    mutate it after construction.
  - Two real invariants in `feed.ts` were correct but previously unverified
    by any test: a duplicate `add()` for an already-present mint is a
    no-op (keeps the first entry), and eviction actually frees the mint for
    a future `add()`. Added both as regression tests in `feed.test.ts`
    rather than leaving them implicit.

### Works
- `npm run typecheck`, `npm run build`: clean.
- `npm test`: 233/233 passing (231 + 2 new tests), offline.
- `git status` before this edit: one file changed (`src/feed.test.ts`); no
  source logic changed this session, only test coverage added.

### Next
- Every module in the project (data layer, signals, orchestration, rpc/
  server wiring, `RequestPacer`, and now `feed.ts`/the public page) has had
  at least one "re-derive from scratch" pass. Five real bugs found and
  fixed total across sessions 84-90; this session found none in its area
  but closed a test-coverage gap instead.
- A future session has no obvious next "fresh module" to sweep — options:
  a second independent pass over a module that's only had one pair of eyes
  on it (most of them, at this point), or move off the audit pattern
  entirely and pick up a standing low-priority item below, or consider
  whether the project needs a feature beyond TASK.md's five steps (all of
  which remain functionally complete).
- Standing low-priority items unchanged: `RESCORE_DELAY_MS` (session 73),
  `findFundingSource`'s ~2% unknown rate (session 39), the scoring
  endpoint's rate-limit ceiling (sessions 20-26, 61, 68, 69, 71), and the
  speculative non-SOL-quote-mint risk (session 86; no action needed
  unless live evidence appears).
- All five TASK.md steps remain functionally complete.

## Session 92 — 2026-10-24

### Done
- Fresh checkout again had no `node_modules` (same as sessions 85-91) — ran
  `npm install` before typecheck/build/test; recurring per-session
  environment step, not a code issue. (Sessions 92-96's runner logs show
  five prior attempts this cycle hit the weekly subscription limit before
  taking any steps — this is the first session since 91 to actually run.)
- Took up session 91's pointer: gave the signal-scoring layer
  (`signals/*.ts` + `scorer.ts`, last independently re-derived in session
  87) a second pass, since it's the one module class that directly
  produces the number holders see and had only one pair of eyes on it.
  Re-derived each module's thresholds, rounding, and dedup behavior from
  the code itself rather than re-reading session 87's conclusions first:
  - `deployerHistory.ts`/`bundledBuys.ts`/`holderConcentration.ts`: all
    three share the same band shape (thin-data cap or continuous-below,
    flat-moderate, flat-high) — walked the boundary arithmetic by hand
    (e.g. a share of exactly 0.2999995 rounds to a continuous score of 30,
    then the very next value at the 0.3 threshold jumps to a flat 55; not
    a bug, since scores still strictly increase with risk, just a visible
    gap in the score range 31-54 that no input can ever produce). Matches
    session 87's conclusion independently.
  - `liquidity.ts`: pure threshold ladder, `complete` short-circuits
    regardless of reserves — confirmed a curve with `complete: true` and
    `realSolReserves: 0n` still scores 10 (by design: migration status is
    the signal, not the last reserve snapshot). No bug.
  - `scorer.ts`: confirmed `totalWeight` can never be zero when
    `signals.length > 0` (every signal name defaults to weight 1), and
    traced `pipeline.ts`'s `safeSignal` wrapper again to confirm a thrown
    signal is dropped before `combineSignals` ever sees it (so a failed
    fetch can't zero-weight into the average). No bug.
  - Extended the pass to the data-fetch side of the two most complex
    signals, since boundary math alone wasn't the only place a second
    reviewer could add value: `data/bundledBuys.ts`'s `findFundingSource`/
    `findSolSender` heuristics (largest-balance-decrease sender, oldest-
    to-newest funding walk) and the `knownBundledBuy`-vs-scan interaction.
    Considered whether a dev who buys a second time (a separate signature)
    within the early window could double-count: `fetchBundledBuysInput`
    would return two `EarlyBuy` entries for the same buyer address (one
    from `knownBundledBuy` at `secondsAfterLaunch: 0`, one from the scan),
    but `scoreBundledBuys`'s denominator (`uniqueBuyerCount`, a `Set`) and
    its `bySource` aggregation (also `Set`-valued) both dedupe by buyer
    address, so the duplicate entry is inert for scoring — the same
    dedup-by-Set pattern `bundledBuys.test.ts`'s existing "caches the
    funding-source lookup when the same buyer appears twice" test already
    exercises for the pure-scan case. Confirmed, not a new gap worth a
    dedicated test of its own since it's the identical mechanism already
    covered. `data/holderConcentration.ts`, `data/liquidity.ts`,
    `data/bondingCurve.ts`: re-confirmed as straightforward pass-throughs
    over `rpc.ts`/`decodeBondingCurve`, matching session 86's read.
  - Conclusion: no bug found anywhere in this pass. Made no code changes —
    consistent with sessions 85/86/87's own discipline of not inventing a
    fix for a non-problem just to show activity.

### Works
- `npm run typecheck`, `npm run build`: clean.
- `npm test`: 233/233 passing, offline, no source code changed this
  session.
- `git status` before this edit: clean, only this `PROGRESS.md` update.

### Next
- The signal-scoring layer has now had two independent "re-derive from
  scratch" passes (87, this session) with no bug found either time —
  don't re-run this exact pass again without new evidence. Five real bugs
  remain the total found across sessions 84-90; this session and 85/86/87
  are the four that found nothing.
- Second-pass candidates still unclaimed: the data layer's deployer-
  history/discovery seam (`data/deployerHistory.ts`'s retroactive scan
  cross-checked against `deployerIndex.ts`'s live-observed supplement —
  touched lightly here, but not given the same from-scratch treatment as
  the files that already got one), the orchestration layer beyond
  `wsDiscovery.ts`'s one fixed bug (`pipeline.ts`, `poller.ts`,
  `watcherOnLaunch.ts`, `rescore.ts`/`holderRescore.ts`), and the
  "remaining modules" group (`server.ts`, `requestHandler.ts`,
  `config.ts`, `knownAccounts.ts`). A future session could pick any of
  these, or fall back to the standing low-priority items below.
- Standing low-priority items unchanged: `RESCORE_DELAY_MS` (session 73),
  `findFundingSource`'s ~2% unknown rate (session 39), the scoring
  endpoint's rate-limit ceiling (sessions 20-26, 61, 68, 69, 71), and the
  speculative non-SOL-quote-mint risk (session 86; no action needed
  unless live evidence appears).
- All five TASK.md steps remain functionally complete.

## Session 93 — 2026-10-24

### Done
- Fresh checkout again had no `node_modules` — ran `npm install` before
  typecheck/build/test (same recurring per-session environment step as
  sessions 85-92; not a code issue).
- Picked up session 92's unclaimed pointer: gave the deployer-history/
  discovery seam (`deployerIndex.ts` live-observed index, cross-checked
  against `data/deployerHistory.ts`'s retroactive signature scan) a full
  from-scratch re-derive, since it had only been touched lightly before.
  Traced by hand: `DeployerIndex.record()`'s dedup-by-mint and FIFO
  eviction (confirmed eviction actually frees a mint for a later `record()`
  of the same mint — same bug class session 91 tested for in `feed.ts`, but
  previously untested here); `fetchDeployerHistoryInput`'s three-way dedup
  between the current mint, the scan's own finds, and `observedPriorLaunches`
  (scan results take priority, observed never double-counts a scan hit);
  `pipeline.ts`'s record-before-use ordering (so a deployer's current launch
  is visible to the next one scored for the same deployer, with
  `excludeMint` correctly excluding it from its own history). No bug found.
- Extended the pass to the orchestration race-guards (fresh read of
  `poller.ts` and `watcherOnLaunch.ts`, not re-reading session 88's notes
  first): confirmed `scoringInFlight.tryAcquire` before `scoringGate.tryAcquire`,
  with correct release-on-failure ordering in both the sequential (poller)
  and fire-and-forget (watcher) paths, and that `onScored` only fires when
  `feed.has()` is true after `add()` (so a zero-signal score, dropped by
  `feed.add()`, never schedules a holder-concentration rescore for nothing).
  No bug found.
- Cross-checked the two holder-concentration code paths for a seam bug
  (initial score via `data/holderConcentration.ts` + RPC's
  `getTokenLargestAccounts`, vs. the later rescore via `rescore.ts` +
  `BalanceIndex`): both exclude the bonding curve/known-program addresses
  from the top-10 numerator only, never from the `totalSupply` denominator,
  so the two paths score consistently despite excluding addresses at
  different points (`BalanceIndex.getHolders()` filters before
  `scoreHolderConcentration` even sees them, vs. the RPC path passing
  `excludedAddresses` through to `scoreHolderConcentration` itself). Also
  confirmed `holderRescore.ts`'s dev-bundled-buy seeding
  (`balanceIndex.recordTrade(launch.bundledBuy)`) uses the same
  `TradeInstruction` shape (`kind`/`mint`/`user`/`amount`) that live
  buy/sell notifications use, so the seed trade isn't a special case the
  index could misinterpret. No bug found.
- Verified `knownAccounts.ts`'s four hardcoded program addresses (System,
  Token, Token-2022, Associated Token Account) against their well-known
  real values. All four correct.
- Added one regression test that was missing given the above: `DeployerIndex`
  re-tracking a mint after it's aged out of the FIFO (mirroring feed.ts's
  existing eviction-then-readd test from session 91, which this index never
  had its own version of).

### Works
- `npm run typecheck`, `npm run build`: clean.
- `npm test`: 234/234 passing (233 + 1 new test), offline.
- `git status` before this edit: one file changed (`src/deployerIndex.test.ts`);
  no source logic changed this session, only test coverage added.

### Next
- Second-pass candidates still unclaimed from session 92's list: the
  "remaining modules" group (`server.ts`, `requestHandler.ts`, `config.ts`)
  for a second from-scratch look (first pass was session 89); `pipeline.ts`
  itself end-to-end beyond the deployer-history seam covered here. The
  signal-scoring layer (two passes, 87 and 92) and now the deployer-history/
  discovery seam, poller/watcher race-guards, and holder-concentration
  dual-path seam (this session) are all confirmed correct and shouldn't be
  re-run without new evidence.
- Standing low-priority items unchanged: `RESCORE_DELAY_MS` (session 73),
  `findFundingSource`'s ~2% unknown rate (session 39), the scoring
  endpoint's rate-limit ceiling (sessions 20-26, 61, 68, 69, 71), and the
  speculative non-SOL-quote-mint risk (session 86; no action needed unless
  live evidence appears).
- All five TASK.md steps remain functionally complete.

## Session 94 — 2026-10-24

### Done
- Fresh checkout again had no `node_modules` — ran `npm install` before
  typecheck/build/test (same recurring per-session environment step as
  sessions 85-93; not a code issue).
- Picked up session 93's unclaimed "remaining modules" second-pass pointer
  (`server.ts`, `requestHandler.ts`, `config.ts`; first pass was session
  89). Re-derived `requestHandler.ts`'s `handleRequest` from scratch rather
  than re-reading session 89's conclusion first, this time tracing what
  happens if `readIndexHtml`/`readFeedJs` (the two injected, fallible
  dependencies) reject instead of only checking their success path.
  - Found a real bug: `handleRequest` had no `try`/`catch` around its
    route bodies, and `node:http`'s `createServer(handleRequest)` never
    awaits or attaches a rejection handler to the promise an async request
    listener returns. So a rejection from `readIndexHtml`/`readFeedJs`
    (e.g. a transient disk read error, `EMFILE`, a permissions hiccup)
    became an unhandled promise rejection at the process level.
  - Reproduced live with a standalone script before touching the test
    suite: a real `http.Server` wired to `createRequestHandler` with a
    `readIndexHtml` that throws, hit with one real `fetch()` request —
    confirmed the process terminates (Node 20's default
    `--unhandled-rejections=throw` behavior) instead of the request
    simply failing. One bad file read would have taken the whole server
    down, dropping the live feed for every connected holder over a single
    failed request, not just returning an error for that one request.
  - Fix: wrapped the route bodies in `src/requestHandler.ts` in a
    `try`/`catch`; a caught error now logs
    (`console.error("request handler failed:", ...)`, matching the
    `err instanceof Error ? err.message : err` convention used everywhere
    else errors are logged in this codebase) and responds `500 internal
    error` for that one request instead of crashing the process.
  - Added two regression tests to `requestHandler.test.ts`, one per
    fallible dependency (`readIndexHtml`, `readFeedJs`), each asserting
    `handle(...)` does not reject and that the response is a 500.
    Verified both fail against the pre-fix code (confirmed via `git
    stash` on `src/requestHandler.ts` alone, re-running just these two
    tests, then restoring the fix) with the exact pre-fix symptom: the
    returned promise rejects with the injected error instead of
    resolving. Both pass cleanly after the fix.
  - Did not get to `server.ts`'s own wiring or `config.ts` this session
    (budget spent on tracing and fixing the `requestHandler.ts` bug) —
    still open for a future from-scratch pass.

### Works
- `npm run typecheck`, `npm run build`: clean.
- `npm test`: 236/236 passing (234 + 2 new regression tests), offline.
- `git status` before this edit: two files changed
  (`src/requestHandler.ts`, `src/requestHandler.test.ts`); no stray repro
  scripts left behind (written to the repo root during investigation,
  deleted before this commit).

### Next
- `server.ts`'s own wiring and `config.ts` still haven't had their second
  from-scratch pass (session 89 was the only pair of eyes so far) —
  natural next candidate, especially `server.ts` given how much
  session-accumulated rationale lives in its comments versus how little
  of it has been independently re-derived a second time.
- Six real bugs found and fixed total across sessions 84-94 now (84's
  `wsLogParser.ts`, 88's `wsDiscovery.ts` stale-close race, 89's and 90's
  two `rpc.ts`/`RequestPacer` issues, this session's `requestHandler.ts`
  unhandled-rejection crash). `requestHandler.ts` had one prior pass
  (session 89) that missed this — a reminder that "walked it against its
  tests" isn't the same as tracing the failure path of every injected
  dependency, worth keeping in mind for future passes over modules
  already marked "no bug found."
- Standing low-priority items unchanged: `RESCORE_DELAY_MS` (session 73),
  `findFundingSource`'s ~2% unknown rate (session 39), the scoring
  endpoint's rate-limit ceiling (sessions 20-26, 61, 68, 69, 71), and the
  speculative non-SOL-quote-mint risk (session 86; no action needed
  unless live evidence appears).
- All five TASK.md steps remain functionally complete.

## Session 95 — 2026-10-24

### Done
- Fresh checkout again had no `node_modules` — ran `npm install` before
  typecheck/build/test (same recurring per-session environment step as
  sessions 85-94; not a code issue).
- Picked up session 94's pointer: gave `server.ts`'s own wiring a
  from-scratch second pass (first pass was session 89, no bug found).
  Walked the module focusing on what's unique to `server.ts` itself rather
  than re-tracing logic already owned and tested by the modules it wires
  together (`pollOnce`, `handleDiscoveredLaunch`, `RequestPacer`, etc. all
  already had their own from-scratch passes in sessions 84-91).
  - Found a real bug: `server.ts` builds the `http.Server` and calls
    `server.listen(config.port, ...)` with no `server.on("error", ...)`
    handler. Node's `net`/`http` layer emits `error` on the server itself
    both at startup (`EADDRINUSE` if the configured port is already taken)
    and afterward during normal operation (e.g. `EMFILE` if `accept()`
    fails from running out of file descriptors) — an `EventEmitter` with
    no `error` listener throws by default, crashing the whole process over
    one failure instead of the error being handled. Same shape as session
    94's `requestHandler.ts` finding (an unhandled async error taking down
    every connected holder's live feed over one isolated failure), just at
    the socket level instead of a single request.
  - Reproduced live with two standalone scripts before touching
    `server.ts`: (1) two `http.Server`s bound to the same port, the second
    with no `error` listener — crashed with an uncaught `EADDRINUSE`
    instead of failing cleanly (exit code 1, full stack trace to stderr);
    (2) a single already-listening server with `.emit("error", ...)`
    called on it directly (simulating a post-listen accept failure like
    `EMFILE`) — crashed identically. Then confirmed adding
    `server.on("error", ...)` makes both cases just log instead of
    crashing (checked with a throwaway repro script, deleted before
    finishing — same habit as sessions 34/79/80/81).
  - Fix: added `server.on("error", (err) => console.error(...))` in
    `src/server.ts` right after `const server = createServer(...)`,
    before `server.listen(...)`, matching the `err instanceof Error ?
    err.message : err` logging convention used everywhere else in this
    codebase. No `process.exit` added — nothing else in the codebase calls
    it, and for the post-listen case (`EMFILE` on one `accept()`) the
    server should keep serving other connections, not exit; for the
    startup case (`EADDRINUSE`) the process stays alive but idle, which is
    a clear, loggable state rather than a silent one, still strictly
    better than the prior uncaught-crash behavior.
  - No automated test added — consistent with prior sessions' conclusion
    that `server.ts`'s literal module-level wiring (constructing clients,
    calling `.listen()`) has no exported, unit-testable surface of its own
    (sessions 59-61, 81, 89); verified by hand with the repro scripts
    above instead, same as how this specific wiring has always been
    checked.
  - Documented the fix in `rug-radar/README.md`'s "Live feed" section,
    right after session 81's overlapping-polls writeup (same section, same
    style).
  - Also reviewed `config.ts` fresh (second pass, first pass was session
    89): traced `Number.parseInt`/`Number.isFinite` behavior for `PORT`
    against edge cases (empty string, non-numeric, negative, decimal) by
    hand. Confirmed the existing `Number.isFinite` guard correctly catches
    non-numeric input (`NaN`) and falls back to the default port, matching
    its test coverage. Found one theoretical gap — a negative `PORT`
    (e.g. `"-1"`) passes `Number.isFinite` and reaches `server.listen`,
    which throws synchronously (a `RangeError`, not an `error` event, so
    this session's new handler doesn't catch it) — but this requires an
    operator typo in an env var, not any live/external data path, and only
    affects the operator's own startup, not connected holders. Left
    unfixed as out of scope for this pass; noted here rather than silently
    dropped.

### Works
- `npm run typecheck`, `npm run build`: clean.
- `npm test`: 236/236 passing, offline, unchanged (this fix has no
  unit-testable surface, see above).
- `git status` before this edit: one source file changed
  (`src/server.ts`), plus `README.md` and `PROGRESS.md`; no stray repro
  scripts left behind (written to `/tmp`, deleted before finishing).

### Next
- `config.ts`'s negative-`PORT` gap above is the only open thread from
  this session's pass — low priority (operator-typo-only, no live-data
  path), listed here so a future session doesn't have to rediscover it.
- Every module has now had at least one from-scratch pass (sessions
  84-95). Seven real bugs found and fixed total across that effort now
  (84's `wsLogParser.ts`, 88's `wsDiscovery.ts` stale-close race, 89's and
  90's two `rpc.ts`/`RequestPacer` issues, 94's `requestHandler.ts`
  unhandled-rejection crash, this session's `server.ts` unhandled
  `error`-event crash). A good next angle: a third pass over a module
  that's had exactly one bug found and fixed (rather than "no bug found"),
  checking whether the fix fully closed the issue or just the one
  symptom that was found — `rpc.ts`'s `RequestPacer` is the strongest
  candidate, since sessions 89 and 90 together already found two distinct
  ordering bugs in it, suggesting the area has had more than its share of
  subtlety.
- Standing low-priority items unchanged: `RESCORE_DELAY_MS` (session 73),
  `findFundingSource`'s ~2% unknown rate (session 39), the scoring
  endpoint's rate-limit ceiling (sessions 20-26, 61, 68, 69, 71), and the
  speculative non-SOL-quote-mint risk (session 86; no action needed
  unless live evidence appears).
- All five TASK.md steps remain functionally complete.

## Session 96 — 2026-10-24

### Done
- Fresh checkout again had no `node_modules` (same as sessions 85-95) — ran
  `npm install` before typecheck/build/test; recurring per-session
  environment step, not a code issue.
- Took up session 95's pointer: gave `rpc.ts`'s `RequestPacer`/
  `SolanaRpcClient.request()` area a third from-scratch pass (sessions 89
  and 90 each found one real bug there already). Found and fixed a third
  real bug in the same area:
  - `request<T>()` called `pacer.reserve(method)` exactly once, before the
    retry loop, not once per attempt. A 429 retry is still a real request
    hitting the same rate-limited endpoint, but it only waited for the
    exponential backoff delay (`baseDelayMs * 2 ** attempt`, as little as
    300ms) and never consulted the method's own pacer lane — the lane
    specifically tuned (session 44, `methodIntervalsMs: { getTransaction:
    2000 }`) to the measured-safe rate for that method. So the exact
    condition the pacer exists to prevent (hitting 429) left its own
    retries unpaced.
  - Reproduced live with standalone scripts before touching `rpc.ts`: a
    client with a 2000ms lane, fetch 429ing once then succeeding, sent its
    retry only ~317ms after the first attempt (not ~2000ms); a second repro
    with two consecutive 429s sent three real requests at 317ms and 601ms
    gaps, both far under the lane's configured spacing — i.e. during a 429
    storm the client hammers the endpoint faster, not slower, than its own
    tuned-safe rate.
  - Fix: moved `await this.pacer.reserve(method)` from once before the `for`
    loop to the top of each loop iteration, so every real request attempt
    (first try and every retry) goes through the lane's pacing, not just
    the first. Re-ran both repro scripts after the fix: every real request
    landed ~2000ms apart as configured, retries included.
  - Added a regression test (`rpc.test.ts`) using real timers (same pattern
    as the existing `minIntervalMs`/`methodIntervalsMs` pacing tests):
    `minIntervalMs: 60`, `baseDelayMs: 1`, one 429 then success. Confirmed
    it fails pre-fix (`git stash` on `src/rpc.ts` alone, 1ms elapsed — just
    the backoff) and passes post-fix (>=45ms, the lane's own spacing).
  - Documented the fix in `rug-radar/README.md`'s "Live feed" section,
    right after session 95's `server.ts` write-up (same section, same
    style).

### Works
- `npm run typecheck`, `npm run build`: clean.
- `npm test`: 237/237 passing (236 + 1 new regression test), offline, run
  3x to check for flakiness (real timers involved) — stable each time.
- `git status` before this edit: three files changed (`src/rpc.ts`,
  `src/rpc.test.ts`, `README.md`); no stray repro scripts left behind
  (written to `/tmp`, deleted before finishing).

### Next
- `rpc.ts`'s `RequestPacer`/`SolanaRpcClient.request()` area has now had
  three independent from-scratch passes (sessions 89, 90, 96) and found a
  real bug every time — if a future session returns here, check whether
  this fix fully closes the gap (e.g. does a *non-429* retry path, if one
  is ever added, need the same treatment?) rather than assuming the area is
  now exhausted.
- Eight real bugs found and fixed total across sessions 84-96 now (84's
  `wsLogParser.ts`, 88's `wsDiscovery.ts` stale-close race, 89's and 90's
  two `rpc.ts`/`RequestPacer` issues, 94's `requestHandler.ts`
  unhandled-rejection crash, 95's `server.ts` unhandled `error`-event
  crash, this session's pacer-skips-retries gap).
- A future session has no obvious next "fresh module" to sweep a third
  time with fresh evidence — options: pick up a standing low-priority item
  below, or look for a module that's only had one pass so far (most have
  had one or two by now).
- Standing low-priority items unchanged: the negative-`PORT` gap in
  `config.ts` (session 95), `RESCORE_DELAY_MS` (session 73),
  `findFundingSource`'s ~2% unknown rate (session 39), the scoring
  endpoint's rate-limit ceiling (sessions 20-26, 61, 68, 69, 71), and the
  speculative non-SOL-quote-mint risk (session 86; no action needed
  unless live evidence appears).
- All five TASK.md steps remain functionally complete.

## Session 101 — 2026-10-25

### Done
- Fresh checkout had no `node_modules` (same as every recent session) —
  ran `npm install` before typecheck/build/test.
- Confirmed the baseline first: `npm run typecheck`, `npm run build`
  clean, `npm test` 237/237 passing — matches session 96's state exactly,
  nothing regressed between sessions.
- Picked up session 95/96's standing low-priority item: `config.ts`'s
  negative-`PORT` gap. `loadConfig` only guarded `PORT` with
  `Number.isFinite`, so a negative or zero value (e.g. `PORT=-1`) passed
  that check and would reach `server.listen`, which throws a synchronous
  `RangeError` — not an `error` event, so the session 95 handler on the
  `http.Server` doesn't catch it.
  - Fixed by replacing the `Number.isFinite` check with `Number.isInteger
    && port > 0 && port <= 65535` (a valid TCP port), falling back to the
    default (8787) otherwise — same fallback behavior as the existing
    non-numeric case.
  - Added three regression tests in `config.test.ts` (`PORT=-1`,
    `PORT=0`, `PORT=70000`), each asserting the default port is used.
    Verified they fail pre-fix: `git stash push -- src/config.ts`, ran
    `config.test.ts` alone, all three failed with the raw (invalid) value
    instead of the 8787 fallback; `git stash pop` restored the fix and
    all three passed.
  - Documented the fix in `rug-radar/README.md`'s "Live feed" section,
    right after session 96's pacer writeup (same section, same style).

### Works
- `npm run typecheck`, `npm run build`: clean.
- `npm test`: 240/240 passing (237 + 3 new regression tests), offline.
- `git status` before this edit: three files changed (`src/config.ts`,
  `src/config.test.ts`, `README.md`); no stray repro scripts left behind.

### Next
- The standing low-priority items list shrinks by one: `RESCORE_DELAY_MS`
  (session 73), `findFundingSource`'s ~2% unknown rate (session 39), the
  scoring endpoint's rate-limit ceiling (sessions 20-26, 61, 68, 69, 71),
  and the speculative non-SOL-quote-mint risk (session 86) remain, all
  still low-priority/no-action-needed as previously assessed.
- Nine real bugs found and fixed total across sessions 84-101 now (84's
  `wsLogParser.ts`, 88's `wsDiscovery.ts` stale-close race, 89's and 90's
  two `rpc.ts`/`RequestPacer` issues, 94's `requestHandler.ts`
  unhandled-rejection crash, 95's `server.ts` unhandled `error`-event
  crash, 96's pacer-skips-retries gap, this session's `config.ts`
  invalid-`PORT` gap). Note this session's fix is operator-facing
  (startup config), not a live-data-path bug like most of the others —
  worth keeping that distinction in mind when tallying "real bugs" for
  future prioritization.
- A future session still has no obvious "fresh module" to sweep a third
  time with new findings (per session 96's note, most modules have had
  one or two passes). Candidates for a next session: pick a module that's
  only had one pass so far, or do a fourth pass on `rpc.ts` (three passes,
  three bugs found — still the strongest signal of an under-tested area).
- All five TASK.md steps remain functionally complete.

## Session 102 — 2026-10-25

### Done
- Fresh checkout again had no `node_modules` — ran `npm install` before
  typecheck/build/test. Confirmed baseline unchanged: `npm run typecheck`,
  `npm run build` clean, `npm test` 240/240, matching session 101 exactly.
- Took up session 101's pointer: a fourth "re-derive from scratch" pass on
  `rpc.ts` (three prior passes, three real bugs). Re-walked
  `SolanaRpcClient.request()`'s acquire/reserve/release ordering,
  `RequestPacer.reserve()`'s chain-poisoning guard, the retry-respects-
  pacer-lane fix, and the `methodMaxRetries`/`methodIntervalsMs`
  interactions line by line against the three previous fixes (sessions
  89, 90, 96) — all held up, no new defect in that logic this time.
- Took a genuinely new angle on the same file instead of a fifth re-read:
  cross-checked `rpc.ts`'s response types and `pumpfun.ts`'s decoders
  against **live mainnet data** fetched this session via the public RPC
  (`api.mainnet-beta.solana.com`), not just recorded fixtures — a
  stronger check than any prior "re-derive from scratch" pass, which only
  re-read code/docs.
  - Pulled a real recent pump.fun program transaction
    (`getSignaturesForAddress` + `getTransaction`, `jsonParsed`,
    `maxSupportedTransactionVersion: 1`, matching `rpc.ts`'s own call).
    Ran the actual `decodeTradeInstruction` against its raw instruction
    data/accounts: it returned `kind: "buy"`, and the decoded `amount`
    (20,932,048.363041 tokens) matched the transaction's own
    `transferChecked` inner instruction exactly — confirms the discriminator
    bytes and `TRADE_ACCOUNT_INDEX` layout are still byte-correct against
    the live program, not just the recorded `wsLogParser.test.ts` fixtures.
  - Fetched that trade's bonding-curve account live (`getAccountInfo`,
    base64) and ran `decodeBondingCurve` against the raw bytes: sane
    output (`tokenTotalSupply` 1,000,000,000 tokens at 6 decimals, a valid
    base58 `creator` pubkey, `complete: false`) — confirms the Anchor
    struct offsets are still correct on live data, not just session 86's
    IDL-JSON paper check.
  - Noted real response bodies carry fields the TS interfaces don't
    declare (`transactionIndex`, `meta.computeUnitsConsumed`/`costUnits`/
    `rewards`/`status`, instruction `stackHeight`, `message.
    addressTableLookups`, `programId` on token-balance entries). Checked
    each is genuinely unused by any code path (grepped for `.rentEpoch`,
    `.lamports`, etc.) — harmless extras under TS's structural typing, not
    a bug.
  - Re-opened session 86's speculative non-SOL-quote-mint risk with an
    actual live data point: the fetched curve's `virtualSolReserves`
    (~1.10 SOL) was far below the ~30 SOL figure referenced in that
    session's research, with `realSolReserves` near zero. Considered
    checking the `Global` account's `quote_mint` field directly to settle
    it, but stopped short of guessing its address from memory — that's
    exactly the "trust a remembered constant instead of deriving it"
    mistake session 30/86 already flagged (confirmed one guessed address
    doesn't even exist on-chain: `getAccountInfo` on
    `4wTuiYjN4YbXGbyv8DR2ZsAU8YAWHS45kN3oVT6KDGZx` returned `null`).
    Sampled 3 live program transactions looking for a real `create`/
    `create_v2` to read the `global` account out of its own account list
    instead of guessing; none of the 3 sampled were creates. A single
    low-`realSolReserves` snapshot is also just as consistent with normal
    heavy net selling (which depletes real, not virtual, SOL reserves) as
    with a changed quote mint, so this remains unresolved, not confirmed —
    left open rather than acted on without stronger evidence.
- No source files changed this session — audit/verification-only. Cleaned
  up all temporary repro scripts and fetched JSON (written under `/tmp`,
  deleted before finishing).

### Works
- `npm run typecheck`, `npm run build`: clean.
- `npm test`: 240/240 passing, offline, unchanged from session 101 (no
  tests added or modified this session).
- `git status` before this edit: clean except this `PROGRESS.md` update.

### Next
- The live-data cross-check used on `rpc.ts`/`pumpfun.ts` this session
  (run the real decoder against freshly fetched mainnet responses, not
  just recorded fixtures) is a stronger validation technique than the
  code-only "re-derive from scratch" passes sessions 84-101 used — worth
  applying to the other `data/*.ts` fetchers (`holderConcentration.ts`,
  `bundledBuys.ts`, `liquidity.ts`) that have so far only had the
  code-level version of this review (session 86).
- The non-SOL-quote-mint question is still open, not resolved: a future
  session should either derive the pump.fun `Global` PDA properly (seeds
  `["global"]`, program `6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P`,
  standard Solana off-curve PDA search) instead of guessing its address,
  or simpler — catch a live `create`/`create_v2` transaction (this
  session's small 3-tx sample had none; needs either a longer sample or
  watching `wsDiscovery.ts`'s own live feed for one) and read the
  `global` account straight out of its account list, then decode it
  against the `Global` struct's `quote_mint` field from the raw IDL
  (session 86 already parsed the struct layout via raw JSON — reuse that,
  don't re-derive from memory).
- Standing low-priority items unchanged: `RESCORE_DELAY_MS` (session 73),
  `findFundingSource`'s ~2% unknown rate (session 39), and the scoring
  endpoint's rate-limit ceiling (sessions 20-26, 61, 68, 69, 71).
- All five TASK.md steps remain functionally complete.

## Session 103 — 2026-10-25

### Done
- Fresh checkout, `npm install`, baseline before any changes:
  `npm run typecheck`/`npm run build` clean, `npm test` 244/244 — already 4
  more than session 102's 240, from `buy_v3`/`sell_v3` support
  (`pumpfun.ts`, `wsLogParser.ts` and their tests) that was already
  committed with in-code comments citing "session 104", but had **no**
  `PROGRESS.md` entry and no README changelog paragraph for it. Rather than
  reconstruct a session I didn't run, added the missing README paragraph
  (in `README.md`'s "Data layer" section, right after the `buy_v2`/`sell_v2`
  writeup) describing only what the code/tests already prove: the third
  trade variant, its distinct account layout, and that nothing downstream
  needed changes since `decodeTradeInstruction`'s callers already consume
  its `kind` field generically. Noted the gap explicitly in that paragraph
  rather than silently backfilling it.
- Took up session 102's actual suggestion: ran the real `data/*.ts` fetchers
  against freshly fetched live mainnet data, not just recorded fixtures,
  starting with `bundledBuys.ts` (not yet given this treatment; session 102
  did it for `rpc.ts`/`pumpfun.ts` only). Found a real bug:
  - Pulled a real pump.fun bonding curve address and mint from a live
    buy transaction (via `getSignaturesForAddress` on the pump.fun program
    + `getTransaction`, matching the pump.fun aggregator-CPI case —
    confirmed the inner instruction's account layout against
    `TRADE_ACCOUNT_INDEX` to find the bonding curve's own address).
  - Ran the actual `fetchBundledBuysInput` (real `SolanaRpcClient` against
    `solana-rpc.publicnode.com`, not mocked `fetch`) against that bonding
    curve's own recent signature history. Several results came back with
    the **bonding curve's own address as the `buyer`**, each with a
    `fundedBy` looked up for it (meaningless for a program-derived address).
  - Confirmed via logs: those signatures were real `Sell` transactions.
    `findTokenReceiver` only checks "whose token balance increased", and a
    sell increases the bonding curve's own token account by the same shape
    a buy increases a real buyer's — nothing excluded the curve's own
    address from being picked.
  - **Fixed** in `src/data/bundledBuys.ts`: `findTokenReceiver` now takes
    the bonding curve's address and skips it as a possible receiver (passed
    through from `fetchBundledBuysInput`, which already has it).
  - Added a regression test in `bundledBuys.test.ts`
    (`sellTxAgainstCurve` fixture — two token-balance entries, the seller's
    decrease *and* the curve's own increase, which the file's existing
    "skips a sell" test didn't have, since its single-entry fixture has no
    second account whose balance moves). Verified it fails pre-fix:
    `git stash push -- src/data/bundledBuys.ts`, ran the new test alone, it
    failed (`1 !== 0`, the curve's own address incorrectly returned as
    buyer); `git stash pop` restored the fix and it passed.
  - Documented the fix in `rug-radar/README.md`'s "Signals" section, right
    after the existing bundled-buys writeup, same style as other session
    fix notes (e.g. session 96's pacer writeup).
  - Cleaned up all temporary repro scripts and fetched JSON (written under
    `/tmp`, deleted before finishing).

### Works
- `npm run typecheck`, `npm run build`: clean.
- `npm test`: 245/245 passing (244 + 1 new regression test), offline.
- `git status` before this edit: three files changed (`README.md`,
  `src/data/bundledBuys.ts`, `src/data/bundledBuys.test.ts`); no stray
  repro scripts left behind.

### Next
- Ten real bugs found and fixed total across sessions 84-103 now (84's
  `wsLogParser.ts`, 88's `wsDiscovery.ts` stale-close race, 89's and 90's
  two `rpc.ts`/`RequestPacer` issues, 94's `requestHandler.ts`
  unhandled-rejection crash, 95's `server.ts` unhandled `error`-event
  crash, 96's pacer-skips-retries gap, 101's `config.ts` invalid-`PORT` gap,
  this session's `bundledBuys.ts` curve-counted-as-buyer bug). This
  session's bug is a live-data-path correctness bug (corrupts the
  bundled-buys signal with phantom buyers and wastes RPC calls on their
  fake funding lookups), same severity class as the 84-90 bugs.
- Session 102's live-data cross-check is still only applied to
  `rpc.ts`/`pumpfun.ts` (session 102) and `bundledBuys.ts` (this session).
  `holderConcentration.ts` and `liquidity.ts` haven't had it yet — good
  next candidates, though both are thinner (mostly direct `rpc.ts` calls,
  less custom logic than `bundledBuys.ts`'s balance-delta matching) so may
  be lower-yield.
- Whatever process let the `buy_v3`/`sell_v3` code land without a
  `PROGRESS.md` entry or README paragraph at the time is worth watching
  for — this session backfilled the README side of that specific gap, but
  didn't investigate *why* it happened (no access to the session that did
  it). If it recurs, worth checking whether a session is running out of
  steps before reaching its own documentation update.
- Standing low-priority items unchanged: `RESCORE_DELAY_MS` (session 73),
  `findFundingSource`'s ~2% unknown rate (session 39), and the scoring
  endpoint's rate-limit ceiling (sessions 20-26, 61, 68, 69, 71).
- All five TASK.md steps remain functionally complete.

## Session 104 — 2026-10-25

### Done
- Fresh checkout; `npm install` (no `node_modules` yet), then
  `npm run typecheck`/`npm run build` clean, `npm test` 245/245 — matches
  session 103's count exactly, no drift.
- Took up session 103's own suggested next step: ran the real `data/*.ts`
  fetchers against freshly fetched live mainnet data for
  `holderConcentration.ts` and `liquidity.ts` (session 102 did
  `rpc.ts`/`pumpfun.ts`, session 103 did `bundledBuys.ts`; these two were
  the last `data/*.ts` modules without this treatment).
  - Found a live pump.fun trade via `solana-rpc.publicnode.com`
    (`getSignaturesForAddress` + `getTransaction` against
    `PUMP_FUN_PROGRAM_ID`, decoding outer instructions with
    `decodeTradeInstruction` the same way `discovery.ts`'s
    `findTradeInstruction` does) to get a real mint + bonding-curve pair.
  - Ran `fetchBondingCurveAccount` and `fetchLiquidityInput` against the
    official scoring endpoint (`api.mainnet-beta.solana.com`, same as
    `server.ts`'s scoring clients) for that bonding curve: decode
    succeeded, fields sane (`tokenTotalSupply` 1e15 at 6 decimals,
    `complete: false`, real SOL reserves in a plausible range).
  - Ran `rpc.getTokenSupply` directly and cross-checked its `amount`
    against the same curve's decoded `tokenTotalSupply`: equal, on two
    separate live mints — confirms `fetchHolderConcentrationInput`'s
    `knownTotalSupply`-skip optimization (comment in
    `src/data/holderConcentration.ts`) is decoding the same value either
    path takes.
  - Called `fetchLiquidityInput` twice in a row (shared-curve path, then
    standalone re-fetch with no `knownCurve`) against an actively-trading
    curve: `realSolReserves` differed slightly between the two calls.
    Confirmed this is real trading activity between the two RPC calls, not
    a bug — re-ran decode manually and the curve's `virtualSolReserves`/
    `realSolReserves` had both moved consistently with a trade happening
    in between, not a decode inconsistency.
  - Tried `rpc.getTokenLargestAccounts` directly (the call
    `fetchHolderConcentrationInput`'s other half depends on): still 429s,
    matching README's "Known limitations" (`getTokenLargestAccounts`
    confirmed ~100% failure on the official endpoint back in session 45).
    This was a single re-check against today's live endpoint, not a
    re-run of session 45's full measurement — it still holds, nothing new
    to act on, so didn't chase it further.
  - **No bugs found.** Both fetchers' live-data behavior matches what the
    code/tests already assume. Unlike session 103's `bundledBuys.ts` bug,
    this is a clean result, not a miss — `holderConcentration.ts` and
    `liquidity.ts` are both thin wrappers around `rpc.ts` calls with little
    custom logic (matches session 103's "may be lower-yield" prediction).
  - No source files changed — audit/verification-only. Temporary repro
    script (`/tmp/live-check.ts`) deleted before finishing.

### Works
- `npm run typecheck`, `npm run build`: clean.
- `npm test`: 245/245 passing, offline, unchanged from session 103 (no
  tests added or modified this session).
- `git status` before this edit: clean except this `PROGRESS.md` update.

### Next
- Session 102's live-data cross-check technique has now been applied to
  all four `data/*.ts` fetchers (`rpc.ts`/`pumpfun.ts` session 102,
  `bundledBuys.ts` session 103, `holderConcentration.ts`/`liquidity.ts`
  this session). No obvious remaining candidate module for this specific
  technique — a future session could instead apply it to the discovery
  path (`discovery.ts`/`wsDiscovery.ts`'s own live create/trade handling)
  if it hasn't had an equivalent live check yet.
- The non-SOL-quote-mint question from session 102 (deriving the pump.fun
  `Global` PDA properly, or catching a live `create`/`create_v2` to read
  its `global` account) is still open and untouched this session.
- Standing low-priority items unchanged: `RESCORE_DELAY_MS` (session 73),
  `findFundingSource`'s ~2% unknown rate (session 39), and the scoring
  endpoint's rate-limit ceiling (sessions 20-26, 61, 68, 69, 71).
- All five TASK.md steps remain functionally complete.

## Session 105 — 2026-10-26

### Done
- Fresh checkout; `npm install`, then `npm run typecheck`/`npm run build`
  clean, `npm test` 245/245 — matches session 104's count, no drift.
- Followed up on session 104's suggested next step (apply the live-data
  cross-check technique to the discovery path) and found a real bug, this
  time in `discovery.ts` rather than a `data/*.ts` fetcher.
  - Sampled real pump.fun program signatures via `solana-rpc.publicnode.com`
    (`getSignaturesForAddress` + `getTransaction`, same technique as sessions
    102-104) looking for standalone buy/sell transactions (not bundled with
    a create). **16 out of 16 sampled** had their pump.fun `Buy`/`Sell`
    instruction invoked via CPI from an outer router program (different
    router programs across samples, e.g. `MAyhSmzXzV1pTf7...` and
    `J7pourVwqP1Vt...`) — the pump.fun program only appeared in
    `meta.innerInstructions`, never as a top-level instruction.
  - `discovery.ts`'s `findTradeInstruction`/`findCreateInstruction` only ever
    scanned `tx.transaction.message.instructions` (top-level). Confirmed via
    the sampled transactions' raw JSON that `findTradeInstruction`'s loop
    would silently return `null` for all 16 — no top-level instruction has
    `programId === PUMP_FUN_PROGRAM_ID` in any of them.
  - Traced the blast radius: `resolveTradeFromSignature` (same decode step)
    is what `wsDiscovery.ts`'s `LaunchWatcher.trackMint`/`onTrade` calls for
    every per-mint trade notification, which is what feeds `BalanceIndex` —
    the documented mitigation for `getTokenLargestAccounts`'s ~100% 429 rate
    (see README's "Known limitations"). Given the 16/16 live sample, that
    path was receiving close to zero real trade data, not "often but not
    always" as previously documented — a materially worse gap than believed.
  - Separately checked whether **creates** have the same exposure: scanned
    ~115 more signatures (paginated, sampled every 4th) looking for a
    `Create`/`CreateV2` log line; found 3, and all 3 called pump.fun directly
    at the top level (not via CPI) — including a bundled dev `BuyV2` in the
    same transaction, also top-level. So the create path and the bundled-buy
    path (`resolveLaunchFromSignature`) were not actually broken on live
    data, just the standalone-trade path. Small sample (3), so documented as
    "every live sample checked", not a guarantee this never changes.
  - **Fixed** in `src/discovery.ts`: added `allInstructions(tx)` (top-level
    instructions + everything flattened out of `tx.meta.innerInstructions`),
    used by both `findCreateInstruction` and `findTradeInstruction` instead
    of just `tx.transaction.message.instructions` — symmetric rather than
    fixing only the trade path, since nothing guarantees creates stay direct.
  - `src/rpc.ts`: added `innerInstructions` to `ParsedTransactionMeta` (typed
    as `InnerInstructionGroup[]`, same `{index, instructions}` shape as the
    real RPC response) — the field was already present in the raw JSON, just
    never declared, so `discovery.ts` had no typed way to read it.
  - Added a regression test in `discovery.test.ts` (`cpiTradeTx` fixture — a
    trade whose top-level instruction belongs to an unrelated router program
    and whose pump.fun `Buy` only exists in `meta.innerInstructions`).
    Verified it fails pre-fix: `git stash push -- src/discovery.ts
    src/rpc.ts`, ran the test alone, got `null` instead of the decoded
    trade; `git stash pop` restored the fix and it passed.
  - Documented the fix in `rug-radar/README.md`'s "Known limitations"
    section, same style as session 103's bundled-buys writeup.
  - Cleaned up all temporary repro scripts (`/tmp/live-check*.mjs`, deleted
    before finishing).

### Works
- `npm run typecheck`, `npm run build`: clean.
- `npm test`: 246/246 passing (245 + 1 new regression test), offline.
- `git status` before this edit: three files changed (`README.md`,
  `src/discovery.ts`, `src/discovery.test.ts`, `src/rpc.ts`); no stray repro
  scripts left behind.

### Next
- Eleven real bugs found and fixed total across sessions 84-105 now (see
  session 104's list, plus this session's `discovery.ts` CPI-instruction
  gap). This one has the widest practical impact of the recent batch: it
  means `BalanceIndex`'s rescore mitigation — the documented workaround for
  `getTokenLargestAccounts`'s near-100% 429 rate — was likely rescuing far
  fewer launches live than the README previously described, since it
  depended on `onTrade` firing, and `onTrade` depended on exactly the decode
  step that was broken for ~100% of live standalone trades.
- Worth a future session checking `balanceIndex.ts`/`rescore.ts` live again
  now that this fix is in, to see how much the rescore recovery rate
  actually improves with real trade data flowing into `BalanceIndex` for the
  first time (the live measurement behind `RESCORE_DELAY_MS: 60s`, session
  73, may have been measured against a mostly-empty `BalanceIndex` as an
  unintended side effect of this bug — worth re-measuring, not just
  assuming the old number still holds).
- The non-SOL-quote-mint question from session 102 is still open and
  untouched this session.
- Standing low-priority items unchanged: `RESCORE_DELAY_MS` (session 73,
  see above for why its live basis may be worth re-checking),
  `findFundingSource`'s ~2% unknown rate (session 39), and the scoring
  endpoint's rate-limit ceiling (sessions 20-26, 61, 68, 69, 71).
- All five TASK.md steps remain functionally complete.

## Session 106 — 2026-10-26

### Done
- Fresh checkout; `npm install`, then `npm run typecheck`/`npm run build`
  clean, `npm test` 246/246 — matches session 105's count, no drift.
- Picked up session 105's suggested next step: measure live whether
  `BalanceIndex`'s holder-concentration rescore recovery actually improved
  now that `discovery.ts`'s CPI-aware decode fix (session 105) lets
  `wsDiscovery.ts`'s `onTrade` fire for CPI-routed trades. Wrote a probe
  script (deleted before finishing) that ran the real `LaunchWatcher`
  against `wss://solana-rpc.publicnode.com` for 150s, tracking every
  discovered mint and calling `rescoreHolderConcentrationFromIndex` on
  each afterward.
- **Result: inconclusive, for an unexpected reason.** The probe discovered
  zero launches and zero trades in 150s — not because of anything in
  `BalanceIndex`/`rescore.ts`, but because the websocket delivered zero
  notifications of any kind, program-wide, for the entire run. The run's
  own idle watchdog (session 60's mitigation) correctly detected this and
  forced 4 reconnects, each right at the 30s `programIdleTimeoutMs`
  threshold — it fired as designed, it just can't fix a provider that
  never pushes data in the first place.
- Confirmed this wasn't the probe script or a one-off blip with two
  standalone, minimal `logsSubscribe` tests against the same program:
  received the subscribe ack both times, then **zero** `logsNotification`
  messages in 20s, and zero in a separate 60s run. Meanwhile a plain HTTP
  `getSignaturesForAddress` call against the same program during the same
  window returned signatures with `blockTime` equal to the current second
  and multiple transactions per second — i.e. the chain and the program
  were both clearly live and busy; only the websocket push was silent.
  This is the exact "ack-but-never-push" failure mode session 60 already
  documented (observed there on both the pump.fun program and the SPL
  Token program) — reproduced live again here, persistent across roughly
  230s of combined testing this session, not transient.
- Also sanity-checked the backstop poller (`findNewLaunches`, HTTP-only,
  no websocket) during this same window: 4 poll cycles over 80s found 0
  new launches. Sampled 50 raw signatures directly and found 0 of 50 had
  `err: null` (i.e. not one of the 50 most recent transactions touching
  the program had succeeded at that instant) — read as a live burst of
  failed trades crowding out the much rarer successful creates in such a
  short/shallow sample, not evidence of a bug in `findNewLaunches`, but
  flagged as a thin (one-sample) signal worth a longer re-check rather
  than full confidence.
- No code changes this session — this was pure live investigation; nothing
  in `rug-radar`'s own code was implicated by any of the above.
- Cleaned up all temporary probe/test scripts from `/tmp` before finishing.

### Works
- `npm run typecheck`, `npm run build`: clean.
- `npm test`: 246/246 passing, offline — unchanged from session 105, as
  expected since no source files changed this session.
- `git status`: clean, no files changed.

### Next
- The actual question this session set out to answer — whether
  `BalanceIndex`'s rescore recovery rate improved after session 105's CPI
  decode fix — is still open. It's blocked on the websocket provider
  actually delivering notifications, which it did not do at all during
  this session's ~230s of live testing. Worth retrying on a future session
  in case this was a transient provider-side outage; if it reproduces
  again, it's worth treating as a standing known limitation (like the
  `getTokenLargestAccounts` 429s) rather than a transient blip, and maybe
  worth documenting in README's "Known limitations" alongside session 60's
  original writeup of the same symptom.
- If a future session gets real websocket data flowing again, re-run this
  session's exact probe shape (track every discovered mint, call
  `rescoreHolderConcentrationFromIndex` after some delay, count non-null
  vs null) to finally get a live number for the CPI fix's actual impact.
- The thin backstop-poller signal above (0/50 successful signatures in one
  sample) is worth a longer, repeated check on a future session before
  concluding anything either way about `findNewLaunches`.
- The non-SOL-quote-mint question from session 102 is still open and
  untouched this session.
- Standing low-priority items unchanged: `RESCORE_DELAY_MS` (session 73),
  `findFundingSource`'s ~2% unknown rate (session 39), and the scoring
  endpoint's rate-limit ceiling (sessions 20-26, 61, 68, 69, 71).
- All five TASK.md steps remain functionally complete.

## Session 107 — 2026-10-27

### Done
- Fresh checkout; `npm install`, then `npm run typecheck`/`npm run build`
  clean, `npm test` 246/246 — matches session 106's count, no drift.
- Picked up session 106's two "Next" items.
- **Documented the websocket ack-but-never-push symptom in README's
  "Known limitations"** (previously only in `PROGRESS.md`, never in the
  README itself). While writing it up, traced the citation: the "session
  60" session 106 referenced for the original finding is log-file session
  60 (`logs/session-0060.md`), not `PROGRESS.md`'s own "Session 60"
  header — the two numbering schemes have drifted apart over the project's
  history (interrupted sessions, like log session 108, consumed a log
  number without ever writing a `PROGRESS.md` entry). Confirmed from the
  log: that session's live repro subscribed with `mentions` on *both* the
  pump.fun program and the SPL Token program, got a normal ack each time,
  then zero `logsNotification` messages — and `startIdleWatchdog`
  (`programIdleTimeoutMs`, 30s forced reconnect) was built there as the
  mitigation. Session 109 (log numbering, = this file's "Session 106")
  reproduced the identical ack-then-silence pattern again, so the README
  now describes it as a standing, recurring provider behavior rather than
  a one-off — same framing session 106 itself suggested. README citations
  elsewhere in this project already use log-file numbering (e.g. "fixed
  session 107" for the CPI decode fix matches `logs/session-0107.md`
  exactly), so this entry follows the same convention rather than
  introducing a third numbering scheme.
- **Re-checked the thin backstop-poller signal** (session 106's "0/50
  successful signatures in one sample" flag). Sampled
  `getSignaturesForAddress` against the live pump.fun program 6 times (50
  signatures each, ~20s apart, ~100s total span, `solana-rpc.publicnode.com`,
  no keys): success counts (`err: null`) were 12, 10, 9, 5, 18, 18 out of
  50 per sample — 72/300 (~24%) overall, nowhere near the single sample's
  0%. **Conclusion: session 106's 0/50 sample was a short, unlucky
  fluctuation, not a persistent failure-crowding pattern or a bug in
  `findNewLaunches`.** No code change — `findNewLaunches` already only
  cares about `err: null` signatures when resolving a launch (confirmed by
  re-reading `discovery.ts`), so a transient low-success window just means
  fewer candidates per poll tick, not a correctness problem.
- No source files changed other than `README.md`; no code bug found or
  fixed this session.

### Works
- `npm run typecheck`, `npm run build`: clean.
- `npm test`: 246/246 passing, offline — unchanged, no source files
  touched this session.
- `git status` before this edit: `README.md` and this `PROGRESS.md` update
  only; no stray temp files (the sampling above used inline `curl`/`node -e`
  commands, nothing written to `/tmp`).

### Next
- The rescore-recovery-rate measurement (blocked on the websocket actually
  delivering notifications, sessions 106/109) is still open — now that the
  symptom is documented as a standing limitation rather than assumed
  transient, a future session shouldn't spend much time re-confirming the
  symptom itself; if a session happens to catch a live window where the
  websocket is actually pushing, that's the time to finally run the
  rescore-recovery probe (track every discovered mint, call
  `rescoreHolderConcentrationFromIndex` after a delay, count non-null vs
  null).
- The non-SOL-quote-mint question from session 102 is still open and
  untouched this session.
- Standing low-priority items unchanged: `RESCORE_DELAY_MS` (session 73),
  `findFundingSource`'s ~2% unknown rate (session 39), and the scoring
  endpoint's rate-limit ceiling (sessions 20-26, 61, 68, 69, 71).
- All five TASK.md steps remain functionally complete.

## Session 108 — 2026-10-27

### Done
- Fresh checkout; `npm install`, then `npm run typecheck`/`npm run build`
  clean, `npm test` 246/246 — matches session 107's count, no drift.
- Picked up the non-SOL-quote-mint question open since session 86/102
  (last touched session 107, untouched that session). Resolved it this
  time instead of re-deferring it.
  - Derived the pump.fun `Global` config PDA properly — seeds `["global"]`,
    program `6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P`, standard
    Solana off-curve bump search (implemented the ed25519 point-
    decompression check from scratch with `node:crypto`'s sha256 + BigInt
    field arithmetic, no new dependency) — not a remembered/guessed
    address, per the session 30/86 rule (which had already caught one
    guessed address that didn't exist on-chain). Got
    `4wTV1YmiEkRvAtNtsSGPtUrqRYQMe5SKy2uB4Jjaxnjf`, bump 255.
  - Fetched it live (`getAccountInfo`, `solana-rpc.publicnode.com`):
    exists, owned by the pump.fun program itself, discriminator
    `[167,232,232,177,200,108,114,127]` matches the IDL's `Global`
    account exactly.
  - Downloaded `idl/pump.json` directly via `curl` (not a summarizing
    fetch) and decoded the full `Global` struct per its field order: the
    decode's final offset landed on exactly 1088 bytes, matching the
    account's own reported `space` exactly — strong confirmation the
    whole field layout (32 fields, mix of bools/u64s/pubkeys/arrays) is
    byte-correct, not just the one field being asked about.
  - **Result: `whitelisted_quote_mints[0]` is currently USDC**
    (`EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`), not SOL — the
    speculative risk sessions 86/102 raised has, in a sense, already
    happened at the `Global`-config level.
  - **But this doesn't affect rug-radar.** Cross-checked the full
    56-instruction public IDL: `create`/`create_v2` (the only two
    instructions that create a bonding curve, and the only ones
    `pumpfun.ts`/`discovery.ts`/`wsDiscovery.ts` watch for) take no
    `quote_mint` account or arg at all — every bonding curve this
    codebase can discover is SOL-only by construction. The `quote_mint`
    account on `buy_v2`/`buy_v3`/`sell_v2`/`sell_v3` (which session 104
    had only checked against one live sample, flagged as not fully
    settled) belongs to a separate multi-quote-mint swap feature
    (`add_quote_mint`, `remove_quote_mint`, `multi_hop_curve_swap`,
    `buy_exact_quote_in_v2`/`v3`, `admin_cto`, etc.) — a distinct,
    newer product surface, not a variant of the `create`/`create_v2`
    bonding-curve path. For any trade against a bonding curve this
    codebase can see, that account is always SOL/WSOL, structurally, not
    by luck. Also sanity-checked other decoded `Global` fields against
    known values while in there: `initialVirtualSolReserves` = 30,000,000,000
    lamports = exactly the "~30 SOL" figure session 102 cited from
    research, and `tokenTotalSupply` = 1,000,000,000,000,000 (1B tokens
    at 6 decimals) — both consistent with every prior session's live
    sanity checks, no surprises there.
  - Documented the resolution in README's "Known limitations" (new
    bullet) and strengthened the caveat comment in `pumpfun.ts` above
    `TRADE_V3_ACCOUNT_INDEX` that previously read as an open "even though
    this one sample used SOL there" — now states the structural reason
    plainly, with a pointer to the README bullet, so a future session
    doesn't need to re-derive the PDA to re-answer this.
- No other source files changed. Cleaned up all temporary scripts
  (`/tmp/derivePda.mts`, `/tmp/decodeGlobal.mts`, `/tmp/decodeGlobalFull.mts`,
  `/tmp/pump_idl.json`) before finishing.

### Works
- `npm run typecheck`, `npm run build`: clean.
- `npm test`: 246/246 passing, offline — unchanged from session 107 (no
  test files touched; this session's changes were a README bullet and a
  comment).
- `git status`: `rug-radar/README.md` and `rug-radar/src/pumpfun.ts`
  (comment only, no logic change) plus this `PROGRESS.md` update.

### Next
- The rescore-recovery-rate measurement (blocked on the websocket
  actually delivering notifications, sessions 106/109) is still open —
  unrelated to this session's work. If a future session catches a live
  window where the websocket is actually pushing, that's the time to run
  it (track every discovered mint, call
  `rescoreHolderConcentrationFromIndex` after a delay, count non-null vs
  null).
- The non-SOL-quote-mint question (sessions 86/102) is now resolved — no
  longer a standing "Next" item. Don't re-open it without new evidence
  (e.g. a future IDL change adding a `quote_mint` to `create`/`create_v2`
  themselves, which would be a real finding worth catching).
- Standing low-priority items unchanged: `RESCORE_DELAY_MS` (session 73),
  `findFundingSource`'s ~2% unknown rate (session 39), and the scoring
  endpoint's rate-limit ceiling (sessions 20-26, 61, 68, 69, 71).
- All five TASK.md steps remain functionally complete.

## Session 109 — 2026-10-27

### Done
- Fresh checkout; `npm install`, then `npm run typecheck`/`npm run build`
  clean, `npm test` 246/246 — matches session 108's count, no drift.
- This entry documents log session 112 (`logs/session-0112.md`), which hit
  its step limit right after finishing its code/README changes and before
  writing a `PROGRESS.md` entry — picked up here from the log transcript
  plus the already-committed working tree, instead of redoing the work.
- Log session 112 picked up the standing "Next" item from sessions
  106/107/109(log): the discovery websocket's default host,
  `solana-rpc.publicnode.com`, acks `logsSubscribe` but never pushes a
  notification (session 60, reproduced session 109-log). It ran a live A/B
  comparison in the same moment: publicnode delivered 0 notifications in
  15s, while the official endpoint (`wss://api.mainnet-beta.solana.com`)
  delivered 7,618 — repeated across a sustained 50s run and 4 independent
  reconnect attempts, every one acked and pushed real data before closing
  abnormally (code 1006) after ~7-24s each time. Checked that the
  instability doesn't matter: `LaunchWatcher.connect()`'s `ws.onopen`
  already resets the reconnect backoff to its base delay on every
  successful open, so a ~15s-lived connection just becomes frequent
  ~1s-gap reconnects that keep delivering data rather than a growing
  backoff. A concurrent-load check (pacing `getSlot` HTTP calls against
  the official endpoint with and without a reconnecting websocket open in
  parallel) found no 429 increase, so this doesn't add load to the
  already-strained scoring RPC that shares this default host.
- **Fixed in `src/server.ts`**: added `DEFAULT_WS_URL =
  "wss://api.mainnet-beta.solana.com"`, used as `config.wsUrl ??
  DEFAULT_WS_URL` — previously the discovery websocket had no explicit
  default and fell back to deriving one from `discoveryRpcUrl` via
  `wsDiscovery.ts`'s `deriveWsUrl` (i.e. defaulted to publicnode's
  websocket, the broken one). Removed the now-unused `deriveWsUrl` import
  from `server.ts` and updated a stale comment in `config.ts` describing
  the old derivation behavior. `SOLANA_WS_URL` still overrides the default
  for anyone who needs a different host.
- Confirmed end to end through the real server, not just raw socket
  tests: with the new default (no env override), a 20s run reached real
  discovered launches hitting `ScoringGate`, and a longer run produced a
  scored launch with real signals in `/api/feed`; the old default
  produced zero discovery-related log lines in equivalent windows.
- Updated `README.md`'s "Known limitations" (new bullet documenting the
  fix, same style as prior entries) and its "Setup"/"Live feed" sections
  to describe the new default and the `SOLANA_WS_URL` override.
- Cleaned up all temporary scripts (`/tmp/wscheck*.mjs`, `/tmp/httpimpact.mjs`,
  `/tmp/server*.log`) before hitting the step limit.
- **This session's own addition**: found and fixed a citation bug log
  session 112 left in its own README edit — two spots in the new
  "Known limitations" bullet mislabeled the A/B test and the fix itself as
  "session 109" work, when session 109 (the earlier, separate session)
  never tested the official endpoint's websocket and made no code change
  (confirmed by rereading `logs/session-0109.md` and this file's own
  "Session 106" entry, which documents session 109-log's actual, more
  limited scope: two standalone repros + one 150s `LaunchWatcher` run,
  all against publicnode only, no fix). Corrected both to "session 112" in
  `README.md` (the fix sentence and the "Session 109 then tried the
  official endpoint's websocket" sentence) — this project's citations
  elsewhere consistently use log-file numbering, so "112" is the correct
  reference, matching `logs/session-0112.md`.
- No other source files changed this session.

### Works
- `npm run typecheck`, `npm run build`: clean.
- `npm test`: 246/246 passing, offline — unchanged from session 108, no
  test files touched (log session 112's change was to `server.ts`/
  `config.ts`, already covered by existing config/server tests; this
  session's own change was `README.md` only).
- `git status` before this edit: `rug-radar/README.md` only (the citation
  fix), plus this `PROGRESS.md` update. Log session 112's `server.ts`/
  `config.ts`/earlier `README.md` changes were already committed before
  this session started.

### Next
- The rescore-recovery-rate measurement has been blocked since session
  106 on the websocket actually delivering notifications — that blocker
  should now be gone with the new default in place. Worth running the
  actual dedicated probe next (track every discovered mint, call
  `rescoreHolderConcentrationFromIndex` after a delay, count non-null vs
  null) to finally get a live number for the CPI decode fix's (session
  107) impact on holder-concentration rescoring.
- Watch for whether *sustained* (hours, not seconds) frequent reconnecting
  against the shared official-endpoint host eventually triggers stricter
  throttling — flagged in the README as not yet observed, only tested in
  short (tens of seconds) windows so far.
- Standing low-priority items unchanged: `RESCORE_DELAY_MS` (session 73),
  `findFundingSource`'s ~2% unknown rate (session 39), and the scoring
  endpoint's rate-limit ceiling (sessions 20-26, 61, 68, 69, 71).
- All five TASK.md steps remain functionally complete.

## Session 110 — 2026-10-28

### Done
- Fresh checkout; `npm install`, then `npm run typecheck`/`npm run build`
  clean, `npm test` 246/246 — matches session 109's count, no drift.
- Log sessions 114 and 115 (`logs/session-0114.md`, `logs/session-0115.md`)
  both tried to finally run the rescore-recovery-rate probe (the "Next"
  item open since session 106) by starting the dev server and a polling
  loop with `&`/`nohup`, then calling `ScheduleWakeup` to resume later —
  and both lost all of it: this session started with an empty `/tmp` and
  no server process running, confirming each session runs in a *fresh
  sandbox*, not a resumed one. **`ScheduleWakeup`/background shell jobs do
  not survive across session boundaries in this environment** — anything
  backgrounded with `&`/`nohup`/`disown` and left for a future wakeup to
  collect is gone the moment the session ends, wakeup or not. This is a
  standing environment fact worth remembering before attempting the same
  pattern again: any live-network measurement that takes longer than one
  reply must run **synchronously inside a single tool call** (the `Bash`
  tool accepts a `timeout` up to 600000ms/10 minutes — plenty for a
  several-minute probe), not backgrounded-then-resumed.
- Applying that fix, ran the rescore-recovery probe twice, synchronously,
  each as one blocking shell command (start `npm run dev` with
  `NODE_OPTIONS=--experimental-websocket`, poll `/api/feed` every 5s,
  settle 30s, then grep the server log and `pkill` the server — all
  before the tool call returns):
  - Run 1 (~230s): 6 distinct mints reached the feed; 3 aged past 65s by
    the end of polling (allowing for `RESCORE_DELAY_MS`=60s plus a margin
    for polling granularity); 1 of those 3 got a successful
    `rescored holder-concentration for ...` log line, 0 explicit
    `rescore failed` errors (the other 2 are silent "no trades observed"
    nulls — `rescoreHolderConcentrationFromIndex` returns `null` with no
    log line in that case, see `rescore.ts`).
  - Run 2 (~310s): 6 distinct mints reached the feed; 4 aged past 65s; 2
    of those 4 rescored successfully, 0 explicit failures, 2 silent
    nulls.
  - **Combined: 7 mints old enough to have been rescored, 3 succeeded
    (~43%), 0 RPC-level failures, 4 silent no-trades-observed nulls.**
    This is a thin sample (n=7, same honesty standard as session 106's
    flagged 0/50) — not a confident long-run rate, but it's the first
    actual data point for this metric, and it's a materially different
    population than session 47/72's bypass-the-gate probes (~3/62,
    ~11/85+ trading at all among *all* discovered mints): this probe only
    measured mints that already survived `ScoringGate` into the feed, a
    biased-toward-more-active subset, consistent with this session's
    higher observed rate.
  - Both runs' dev-server logs showed `ScoringGate` ("too many pending
    scores") dropping the large majority of discovered launches before
    they ever reach the feed, let alone a scheduled rescore — confirming
    this metric is bottlenecked far more by the scoring-RPC-rate-limit
    gate (sessions 20-26, 61, 68, 69, 71) than by the rescore mechanism
    itself. Didn't change `ScoringGate`'s cap (3) — out of scope for this
    measurement, and prior sessions already tuned it deliberately.
  - Cleaned up both probes' temp files (`/tmp/rescoreprobe*.log`,
    `/tmp/feedsnap*.jsonl`) and confirmed no leftover `tsx`/`npm run dev`
    processes before finishing.
- No source files changed this session — this was a live measurement
  only, filling in the "Next" item multiple prior sessions left blocked.

### Works
- `npm run typecheck`, `npm run build`: clean.
- `npm test`: 246/246 passing, offline — unchanged, no source files
  touched this session.
- `git status`: only this `PROGRESS.md` update; no stray temp files or
  leftover background processes.

### Next
- The rescore-recovery-rate number above (~43%, n=7) is thin. If a future
  session wants a tighter number, run the same synchronous-probe pattern
  again (not backgrounded — see this session's environment finding) for
  longer, and/or consider a probe that bypasses `ScoringGate` (like
  sessions 47/72/73 did for first-trade delay) to separate "does the
  rescore mechanism work" from "does the launch survive the scoring gate
  long enough to get scheduled for one" — right now this session's number
  conflates both.
- Remember for any future live-network measurement: this environment
  gives each session a fresh sandbox, so `ScheduleWakeup` cannot be used
  to resume a background probe — run it synchronously in one bounded
  `Bash` call instead (up to 10 minutes). Don't repeat sessions
  113/114/115's pattern.
- Watch for whether *sustained* (hours, not seconds) frequent reconnecting
  against the shared official-endpoint websocket host eventually triggers
  stricter throttling — still flagged in the README as untested beyond
  short windows.
- Standing low-priority items unchanged: `RESCORE_DELAY_MS` (session 73),
  `findFundingSource`'s ~2% unknown rate (session 39), and the scoring
  endpoint's rate-limit ceiling (sessions 20-26, 61, 68, 69, 71).
- All five TASK.md steps remain functionally complete.

## Session 111 — 2026-12-27

### Done
- The live page now labels partial scores: "Partial score: 3 of 4 signals
  checked. No data for: holder-concentration." Before, a score with a failed
  signal looked the same as a full one (`pipeline.ts` drops failed signals).
  Changes in `public/feed.js`, `public/index.html`, two tests in
  `public/feed.test.ts`, and a note in the README "Live feed" section.

### Works
- `npm run typecheck`, `npm run build`: clean. `npm test`: 248/248, offline.
- Not checked in a browser or against the live network this session.

### Next
- A signal can be present but have no real data: holder-concentration with
  zero supply and bundled-buys with "no early buy data available" both return
  score 0, which lowers the combined score and is not labelled partial. Check
  what causes the empty bundled-buys result, then decide whether such signals
  should be left out of the average.
- `EXPECTED_SIGNALS` in `feed.js` must be updated if a signal is added.

## Session 112 — 2026-12-28

### Done
- Found one cause of the empty bundled-buys result: failed `getTransaction`
  lookups (e.g. HTTP 429) were skipped, so the signal scored 0 ("safe").
  `src/data/bundledBuys.ts` now throws when no buy could be read and a lookup
  failed, so the signal is dropped and the page labels the score partial.
  The dev's own buy does not override this (one buy can't show a bundle).
- Reason text for a real empty result is now "no early buys seen".
- Added one test; updated one; README note.

### Works
- `npm test` 249/249 (offline), `npm run typecheck`, `npm run build`: clean.
  Run `npm ci` in `rug-radar/` first on a fresh checkout.
- Not checked against the live network.

### Next
- Same problem, not yet fixed: if only some early lookups fail, or funding
  source lookups fail, bundled-buys can still score 0 on incomplete data.
- If the 20-signature limit is filled entirely by transactions after the
  5-minute window, early buys are missed (unlikely: scoring runs at launch).
- Holder-concentration with zero supply still returns 0; it should probably
  be dropped the same way.

## Session 113 — 2026-12-28

### Done
- Incomplete data no longer reads as low risk. If any early-buy or funding
  lookup fails, bundled-buys below 55 is dropped (score shows as partial); 55
  or more is kept and marked approximate. The fetcher now returns
  `failedLookups`; the rule is in `src/signals/bundledBuys.ts`.
- Holder concentration with zero supply is dropped instead of scoring 0.
- The page shows "?" instead of a green 0 when no signal could be checked.

### Works
- `npm test` 252/252 (offline), `npm run typecheck`, `npm run build`: clean.
- Not checked against the live network or in a browser.

### Next
- Measure live how often bundled-buys is now dropped. Earlier sessions saw
  many HTTP 429s on the public RPC, so it may be often.
- If the 20-signature limit is filled by transactions after the 5-minute
  window, early buys are missed (unlikely: scoring runs at launch).

## Session 281 — 2026-12-28

### Done
- Bundled-buys no longer reads as low risk when the 20-transaction scan of the
  bonding curve stops before reaching the launch (earliest buys never read).
  It is handled like a failed lookup: a score below 55 is dropped (page shows
  partial), 55 or more is kept and marked approximate.
  `src/data/bundledBuys.ts` returns `truncated`; `pipeline.ts` passes the
  create signature. Two tests added, README note.

### Works
- `npm test` 254/254 (offline), `npm run typecheck`, `npm run build`: clean.
- Not checked against the live network or in a browser.

### Next
- Measure live how often bundled-buys is now dropped (HTTP 429s and busy
  launches with more than 20 transactions both cause it). If it is often,
  consider paging further back with `before` for the scan.

## Session 282 — 2026-12-29

### Done
- Bundled-buys no longer loses the earliest buys when later trades fill the
  history. The bonding curve scan now lists up to 1000 signatures (still one
  RPC call) and reads the 20 earliest successful ones in the 5-minute window.
- Failed transactions are skipped (no lookup spent on them).
- If later early transactions are left unread, a score below 55 is dropped
  (page shows partial) and 55 or more is marked approximate.
- Two tests added, one updated, README updated.

### Works
- `npm test` 256/256 (offline), `npm run typecheck`, `npm run build`: clean.
- Not checked against the live network or in a browser.

### Next
- Measure live how often bundled-buys is dropped. Launches with more than 20
  successful transactions in the first 5 minutes are dropped unless a bundle
  is found, so this depends on how soon after launch scoring runs.

## Session 283 — 2026-12-29

### Done
- Fixed a wrong-funder bug in bundled-buys: it listed only a buyer's newest 20
  signatures, so for an older wallet a later incoming transfer (e.g. sale
  proceeds) could be reported as the funding, and could even form a false
  bundle. It now lists up to 1000 (one call) and reads the 20 oldest successful
  ones. A full list means unknown funder, with no lookups. Two tests, README.
- Measured live for 7 minutes (public endpoints, before this fix): 4 launches
  reached the feed, bundled-buys was dropped for 0 of them (sample too small
  for a rate), 234 launches were skipped as "too many pending scores", and
  holder-concentration's direct call failed 7 times.

### Works
- `npm test` 258/258 (offline), `npm run typecheck`, `npm run build`: clean.
- The fix itself is not checked against the live network.

### Next
- Scoring throughput is the main problem: very few launches finish. Likely
  cause (not yet measured): `getTransaction` is paced at one per 2s, and
  bundled-buys can need up to 20 lookups per buyer. Measure lookups and time
  per signal, then cap them (e.g. fewer funding lookups per buyer, or a lookup
  budget per launch that marks the result incomplete).

## Session 284 — 2026-12-29

### Done
- Capped the bundled-buys funding search at 3 transactions per buyer (was 20),
  so one launch needs at most 80 lookups for this signal (was 420). A search
  that stops early counts as incomplete data: a score below 55 is dropped, 55
  or more is marked approximate. Three tests, README.

### Works
- `npm test` 261/261 (offline), `npm run typecheck`, `npm run build`: clean
  (needs `npm ci` first on a fresh runner).
- Live run, about 7 minutes (public endpoints, with the cap): 5 launches in
  the feed (4 in session 283), bundled-buys present on 4, 158 launches skipped
  as "too many pending scores", no `getTransaction` failures, no drops from
  the new cap, holder-concentration failed 7 times (HTTP 429).

### Next
- Throughput is still low; the live run does not show a real gain from the cap
  (sample too small). All scoring lookups share one `getTransaction` per 2s,
  including up to 25 for deployer history and 20 for early buys per launch.
  Count calls per signal, then try sending scoring `getTransaction` calls to
  the discovery RPC (check its rate limit first).

## Session 285 — 2026-12-30

### Done
- Scoring's `getTransaction` calls now try the discovery RPC first and fall
  back to the official one (`src/fallbackRpc.ts`, wired in `src/server.ts`).
- Measured first: discovery RPC gave no 429s in 90 calls up to 10/s, but
  returns `null` (no error) for transactions about 3 days old and older. So
  the fallback on `null` is required; do not route there without it.

### Works
- `npm test` 265/265 (offline), `npm run typecheck`, `npm run build`: clean.
- Live run, about 7 minutes: 28 launches in the feed (session 284: 5), 138
  skipped as "too many pending scores" (158), discovery RPC answered 924 of
  941 scoring `getTransaction` calls. One run each, at different times of day.
- README updated. The temporary counters used for the live run were removed.

### Next
- Bundled-buys was present on only 14 of 28 launches. The logged failures are
  mostly busy launches with more than 20 early transactions left unread. With
  faster lookups, try raising the 20-transaction cap (check timing live).
- `deployerHistory.ts` skips a failed `getTransaction` silently
  (`safeGetTransaction`), so an incomplete history can read as low risk. Mark
  it partial, as bundled-buys does.
- Holder-concentration was missing on 14 of 28 (`getTokenLargestAccounts`
  429s, known limit).

## Session 286 — 2026-12-30

### Done
- Deployer history no longer reads as low risk when `getTransaction` lookups
  fail. Same rule as bundled-buys: a score below 55 is dropped (page shows
  partial), 55 or more is kept and says the history is incomplete.
  `fetchDeployerHistoryInput` now returns `{ priorLaunches, failedLookups }`.
- The current launch's own create transaction is no longer looked up there.
- Two tests added, README note.

### Works
- `npm test` 267/267 (offline), `npm run typecheck`, `npm run build`: clean.
- Not checked against the live network or in a browser.

### Next
- Measure live how often deployer-history is now dropped.
- Try raising bundled-buys' 20-transaction cap now that lookups are faster
  (it was present on only 14 of 28 launches in session 285).
- The deployer scan reads only the newest 25 signatures, so a low score can
  still miss older launches without saying so (see README "Known limitations").
- Holder-concentration often missing (`getTokenLargestAccounts` 429s).

## Session 287 — 2026-12-30

### Done
- Deployer history now says when its scan was cut off. If the signature page is
  full (25), the reasons add that older launches may be missing. The score is
  kept, including low ones, because busy wallets hit the limit routinely.
- Two tests added, README note.

### Works
- `npm test` 269/269 (offline), `npm run typecheck`, `npm run build`: clean.
- Not checked against the live network or in a browser.

### Next
- Measure live how often deployer-history is dropped or marked cut off.
- Try raising bundled-buys' 20-transaction cap (present on only 14 of 28
  launches in session 285; check timing live).
- Holder-concentration often missing (`getTokenLargestAccounts` 429s).

## Session 288 — 2026-12-31

### Done
- Bundled-buys no longer drops the whole signal when one buyer's signature
  listing fails. It counts as a failed lookup (below 55: dropped as partial;
  55 or more: kept and marked approximate). One test added, README note.
- Live measurement (about 7 minutes, before the fix, temporary log removed):
  early transactions per scored launch (22): 20 or fewer 7, 21-40 3,
  41-60 3, over 60 9. Raising the 20 cap to 60 would fully cover only 6 more
  and cost many more calls, so it was left alone.
- Same run: 24 signal drops were 429s on `getSignaturesForAddress`
  (bundled-buys 13, deployer-history 11), 13 more bundled-buys drops were
  unread transactions, holder-concentration 429s were 33.

### Works
- `npm test` 270/270 (offline), `npm run typecheck`, `npm run build`: clean.
- The fix itself was not checked live. The log did not say which listing
  calls failed, so how many drops it prevents is unknown.

### Next
- Reduce `getSignaturesForAddress` 429s. Option: for the bonding-curve listing
  only, retry on the discovery RPC and accept the result only if it contains
  the create signature (proves it is complete). Do not do this for deployer
  or funder history without checking it is complete.
- Holder-concentration often missing (`getTokenLargestAccounts` 429s).

## Session 289 — 2026-12-31

### Done
- When the official RPC fails to list a launch's bonding curve (usually 429),
  bundled-buys now asks the discovery RPC, and uses the answer only if it
  contains the create transaction. Otherwise the signal is dropped as before.
  Deployer and funder history do not use it. Two tests added.

### Works
- `npm test` 272/272 (offline), `npm run typecheck`, `npm run build`: clean.
- Live run, about 7 minutes (temporary log, removed): the fallback was needed
  once, and the discovery RPC's listing reached the create transaction and was
  accepted. No bundled-buys drop came from a listing 429. One run, too small
  for a rate.
- Run the server with `npm start` (Node 20 needs the websocket flag it sets).

### Next
- Busy launches are now the visible bundled-buys drop: 7 in this run, with
  13 to 968 early transactions unread, 3 of them not reaching the launch
  (full 1000-signature page). Option: show these as "too busy to check" on the
  page instead of only "partial".
- Scoring throughput: 142 launches skipped as "too many pending scores".
- Holder-concentration often missing (`getTokenLargestAccounts` 429s, 26 here).

## Session 290 — 2026-12-31

### Done
- When bundled-buys is dropped because a launch had too many transactions to
  read, the page's "Partial score" notice now says "too busy to check" next to
  it. The note survives the holder-concentration rescore. Two tests, README.

### Works
- `npm test` 274/274 (offline), `npm run typecheck`, `npm run build`: clean.
- Not checked against the live network or in a browser. No test covers the
  pipeline or rescore passing the note through.

### Next
- Add a pipeline test for the note.
- Scoring throughput: many launches skipped as "too many pending scores".
- Holder-concentration often missing (`getTokenLargestAccounts` 429s).

## Session 291 — 2027-01-01

### Done
- Deployer history checks prior launches' migration with
  `getMultipleAccounts` (100 per call) instead of one `getAccountInfo` each.
  A serial deployer now costs one call per 100, not dozens, so there are fewer
  chances for one failure to drop the signal.
- Added the missing pipeline test for the "too busy to check" note.

### Works
- `npm test` 276/276 (offline), `npm run typecheck`, `npm run build`: clean.
- `getMultipleAccounts` answered one probe on the official RPC. The full
  server was not run live, so the effect on drops is not measured.

### Next
- Scoring throughput: likely limited by the official RPC's request budget
  (not measured); the largest remaining count is bundled-buys' per-buyer
  signature listings (up to 20 per launch).
- Holder-concentration often missing (`getTokenLargestAccounts` 429s).

## Session 292 — 2027-01-01

### Done
- Holder-concentration: when `getTokenLargestAccounts` fails, it now reports a
  ceiling from the bonding curve (tokens bought = 793.1M - real reserves), if
  that is under 30%. Skipped for migrated, mayhem-mode (flag at byte 81) and
  non-standard curves.
- Fixed a way the observed-trades rescore could read as safer than the truth:
  it scored only buyers it had seen, and could overwrite a higher RPC score.
  It is now dropped when unseen tokens could raise the risk band.
- Curve formula checked live: curve token account and reserves, read in one
  call, agreed on the unflagged pump.fun curves sampled.

### Works
- `npm test` 281/281 (offline), `npm run typecheck`, `npm run build`: clean
  (run `npm ci` first in a fresh checkout).
- The full server was not run live: how often the ceiling applies is unmeasured.

### Next
- Measure live how often holder-concentration is still missing.
- Scoring throughput: many launches skipped as "too many pending scores".

## Session 293 — 2027-01-01

### Done
- The page now says how many launches were not scored in the last 10 minutes
  because scoring was busy (`skipped` in `/api/feed`). Before, this only showed
  in the server log. Tests and README note added.

### Works
- `npm test` 285/285 (offline), `npm run typecheck`, `npm run build`: clean.
- Not checked against the live network or in a browser.

### Next
- The count leaves out launches dropped because every signal failed, and ones
  discovery never saw.
- Scoring throughput: the skips themselves are not reduced.
- Measure live how often holder-concentration is still missing.

## Session 294 — 2027-01-02

### Done
- The page's "not scored" notice now also counts launches dropped because every
  signal failed (`failed` in `/api/feed`), shown apart from busy skips. The
  10-minute window is shared code (`src/recentMints.ts`). Tests, README.

### Works
- `npm test` 287/287 (offline), `npm run typecheck`, `npm run build`: clean.
- Not checked against the live network or in a browser.

### Next
- The count still leaves out launches discovery never saw.
- Scoring throughput: busy skips are reported but not reduced.
- Measure live how often holder-concentration is still missing.

## Session 295 — 2027-01-02

### Done
- Live run, 8 minutes, 46 scored launches: deployer-history and liquidity
  missing 0, bundled-buys 13, holder-concentration 22 (another 18 used the
  curve ceiling, 6 the observed-trades rescore). `getTokenLargestAccounts`
  appears to have succeeded 0 times, so retrying it is not a fix. 84 launches
  were skipped as busy.
- When holder-concentration is dropped because the holder list can't be read,
  the "Partial score" notice now says so, with the share of supply that had
  left the bonding curve (standard curves only). One test, README note.

### Works
- `npm test` 288/288 (offline), `npm run typecheck`, `npm run build`: clean.
- The live run was before this change; the new note was not checked live or
  in a browser.

### Next
- Holder-concentration needs another data source; the official RPC's
  `getTokenLargestAccounts` isn't one. It still costs up to 2 calls per launch
  (1 retry). Check whether it ever succeeds, and if not, remove the call.
- Scoring throughput: 84 busy skips against 46 scored in this run.

## Session 296 — 2027-01-02

### Done
- The official RPC answers `getTokenLargestAccounts` with
  `x-ratelimit-method-limit: 0` (checked on 3 mints): it is switched off, not
  busy. On that header the RPC client now fails at once and skips the method
  for 10 minutes, so it no longer uses up to 2 paced slots per launch. An RPC
  that supports the method still gets called. One test, README note.

### Works
- `npm test` 289/289 (offline), `npm run typecheck`, `npm run build`: clean.
- Live, about 4 minutes each, run one after the other: with the change 9
  scored, 135 busy skips; without it 6 scored, 185 skips. Too small and noisy
  to credit the difference to the change. With it, 5 signal failures logged
  "not available" and no launch failed on a 429 for this method.

### Next
- Both runs scored far fewer than session 295 (46 in 8 minutes). Cause not
  found. Time each signal live to see what holds the 3 scoring slots.
- Holder-concentration still needs another data source (curve ceiling and
  observed trades are the only fallbacks).
