import { ATTACKS, type Category } from "./attacks";
import { Env, verifyFixtures } from "./vm";

export const CATEGORIES: Category[] = ["REFUSED", "FLAGGED", "HANDLED", "NEEDS_WATCHER", "MISSED"];

export interface AttackResult {
  id: string;
  name: string;
  area: string;
  category: Category;
  description: string;
  expected: string;
  observed: string;
  property: string;
  needsWatcher: boolean;
  expectationMet: boolean;
}
export interface BenchResults {
  bench: string;
  fixtures: Record<string, string>;
  totals: { classes: number; attacks: number; REFUSED: number; FLAGGED: number; HANDLED: number; NEEDS_WATCHER: number; MISSED: number; unexpected: number };
  attacks: AttackResult[];
}

/** Run every attack against the real binaries in LiteSVM. Pure and deterministic: no network, no keys, no clock, no paths. */
export function runBench(): BenchResults {
  const fixtures = verifyFixtures();
  const attacks: AttackResult[] = ATTACKS.map((a) => {
    let out;
    try {
      out = a.run(new Env(a.id));
    } catch (err) {
      throw new Error(`attack ${a.id} (${a.name}) could not run: ${(err as Error).message}`);
    }
    return {
      id: a.id,
      name: a.name,
      area: a.area,
      category: out.category,
      description: a.description,
      expected: a.expected,
      observed: out.observed,
      property: a.property,
      needsWatcher: a.needsWatcher,
      expectationMet: out.met && out.category === a.expectedCategory,
    };
  });
  const count = (c: Category) => attacks.filter((a) => a.category === c).length;
  const classes = new Set(attacks.map((a) => a.area)).size;
  return {
    bench: "resolution-trust settlement attack bench (local LiteSVM)",
    fixtures,
    totals: {
      classes,
      attacks: attacks.length,
      REFUSED: count("REFUSED"),
      FLAGGED: count("FLAGGED"),
      HANDLED: count("HANDLED"),
      NEEDS_WATCHER: count("NEEDS_WATCHER"),
      MISSED: count("MISSED"),
      unexpected: attacks.filter((a) => !a.expectationMet).length,
    },
    attacks,
  };
}

export const toJson = (r: BenchResults) => JSON.stringify(r, null, 2) + "\n";

export function renderTable(r: BenchResults): string {
  const lines: string[] = [];
  const areas = [...new Set(r.attacks.map((a) => a.area))];
  for (const area of areas) {
    lines.push("", `== ${area} ==`);
    for (const a of r.attacks.filter((x) => x.area === area)) {
      lines.push(`${a.id.padEnd(4)} ${a.category.padEnd(13)} ${a.expectationMet ? " " : "!"} ${a.name}`);
      lines.push(`${"".padEnd(21)}${a.observed.length > 150 ? a.observed.slice(0, 147) + "..." : a.observed}`);
    }
  }
  const t = r.totals;
  lines.push("", `TOTAL ${t.attacks} variants across ${t.classes} distinct attack classes (local LiteSVM): REFUSED ${t.REFUSED}, FLAGGED ${t.FLAGGED}, HANDLED ${t.HANDLED}, NEEDS_WATCHER ${t.NEEDS_WATCHER}, MISSED ${t.MISSED}`);
  lines.push(t.unexpected === 0 ? "Every result matched its prediction." : `${t.unexpected} result(s) differ from the prediction (marked with !): read them.`);
  return lines.join("\n");
}

const esc = (s: string) => s.replace(/\|/g, "\\|").replace(/\n/g, " ");

export function renderDoc(r: BenchResults): string {
  const t = r.totals;
  const areas = [...new Set(r.attacks.map((a) => a.area))];
  const tables = areas
    .map((area) => {
      const rows = r.attacks
        .filter((a) => a.area === area)
        .map((a) => `| ${a.id} | ${a.name} | ${a.category}${a.needsWatcher ? " (watcher)" : ""} | ${esc(a.expected)} | ${esc(a.observed)} |`)
        .join("\n");
      return `### ${area}\n\n| Id | Attack | Result | Expected | Observed |\n|---|---|---|---|---|\n${rows}`;
    })
    .join("\n\n");
  const bad = r.attacks.filter((a) => a.category === "MISSED" || !a.expectationMet);
  const watcher = r.attacks.filter((a) => a.category === "NEEDS_WATCHER");
  const classSummary = areas
    .map((area) => {
      const list = r.attacks.filter((a) => a.area === area);
      const cnt = (c: Category) => list.filter((x) => x.category === c).length;
      return `| ${area} | ${list.length} | ${cnt("REFUSED")} | ${cnt("FLAGGED")} | ${cnt("HANDLED")} | ${cnt("NEEDS_WATCHER")} | ${cnt("MISSED")} |`;
    })
    .join("\n");
  return `# Settlement attack bench (local LiteSVM)

\`npm run bench\` replays **${t.attacks} scripted variants across ${t.classes} distinct attack classes** against the **real compiled binaries** (Resolution Trust, the PREDICT pm-AMM and Metaplex Token Metadata) inside **local [LiteSVM](https://github.com/LiteSVM/litesvm)**, a local Solana VM. It needs no network, no wallet file and no environment keys, and its output is byte-identical between runs (\`docs/results/bench.json\` has no timestamps or paths).

Each variant gets a fresh local LiteSVM instance, a fresh market created through the real \`create_market\` (which CPIs into pm-AMM), and its own clock.

## Category definitions

Every variant is classified into exactly one of five mutually exclusive categories:

- **REFUSED**: the compiled on-chain program rejected the transaction with the expected error code or runtime abort (no state mutated; exact observed error recorded).
- **FLAGGED**: the transaction was accepted by the program, or represents a corrupted on-chain state the program itself cannot produce, **and** off-chain receipt recomputation (\`src/settle.ts\` \`checkSettlement\` / \`checkVoid\`, rules/sources hash re-derivation in \`src/rules.ts\`) detects and reports the mismatch.
- **HANDLED**: a legitimate action, exact boundary condition, or recovery path (honest YES/NO settlement, exact window/confidence/strike boundaries, exponent scaling, void + LP liquidity return) that was correctly accepted with the expected state.
- **NEEDS_WATCHER**: the safe outcome holds **only because** at least one honest watcher submitted the earliest in-window update before finalization (always paired with the no-watcher failure in \`N01\` / \`N04\`).
- **MISSED**: the attack or failure mode succeeded and **neither** the on-chain program **nor** post-settlement receipt recomputation detects it.

## Run it

\`\`\`
npm run bench                         # prints the table, rewrites docs/results/bench.json, web/public/bench.json and this file
npx tsx --test test/bench.test.ts     # asserts count, categories, determinism, void cases, and the watcher cases
\`\`\`

It takes a few seconds. It refuses to start if a fixture's sha256 differs from the pinned value (\`bench/fixtures/README.md\`).

## Totals (local LiteSVM)

| Distinct classes | Scripted variants | REFUSED | FLAGGED | HANDLED | NEEDS_WATCHER | MISSED |
|---|---|---|---|---|---|---|
| ${t.classes} | ${t.attacks} | ${t.REFUSED} | ${t.FLAGGED} | ${t.HANDLED} | ${t.NEEDS_WATCHER} | ${t.MISSED} |

${t.unexpected === 0 ? "Every result matched the prediction made before the run." : `${t.unexpected} result(s) differ from the prediction; see below.`}

### Breakdown by distinct attack class

| Attack class | Variants | REFUSED | FLAGGED | HANDLED | NEEDS_WATCHER | MISSED |
|---|---|---|---|---|---|---|
${classSummary}

## Bad news first

### Missed (${bad.length})
${bad.length === 0 ? "None." : bad.map((a) => `- **${a.id} ${a.name}** (${a.category}): ${a.observed}`).join("\n")}

### Needs a watcher (${watcher.length})
${watcher.length === 0 ? "None." : watcher.map((a) => `- **${a.id} ${a.name}** (${a.category}): ${a.observed}`).join("\n")}

The MISSED entries are not bugs in the Pyth checks. N01, N04 and N06 are the residual exposure of the "earliest wins" design: the program picks the earliest update that anyone submits, so it needs at least one honest party watching the feed (a keeper) to submit the earliest in-window update before finalize is called. Without any in-window update (N06), the market cannot settle to YES/NO; \`void_market\` (V01–V09) now lets anyone void it after the timeout so LPs can reclaim matched liquidity as USDC, while single-side trader tokens in third-party pm-AMM still require pairing to redeem. G05 is the legacy first-submitted-wins rule, which applies only to markets created before the evidence flow.

## How the bench is built

- **Programs.** \`bench/fixtures/\` holds \`resolution_trust.so\` (the built binary), and \`pm_amm.so\` and \`mpl_token_metadata.so\` (dumped once from devnet; pm-AMM is third-party MIT code). Hashes: \`bench/fixtures/README.md\`.
- **Keys.** Every keypair is \`Keypair.fromSeed(sha256("bench|" + name))\`, generated in memory.
- **Collateral.** A mock 6-decimal mint account is written with \`setAccount\`. The authority PDA is funded with lamports and given a collateral associated token account before \`create_market\`, as in \`createMarket\` in \`src/chain.ts\`. The VM funds it with 100M lamports instead of 30M because on devnet that account accumulates a balance over many markets.
- **Pyth.** Price accounts are **fabricated** with \`setAccount\`: owner is the Pyth receiver program id by fiat, with the chosen feed id, price, confidence, exponent, publish time and verification byte (layout mirrors \`src/pyth.ts\` and \`rule.rs\`). The real Pyth receiver and Wormhole are not involved.
- **Time.** \`setClock\` moves the clock: markets end 600 s ahead (pm-AMM needs at least 300 s), evidence is submitted inside the window, finalize/void after \`end_ts + window + 60\`.
- **Legacy markets.** The current \`create_market\` always creates the evidence account, so a legacy market is simulated by creating a normal market and then deleting its evidence PDA (zero lamports, system owner, empty data). The record and pm-AMM market are identical to a pre-evidence market, so \`resolve\` takes its legacy path.
- **States the program cannot produce** (wrong recorded outcome, O01 to O05, and V09) are written with \`setAccount\` into the record or pm-AMM market bytes, then \`checkSettlement\` / \`checkVoid\` is run on the result.
- **Updates as separate accounts.** The watcher scenarios use one account per update (t1, t2, t3). On devnet one push account is overwritten every few seconds, so a real attacker/watcher scenario relies on posting archived updates through the Pyth receiver; the bench assumes each of them is available.

## What it does not test

- It tests **this program's own checks** (owner, discriminator, verification byte, feed, window, confidence, exponent scaling, earliest-wins, void timeout, accounts, authority) inside **local LiteSVM**. It **cannot test Pyth's or Wormhole's signature verification**: whether a "fully verified" account really was signed is outside the bench.
- The program never compares a Pyth update's publish_time with the clock; it relies on Pyth not signing future prices. A fabricated future-dated update would be accepted by the program, and the bench does not claim otherwise.
- Not the devnet RPC, wallets, transaction landing, the web UI, or the keeper process (the keeper is what supplies the watcher in the watcher scenarios).
- pm-AMM behaviour is taken from its real binary, exercising \`initialize_market\`, \`deposit_liquidity\`, \`accrue\`, \`claim_lp_residuals\`, \`redeem_pair\`, and \`resolve_market\`.
- Results are about this binary (\`bench/fixtures/resolution_trust.so\`); rebuild and re-pin the hash after a program change.

## All attacks

${tables}
`;
}
