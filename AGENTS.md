# x-app

x-app is a kit to build a personal replacement for an app that you use now. It holds the family guideline, the replacement method, the question bank and, later, a runnable skeleton with a new-app script (Q-A 1.2).

## Never

- Do not write into `/Users/you/git_repo/x-editor`, `/Users/you/git_repo/x-pdf`, `/Users/you/git_repo/x-habit` or `/Users/you/git_repo/x-browser`. Read them only, as references.
- Do not import code from an x-app. Copy and adapt it.
- Do not put personal detail in `docs/` or `template/`: no host names, user paths, emails, IP addresses or account names. Use placeholders that the setup step fills (Q-A 1.3).
- Do not read, print or commit the files in `.tls/`, `.env` or any token file.
- Do not commit `check-logs/`, `release/`, `issues/`, `node_modules/` or `.opencode-v2/`.
- Do not add a library without a measured reason and a license check (docs/x-app-guideline.md, sections 2 and 3).
- Do not ask the user for a manual test that a script can do.
- Do not push. The repo has no remote.

## Stack

- Today the repo holds documents only. The skeleton in `template/` follows docs/x-app-guideline.md, section 3.
- Devices: Mac Electron app, iPad and phone web app over HTTPS from a LAN hub, and a Linux build. Each part is optional (Q-A 1.4).

## Checks

- Once `template/` exists, run its `pnpm typecheck` and `pnpm test` after each code change.
- A check runs out of the user's sight and never touches real user data. Use `scripts/dev/cleanenv.sh`.

## Writing

- Write docs, commit messages and reports in STE plain English.
- Write sentences of at most 20 words. Use the imperative for steps.
- Do not use semicolons, em-dashes or emphasis words such as IMPORTANT.
- Cite the Q-A record of each user decision, for example (Q-A 1.3).
- Write each commit subject on one line, imperative, with `feat:`, `fix:`, `docs:`, `test:` or `chore:`.

## Guidelines

- `docs/x-app-guideline.md`: the rules for every x-app (philosophy, stack, architecture, UI, size, repo, process, checks, install). Code: `template/**`.
- `docs/lessons.md`: the incidents behind the guideline rules, and how the four apps differ (Q-A 2.2). Code: none.
- `docs/replacement-method.md`: the five phases that turn a target app into an x-app (intake, inventory, baseline, walk, data import), with the oc2 path and the plain path (Q-A 2.1, Q-A 2.3). Code: none.
- `docs/question-bank.md`: the standard questions of a new app, by method phase and by feature flag (Q-A 3.4). Code: none.
