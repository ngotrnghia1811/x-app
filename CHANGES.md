# Changes

One entry for each unit, newest first. Each entry names the unit, the Q-A records and the last commit, and ends with a "Not verified" line.

## 2026-11-27 Unit P5.1 Template workspace and check library

- Add the `template/` workspace of the skeleton app x-starter (Q-A 4.1, Q-A 4.2).
  - Pin TypeScript 7.0.2, Vitest 5.1.1 and @types/node 26.6.6 exactly, from the x-browser pins (Q-A 2.3).
  - `pnpm typecheck` checks the script library and the tests with `checkJs`.
- Add `template/scripts/dev/cleanenv.sh`, adapted from x-pdf and x-browser. It unsets each `X_STARTER_*` variable and points the data and check folders into a new temp folder.
- Add the check library in `template/scripts/lib/`, adapted from x-browser `scripts/lib/`.
  - `check-lib.mjs`: the step report, the log in `check-logs/last-run/`, the process tracker and the guard loops.
  - `guard-logic.mjs`: the real-data rule, the pid and start time rule, and the front-app focus rule from x-pdf.
  - `ports.mjs`: free ports from the system, so no check uses a fixed port (Q-A 4.2).
  - `machines.mjs`: read and validate `machines.json`. `template/machines.example.json` holds placeholders only (Q-A 1.3).
- Add `template/AGENTS.md`, `template/CHANGES.md` and 7 Vitest test files. Ignore `template/machines.json` in the root `.gitignore` (Q-A 4.2).
- Main verification: `pnpm typecheck` passed, and 34 tests passed in 7 files through `cleanenv.sh`.
  - With the real-data rule turned off, 2 guard tests failed.
  - The scan for personal detail and the exact pin scan found nothing.
- Not verified: the focus watch on a real app, and the guard loops on Linux. The first check script in P5.2 runs them.

## 2026-11-27 Unit P4 Question bank

- Write `docs/question-bank.md` with six sections: intake, inventory, baseline and budget, walk, data import, unit loop (Q-A 3.4).
  - The walk section has one entry for each feature flag.
- The user kept the guideline at 479 lines and confirmed the defaults G1 to G5 and M1 to M5 (Q-A 3.1, Q-A 3.2, Q-A 3.3).
- Not verified: no new app has used the bank yet. The first trial is P9.

## 2026-11-27 Units P2 and P3 Guideline, lessons and method (full text)

- Write `docs/x-app-guideline.md` from all four apps (Q-A 2.2). The pitfalls and the app differences go to `docs/lessons.md` (Q-A 2.2).
  - Add the kit defaults: exact version pins, port blocks from 17100, `machines.json`, doc copies, the plain path (Q-A 2.3).
  - Add the Linux AppImage, built on the Linux machine over SSH (Q-A 2.4).
- Write `docs/replacement-method.md`: five phases, the oc2 path and the plain path (Q-A 1.5, Q-A 2.3).
  - The use of each feature picks the rows of the walk (Q-A 2.1).
- Main verification: a scan found no user path, no host name and no sentence over 20 words outside cites.
- Not verified: the defaults that the agent chose inside the docs. The user reviews them in batch 3.

## 2026-11-27 Unit P1 Repo setup

- Create the local git repo with no remote (Q-A 1.7).
- Add `AGENTS.md`, `README.md`, `CHANGES.md` and `.gitignore` (Q-A 1.2, Q-A 1.3).
- Add outlines of `docs/x-app-guideline.md` and `docs/replacement-method.md` for review.
- Not verified: nothing runs yet. The repo holds documents only.
