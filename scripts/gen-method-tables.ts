/** Prints the markdown tables of docs/method.md from the scorer's own constants, so the doc cannot drift from the code. */
import * as v2 from "../src/scoring/v2";
const esc = (s: string) => s.replace(/\|/g, "\\|");
const phrases = v2.VAGUE_PHRASES.map((p) => `| \`${esc(p.re.source)}\` | +${p.points} | ${esc(p.reason)} |`).join("\n");
const O = v2.ORACLE, P = O.points;
const checks = [
  `| feed-match | committed feed id equals the feed id of the account read | pass | none: **fail +${P.feedFail}** |`,
  `| freshness | seconds between the feed's last update and the observation | ≤ ${O.freshOkSecs}s | **warn +${P.freshWarn}** up to ${O.freshFailSecs}s, **fail +${P.freshFail}** beyond |`,
  `| window | committed settlement window length | ${O.windowMinSecs}–${O.windowOkSecs}s | **warn +${P.windowWarn}** if shorter than ${O.windowMinSecs}s (may hold no update) or up to ${O.windowFailSecs}s, **fail +${P.windowFail}** beyond |`,
  `| confidence | the feed's confidence interval as bps of its price, against the committed limit | ≤ ${O.confWarnRatio * 100}% of the limit | **warn +${P.confWarn}** up to the limit, **fail +${P.confFail}** beyond (a settlement with this update would be rejected) |`,
  `| selection | which in-window update settles the market | earliest in window | **warn +${P.selectionWarn}** if the first valid update submitted wins (legacy) |`,
].join("\n");
const consts = [
  ["DISPUTE_RATE_FOR_MAX_RISK", v2.DISPUTE_RATE_FOR_MAX_RISK, "a venue where this share of markets was disputed scores 100 on the dispute base"],
  ["DELAY_HOURS_FOR_MAX_RISK", v2.DELAY_HOURS_FOR_MAX_RISK, "a venue whose p90 settlement delay is this many hours scores 100 on the delay base"],
  ["OBSERVED_DISPUTE_RISK", v2.OBSERVED_DISPUTE_RISK, "dispute score of a market that has itself been disputed once"],
  ["DISPUTE_STEP", v2.DISPUTE_STEP, "added per further dispute of the same market (capped at 100)"],
  ["RT_DELAY_SECS_FOR_MAX_RISK", v2.RT_DELAY_SECS_FOR_MAX_RISK, "a committed-rule market that settles this many seconds after the event scores 100 on delay"],
  ["BAND_MEDIUM_FROM", v2.BAND_MEDIUM_FROM, "scores from here are \"medium\""],
  ["BAND_HIGH_FROM", v2.BAND_HIGH_FROM, "scores from here are \"high\""],
].map(([n, v, d]) => `| \`${n}\` | ${v} | ${d} |`).join("\n");
console.log(JSON.stringify({ phrases, checks, consts }));
