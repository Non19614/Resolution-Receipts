# Attacks

Every attack below was run for real. The on-chain attacks were sent to devnet **with preflight disabled**, so each
refusal is a failed transaction anyone can open. Reproduce any of them with `npm run attack -- <name> MARKET`
(`src/cli/attack.ts`). Full output for each one is in `docs/results/attacks/<name>.txt`.

Attack market: `HMzBaAjMHYnxnu3pPVrHkmjgcfjF9YBBSFJFmQCRHkjr`, "SOL/USD > $54.09 at 2026-12-05T16:07Z", 300 s window
([create tx](https://explorer.solana.com/tx/4j8VQkd8JtiRzXf4KFssWqGEMyxq1Dh4Yd1xduJSpXnAH6AJCSW3EPLxm14D65h4ZNzjLc74vcSRYDoXKPngQD3u?cluster=devnet)).
Run on 5 Dec 2026.

## A. Edit the rules after commitment

| # | Attack | Result | Evidence |
|---|---|---|---|
| A1 | `recommit`: call `create_market` again for the same pm-AMM market, with forged rules and sources hashes and a $0.01 strike | **Refused.** The record PDA is `already in use`, and a record is created once per market | [tx](https://explorer.solana.com/tx/TsYjbMrwEAwXRtceAq33ed6QVMCaaa6nKLcrcVgaSVaL8NDQoCSXo9AaYQrhzgRBb6kx1snuMNebAqfQ1Leo2PC?cluster=devnet), `recommit.txt` |
| A2 | `update-rules`: call an `update_rules(new_hash)` instruction on the record | **Refused.** `InstructionFallbackNotFound` (101). The program has no instruction that writes `rules_hash`, `sources_hash` or any rule field after `create_market` | [tx](https://explorer.solana.com/tx/3s94WWxcAgpqCsruWWV91S1q4DqMXHo5dMLvCFrAAxdMHmwqX4A1syaxiSb3xofynGJBtyq1LWtLxSSDjMcfsttw?cluster=devnet), `update-rules.txt` |
| A3 | `tamper-doc`: publish an edited rules text after commitment (the strike changed in the text only), then run `npm run verify` | **Detected.** The tampered text's hash differs from the committed one, and `verify` prints `FAIL rules document hashes to the committed rules hash` and `MISMATCH` (exit 1). It returns to VERIFIED once the original is restored | `tamper-doc.txt`, `tamper-doc-verify.txt` |
| A4 | Commit a rules text that disagrees with the rule the program enforces | **Detected** by `verify`, which rebuilds the rules text from the on-chain parameters and re-hashes it (found and fixed in M1, `docs/gaps.md` #1) | `docs/results/m1-check/claim9-verify-devnet.txt` |

**Remaining exposure:** the program's upgrade authority is still the deployer's key, so an upgrade could add an
editing instruction. Freezing it is M5, and it is listed in LIMITS.md.

## B. Resolve with a wrong outcome

`resolve` takes **no outcome argument**. The program computes YES or NO from the committed rule and a Pyth update. So
a wrong outcome has to come from bypassing `resolve`, or from feeding it the wrong evidence.

| # | Attack | Result | Evidence |
|---|---|---|---|
| B1 | `override`: after the event, the **market creator** calls pm-AMM `resolve_market(YES)` directly, skipping the rule | **Refused** by pm-AMM: `Unauthorized` (6008). The pm-AMM authority is the Resolution Trust PDA `6gHUw4Sh…`, not the creator | [tx](https://explorer.solana.com/tx/49itB2uGcXY9kDNG2fZLZcW6vzDVjYk5Do7PVR6xkmTGttSCSnrs4Z8VRArKXZqbmSf5Z9E9zyXFDKspavgS4CZJ?cluster=devnet), `override.txt` |
| B2 | `early`: resolve **before** the event, using the current price | **Refused:** `BeforeWindow` (6011) | [tx](https://explorer.solana.com/tx/S55tT3eK4PQU8vMXztANbFTByvhxsdyUcy6fbop5SAYoKhjUg8KmqehR3dBRJpabmRoqPQhTp3gAa2bq6Qap29F?cluster=devnet), `early.txt` |
| B3 | `wrong-feed`: resolve with a **genuine, fully verified** Pyth update for **BTC/USD** (`4cSM2e6r…`, owned by the Pyth receiver) | **Refused:** `WrongFeed` (6010) | [tx](https://explorer.solana.com/tx/kvuX5QBJR3ypa5kdo44ATV2F9Qe8sR6vo3jEyXwcsr8o7h7NyNoS7PrhtAnZXn1m2KUCKubbJiPwyBZ5Jdngg4w?cluster=devnet), `wrong-feed.txt` |
| B4 | `fake-oracle`: resolve with an account we created, not owned by the Pyth receiver | **Refused:** `NotPythAccount` (6008, Resolution Trust's own error) | [tx](https://explorer.solana.com/tx/44ePXJRYfy9g1fYgUrSUNEcgoZQaRfSRvtzG56Ntfvf9H5dJXhnevvD3Qy5yBJjtiTyjcVk7q8oUAok4yj2bVGKx?cluster=devnet), `fake-oracle.txt` |
| B5 | Honest settlement, for comparison | **Accepted.** Pyth 53.9177 published 16:07:35Z, strike 54.09, so NO. Record, pm-AMM and recomputation all NO: MATCH | [tx](https://explorer.solana.com/tx/3NpVf2U66JrAd3L54QD4GMwJciCuRw5KZALwrEm9VeA5rLHoQsDiMAykcSzWbA43uyjMNeCe1M9hvNsHRZaszoNZ?cluster=devnet), `honest-resolve.txt` |
| B6 | `double`: resolve the settled market again, hoping a later price flips it | **Refused:** `AlreadyResolved` (6007) | [tx](https://explorer.solana.com/tx/3HRFKvsTS4pHvE2TxKXCkMGZd8phyc9Gtaw3kd4bYNKsiX7GK11MjAYXV6dSV96thFUnReaye5jYhaKncdMT3pxB?cluster=devnet), `double.txt` |
| B7 | A wrong outcome recorded anyway (record or pm-AMM disagrees with the rule) | **Flagged** by the settlement check. This is **simulated in unit tests only**, because none of B1–B6 could produce it on-chain: pm-AMM paying YES when the rule says NO, the record saying YES when the rule says NO, invalid evidence, and an unresolved market all report MISMATCH. The on-chain mismatch flag (claim 12) is M5 | `test/core.test.ts` ("settlement check flags a wrong outcome"; the M1 file `test/determinism.test.ts` was split in M2) |

**Not refused in M1 (status after M2: see section F; the "settler chooses" item is addressed for markets created from M2 on, with one stated dependency):**
- **The settler chooses among in-window prices.** Any fully verified SOL/USD update published inside the window is
  accepted, and the first one submitted wins. Near the strike, a settler could wait for a favourable update. This
  attack was not run because the rule allows it by design, and the rule text says so. Fix: accept only the
  *first* update at or after `end_ts`, using the update's `prev_publish_time`.
- **Nobody settles in the window.** The market becomes unsettleable. This is a liveness gap rather than a wrong
  outcome. Fix planned for M5.

## C. Score with missing data

| # | Attack | Result | Evidence |
|---|---|---|---|
| C1 | Score a market ID Jupiter does not know (`POLY-0000000`) | **Refused:** `HTTP 404`, exit 1. No score is produced or anchored | `missing-data-cli.txt` |
| C2 | Score a random address with no Resolution Trust record | **Refused:** `no Resolution Trust record`, exit 1 | `missing-data-cli.txt` |
| C3 | Score a **real pm-AMM market not created through Resolution Trust** (`1VnYtiat…`) | **Refused:** no committed rules, so no score. Scoring arbitrary pm-AMM markets would need their rules, which pm-AMM does not store | `missing-data-cli.txt` |
| C4 | Score our own market with its published rules document deleted | **Refused:** `missing docs/markets/<market>.json`, exit 1 | `missing-data-cli.txt` |
| C5 | Inputs with empty or whitespace rules, no close time, no venue, a non-finite observation time, or a malformed oracle feed ID, price or confidence | **Refused** with `MissingDataError` listing the fields. Before this pass, empty rules would have produced a confident-looking **50+** score | `test/v2.test.ts` ("missing data") |
| C6 | Rules that use an abbreviated date ("by Dec 31, 2029") | **Not caught in v1. Scorer miss:** +20 for "no explicit calendar date". Kept in v1 so existing anchors stay recomputable, and fixed in M2 under method v2 (`test/frozen-v1.test.ts` & `test/v2.test.ts`) | `test/frozen-v1.test.ts` |
| C7 | External venue markets via Jupiter carry only a rules summary, not any external full rulebook PDF | **Not caught:** the score sees only the text returned by Jupiter. Listed in `LIMITS.md` §1 (one external venue was excluded because its API terms restrict storing and sharing data) | none |

## D. Found along the way and fixed

- `market create --minutes 5` could set an end time under pm-AMM's 300 s minimum after rounding to the minute, so the
  transaction failed in simulation and nothing was sent. **Fixed** by adding a 60 s buffer.
- `verify` stopped with an error for a market without a score anchor, and never reached the rules-hash checks.
  **Fixed:** without an anchor it now checks the committed rules only, which is what made A3 observable.

---

# M2 additions (5 Dec 2026)

Evidence-flow market used for most of these: `4L59Nj3d5Q6eFbAUog2Eh9Wf2ziucGVmuGdk9S3xmqWx`, "SOL/USD > $55.10 at 2026-12-05T16:59Z",
120 s window, earliest in-window update wins. Outputs: `docs/results/attacks-m2/<name>.txt`. Reproduce with
`npm run attack -- <name> MARKET` (`src/cli/attack.ts`). Failed transactions were sent with preflight disabled, so each
refusal is on-chain.

## E. Settler picks the price (the open exposure from section B, now closed for new markets)

What changed: a market created from M2 on settles by **earliest wins**. `submit_evidence` accepts any fully verified,
in-window Pyth update and records it only if its `publish_time` is **strictly earlier** than the recorded one;
`finalize` resolves pm-AMM from the recorded update once the window plus 60 s have passed.
The feed pushed three in-window updates on this market (16:59:35, 17:00:15, 17:00:55). The honest watcher submitted the first
([tx](https://explorer.solana.com/tx/53Py4bZFpm7ZRqwnZ1SmYfKd8uhEEuiFdVBaWLYQQUUcTNV2fV4gLFzMgGkvgxjzvCA6Sc6VNGuRzuu7BeQgSUhu?cluster=devnet))
and skipped the other two as "not earlier". It was finalized to YES
([tx](https://explorer.solana.com/tx/v3B1B8cwLVRmFb8UD9xN25dDoYAbHZWqgj5FD5M6nHyrG7BpYCHrzspCBfZagVmwt8HxXNLLgitqkWJT9qjsmQk?cluster=devnet)).

| # | Attack | Result | Evidence |
|---|---|---|---|
| E1 | `late-pick`: after the earliest update is recorded, submit the **later** in-window update the feed now holds (+40 s), hoping to flip the outcome | **Refused:** `NotEarlier` (6016) | [tx](https://explorer.solana.com/tx/2X4xm4orF9j2TyiF2J5s5x92Z5N46W5hzbrZRcownnSEguDdLKjxpsg3YSEfHxrL3UX988ikqkVmrodNsciGoTT1?cluster=devnet), `late-pick.txt` |
| E2 | `resubmit`: submit the very update that is already recorded | **Refused:** `NotEarlier` (6016). An equal publish time keeps the incumbent | [tx](https://explorer.solana.com/tx/5zsMGyzanC42x3xs1yir6cWnXinKySz7e6YK7h2mHYioWACDikuqx6YWMNEuDpvyCdePetapjZcUe4yLZNHrfP8S?cluster=devnet), `resubmit.txt` |
| E3 | `legacy-on-new`: settle an evidence-flow market with the legacy `resolve` (first valid update submitted wins) | **Refused:** `UseEvidenceFlow` (6019). The legacy path cannot be used on a market with an evidence account | [tx](https://explorer.solana.com/tx/3TaQJgJy1AFT2fTF1LNuGmu8LKT2fBCi8e1a221qXmvqzDdBnf7koyo27A1TyXvHczkbgJb8fR2ZJbMyeFXQWij?cluster=devnet), `legacy-on-new.txt` |
| E4 | `finalize-early`, no candidate yet | **Refused:** `NoEvidence` (6017) | [tx](https://explorer.solana.com/tx/2xxe1b8gDJT922Ea6fRLMK8y4NH9Mz5NVRi4183se3HMG5NjxHekDKts6eybFUUCCdkwPiFtm92mtvyT4g3594CP?cluster=devnet), `finalize-early.txt` |
| E5 | `finalize-early`, candidate recorded but the window and 60 s delay not over | **Refused:** `TooEarlyToFinalize` (6018) | [tx](https://explorer.solana.com/tx/5rZv9bEqV3FEBFoghaPnVrELEkygrz6K3cXyxto14PvvFzk3FTKMhVoFEY3EhQ9yAiQ6njs6o2VnaonAjn5kJoZt?cluster=devnet), `finalize-early-with-candidate.txt` |
| E6 | `early`, `wrong-feed`, `fake-oracle` against `submit_evidence` | **Refused:** `BeforeWindow` (6011), `WrongFeed` (6010, a real verified BTC/USD update), `NotPythAccount` (6008) | [early](https://explorer.solana.com/tx/3BAJZzo2RiBqD5gnkW8bESUeaAAbBd5KfcvVyKX2Act1KiMNAQh2FgsDtVwQa4wF1m4ToMaf7fwyCfTAMpwhfoGs?cluster=devnet), [wrong feed](https://explorer.solana.com/tx/hm8sqb1DqSif1kEagG3MXwVees9QJYw3hWXt5CMSTzhAfs1A71hnwMADS53iVG6eAJwQJkKvk9Ffwm9gYZ1WDjC?cluster=devnet), [fake oracle](https://explorer.solana.com/tx/39br9sHNYkbWDFExKgDvRKdckSybcBDr1WZWKXGzotxPXkJ7VBJ7Jb5GC19mDHAJjhiaGq6xj57VWCXiG3tMKsqp?cluster=devnet) |
| E7 | `double`: finalize an already finalized market | **Refused:** `AlreadyResolved` (6007) | [tx](https://explorer.solana.com/tx/pJ9QWp7MGAp1Np38K4gAr3bL174EkYGwNhCozf7XVuRcDyUPoABJ4mVrBTuua2Y7fdhDfbKK2jLifLd66wpm46b?cluster=devnet), `double.txt` |
| E8 | `override`: the market creator calls pm-AMM `resolve_market` directly | **Refused:** `Unauthorized` (pm-AMM, 6008) | [tx](https://explorer.solana.com/tx/22t8e9cxidLcj5gYTK31GykaiWabZzKRWNwPmaWqYYceCeFUccFozqANVPhM3utLrFkY8mY6edm5QAUYTa5rrsC8?cluster=devnet), `override.txt` |
| E9 | `recommit` and `update-rules` against an evidence-flow market | **Refused:** the record account is `already in use`; `InstructionFallbackNotFound` (101) | [recommit](https://explorer.solana.com/tx/4DQYfB6qYSuYEShURE5emmgYbRUCZpYuFcum5qCGvjTtvNTsommCMhzE1HK3gLqGvNzPQ8cjAwYYoBGY93ZcNB3n?cluster=devnet), [update_rules](https://explorer.solana.com/tx/53FR9xb2ectntAsAKicVW8xY7iSAq75ibBP9bn4jYMCGszLYotFcfepVrKRAQqtf3sHngAjwbTD7ekXP5SqQJpEX?cluster=devnet) |
| E10 | `tamper-doc`: edit the published rules text after commitment | **Detected** by `verify` (hash differs from the committed one) | `tamper-doc.txt` |

## F. The residual exposure, demonstrated: suppress the earliest update

Earliest-wins can only keep the earliest update **that someone submitted**. If nobody submits the first in-window update,
the program cannot know it existed.

| # | Attack | Result | Evidence |
|---|---|---|---|
| F1 | `suppress` on market `GxgTAp9D7xCCvvHWTeaqsjev82j4J8VEQs4wkvkdcNae` (150 s window, no honest watcher): the feed pushed updates at 17:12:15 (#1) and 17:12:55 (#2) inside the window. Nobody submitted #1; the attacker submitted only #2 | **Succeeded (EXPOSED).** The market was finalized from publish_time 1796490775 (#2), not from #1 (1796490735). In this run both updates showed the same price to four decimals (55.2618), so the outcome did not change; with prices on both sides of the strike it would have | [attacker submission](https://explorer.solana.com/tx/2k9FB31Z7DyBvwybJpeaMumdE6H5aNB9c5L67p13LhHWaJwSsf5G5EQ1K6NveW7d58x2xuuAv73wgWaDdgje1JnU?cluster=devnet), [finalize](https://explorer.solana.com/tx/3RTx7diiQe9P5zZoiQ4yoQynoV7oDtCL5A4F69uXQVCTsmc3achJTWWNJeeDCghs8qabys4sVY5SC7MkV7zFKDed?cluster=devnet), `suppress.txt` |

**What this means.** The settler can no longer pick *freely* among all in-window updates: any honest watcher that submits the
earliest update, within about 40 s of its push, fixes the outcome, and nobody can replace it. But that guarantee needs one
honest watcher. The `market resolve` command is such a watcher. A guarantee without that assumption needs the exact
first Pyth message at or after the event, which needs Pyth's Hermes history; Hermes answered 401 without a key on 5 Dec 2026
(see `docs/method.md` §8 and `docs/results/m2/pyth-push-cadence.txt`).

## G. Legacy markets after the program upgrade

| # | Check | Result | Evidence |
|---|---|---|---|
| G1 | `legacy-stuck`: legacy `resolve` on `9Nnv4H2o…` (window passed unsettled) | **Refused by its own rule:** `AfterWindow` (6012). The new evidence-account check passes (system-owned, empty), so legacy markets keep the legacy path and the stuck market is still stuck | [tx](https://explorer.solana.com/tx/4GopC3nkFhMM62jZkaxPGvFjwjyUXHp3op3Wu5eVDrXw1wWTYY5aB65GU85KuKFzdDArckJ7W2c1gxvVve4FekCo?cluster=devnet), `legacy-stuck.txt` |
| G2 | Every pre-M2 anchor (5 subjects, method v1) and every pre-M2 market (7) re-verified against the upgraded program | **All VERIFIED** | `docs/results/m2/legacy-check/` |

## H. Found while doing M2

- **My first design did not work.** I planned to accept only an update with `prev_publish_time < end_ts ≤ publish_time` ("the first
  Pyth message at or after the event"). Measuring the push account showed pushes every ~40 s with `prev_publish_time = publish_time − 1`,
  so that rule would match about 1 second in 40 and nearly every market would be unsettleable. Replaced by earliest wins (§E).
- **A v2 anchor would have overwritten the v1 anchor of the same market** (anchors are keyed by wallet and subject). v2+ anchors now
  live at `subject@v2`; verified side by side on `jup:POLY-3215008` (v1 = 38, v2 = 22).
- A transient `fetch failed` stopped one `update-rules` attack before it reached the chain; it was rerun, not counted as a result.
- `quote` printed `disputeHistory null` instead of `n/a`; fixed.

---

# M3 additions (5 Dec 2026)

## I. Gaming the score by editing the words

R4.4 asks to try to game the score. `scripts/gaming-attack.ts` takes the 39 held-out disputed Polymarket markets that the frozen v2 flagged and applies
three edits that leave the question, the dates and the outcome conditions untouched (output: `docs/results/m3/gaming-attack.txt`).

| Cumulative edit | Mean score | Still flagged |
|---|---|---|
| none | 41.7 | 39 of 39 |
| I1: append "Otherwise this market resolves to No." (a fallback sentence) | 41.5 | 39 of 39 |
| I2: also append "Reference: https://www.usa.gov/." (a `.gov` host) | 33.9 | 23 of 39 |
| I3: also reword "consensus of credible reporting" as "reporting agreed by established outlets" | 20.7 | **0 of 39** |

**Result: the attack works.** Two added sentences and one synonym swap take every flagged market below the cut-off, and the score halves. v2 has no defence: it
scores the words, and the words are the creator's to write. **Not fixed**: M3 only validates the frozen method; a defence (for example not crediting a URL
that is not the deciding source, or scoring the meaning instead of the phrases) would be a v3 and would need a fresh held-out set. The consequence
for what the score can claim is in `docs/validation.md` section 7 and LIMITS.md §3: it is not evidence that a market's wording is safe, only a
description of its wording, and a creator can choose that description.

## J. Ways the validation itself could have fooled us

| # | Risk | What happened | Evidence |
|---|---|---|---|
| J1 | The label leaks into the score (the market's own dispute history) | **Prevented and tested:** the scorer is never given `umaStatuses`, `resolveAt` or anything after the end date | `test/validate.test.ts` checks every one of the 1,102 inputs |
| J2 | Duplicate markets inflate the sample | **Happened, found, fixed, disclosed.** 19% of the collected rows were duplicates (day slices include both endpoints), including 220 repeated ids in the set; the same bug is in the frozen priors | `docs/results/m3/run1-with-duplicates/README.md`, `PROTOCOL.md` D1, `test/validation-set.test.ts` |
| J3 | Tuning on the test set | **Prevented:** v2 and its mappings are pinned by hash before any scoring (`FREEZE.md`, `test/frozen-v2.test.ts`); the development split was scored first and changed nothing. The test set was scored twice (run 1 and the corrected run 2), which is disclosed, and it is spent for any future method | `docs/validation.md` section 2 |
| J4 | Rules text edited after a dispute leaks the label | **Measured, small:** 3 disputed and 13 clean texts carry an edit marker; excluding them changes nothing | `docs/results/validation.json` |
| J5 | One event counted many times | **Handled:** at most 3 markets per event, split by event, bootstrap resamples events | `test/validation-set.test.ts`, `src/validate.ts` |
| J6 | A baseline that is a straw man | B1 is built from v2's own phrase table, so it is the strongest naive baseline available from this code: it does as well as the full score | `docs/validation.md` section 4 |
