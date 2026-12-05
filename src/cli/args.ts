export function parseArgs(argv = process.argv.slice(2)) {
  const pos: string[] = [];
  const flags: Record<string, string | true> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const [k, v] = a.slice(2).split("=", 2);
      if (v !== undefined) flags[k] = v;
      else if (argv[i + 1] !== undefined && !argv[i + 1].startsWith("--")) flags[k] = argv[++i];
      else flags[k] = true;
    } else pos.push(a);
  }
  return { pos, flags };
}

export function run(main: () => Promise<void>) {
  main().then(
    () => process.exit(process.exitCode ?? 0),
    (e) => {
      console.error(`error: ${e instanceof Error ? e.message : String(e)}`);
      if (e?.logs) console.error(e.logs.join("\n"));
      process.exit(1);
    },
  );
}
