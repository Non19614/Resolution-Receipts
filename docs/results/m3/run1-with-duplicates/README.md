# Run 1: the first scoring of the held-out test set, with duplicate markets

Kept as it stood, so the record shows what was seen before the bug was found. **Do not use these numbers.**

- Scored with the code of commit `85cabb8` (frozen v2, unchanged) on the dataset of commit `c6f14e6`.
- The dataset contained **duplicate markets**: the collector's one-day slices include both endpoints, so any market whose end date is
  exactly 00:00:00Z was collected twice (10,674 of the 55,200 raw rows; 19%). Of the 1,172 Polymarket rows in the set, 220 ids appeared
  twice (230 distinct disputed markets in 293 rows; 722 distinct clean markets in 879 rows).
- Found because the printed table listed the same market twice. `test/validation-set.test.ts` did not check that ids are unique; it does now.
- What I had seen when I decided to fix it: run 1's test-set result (detection 59.3%, false alarm 39.9%, AUC 0.564). Removing duplicates
  is data hygiene that I would apply whatever the result, and PROTOCOL.md section 3 already says a pipeline bug found after test
  scoring is fixed, applied to both sets, and the test set rescored with the rerun disclosed. Run 2 is that rerun.
