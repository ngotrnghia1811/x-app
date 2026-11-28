# x-starter

x-starter is the skeleton of a new x-app. `pnpm new-app` copies it and replaces x-starter, X_STARTER and X Starter with the new name (Q-A 4.2).

## Never

- Do not import code from another x-app. Copy and adapt it.
- Do not read, print or commit the files in `.tls/`, `.env` or any token file.
- Do not commit `check-logs/`, `release/`, `issues/`, `node_modules/`, `.opencode-v2/` or a filled `machines.json`.
- Do not put a host name, user path, email, IP address or account name in code. Read the machines from `machines.json` (Q-A 1.3).
- Do not use a fixed port in a check. Take free ports with `scripts/lib/ports.mjs` (Q-A 4.2).
- Do not add a library without a measured reason and a license check. Pin each version exactly (Q-A 2.3).
- Do not ask the user for a manual test that a script can do.
- Do not push. The repo has no remote.

## Stack

- TypeScript, a pnpm workspace (`pnpm-workspace.yaml`) and Vitest (`docs/x-app-guideline.md`, section 3). Real data: `~/Library/Application Support/x-starter/` on the Mac, `~/.config/x-starter/` on Linux.
- `packages/app`: the web app. Plain TypeScript and DOM, built with Vite. Data in Yjs, stored with y-indexeddb (Q-A 6.5).
- `packages/hub`: the LAN hub, an own Node program. It imports nothing from `packages/app` (Q-A 6.6).
  - Plain HTTP always. HTTPS starts only when `.tls/` holds the certificate. `pnpm cert` makes it with mkcert.
  - One room `x-starter`. Another room name gets close code 4400. The room is freed 10 s after the last device leaves.
  - The only fixed port is `PORT_BLOCK` in `packages/hub/src/config.ts`. `X_STARTER_HUB_PORT` and `X_STARTER_HUB_TLS_PORT` override it.

## Checks

- Run `pnpm typecheck` and `pnpm test` after each code change. Run them through `scripts/dev/cleanenv.sh`, for example `scripts/dev/cleanenv.sh pnpm test`.
- Build each check script on `scripts/lib/check-lib.mjs` and `scripts/lib/guard-logic.mjs`.
  - Each step prints `PASS`, `FAIL` or `SKIP name - detail`. A SKIP counts as a failure (Q-A 3.2).
  - The guard fails a check that opens a file in the real data folder. The focus watch fails a check that brings one of its own apps to the front (Q-A 6.3).
  - Off macOS the focus row is left out and listed under "Not verified" (Q-A 6.4).
- Run `scripts/dev/cleanenv.sh pnpm check:app` and `scripts/dev/cleanenv.sh pnpm check:sync` after a change to the app or the hub.
  - Both use headless browsers only. Never set `headless: false` and never call `page.bringToFront()`.
  - `scripts/lib/check-run.mjs` builds the app, starts a test hub on free ports and launches the browsers.

## Writing

- Write docs, commit messages and reports in STE plain English.
- Write sentences of at most 20 words. Use the imperative for steps.
- Do not use semicolons, em-dashes or emphasis words such as IMPORTANT.
- Cite the Q-A record of each user decision, for example (Q-A 3.3).
- Write each commit subject on one line, imperative, with `feat:`, `fix:`, `docs:`, `test:` or `chore:`.

## Guidelines

- `docs/x-app-guideline.md`: the rules for every x-app. Copied in by new-app. Code: all paths of this repo.
- `docs/replacement-method.md`: the five phases from target app to x-app. Copied in by new-app. Code: none.
- `docs/question-bank.md`: the standard questions of a new app. Copied in by new-app. Code: none.
