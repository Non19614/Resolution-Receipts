# Bench fixtures

Program binaries loaded into LiteSVM by `npm run bench`. The bench checks each sha256 below at start and refuses to run on a mismatch (the pinned values live in `bench/vm.ts`).

| File | sha256 | Source | Fetched / copied |
|---|---|---|---|
| `resolution_trust.so` | `b6baff3465f346352deaad7fe1cdd73b8fff966989afa07f5d39534f0b48bf19` | This repo: `target/deploy/resolution_trust.so` (246368 bytes, includes `void_market`), program id `GVwDtXTzxxj1A9tLPfmkPmMSkjuthXZ4BBxnaDwxTmZP` | rebuilt 2026-12-06 |
| `pm_amm.so` | `f8c52a12d4355fd6f1b9d82fd1e593513d7492791ec47f7e293cf697f5063460` | `solana program dump GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y --url devnet` (the PREDICT pm-AMM program, 1532584 bytes) | dumped 2026-12-05 |
| `mpl_token_metadata.so` | `bb0842f6d5740eabe8f9fb3b723b9ecd89cadf9f48ef9ad6a9dc6cfa8a9658e4` | `solana program dump metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s --url devnet` (Metaplex Token Metadata, 1295344 bytes; pm-AMM's `initialize_market` CPIs into it) | dumped 2026-12-05 |

## Licensing

`pm_amm.so` is a build of pm-AMM, third-party code released under the MIT license: https://github.com/sparkfun-labs/pm-amm. `mpl_token_metadata.so` is the Metaplex Token Metadata program as deployed on devnet (Metaplex, open source). They are included only so the bench can run offline; Resolution Trust does not claim them.

## Refreshing

The two third-party files are a one-time download; the bench never touches the network. If `resolution_trust.so` is rebuilt, copy the new binary here and update the pinned hash in `bench/vm.ts` and the table above.
