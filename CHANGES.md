# Changes

One entry for each unit, newest first. Each entry names the unit, the Q-A records and the last commit, and ends with a "Not verified" line.

## 2026-12-01 First full-history push of the five public repos (P12)

- Force push the scrubbed full history of x-app, x-editor, x-pdf, x-habit and x-browser over the one-commit repos (Q-A 2:5.2, Q-A 2:1.7). The user OKed the scan report (Q-A 2:6.2).
  - Source of each push: `../x-public/history/<app>`. Each push used `git push --force-with-lease` against the known GitHub tip.
  - GitHub now shows 55 commits for x-app, 428 for x-editor, 188 for x-pdf, 56 for x-habit and 108 for x-browser.
  - Old picture versions of x-editor (33 paths) are replaced by the newest version. The other apps have one version of each picture.
  - The tags and the other branch of x-editor are not published.
- The README of x-editor, x-pdf, x-habit and x-browser is the new 5-minute intro, and the old text is `docs/manual.md` (Q-A 2:5.3, Q-A 2:5.4).
- The one old x-app commit `13131a4` keeps the login of the owner in one README sentence. The local scrub file of the owner allows that phrase (Q-A 2:6.3).
- Update rule (Q-A 2:6.4): after a clean scan and a plain push, the agent pushes and reports. The agent asks first when a picture is new or changed, or when a force push is needed.
- Checked after the push: each GitHub tip equals the local tip, each repo has the no-reply author, the MIT license and no `.env`, `.tls`, `check-logs`, `.opencode`, `issues` or `release` path. The private repo is still private.
- Not verified: a clone on another machine, the pictures of x-pdf, x-habit and x-browser by eye, and a second push that adds new commits.

## 2026-12-01 History mode for the public copies (P12.1)

- Add `pnpm export:public:history` (Q-A 2:5.2, Q-A 2:5.5). It makes a new git repo with the whole scrubbed history of the current branch of each app.
  - The default output folder is `../x-public/history`. The one-commit copies in `../x-public/<app>` stay as they are.
  - It walks every commit from HEAD, merges included, and builds each commit with git plumbing. It never writes into the source repo.
  - Each commit uses the drop list, the text scrub and the file name scrub of the snapshot mode. The commit message gets the same scrub.
  - A binary file is replaced in every commit by its newest version at HEAD. If HEAD has no binary file at that path, the export drops the file and lists it.
  - Every commit gets the `LICENSE` and the README patch. So a later source commit never changes an older id.
  - The author and the committer of each commit are the owner. The original dates stay.
  - A commit that changes nothing after the drop is pruned.
  - The ids are the same on every run. New source commits only add to the end. A change of a binary file at HEAD or of the scrub file changes the ids from the first commit that it touches.
  - The export scans every unique blob, every path, every message and every author field of all commits. A hit stops that app. The report names the source commit id.
  - A second scan lists secret-like text (key and token shapes) with kind, path, line and length, never the value. It only reports.
  - It makes sure that the tip tree equals the tree of a snapshot export, and that each binary path has one blob only.
  - It copies the `origin` URL of the old output repo, never pushes, and prints if a plain push works or a force push is needed.
  - Flags are the same as in the snapshot mode, plus `--history`. A dry run writes nothing.
- Fix: a pipe for the input of a git command sometimes never closed, so a run hung. The input now goes through a file in the temp folder.
- Files: `scripts/export-public.mjs`, `scripts/lib/export-history-core.mjs`, `scripts/lib/export-history-run.mjs`, `scripts/lib/export-run.mjs` (two exports), `package.json`, `README.md`, `tests/export-history-core.test.mjs` and `tests/export-history.test.mjs`.
- Last commit before this entry: fc80ad9.
- Checked after the job: root `pnpm test` passed 120 tests (87 old, 33 new). A real history export ran for x-habit, x-pdf, x-browser and x-editor with 0 scrub hits.
  - The tip tree equals the snapshot tree. The ids were the same on a second run. A rerun of an old copy reported that a plain push works.
  - Two hand breaks failed tests: no binary replacement (7 failures) and no message scrub (6 failures).
- Open point: the x-app history has 4 scrub hits. Source commit 13131a4 has the owner token in plain prose in the README. A later commit fixed it, but the old commit stays. The owner decides how to treat it.
- Open point: x-editor has 22 secret-like findings. They are fake keys in redaction tests.
- Not verified: another machine or Linux, other Node and git versions, a real push, symlinks or submodules in real data, non-UTF-8 names, and a cold disk run.

## 2026-11-30 Five apps published on GitHub (P11)

- Publish the five apps as public GitHub repos, each with one commit and an MIT license (Q-A 2:1.3, Q-A 2:1.4, Q-A 2:3.3).
  - The repos are x-app, x-editor, x-pdf, x-habit and x-browser, under the owner login. Branch `main`.
  - The old private x-editor repo is now `x-editor-private`. Its origin URL in the x-editor working repo points to the new name (Q-A 2:2.1).
- Change `AGENTS.md`: write the public copies only into `../x-public/<app>`, and push a copy only after the user OKs its report (Q-A 2:1.2, Q-A 2:1.7).
- Change the scrub file: only the emails of the owner change. The site name `gmail.com` stays (Q-A 2:3.2).
- Fix the x-editor screenshot `docs/images/files.png` in the x-editor session. It showed real machine names. Commit 6415694 in x-editor (Q-A 2:3.1).
- Checked after the push: the GitHub API shows 1 commit, the no-reply author and the MIT license for each repo. Each local copy matches its remote head.
- Open point: the export makes a new repo with one commit on each run. A later push of an updated copy needs a force push or a changed export.
- Not verified: images of the other three apps by eye, packaging, window checks, Linux, and a clone of each public repo on another machine.

## 2026-11-30 Export script and five public copies (P11.1)

- Add `pnpm export:public` (Q-A 2:1.2, Q-A 2:1.3, Q-A 2:1.5, Q-A 2:2.2). It makes one public copy of each app in `../x-public/<app>`.
  - It reads `git archive HEAD` of each app, so uncommitted work stays out and the source repo is never written.
  - It drops the private folders and token files, replaces the personal words and adds an MIT `LICENSE`.
  - It makes a new git repo with one commit, branch `main`, the owner as author and no remote.
  - It scans the copy for every scrub word, in file names, text files and binary files. A hit stops the export of that app.
  - Flags: `--only <app>`, `--out`, `--scrub`, `--src` and `--dry-run`.
- The personal words live in a local JSON file outside the kit, by default `../x-public/scrub.local.json`. The kit holds none of them, also not in the tests.
  - The file holds `replace`, `scan`, `keep` and `owner`. The replace list runs longest word first.
- Files: `scripts/export-public.mjs`, `scripts/lib/export-core.mjs`, `scripts/lib/export-run.mjs`, `tests/export-core.test.mjs` and `tests/export-cli.test.mjs`.
- Add the public repo list and a short "Publish the apps" part to `README.md`. The README names the owner as `<owner>`. The export writes the real login into the x-app copy only.
- Last commit before this entry: 3c49e0e.
- Checked after the job: root `pnpm test` passed 87 tests (49 old, 38 new). A real export of all five apps ended with 0 scrub hits.
  - Each copy has one commit, a `LICENSE` and no remote. `pnpm install`, `pnpm typecheck` and `pnpm test` passed in each copy.
  - `pnpm check:template` passed in the x-app copy.
- Open point: a plain grep for the login of the owner finds the `LICENSE` line and the README links in each copy. The `keep` list allows exactly these lines.
- Not verified: all images except 5 x-editor screenshots, packaging, window checks, Linux, and a run on a machine other than this Mac.

## 2026-11-29 README figures and app pages

- Add three figures in `docs/figures/` and show them in `README.md` (Q-A 11.4). A Claude bridge job wrote them.
  - They show how to start a new app, the five phases, and the parts and devices of one app.
  - Each one is a hand-written SVG file under 6 KB. No library made them.
  - The device figure draws no link from Linux to the hub. The template desktop app syncs only with a local hub.
- Add a short page for each of the four apps in `docs/apps/` (Q-A 11.4). The README table links to them.
  - The facts come from files in each app repo and from the x-app docs. The app repos stayed read-only.
- Add 2 lines to the Guidelines section of `AGENTS.md`.
- Last commit before this entry: faba7f6.
- Checked after the job: I rendered each figure in headless Chromium and saw no overlap or cut-off text.
  - Root `pnpm test` passed 49 tests. Scans for personal detail, semicolons, em-dashes and contractions found nothing.
  - Every README link to `docs/apps/` and `docs/figures/` points to a file that exists.
- Open point for the next session: a reader may expect the Linux app to sync with a hub on a Mac. The skeleton does not do that (Q-A 7.2, Q-A 9.2).
- Not verified: how a Markdown viewer shows the figures, and each app feature in a running app.

## 2026-11-29 README for people

- Rewrite `README.md` in plain words for the owner and any new user (Q-A 10.5). An aki-human-write job wrote it.
  - It holds the idea, the four apps, the file list, a walk-through of `pnpm new-app x-notes --target "Notion"`, the five phases, the checks, the devices and the status.
  - I checked each script name against `package.json` and `template/package.json`, each named file on disk, and the root `pnpm test` (49 passed).
  - A scan found no personal detail, no contraction, no semicolon and no em-dash.
- Not verified: every command in the walk-through after `pnpm new-app` on a real machine.

## 2026-11-29 Fixes after the accept of P7

- Rename the machines script from `setup` to `pnpm machines` (Q-A 10.2).
  - `pnpm setup` is a command of pnpm. It ran instead of our script and could change a shell file.
  - Files: `template/scripts/machines-setup.mjs`, `template/scripts/lib/machines-setup-logic.mjs` and `template/tests/machines-setup.test.ts`.
  - This replaces the name in the P7 entry below.
- Rename 2 more spellings in a new app: `xStarter` becomes `xNotes` and `X-Starter` becomes `X-Notes` (Q-A 10.3).
  - `xStarterDesktop` becomes `xNotesDesktop`. `xStarterkit` stays, because a small letter continues the word.
  - `check:template` now looks for 5 spellings.
- Put `machines.json` in `template/.gitignore` and drop the append in `new-app` (Q-A 10.3). One rule in one place.
- Verification: `pnpm test` in the root passed 49 tests. Template typecheck passed. 247 template tests passed.
  - `pnpm check:template` printed 12 `PASS` lines and a final `PASS`.
  - Break runs failed as planned: camel form off (2 of 49), dashed form off (2 of 49), ignore line off (7 of 49).
- Not verified: Node 20, pnpm 10 or 11, Linux, and a real run into `../<name>` with the real port table.

## 2026-11-29 Unit P7 new-app script and check:template

- Add `pnpm new-app <name>` in a new root `package.json` with no dependency (Q-A 9.3).
  - It copies `template/` and 3 docs into `../<name>`. It renames x-starter, X_STARTER and X Starter.
  - It makes one first commit on `main` with no remote. It installs and starts nothing.
  - Flags: `--dest`, `--title`, `--target` and `--guideline`. An existing folder or a folder inside x-app stops it.
  - It takes the first free port block from 17100 and adds the row to the port table (Q-A 9.4).
  - A new app ignores `machines.json` in git.
- Add `pnpm run setup` to the skeleton. It writes `machines.json` from questions or flags (Q-A 9.4).
  - In pnpm 12.4.1, `pnpm setup` ran the command of pnpm itself and changed a shell file in a temp home.
  - So the texts say `pnpm run setup`. The script name stays `setup`.
- Add `pnpm check:template`. It makes the sample x-sample in a temp folder and runs its checks (Q-A 9.4).
  - It covers the former unit P8.
- Fix a template test that failed for a repo in the temp folder.
- Builder verification: `pnpm test` passed 47 tests in the root. `pnpm typecheck` passed in `template/`.
  - 247 template tests passed through `cleanenv.sh`. `check:app`, `check:sync` and `check:template` printed `PASS`.
  - Break runs in temp copies failed as planned. They covered the new-app, port, setup and check:template rules.
  - Last code commit: a32f690.
- Not verified: `check:template` with the pnpm store of the shell. The builder gave pnpm a temp store.
  - Also not verified: Node 20, Linux and pnpm 10 or 11.
  - Also not verified: a real target app and a new row in the real port table.

## 2026-11-29 Unit P5.3 Mac app, install scripts and Linux build

- Add `template/packages/desktop`, adapted from the x-habit shell, x-editor `presentWindow` and the x-browser state file (Q-A 7.2).
  - Safe window settings, one instance, and the app under `x-starter://app/` with a strict CSP.
  - The app talks to a hub on `127.0.0.1` over plain HTTP.
  - `presentWindow` shows every window. A test fails on another show or focus call. Check mode only records the call.
  - The window state file has version 1. An older or unknown version is converted. A broken file stays as `.broken`.
  - Build targets: an unsigned `.app` folder and a Linux AppImage.
- Add `pnpm check:desktop`. It starts the real Electron app hidden and watched (Q-A 7.3).
- Add `pnpm install:mac` with one backup and a rollback, adapted from x-habit and x-pdf (Q-A 7.4).
- Add `install-hub-service.sh` with a plist template and `--dry-run` (Q-A 7.4).
- Add `pnpm install:linux`. It builds the AppImage over SSH, writes the desktop entry and checks the start (Q-A 2.4, Q-A 7.4).
- Change the web app for the Mac app: relative asset paths, the local hub address and no service worker.
- Pin Electron 45.4.1 and electron-builder 26.18.0 from the guideline. Set the pnpm build allowance `electron-winstaller: false`.
- Builder verification: `pnpm typecheck` passed. 232 tests passed in 25 files through `cleanenv.sh`.
  - `check:desktop`, `check:app` and `check:sync` printed `PASS`. The hub service dry run exited 0.
  - Break runs in a temp copy failed as planned. They covered the show ban, state conversion, backup and other rules.
  - Last code commit: 7efbced.
- Not verified: the electron-builder packaging, a real install, the hub service, SSH and Linux.
  - Also not verified: a second Mac, the focus watch with a check app in front, and HTTPS.

## 2026-11-27 Unit P5.2 Web app and hub

- Fix the focus rule in `template/scripts/lib/guard-logic.mjs`. Only a front app with a pid of the check counts (Q-A 6.3).
  - Off macOS the focus row is left out of the report and listed under "Not verified" (Q-A 6.4).
- Add `template/packages/hub`, adapted from the x-habit hub and the x-pdf idle unload (Q-A 6.6).
  - Plain HTTP always, HTTPS only with a certificate in `.tls/`, one room `x-starter`, close code 4400, idle unload after 10 s.
  - A setup page at `/setup` with the CA file, and `pnpm cert` with mkcert from PATH and a CAROOT outside the repo.
  - The hub imports nothing from `packages/app`. A test scans every import.
- Add `template/packages/app`, adapted from x-habit, x-pdf and x-editor (Q-A 6.5).
  - Themes Light, Dark and System, with a token test and a 4.5 to 1 contrast test.
  - One synced item list in Yjs with add, rename, delete and undo, Settings with search, and the own ask dialog.
  - A service worker with the cache `x-starter-shell-<buildId>`. A new version waits for a tap on the update button.
- Add `pnpm check:app` and `pnpm check:sync` with headless Chromium (touch) and WebKit at 1280 by 800.
- Pin yjs 13.6.33, y-indexeddb 9.0.12, y-websocket 3.1.0, y-protocols 1.0.7, lib0 0.2.120, ws 8.22.2, tsx 4.23.15 and @types/ws 8.18.2 from x-habit. Pin Vite 8.3.8 and Playwright 1.61.0 from the guideline.
- Main verification: `pnpm typecheck` passed. 143 tests passed in 17 files through `cleanenv.sh`. `check:app` and `check:sync` printed `PASS`.
  - Break tests in a temp copy failed as planned for the focus, Linux, token, contrast, room name, app import and child env rules.
- Not verified: the focus watch with a check app in front, HTTPS with a real certificate, an iPad or a phone, and Linux.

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
