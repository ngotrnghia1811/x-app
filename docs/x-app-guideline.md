# x-app guideline

This file tells you how to build an x-app. An x-app is a small personal app that replaces one app that its owner uses now.
The rules come from four apps: x-editor, x-pdf, x-habit and x-browser. The review of all four is dated 2026-11-27.
A source in brackets names the repo, then a path in that repo. A new user does not need these repos. The rule stands alone.
A rule marked "(owner)" is a quote or a decision of the family owner. It is a default for a new user. The intake can change it.
A cite such as (Q-A 2.1) is a decision of the x-app project. A cite such as (x-habit Q-A 39.3) is a decision in that app.
If an app needs a different rule, write the reason in its ADR (architecture decision record) and in CHANGES.md.
The incidents behind many rules, and a table of how the four apps differ, are in `docs/lessons.md` (Q-A 2.2).

## 0. How to use x-app

- A new user names the target app (the app to replace). The agent then follows `docs/replacement-method.md`.
- An agent reads these files first:
  - `AGENTS.md` of the repo
  - this file
  - `docs/replacement-method.md`
  - `docs/question-bank.md`
- The method has two paths (Q-A 1.3):
  - oc2 path: the agent uses the oc2 tools. These are question batches, Q-A records, the evolving plan, references and unit cards.
  - Plain path: any coding agent. Decisions go to `docs/decisions.md` with numbers such as D 3.2. The plan goes to `docs/plan.md` (Q-A 2.3).
- `pnpm new-app <name>` makes a new app repo from `template/`. It copies this file, the method and the question bank into the new repo (Q-A 2.3).
  - The new app owns its copy. It can change a rule with a reason in its ADR.
  - Section 12 lists the flags and the next steps.

## 1. What an x-app is

- An x-app replaces one app that the owner uses now. Examples: x-editor for Notion, x-pdf for GoodNotes, x-browser for Arc.
  - It keeps the daily jobs of the owner. It drops the features that the owner does not use.
  - It uses less disk and less RAM than the target app. The budget sets the numbers (section 6).
- An x-app serves one owner and a few personal machines.
  - It has no accounts, no teams and no public release (x-editor docs/adr/0001-x-editor-architecture.md:9).
  - It has no code signing. You build it from the repo on each machine (x-editor README.md:66, x-pdf README.md:489).
  - Auto-update is off by default. An app can add an update path in its ADR. x-browser asks the npm registry once a day for an Electron patch (x-browser AGENTS.md:22).
- Each machine keeps a full copy of the data. The app works with no network.
- Machines sync live through a small hub on the home Wi-Fi.
- Devices, each one optional (Q-A 1.4):
  - Mac: an Electron app.
  - iPad and phone: an installed web app over HTTPS from the hub.
  - Linux: an Electron AppImage, built on the Linux machine (Q-A 2.4).
- The app does a few things well. Every feature has a stated reason.

## 2. Philosophy

- Replace the jobs, not the app.
  - Each feature row traces to a job of the owner (Q-A 2.1).
  - Leave a feature out when the owner did not ask for it. (owner) "Without all the bloated functions" (x-pdf goal).
- Measure the target app first.
  - A budget is a number from a measurement, not a wish (section 6).
- Keep it simple.
  - (owner) "Stop making thing complicated for no reason." Add no fork, check or question without a stated purpose.
- Measure before you add a dependency.
  - x-editor wrote no search library. A 200-document search took 1.5 to 1.8 ms (x-editor ADR:230).
  - x-editor wrote 60 lines of diff code and used `node:zlib` (x-editor ADR:371, ADR:381).
  - Write down each refusal with its reason. Put the list in README "Known limits".
- When in doubt, do nothing.
  - "A missed shape costs less than a false shape." (x-pdf README.md:144)
- Never destroy user data.
  - Keep original records. Undo and Redo append records (x-habit README.md:140).
  - Leave an imported original file unchanged. Keep edits in a layer until Export (x-pdf AGENTS.md:10).
  - Never delete files that the user owns (x-pdf README.md:522).
  - One exception is allowed: an erase that the user asks for by name. See section 4.1.
- Derive, do not store.
  - Compute every total, streak and bar from the raw records (x-habit AGENTS.md:20).
- Put every edit where the thing shows.
  - (owner) "Why would I go to setting to update a single task reminder? ... Edit a thing where it shows." (x-habit Q-A 39.3)
- Design for the desktop first. Adapt to the phone only where needed.
  - (owner) "This is an DESKTOP APP. design every UI UX with desktop in mind, then adopt for phone if needed." (x-habit Q-A 25.5)
- Use small icon buttons. Do not use big buttons with text.
  - (owner) "Stop with the BIG BUTTON WITH TEXT INSIDE. for DONE just use a tick." (x-habit Q-A 25.1)
  - (owner) "Make the UI tighter, more colorful and icon, and constrast." (x-habit Q-A 2.1)
- Copy and adapt from the other x-apps and from `template/`. Never import their code.
- Never ask the user for a manual test that a script can do.
  - Ask for a hand only when the test needs a real device, a real stylus or the eyes of the user.
  - For such a test, the agent starts a copy of the app with a new temp data folder. It lists the points to try (x-browser Q-A 17.2, Q-A 18.7).

## 3. Stack and layout

Use these defaults. The versions are the exact pins of x-browser on 2026-11-27 (Q-A 2.3).
A short version survey runs when a new app starts. The survey checks for newer patch versions and license changes.

| Part | Default |
|---|---|
| Language | TypeScript 7.0.2, strict, ES2022, `noUncheckedIndexedAccess`, `isolatedModules`, bundler resolution (`tsconfig.base.json`) |
| Runtime | Node >=20.19.0 (`engines`) |
| Packages | pnpm workspace, `packages/*` |
| Build | Vite 8.3.8, Vitest 5.1.1 |
| Browser checks | Playwright 1.61.0 |
| Desktop | Electron 45.4.1, electron-builder 26.18.0, unsigned, `identity null` |
| Data | Yjs ^13.6, y-indexeddb, y-websocket |
| Hub | Node, `ws`, `y-protocols`, `lib0`. Run with `tsx`. No build step |
| UI | Plain TypeScript and CSS. No UI framework and no CSS framework (x-habit AGENTS.md:14) |

- Pin each version exactly in `package.json`. Two machines then build the same app.
- Load a heavy library only when a feature needs it.
  - x-pdf loads Excalidraw and React with `await import()` when a diagram opens (x-pdf packages/editor/src/diagrams/diagram-view.ts:184).
- Check the license before you add a library.
  - x-pdf refuses MuPDF.js (AGPL) and tldraw (license key and watermark) (x-pdf AGENTS.md:9).

Layout of a repo, as in `template/`:

- `packages/app`: the web UI.
- `packages/hub`: the LAN hub.
- `packages/desktop`: the Electron shell (`src/main`, `src/preload`).
- `scripts/`: `check-*.mjs`, `install-*.mjs`, `lib/`, `dev/cleanenv.sh`.
- `docs/`: `adr/`, `agents/`, `mockup.html`, `<target>-features.md`.
- `check-logs/`: screenshots, traces and logs. Git ignores it.
- `machines.json`: the machines of the owner (see below).

Ports:

- Each app owns one port block of ten ports. Do not use a port of another app, also not as a test port.
- In a block that starts at port B:
  - hub HTTP is B+7, hub HTTPS is B+8
  - test ports are B+0 to B+6 and B+9
- The first new block starts at 17100. Each next app takes the next block of ten that the table does not use.
- `pnpm new-app` takes that block. It checks that no program on the machine listens there (Q-A 2.3).
- Add each new app to this table.

| App | Hub HTTP / HTTPS | Other ports in use |
|---|---|---|
| x-editor | 17017 / 17018 | UDP 21027, free ports for tests |
| x-pdf | 17027 / 17028 | 17025, 17026, 17047, 17048, 17057, 17058, 17077, 17078 |
| x-habit | 17037 / 17038 | 17067, 17068, 17097, 17098 |
| x-browser | no hub | none stated |
| x-sticky | 17107 / 17108 | none |

Machines (Q-A 1.3, Q-A 2.3):

- Code holds no host name, user path, email, IP address or account name.
- `template/machines.example.json` holds placeholders. Setup writes `machines.json` from the intake answers.
  - Fields: the hub host (`<name>.local`), the SSH names of other Macs, the SSH names of Linux machines, the LAN interface.
- Find tools on `PATH`, for example `mkcert`. Do not write a fixed tool path.
- Use the temp folder of the system (`os.tmpdir()`). Do not write a fixed temp path.

Data on disk:

- App data: `~/Library/Application Support/<app>/` on the Mac, `~/.config/<app>/` on Linux. Fix the folder name in code. Electron otherwise uses the package name (x-pdf app-paths.ts:36-39).
- Hub data: the `hub/` subfolder (rooms, files, logs).
- Settings that belong to one device: `localStorage`.
- Environment variables: `X_<APP>_*`. Examples: `X_HABIT_DATA_DIR`, `X_PDF_BACKGROUND`.

## 4. Architecture patterns

### 4.1 Data and sync

- Keep shared data in Yjs. Store plain JSON values. A change writes the whole value.
  - x-habit uses one document with maps. x-pdf uses rooms: `library` and `ink-<file id>`. x-editor uses one room per document.
- Keep big bytes outside Yjs. Store them under a SHA-256 name in IndexedDB and on the hub (x-pdf `/files/<sha256>`).
- Keep per-device state outside Yjs: theme, UI scale, open panels, view state, undo history.
- Write one transaction for each user action. The transaction writes the change, one log entry and one Undo step (x-habit actions.ts:19-22).
- Put pure rules in files with no DOM and no Yjs (`derive.ts`, `*-logic.ts`). Test them with Vitest.
- Wait up to 4 s for the hub before you make first-run data. Else two devices make two first records (x-habit main.ts:80-84).
- Erase forever is the one allowed exception to "never destroy data".
  - The user asks for it by name. The erase removes the item and all records under it (x-habit CHANGES.md:16).
  - One Undo step brings it all back on that device until the app closes (x-habit CHANGES.md:17, x-habit Q-A 43.2).
  - Compact the local store after the erase. y-indexeddb keeps old updates until 500 pile up (x-habit main.ts:63-66).
- Option: an IndexedDB write guard. It writes a refused write again at close (x-pdf storage/write-guard.ts, store-guard.ts).

### 4.2 Hub

- The hub is one Node process on one Mac. It serves the app, the sync socket and a setup page.
- It accepts sockets only from its own pages and from the app scheme (`origin-policy.ts`).
- It unloads an idle room after a 10 s grace (x-pdf packages/hub/src/sync-hub.ts:130).
- It refuses a wrong room name with close code 4400. The device then stops asking (x-habit README.md:401).
- The hub imports no app code.
  - x-habit imported app data code into the hub (x-habit hub-server.ts:14). Each change of that code then needed a hub restart (x-habit CHANGES.md:42, :83).
  - If the hub needs a shared rule, put it in a shared file. Restart the hub when that file changes.
- Start the hub as a LaunchAgent (x-habit) or inside the Mac app (x-pdf).
  - If the port is busy, the Mac app works as a client of the other hub (x-pdf README.md:500).

### 4.3 Offline and updates

- Use one service worker cache for each build: `<app>-shell-<buildId>`. The build id is 16 hex characters of a SHA-256 over all emitted files.
- Load cache first, so the iPad starts with no server.
- Never call `skipWaiting` on install.
- Update on a tap of an update button. The worker then gets a `skip-waiting` message (x-habit build/service-worker-source.ts:56-59).
  - Never reload by itself, because a reload can drop typed text (x-habit ui/app-update.ts:1-6).
- Keep large static assets such as fonts outside the shell cache. Put them in their own permanent cache.
- Build into a side folder, then rename it. Else a phone gets a 404 for the worker file during a rebuild.

### 4.4 Electron shell

- Use `contextIsolation: true`, `nodeIntegration: false` and `sandbox: true`.
- Use a single-instance lock.
- Serve the app from a custom scheme such as `x-habit://app/`, with a strict CSP.
- Let the Mac app talk to the hub of its own machine, at `127.0.0.1` over plain HTTP. A second Mac syncs through the web app in a browser, not through its own app. Revisit this after the first trial (Q-A 9.2).
- Expose a narrow preload API. Accept IPC calls only from the page of the main window.
- Bundle main and preload into single files, so the installed app needs no `node_modules`.
- Use Vite `base: './'` for the Electron build.
- Give the window the last theme color. This removes the white flash.
- Show every window through one function, `presentWindow` (x-editor packages/desktop/src/main/window-present.ts).
  - A unit test fails if another file calls `show`, `focus` or `moveTop` (x-editor docs/development.md:1368).
  - In check mode the function records the call and shows nothing.
- Keep a version number in each state file. Convert an old version at load (x-browser packages/desktop/src/main/state-file.ts, versions 2 to 10).
- Add test hooks that record an action instead of doing it (Finder, clipboard, Trash).
- If a second quit after `preventDefault` does not end the app, call `app.exit(0)` (x-pdf main/index.ts:248-249).

### 4.5 TLS

- All apps of one owner share one mkcert CA in `~/Library/Application Support/mkcert`.
- Set `CAROOT` in code. Refuse a CAROOT inside the repo (x-habit packages/hub/src/make-cert.ts:31-34).
- Never run `mkcert -install`. Never read `rootCA-key.pem`.
- Write `cert.pem`, `key.pem` and `ca.pem` to `.tls/` with mode 600. The folder has mode 700. Git ignores it.
- Never read, print or commit `.tls/`.
- Macs do not trust the CA. The Mac app uses the plain HTTP port.
- iPad and phone install the CA from the setup page, then open the HTTPS URL.

## 5. UI and UX rules

- Tokens and themes
  - Define colors as CSS variables on `:root`. `:root` is the Light theme.
  - Set the theme with one attribute on `<html>` (`data-theme`).
  - Offer Light, Dark and System. Add more themes only when the user asks.
  - A test fails if a theme does not set every token of the Light theme (x-editor packages/editor/src/themes.ts:65-74).
  - A test fails if a text and background pair is below 4.5:1. High contrast needs 7:1 (x-browser docs/arc-features.md:252).
- Sizes
  - Write sizes in rem. Scale the UI by the root font size, from 80% to 150%. Never use CSS `zoom`, because it changes pointer coordinates (x-pdf ui-scale.ts:4-8).
  - Use the font stack `system-ui, -apple-system, ...`. `system-ui` comes first because Chromium does not know `-apple-system`.
  - Load no web font and no font from the network.
  - Add `[hidden]{display:none !important}`. A flex class beats the hidden attribute.
- Icons and buttons
  - Use an inline SVG icon set and one helper: `ibtn(action, icon, label)` (x-habit ui/icons.ts:103).
  - Use the label as the tooltip and as the accessible name.
  - Color an icon by meaning. Green: done, save. Red: delete, stop. Amber: revert, pause. Teal: today, skip.
  - Use text only for values, menu items, tag chips, tabs and group headers.
  - Icon button sizes on the Mac: 24 px Normal, 20 px Compact, 28 px Large. Phone: 28 px.
  - A touch-first app uses 44 px targets (x-pdf). A desktop-first app does not.
- Actions and commands
  - Keep one action table. Keys, menus and the command palette read it (x-browser packages/desktop/src/main/actions-logic.ts).
  - Open the command palette with Cmd+P.
  - A coverage test fails on a feature with no command, a command with no feature, or two commands with one label (x-editor docs/development.md:1270).
- Settings
  - Put every user setting in one Settings window behind the cog. Open it with Cmd+,.
  - Each section is a module `{id, label, render, onShow}` in one registry (x-editor settings-registry.ts).
  - A search box filters rows by the attribute `data-settings-search` (x-editor docs/development.md:1246).
  - A test fails if a shortcut has no row in the shortcut list (x-editor docs/development.md:1255).
- Toolbar (common module, `docs/agents/toolbar.md`)
  - Every button has a grip and a switch. The user can hide, move and reset buttons.
  - A hidden button keeps its shortcut. The layout belongs to one device (x-editor CHANGELOG.md:63-64).
  - Files and Settings stay fixed (x-pdf toolbar-buttons.ts:38).
- Layout
  - Keep one of each global control on screen: cog, sync dot, Undo, Redo (x-habit top-bar.ts:6-8).
  - Use one card menu everywhere: right-click on the Mac, hold 400 ms on the phone.
  - Use an own ask dialog. Electron has no `confirm()`.
  - On the phone, scroll a focused field into view above the keyboard (x-habit CHANGES.md:64).
- Accessibility
  - Draw one `:focus-visible` ring. Keep every target at 24 by 24 px or larger.
  - Trap focus in dialogs.
- Visual-issue tool (common module, `docs/agents/visual-issues.md`)
  - The user draws a box and red pen marks on a screen problem and writes a note.
  - The report goes to a local folder. Git ignores it. A review script lists the open reports for the agent.
  - x-browser and x-editor built it from the oc2 skill `visual-issue-tool`. The module does not need oc2.
- Mockup first
  - Make a look-only HTML mockup for each UI unit (`docs/mockup.html`, with Layout, Device and Theme toggles).
  - Get the user's approval before you write code.

## 6. Performance and size

Every x-app sets a budget in its ADR. The budget comes from the baseline of the target app (`docs/replacement-method.md`, phase 3).

- Budget rows:
  - disk size of the installed app
  - RAM of an empty window
  - RAM at a working load that the owner names
  - RAM of each extra item, if the app has items such as tabs or pages
- The x-browser example (x-browser docs/adr/0001-x-browser-architecture.md:10, :63-68):
  - Arc baseline: 872 MB of disk, 2,201 MB of RAM in 34 processes.
  - Budget: installed app 240 MB, empty window 100 MB, 20 tabs 220 MB, each sleeping tab 5 MB.
  - Last run: 126.3 MB, 95.3 MB, 194.1 MB and 1.9 MB (x-browser CHANGES.md:14).
- `scripts/check-budget.mjs` measures each row and fails above the budget.
  - Measure the empty window three times. Keep the middle value (x-browser CHANGES.md:202).
  - Write the settle time of each row in the ADR. Read RAM after the process count stops changing.
  - Use the same script for the baseline and for the budget.
  - A unit that breaks the budget does not pass (x-browser ADR:72-73).

Rules:

- Keep heavy code out of the main chunk. Use `import()`.
- Cap each cache. Examples: x-pdf canvas 64 million pixels on touch, x-editor image cache 200 MB on iPad.
- Render only the visible rows. A 300-match list mounts fewer than 20 rows (x-pdf README.md:295).
- Add a watchdog to every render that can fail. Show a visible retry and write a client log line to the hub (x-pdf README.md:130-134).
- Add a safety timer to every gesture that waits for an end event (x-pdf: 3 s).
- Let a background job wait while the user works. The x-pdf text reader waits while a PDF is open (x-pdf CHANGES.md:11).
- Log the reason of each refused action in the client log (x-pdf CHANGES.md:18).
- Keep timers few. List them in the README.
- Write each threshold as a named constant with a WHY comment.

Measured facts of the family, 2026-11-21 and 2026-11-27:

| Item | Value |
|---|---|
| x-habit `packages/app/dist` | 364,177 bytes in 8 files |
| x-pdf main chunk | 1,476,697 bytes. Lazy Excalidraw chunk 1,324,039 bytes |
| Electron app on disk | 309 MB (x-habit), 310 MB (x-editor), 336 MB (x-pdf), 126.3 MB (x-browser) |
| Electron background RAM | 50 to 80 MB for one app (x-editor ADR:177-183) |

## 7. Repo contract

### 7.1 Files

- `AGENTS.md` has about 45 lines and these sections: goal line, Never, Stack, Checks, Writing, Guidelines.
  - Guidelines lists each doc with the code paths that it covers, in the form `file: purpose. Code: paths`.
  - Change `AGENTS.md` in the same round as a standing rule.
- `README.md` is the product guide. It holds Status, Words, Product rules, Data, Hub and sync, Install, Development, Checks and Files.
  - Put a WHY line next to each rule that is not obvious. Cite the decision: `(Q-A 3.3)` or `(D 3.3)`.
  - Update the README for a unit only after the user approves the unit.
- `CHANGES.md` has one entry for each unit, newest first.
- `docs/adr/0001-<app>-architecture.md` holds the large decisions, the baseline and the budget.
- `docs/<target>-features.md` holds the feature inventory and the feature decisions (method phases 2 and 4).
- `docs/agents/<module>.md` holds one guide for each common module that the app uses.
- `docs/mockup.html` holds the look-only mockup.
- Plain path only: `docs/decisions.md` and `docs/plan.md` (Q-A 2.3).
- `machines.json` holds the machines of the owner.
- `.gitignore` lists `.tls/`, `check-logs/`, `release/`, `issues/`, `.opencode-v2/`, `node_modules/`, `dist/`, `.env`, `machines.json` (Q-A 10.3).

### 7.2 CHANGES.md entry

```
## 2026-11-21 Unit P33 Hourly forecast in Calendar (c555100)

- Show a strip of hours in the selected-day panel (Q-A 36.10, Q-A 37.2).
  - Use the P32 cache. Make no new request.
- Main verification: unit_check P33.1 passed five scripted checks.
- Not verified: a real trackpad, the real phone.
```

- The entry names the unit, the decisions and the last commit.
- Always end with a "Not verified" line.

### 7.3 ADR format

- Each decision has: Status, Decision, Reasons, Rejected alternatives, Consequences.
- The ADR also has the baseline table, the budget table, a risks table, switch triggers and open questions.
- Name the user's own words in the decision. Example: "Pick Electron now and skip the test entirely." (x-editor ADR:171)

### 7.4 Decisions and cites

- Before a commit, check that each new cite names a decision that exists. x-editor cited records of a batch that closed with no answer (x-editor CHANGELOG.md:89).
- A later answer can replace an earlier one. Mark the old decision as replaced and cite the new one.

### 7.5 Git

- The repo has no remote. Never push.
- Commit each checked unit locally.
- Write the subject in plain English, imperative, 72 characters or less, with `feat:`, `fix:`, `docs:`, `test:` or `chore:`.
- Never commit secrets, `.tls/`, `check-logs/`, `release/`, `issues/` or `.opencode-v2/`.
- Stage only the files of your unit.

## 8. Development process

### 8.1 Phase A: the replacement method

Follow `docs/replacement-method.md` before the first feature unit. Its five phases are intake, inventory, baseline, walk and data import (Q-A 1.5).

### 8.2 Phase B: the unit loop

One unit of work goes through these steps. Finish one unit per round.

1. Survey. Search 2026 sources first. Store the result as a reference. Check licenses. Pin versions.
2. Risk spike. Build the smallest page that proves the riskiest part on the real device.
   - x-pdf wrote `packages/pen-test` before any design. It ran on both iPads first.
3. Decide. Ask the user in a question batch. Offer defaults with their cost. Write large decisions in the ADR.
   - Restate each short answer in one sentence. A misread answer cost x-browser about 40 check rows (`docs/lessons.md`).
4. Mockup. Make a look-only mockup for a UI unit. Get the user's approval.
5. Card. Write the unit card: goal, scope, checks, test level, decision cites.
6. Builder. On the oc2 path, ask the user for the model, level and card. Get a builder approval before code work.
7. Build. Commit in small steps: `feat`, then `test`, then `docs`.
8. Verify. Run the checks. Read the screenshots. Look at Light, Dark and a 360 px phone at 150%.
9. Install. Install on the machines with `--restart`. Restart the hub when `packages/hub` changed.
10. Try. The user tries the unit. The builder's choices go in a "builder choices to confirm" list.
11. Record. Write the CHANGES.md entry. Update the README after approval. Update the plan.

### 8.3 Optimize loop

- Run `scripts/check-budget.mjs` at the end of each unit that changes code.
- A unit that breaks the budget does not pass. Fix it, or ask the user to change the budget with a reason in the ADR.

### 8.4 Customize loop

- The user reports screen problems with the visual-issue tool. The agent lists open reports, fixes them and marks them resolved.
- The user keeps or changes each builder choice.
- The user can reverse an earlier choice. x-editor reversed a choice of 2026-10-08 (x-editor CHANGELOG.md:61). Record which answer holds.

### 8.5 Roles

- oc2 path:
  - aki-main talks to the user, decides the next step, verifies, commits and installs.
  - A builder (aki-execute) builds one unit from its card. It has no question tool.
  - aki-inspector reads code and returns facts. It cannot edit.
  - aki-research does web research and stores references.
  - Every dispatch carries the writing, coding and thinking principles in full detail.
- Plain path:
  - One agent does all roles. It asks the user in the chat and writes each answer to `docs/decisions.md`.
- Before you edit or test a part, read its guideline. Suggest a guideline change in a batch. Edit it only after the user agrees.

## 9. Checks

Levels:

- After each code change: `pnpm typecheck` and `pnpm test`.
- After each build: `pnpm check:app`.
- After a hub or sync change: `pnpm check:sync`.
- After a desktop change: `pnpm check:desktop`.
- After each unit that changes code: `pnpm check:budget`, and a real-data copy test (below).
- Run one full check at the end of a round.

Harness rules:

- Use the shared check library: `scripts/lib/check-lib.mjs` and `scripts/lib/guard-logic.mjs` (x-browser).
  - A guard fails a check that opens a file in the real data folder (x-browser CHANGES.md:241).
  - Each check script writes `check-logs/last-run/<script>.log`.
- Check each build in a real Playwright browser. Use Chromium with touch and WebKit at 1280 by 800.
- Print one line for each step: `PASS`, `FAIL` or `SKIP name - detail`.
  - End with `PASS` or `FAIL: N step(s) failed`. A `SKIP` counts as a failure (x-habit scripts/check-desktop.mjs:2184).
- Run checks headless, in the foreground of the shell. Wait for the result.
- Never take the focus from the user.
  - Keep the check windows hidden or off every display.
  - Start Electron with the accessory activation policy and `showInactive()`.
  - Start an installed app with `open -g <app> --args --no-focus`. `open -g` alone still takes the focus.
  - Sample the front app every 150 ms in `check:desktop`. Fail if a check app becomes the front app. A check app is a process that the check itself started, known by its process id and start time. Never judge by the app name (Q-A 6.3).
  - On Linux, leave this row out and list it under Not verified. The watch needs macOS (Q-A 6.4).
  - Count a process only while its start time stays the same. The system reuses process ids (x-browser CHANGES.md:182-185).
  - A check app exits fast in check mode. It ends when its check script dies (x-browser CHANGES.md:11, :182-185).
- Never touch real data or real ports.
  - Run each check through `scripts/dev/cleanenv.sh`. It makes a temp folder, unsets every `X_<APP>_*` variable, sets test paths, then runs the command.
  - Run the hub unit tests through `cleanenv.sh` too (x-pdf CHANGES.md:27).
  - Use test ports. Use a temp hub data folder for each browser.
  - Reach no internet. Use fake servers and mocked APIs.
  - Strip every `X_<APP>_*` variable before an install starts the real app.
- Make a check wait for a state. Never wait for a fixed time.
  - Wait until the page is quiet for 400 ms before you open a menu.
  - Wait for "Synced" before a reload.
  - Stop the hub to test offline. Playwright WebKit cannot go offline with a service worker.
- A measurement spike is not a check. It can use real sites and a fixed settle time. A budget check uses local pages (x-browser Q-A 7.5).
- A new check row must fail with its rule turned off. x-editor turned off the math rule, and 9 of 44 tests failed (x-editor CHANGELOG.md:176).
- Run a real-data copy test after each unit. Copy the user's data to a temp folder and run the main flows on it (x-habit CHANGES.md:11).
- A test checks that each path named in a doc exists in the repo (x-editor docs/visual-issues.md:119).
- Run a visual sweep of the main screens at 4 sizes in 3 themes. Fail on an overlap above 1 px.
- Write a flaky row as Observation, Inference and Rule (x-editor docs/development.md:1428-1458). Wait for state, then list the row in "Not verified".
- Test the real thing that can break only in the real thing. A real Electron launch caught a `file://` asset path that a browser test missed.
- Keep each check under 900 s. Split a long check with `X_<APP>_CHECK_ONLY`.

## 10. Install and operations

- The install script builds from the HEAD commit in a temp clone or a `git bundle`.
  - Working-tree changes are not in the build. Commit first.
  - Phases: preflight, sync, build, running check, install, TLS copy, start, hub-listens check, cleanup.
  - Install with `ditto` to `.installing`. Keep one `<app>.app.previous`. Move into place. Roll back on failure.
  - Make the new backup first, then delete the older one (x-browser Q-A 20.3, Q-A 21.1, Q-A 22.4).
  - Check that the hub listens on both ports for 20 s. An app that runs with no hub looks fine from outside.
  - Print a final `RESULT` line for each machine.
- Machines come from `machines.json`.
  - Flags: `--host <name>`, `--dest <folder>` for a test install, `--restart`.
  - A remote install runs over SSH with `BatchMode` and `ConnectTimeout 10`.
- Linux (Q-A 2.4):
  - The script sends the repo to the Linux machine over SSH and builds the AppImage there (x-editor scripts/install-fleet.mjs:19).
  - It writes a desktop entry with the icon, then runs a launch check.
  - If the Linux machine is off, the script says so. The row goes to "Not verified".
- Install a hub service with `scripts/install-hub-service.sh` (`--dry-run`, `--uninstall`). A builder never installs it.
- iPad and phone: open the HTTPS URL, install the CA, then use Add to Home Screen. A device gets a new build after a full close and reopen.

## 11. Writing rules

- Write docs, commit messages and reports in STE plain English.
- Write sentences of 20 words or fewer. Use the imperative for steps.
- Use no semicolons, no em-dashes and no emphasis words such as IMPORTANT.
- Use bullets 3 to 4 levels deep for detail.
- Cite the decision of each user choice.
- Mark each fact that you did not check as "Not verified".
- Write the full path of every file that you cite to the user.

## 12. Checklist for a new x-app

1. Run `pnpm new-app <name>` in the x-app repo. It makes the repo, runs `git init`, picks the port block and copies the docs.
   - The name starts with `x-` and uses lowercase letters, digits and single hyphens (Q-A 9.3).
   - The new folder is `../<name>` next to x-app. `--dest <folder>` sets another folder. An existing folder stops the script.
   - `--title "<Display Name>"` sets the display name. `--target "<app>"` names the app to replace in the goal line.
   - It adds a row to the port table of section 3. Commit that row in x-app.
   - `--guideline <file>` names another file that holds the table. Tests use it.
   - It makes one first commit and no remote. It installs and starts nothing (Q-A 9.3, Q-A 9.4).
2. Follow `docs/replacement-method.md`: intake, inventory, baseline, walk, data import.
3. Run `pnpm install`, then `pnpm machines`. It writes `machines.json` from the intake answers (Q-A 9.4, Q-A 10.2).
   - Never name a script `setup`. `pnpm setup` runs a command of pnpm itself, which changes your shell file.
4. Run the version survey. Store the reference. Check licenses.
5. Build the risk spike. Run it on the real device.
6. Write the ADR with the baseline and the budget. Draw the architecture diagram.
7. Make the mockup. Get approval.
8. Run the skeleton checks once before the first feature.
9. Build unit 1. Follow section 8.
