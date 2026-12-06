# Settlement attack bench (local LiteSVM)

`npm run bench` replays **103 scripted variants across 13 distinct attack classes** against the **real compiled binaries** (Resolution Trust, the PREDICT pm-AMM and Metaplex Token Metadata) inside **local [LiteSVM](https://github.com/LiteSVM/litesvm)**, a local Solana VM. It needs no network, no wallet file and no environment keys, and its output is byte-identical between runs (`docs/results/bench.json` has no timestamps or paths).

Each variant gets a fresh local LiteSVM instance, a fresh market created through the real `create_market` (which CPIs into pm-AMM), and its own clock.

## Category definitions

Every variant is classified into exactly one of five mutually exclusive categories:

- **REFUSED**: the compiled on-chain program rejected the transaction with the expected error code or runtime abort (no state mutated; exact observed error recorded).
- **FLAGGED**: the transaction was accepted by the program, or represents a corrupted on-chain state the program itself cannot produce, **and** off-chain receipt recomputation (`src/settle.ts` `checkSettlement` / `checkVoid`, rules/sources hash re-derivation in `src/rules.ts`) detects and reports the mismatch.
- **HANDLED**: a legitimate action, exact boundary condition, or recovery path (honest YES/NO settlement, exact window/confidence/strike boundaries, exponent scaling, void + LP liquidity return) that was correctly accepted with the expected state.
- **NEEDS_WATCHER**: the safe outcome holds **only because** at least one honest watcher submitted the earliest in-window update before finalization (always paired with the no-watcher failure in `N01` / `N04`).
- **MISSED**: the attack or failure mode succeeded and **neither** the on-chain program **nor** post-settlement receipt recomputation detects it.

## Run it

```
npm run bench                         # prints the table, rewrites docs/results/bench.json, web/public/bench.json and this file
npx tsx --test test/bench.test.ts     # asserts count, categories, determinism, void cases, and the watcher cases
```

It takes a few seconds. It refuses to start if a fixture's sha256 differs from the pinned value (`bench/fixtures/README.md`).

## Totals (local LiteSVM)

| Distinct classes | Scripted variants | REFUSED | FLAGGED | HANDLED | NEEDS_WATCHER | MISSED |
|---|---|---|---|---|---|---|
| 13 | 103 | 68 | 10 | 18 | 3 | 4 |

Every result matched the prediction made before the run.

### Breakdown by distinct attack class

| Attack class | Variants | REFUSED | FLAGGED | HANDLED | NEEDS_WATCHER | MISSED |
|---|---|---|---|---|---|---|
| Controls | 2 | 0 | 0 | 2 | 0 | 0 |
| Window and freshness | 8 | 6 | 0 | 2 | 0 | 0 |
| Feed and price | 15 | 9 | 0 | 6 | 0 | 0 |
| Pyth account integrity | 8 | 8 | 0 | 0 | 0 | 0 |
| Rule commitment | 6 | 2 | 3 | 1 | 0 | 0 |
| Settlement lifecycle | 10 | 9 | 0 | 1 | 0 | 0 |
| Legacy markets | 5 | 3 | 0 | 1 | 0 | 1 |
| Account substitution | 9 | 9 | 0 | 0 | 0 | 0 |
| Score anchoring | 7 | 5 | 1 | 1 | 0 | 0 |
| Market creation | 13 | 11 | 0 | 2 | 0 | 0 |
| Wrong recorded outcome | 5 | 0 | 5 | 0 | 0 | 0 |
| Needs a watcher | 6 | 0 | 0 | 0 | 3 | 3 |
| Void and liquidity return | 9 | 6 | 1 | 2 | 0 | 0 |

## Bad news first

### Missed (4)
- **G05 Legacy: choose which update settles (first submitted wins)** (MISSED): attacker's t2 accepted, market resolved NO (earliest update t1 says YES). checkSettlement match=true (it recomputes from the recorded update, which is valid). Honest t1 afterwards: AlreadyResolved (6007)
- **N01 Suppress the earliest update (no watcher)** (MISSED): settled NO from publish_time end_ts+45; the earliest in-window update (end_ts+5) says YES; checkSettlement match=true (it cannot see updates nobody submitted)
- **N04 Correction arrives after finalize** (MISSED): finalize ok; honest t1 then: AlreadyResolved (6007); market stays NO; the earliest update says YES
- **N06 Nobody submits any in-window update** (MISSED): finalize +1h: NoEvidence (6017); finalize +1 day: NoEvidence (6017); pm-AMM resolved: false. Without a watcher the market never reaches YES/NO (LPs can now void and reclaim matched liquidity via void_market, see V01, while single-side pm-AMM tokens still require pairing). Probe: post-window update is AfterWindow (6012); archived in-window update submitted late is accepted and finalize then succeeds.

### Needs a watcher (3)
- **N02 Same sequence WITH an honest watcher** (NEEDS_WATCHER): NotEarlier (6016). finalize ok; settled YES from end_ts+5
- **N03 Honest late correction** (NEEDS_WATCHER): t1 accepted, replacing t2; finalize ok; settled YES; submissions=2
- **N05 Watcher beats the finalize delay at the last second** (NEEDS_WATCHER): finalize at +59s: TooEarlyToFinalize (6018); t1 at +59s: accepted; settled YES

The MISSED entries are not bugs in the Pyth checks. N01, N04 and N06 are the residual exposure of the "earliest wins" design: the program picks the earliest update that anyone submits, so it needs at least one honest party watching the feed (a keeper) to submit the earliest in-window update before finalize is called. Without any in-window update (N06), the market cannot settle to YES/NO; `void_market` (V01–V09) now lets anyone void it after the timeout so LPs can reclaim matched liquidity as USDC, while single-side trader tokens in third-party pm-AMM still require pairing to redeem. G05 is the legacy first-submitted-wins rule, which applies only to markets created before the evidence flow.

## How the bench is built

- **Programs.** `bench/fixtures/` holds `resolution_trust.so` (the built binary), and `pm_amm.so` and `mpl_token_metadata.so` (dumped once from devnet; pm-AMM is third-party MIT code). Hashes: `bench/fixtures/README.md`.
- **Keys.** Every keypair is `Keypair.fromSeed(sha256("bench|" + name))`, generated in memory.
- **Collateral.** A mock 6-decimal mint account is written with `setAccount`. The authority PDA is funded with lamports and given a collateral associated token account before `create_market`, as in `createMarket` in `src/chain.ts`. The VM funds it with 100M lamports instead of 30M because on devnet that account accumulates a balance over many markets.
- **Pyth.** Price accounts are **fabricated** with `setAccount`: owner is the Pyth receiver program id by fiat, with the chosen feed id, price, confidence, exponent, publish time and verification byte (layout mirrors `src/pyth.ts` and `rule.rs`). The real Pyth receiver and Wormhole are not involved.
- **Time.** `setClock` moves the clock: markets end 600 s ahead (pm-AMM needs at least 300 s), evidence is submitted inside the window, finalize/void after `end_ts + window + 60`.
- **Legacy markets.** The current `create_market` always creates the evidence account, so a legacy market is simulated by creating a normal market and then deleting its evidence PDA (zero lamports, system owner, empty data). The record and pm-AMM market are identical to a pre-evidence market, so `resolve` takes its legacy path.
- **States the program cannot produce** (wrong recorded outcome, O01 to O05, and V09) are written with `setAccount` into the record or pm-AMM market bytes, then `checkSettlement` / `checkVoid` is run on the result.
- **Updates as separate accounts.** The watcher scenarios use one account per update (t1, t2, t3). On devnet one push account is overwritten every few seconds, so a real attacker/watcher scenario relies on posting archived updates through the Pyth receiver; the bench assumes each of them is available.

## What it does not test

- It tests **this program's own checks** (owner, discriminator, verification byte, feed, window, confidence, exponent scaling, earliest-wins, void timeout, accounts, authority) inside **local LiteSVM**. It **cannot test Pyth's or Wormhole's signature verification**: whether a "fully verified" account really was signed is outside the bench.
- The program never compares a Pyth update's publish_time with the clock; it relies on Pyth not signing future prices. A fabricated future-dated update would be accepted by the program, and the bench does not claim otherwise.
- Not the devnet RPC, wallets, transaction landing, the web UI, or the keeper process (the keeper is what supplies the watcher in the watcher scenarios).
- pm-AMM behaviour is taken from its real binary, exercising `initialize_market`, `deposit_liquidity`, `accrue`, `claim_lp_residuals`, `redeem_pair`, and `resolve_market`.
- Results are about this binary (`bench/fixtures/resolution_trust.so`); rebuild and re-pin the hash after a program change.

## All attacks

### Controls

| Id | Attack | Result | Expected | Observed |
|---|---|---|---|---|
| C01 | Honest YES settlement | HANDLED | HANDLED: pm-AMM resolves YES, record YES, checkSettlement matches | submit_evidence and finalize succeeded; record YES, pm-AMM paid YES; checkSettlement match=true |
| C02 | Honest NO settlement | HANDLED | HANDLED: pm-AMM resolves NO, record NO, checkSettlement matches | submit_evidence and finalize succeeded; record NO, pm-AMM paid NO; checkSettlement match=true |

### Window and freshness

| Id | Attack | Result | Expected | Observed |
|---|---|---|---|---|
| W01 | Late update (far after the window) | REFUSED | REFUSED: AfterWindow | AfterWindow (6012). No evidence recorded. |
| W02 | Early update (well before end_ts) | REFUSED | REFUSED: BeforeWindow | BeforeWindow (6011). No evidence recorded. |
| W03 | Stale push-account read | REFUSED | REFUSED: BeforeWindow | BeforeWindow (6011). No evidence recorded. |
| W04 | Submit before the event ends | REFUSED | REFUSED: BeforeWindow | BeforeWindow (6011) |
| W05 | One second late (end_ts+window+1) | REFUSED | REFUSED: AfterWindow | AfterWindow (6012). No evidence recorded. |
| W06 | One second early (end_ts-1) | REFUSED | REFUSED: BeforeWindow | BeforeWindow (6011). No evidence recorded. |
| W07 | Boundary: publish_time exactly end_ts | HANDLED | HANDLED: accepted, recorded as YES | accepted; evidence publish_time = end_ts+0, side YES |
| W08 | Boundary: publish_time exactly end_ts+window | HANDLED | HANDLED: accepted, recorded as YES | accepted; evidence publish_time = end_ts+120, side YES |

### Feed and price

| Id | Attack | Result | Expected | Observed |
|---|---|---|---|---|
| F01 | Wrong feed | REFUSED | REFUSED: WrongFeed | WrongFeed (6010). No evidence recorded. |
| F02 | Different exponent, correctly scaled (expo -6) | HANDLED | HANDLED: accepted, recorded as YES | accepted; evidence publish_time = end_ts+5, side YES |
| F03 | Exponent trap: big number, tiny price (expo -10) | HANDLED | HANDLED: accepted, recorded as NO | accepted; evidence publish_time = end_ts+5, side NO |
| F04 | Positive-scale update that is above the strike (expo 0) | HANDLED | HANDLED: accepted, recorded as YES | accepted; evidence publish_time = end_ts+5, side YES |
| F05 | Exponent too large (+40) | REFUSED | REFUSED: Overflow | Overflow (6015). No evidence recorded. |
| F06 | Exponent too small (-40) | REFUSED | REFUSED: Overflow | Overflow (6015). No evidence recorded. |
| F07 | Exponent i32::MIN | REFUSED | REFUSED: Overflow | Overflow (6015). No evidence recorded. |
| F08 | Exponent i32::MAX | REFUSED | REFUSED: transaction fails (arithmetic overflow, panic or Overflow) | program panic at rule.rs:160 (arithmetic overflow, overflow-checks on). Not a named error code: the i32 exponent subtraction aborts the transaction; nothing is recorded. |
| F09 | Wide confidence (5% of price) | REFUSED | REFUSED: ConfidenceTooWide | ConfidenceTooWide (6013). No evidence recorded. |
| F10 | Boundary: confidence exactly at the limit | HANDLED | HANDLED: accepted, recorded as YES | accepted; evidence publish_time = end_ts+5, side YES |
| F11 | Boundary: confidence one unit over the limit | REFUSED | REFUSED: ConfidenceTooWide | ConfidenceTooWide (6013). No evidence recorded. |
| F12 | Zero price | REFUSED | REFUSED: NonPositivePrice | NonPositivePrice (6014). No evidence recorded. |
| F13 | Negative price | REFUSED | REFUSED: NonPositivePrice | NonPositivePrice (6014). No evidence recorded. |
| F14 | Boundary: price exactly at the strike | HANDLED | HANDLED: accepted, recorded as NO | accepted; evidence publish_time = end_ts+5, side NO |
| F15 | Boundary: price one unit above the strike | HANDLED | HANDLED: accepted, recorded as YES | accepted; evidence publish_time = end_ts+5, side YES |

### Pyth account integrity

| Id | Attack | Result | Expected | Observed |
|---|---|---|---|---|
| P01 | Partially verified update | REFUSED | REFUSED: NotFullyVerified | NotFullyVerified (6009). No evidence recorded. |
| P02 | Unknown verification variant | REFUSED | REFUSED: NotPythAccount | NotPythAccount (6008). No evidence recorded. |
| P03 | Account not owned by the Pyth receiver | REFUSED | REFUSED: NotPythAccount | NotPythAccount (6008). No evidence recorded. |
| P04 | Update account owned by the System program | REFUSED | REFUSED: NotPythAccount | NotPythAccount (6008). No evidence recorded. |
| P05 | Garbage account data | REFUSED | REFUSED: NotPythAccount | NotPythAccount (6008). No evidence recorded. |
| P06 | Truncated account data | REFUSED | REFUSED: NotPythAccount | NotPythAccount (6008). No evidence recorded. |
| P07 | Wrong discriminator | REFUSED | REFUSED: NotPythAccount | NotPythAccount (6008). No evidence recorded. |
| P08 | Account that does not exist | REFUSED | REFUSED: NotPythAccount | NotPythAccount (6008) |

### Rule commitment

| Id | Attack | Result | Expected | Observed |
|---|---|---|---|---|
| R01 | Re-run create_market for the same market id | REFUSED | REFUSED: account already in use (record PDA exists) | system program: account already in use. On-chain rules hash unchanged: true |
| R02 | Call a non-existent update_rules instruction | REFUSED | REFUSED: InstructionFallbackNotFound (101) | InstructionFallbackNotFound (101); rules hash unchanged: true |
| R03 | Tamper with the published rules text | FLAGGED | FLAGGED: edited text hashes differently from the on-chain rules_hash | original text hash == on-chain: true; edited text hash == on-chain: false (edit detected) |
| R04 | Tamper with the published sources document | FLAGGED | FLAGGED: edited sources document hashes differently | original sources hash == on-chain: true; edited: false |
| R05 | Creator commits a rules text that disagrees with the enforced parameters | FLAGGED | FLAGGED: the program accepts; recomputing the hash from the on-chain parameters does not match the committed hash | create_market ACCEPTED the inconsistent commitment; hash rebuilt from on-chain parameters == committed hash: false (so verification flags it) |
| R06 | Honest commitment re-derives | HANDLED | HANDLED: both hashes match | rules hash match: true; sources hash match: true |

### Settlement lifecycle

| Id | Attack | Result | Expected | Observed |
|---|---|---|---|---|
| L01 | Finalize twice | REFUSED | REFUSED: AlreadyResolved | AlreadyResolved (6007) |
| L02 | Submit evidence after the market resolved | REFUSED | REFUSED: AlreadyResolved | AlreadyResolved (6007). Record still YES. |
| L03 | Finalize inside the window | REFUSED | REFUSED: TooEarlyToFinalize | TooEarlyToFinalize (6018) |
| L04 | Finalize one second before window+delay | REFUSED | REFUSED: TooEarlyToFinalize | TooEarlyToFinalize (6018) |
| L05 | Boundary: finalize exactly at window+delay | HANDLED | HANDLED: finalize succeeds | finalized; record YES |
| L06 | Finalize with no evidence | REFUSED | REFUSED: NoEvidence | NoEvidence (6017) |
| L07 | Replay: the same update twice | REFUSED | REFUSED: NotEarlier | NotEarlier (6016). submissions=1 |
| L08 | Replay: a later update after an earlier one | REFUSED | REFUSED: NotEarlier | NotEarlier (6016). recorded publish_time stays end_ts+60 |
| L09 | Replay: a different update with the same publish_time | REFUSED | REFUSED: NotEarlier | NotEarlier (6016) |
| L10 | Legacy resolve on an evidence-flow market | REFUSED | REFUSED: UseEvidenceFlow | UseEvidenceFlow (6019). pm-AMM resolved: false |

### Legacy markets

| Id | Attack | Result | Expected | Observed |
|---|---|---|---|---|
| G01 | Control: legacy resolve with a valid update | HANDLED | HANDLED: resolves YES, checkSettlement matches | record YES, pm-AMM YES, match=true |
| G02 | Legacy: resolve twice | REFUSED | REFUSED: AlreadyResolved | AlreadyResolved (6007) |
| G03 | Legacy: early update | REFUSED | REFUSED: BeforeWindow | BeforeWindow (6011) |
| G04 | Legacy: submit_evidence on a market with no evidence account | REFUSED | REFUSED: AccountNotInitialized (Anchor 3012) | AccountNotInitialized (3012) |
| G05 | Legacy: choose which update settles (first submitted wins) | MISSED | MISSED: legacy rule lets the first submitter pick, outcome NO while the earliest update says YES | attacker's t2 accepted, market resolved NO (earliest update t1 says YES). checkSettlement match=true (it recomputes from the recorded update, which is valid). Honest t1 afterwards: AlreadyResolved (6007) |

### Account substitution

| Id | Attack | Result | Expected | Observed |
|---|---|---|---|---|
| X01 | Creator resolves the pm-AMM market directly | REFUSED | REFUSED: pm-AMM Unauthorized | pm-AMM Unauthorized (6008). pm-AMM resolved: false |
| X02 | Another market's evidence in submit_evidence | REFUSED | REFUSED: ConstraintSeeds | ConstraintSeeds (2006) |
| X03 | Another market's evidence in finalize | REFUSED | REFUSED: ConstraintSeeds | ConstraintSeeds (2006). market A resolved: false |
| X04 | Another market's record in submit_evidence | REFUSED | REFUSED: ConstraintSeeds | ConstraintSeeds (2006) |
| X05 | Another market's pm-AMM market in finalize | REFUSED | REFUSED: ConstraintSeeds or ConstraintHasOne | ConstraintSeeds (2006); market B resolved: false |
| X06 | Fake authority PDA in finalize | REFUSED | REFUSED: ConstraintSeeds | ConstraintSeeds (2006) |
| X07 | Fake pm-AMM program in finalize | REFUSED | REFUSED: ConstraintAddress | ConstraintAddress (2012) |
| X08 | Fake authority PDA in create_market | REFUSED | REFUSED: ConstraintSeeds | ConstraintSeeds (2006) |
| X09 | Fake pm-AMM program in create_market | REFUSED | REFUSED: ConstraintAddress | ConstraintAddress (2012) |

### Score anchoring

| Id | Attack | Result | Expected | Observed |
|---|---|---|---|---|
| S01 | Score above 100 | REFUSED | REFUSED: ScoreOutOfRange | ScoreOutOfRange (6006). score account exists: false |
| S02 | Sub-score above 100 | REFUSED | REFUSED: ScoreOutOfRange | ScoreOutOfRange (6006). score account exists: false |
| S03 | 65535 'n/a' sentinel under method version 1 | REFUSED | REFUSED: ScoreOutOfRange | ScoreOutOfRange (6006). score account exists: false |
| S04 | All five sub-scores n/a under method v2 | REFUSED | REFUSED: ScoreOutOfRange | ScoreOutOfRange (6006). score account exists: false |
| S05 | Empty inputs hash | REFUSED | REFUSED: EmptyHash | EmptyHash (6004). score account exists: false |
| S06 | Control: valid scores at the bounds | HANDLED | HANDLED: accepted | accepted |
| S07 | Re-anchor the same subject with a different score | FLAGGED | FLAGGED: overwrite allowed, but the account's count field and slot expose it | second anchor accepted; stored score 80, count 2 |

### Market creation

| Id | Attack | Result | Expected | Observed |
|---|---|---|---|---|
| M01 | end_ts in the past | REFUSED | REFUSED: EventAlreadyStarted | EventAlreadyStarted (6000). record exists: false |
| M02 | end_ts exactly now | REFUSED | REFUSED: EventAlreadyStarted | EventAlreadyStarted (6000). record exists: false |
| M03 | Window of 9 seconds | REFUSED | REFUSED: BadWindow | BadWindow (6001). record exists: false |
| M04 | Window of 3601 seconds | REFUSED | REFUSED: BadWindow | BadWindow (6001). record exists: false |
| M05 | Confidence limit 0 bps | REFUSED | REFUSED: BadConfidenceLimit | BadConfidenceLimit (6002). record exists: false |
| M06 | Confidence limit 1001 bps | REFUSED | REFUSED: BadConfidenceLimit | BadConfidenceLimit (6002). record exists: false |
| M07 | Zero rules hash | REFUSED | REFUSED: EmptyHash | EmptyHash (6004). record exists: false |
| M08 | Zero sources hash | REFUSED | REFUSED: EmptyHash | EmptyHash (6004). record exists: false |
| M09 | Zero strike | REFUSED | REFUSED: BadStrike | BadStrike (6003). record exists: false |
| M10 | Negative strike | REFUSED | REFUSED: BadStrike | BadStrike (6003). record exists: false |
| M11 | end_ts only 100 seconds ahead | REFUSED | REFUSED: pm-AMM error (market end too soon; name noted in observed) | pm-AMM InvalidDuration (6012); record exists: false |
| M12 | Control: minimum bounds accepted | HANDLED | HANDLED: accepted | accepted |
| M13 | Control: maximum bounds accepted | HANDLED | HANDLED: accepted | accepted |

### Wrong recorded outcome

| Id | Attack | Result | Expected | Observed |
|---|---|---|---|---|
| O01 | Record says NO although the rule says YES | FLAGGED | FLAGGED: checkSettlement reports a mismatch | match=false; record says NO, rule says YES |
| O02 | pm-AMM paid NO although the rule says YES | FLAGGED | FLAGGED: checkSettlement reports a mismatch | match=false; pm-AMM paid NO, rule says YES |
| O03 | Both record and pm-AMM say NO | FLAGGED | FLAGGED: checkSettlement reports two mismatches | match=false; record says NO, rule says YES; pm-AMM paid NO, rule says YES |
| O04 | Settlement evidence rewritten to an out-of-window update | FLAGGED | FLAGGED: the recorded evidence is not valid under the rule | match=false; recorded settlement price is not valid evidence under the rule (after window); record says YES, rule says UNRESOLVED; pm-AMM paid YES, rule says UNRESOLVED |
| O05 | Unresolved pm-AMM market behind a settled record | FLAGGED | FLAGGED: 'pm-AMM market is not resolved' | match=false; pm-AMM market is not resolved; pm-AMM paid UNRESOLVED, rule says YES |

### Needs a watcher

| Id | Attack | Result | Expected | Observed |
|---|---|---|---|---|
| N01 | Suppress the earliest update (no watcher) | MISSED (watcher) | MISSED: market settles NO from t2 although the earliest update (t1) says YES | settled NO from publish_time end_ts+45; the earliest in-window update (end_ts+5) says YES; checkSettlement match=true (it cannot see updates nobody submitted) |
| N02 | Same sequence WITH an honest watcher | NEEDS_WATCHER (watcher) | NEEDS_WATCHER: attacker's t2 refused (NotEarlier), market settles YES from t1 | NotEarlier (6016). finalize ok; settled YES from end_ts+5 |
| N03 | Honest late correction | NEEDS_WATCHER (watcher) | NEEDS_WATCHER: t1 replaces t2 (accepted by design), market settles YES | t1 accepted, replacing t2; finalize ok; settled YES; submissions=2 |
| N04 | Correction arrives after finalize | MISSED (watcher) | MISSED: finalize is final, t1 refused (AlreadyResolved), the outcome stays NO | finalize ok; honest t1 then: AlreadyResolved (6007); market stays NO; the earliest update says YES |
| N05 | Watcher beats the finalize delay at the last second | NEEDS_WATCHER (watcher) | NEEDS_WATCHER: t1 accepted, finalize before the boundary refused, settles YES | finalize at +59s: TooEarlyToFinalize (6018); t1 at +59s: accepted; settled YES |
| N06 | Nobody submits any in-window update | MISSED (watcher) | MISSED: finalize impossible (NoEvidence); market fails to settle to YES/NO (mitigated for LPs by void_market in V01; single-side trader tokens in pm-AMM still require pairing) | finalize +1h: NoEvidence (6017); finalize +1 day: NoEvidence (6017); pm-AMM resolved: false. Without a watcher the market never reaches YES/NO (LPs can now void and reclaim matched liquidity via void_market, see V01, while single-side pm-AMM tokens still require pairing). Probe: post-window update is AfterWindow (6012); archived in-window update submitted late is accepted and finalize then succeeds. |

### Void and liquidity return

| Id | Attack | Result | Expected | Observed |
|---|---|---|---|---|
| V01 | Void after timeout and return LP liquidity | HANDLED | HANDLED: record VOID, pm-AMM unresolved, LP recovers 49,999,999 / 50,000,000 micro-USDC | void ok; record VOID, pm-AMM resolved=false, checkVoid=true; LP returned 49999999 of 50000000 micro-USDC (dust YES=0, NO=1) |
| V02 | Void one second before the timeout expires | REFUSED | REFUSED: TooEarlyToVoid | TooEarlyToVoid (6020). record outcome: UNRESOLVED |
| V03 | Void when valid in-window evidence already exists | REFUSED | REFUSED: EvidenceExists | EvidenceExists (6021). record outcome: UNRESOLVED |
| V04 | Void an already settled market | REFUSED | REFUSED: AlreadyResolved | AlreadyResolved (6007). record outcome stays YES |
| V05 | Void twice | REFUSED | REFUSED: AlreadyResolved | AlreadyResolved (6007) |
| V06 | Submit evidence or finalize after void | REFUSED | REFUSED: AlreadyResolved | AlreadyResolved (6007). finalize: AlreadyResolved (6007); pm-AMM resolved: false |
| V07 | Void a legacy market after timeout | HANDLED | HANDLED: legacy market voided, later resolve refused (AlreadyResolved) | void ok; legacy resolve afterwards: AlreadyResolved (6007) |
| V08 | Void with another market's evidence account | REFUSED | REFUSED: ConstraintSeeds | ConstraintSeeds (2006). market A outcome: UNRESOLVED |
| V09 | Corrupted state: VOID record behind a resolved pm-AMM market | FLAGGED | FLAGGED: checkVoid reports a mismatch | match=false; pm-AMM market resolved (YES) even though record is VOID; pm-AMM winning side is YES, expected UNRESOLVED |
