# x-app

x-app helps you build your own replacement for an app that you use every day.
The kit holds a rule book, a method and a bank of standard questions.
It also holds a skeleton app and a script that starts a new app.

You work with any coding agent, for example oc2, Claude Code or Codex.
The agent reads the docs here and asks you design questions.
Then it builds the app with you, one small piece at a time.

## The idea

An x-app replaces one app that you use now. That app is the target app.
The x-app keeps the jobs that you do every day and drops the features that you never use.
It uses less disk and less RAM than the target app.
You set those limits as numbers, in a budget, before the first feature.

An x-app serves one person and a few personal machines.
It has no accounts, no teams and no public release.
Each machine keeps a full copy of your data, so the app works with no network.
The machines sync through a hub, a small sync server on your home Wi-Fi.

The owner of this kit has one rule for all of this work: "Stop making thing complicated for no reason."
So every part of the kit, and every feature of an app, needs a stated reason.

## The four apps so far

The owner built four x-apps before this kit. Each one is its own repo, next to this one.

| App | Replaces |
|---|---|
| [x-editor](docs/apps/x-editor.md) | Notion |
| [x-pdf](docs/apps/x-pdf.md) | GoodNotes |
| [x-browser](docs/apps/x-browser.md) | Arc |
| [x-habit](docs/apps/x-habit.md) | no named app (its own habit tracker design) |

Each app has a short page in `docs/apps/`.

The public repos of the owner:

- https://github.com/ngotrnghia1811/x-editor
- https://github.com/ngotrnghia1811/x-pdf
- https://github.com/ngotrnghia1811/x-habit
- https://github.com/ngotrnghia1811/x-browser

This kit collects what the four apps taught.
`docs/lessons.md` holds the incidents behind each rule, and a table of how the four apps differ.
This repo reads the four apps as references. It never writes to them.

## What is in this repo

- `AGENTS.md`: the rules for an agent that works in this repo.
- `CHANGES.md`: one entry for each unit of work, newest first.
- `docs/x-app-guideline.md`: the rule book for every x-app, from the stack to the install.
- `docs/lessons.md`: the incidents behind the rules, and how the four apps differ.
- `docs/replacement-method.md`: the five phases that turn a target app into an x-app.
- `docs/question-bank.md`: the standard questions that the agent asks you, phase by phase.
- `docs/apps/`: a short page for each of the four apps.
- `docs/figures/`: the figures of this README, as SVG files.
- `template/`: the skeleton app, named x-starter. Every new app starts as a copy of it.
  - `packages/app`: the web app.
  - `packages/hub`: the sync hub.
  - `packages/desktop`: the Electron shell for the Mac and Linux.
  - `scripts/`: the checks, the machine setup and the install scripts.
- `scripts/`: `new-app.mjs`, `check-template.mjs` and `export-public.mjs`, with their parts in `lib/`.
- `tests/`: the tests of `scripts/`.

The root `package.json` has no dependencies. You need Node 20.19 or newer, and pnpm.

## Start a new app

![The steps from the new-app command to your agent](docs/figures/start-a-new-app.svg)

Say that you want your own replacement for Notion. Run this at the root of x-app:

```sh
pnpm new-app x-notes --target "Notion"
```

The script does this work:

- It checks the name. A name starts with `x-` and uses lowercase letters, digits and single hyphens.
- It makes the folder `../x-notes`, next to x-app. If the folder exists, the script stops.
- It copies `template/` and three docs: the guideline, the method and the question bank.
- It renames the skeleton in every spelling. x-starter becomes x-notes, and X Starter becomes X Notes.
- It picks the next free port block, a set of ten ports, from 17100 upward.
- It adds a row for x-notes to the port table in `docs/x-app-guideline.md` of x-app.
- It runs `git init` on the branch `main` and makes one first commit.

It installs nothing and starts nothing. At the end, it prints the next steps.

The other flags:

- `--dest <folder>`: put the app in another folder. The folder must be new and outside x-app.
- `--title "X Notes"`: set the display name. Without it, x-notes gets the title X Notes.
- `--target "Notion"`: name the app to replace. It goes into the goal line of the new app.
- `--guideline <file>`: use another file for the port table. The tests use it.

Commit the new row of the port table in x-app. Then go to the new app and get it ready:

```sh
cd ../x-notes
pnpm install
pnpm machines
scripts/dev/cleanenv.sh pnpm typecheck
scripts/dev/cleanenv.sh pnpm test
```

`pnpm machines` asks about your machines and writes `machines.json`.
Git ignores that file, because it names your own machines.
The script is not called `setup`, because `pnpm setup` is a command of pnpm itself and changes your shell file.

Then hand the new repo to your agent. Ask it to read `AGENTS.md` and to follow `docs/replacement-method.md`.
Its first questions are the intake questions from `docs/question-bank.md`.

## How the method works

![The five phases of the method, then the build](docs/figures/five-phases.svg)

The method turns your target app into a design for your x-app. It has five phases, in this order:

1. Intake: the agent learns the target app, your daily jobs, your pains, your data and your machines.
2. Inventory: the agent lists every feature of the target app. You say how often you use each one.
3. Baseline: the agent measures the disk and RAM use of the target app. You set the budget from it.
4. Walk: you and the agent design each feature that you use daily or weekly.
5. Data import: your data moves into the x-app. The original export stays unchanged.

Most of the method is a conversation.
The agent asks its questions in batches, usually one batch for each phase.
In the walk, a batch covers one feature or a few.
Each question has a recommended option first, and each option says what it costs.
You pick an option or write a note.
The agent restates each short answer in one sentence and keeps it as a decision.

A feature that you use rarely waits for later. A feature that you never use stays out.
After the five phases, the agent builds the designed features one unit at a time.
A unit is one small piece of work with its own checks.

Pick one of two paths at the start:

- The oc2 path: the agent has the oc2 tools for question batches, decision records and a shared plan.
- The plain path: any coding agent. It asks in the chat and writes each decision to `docs/decisions.md`, numbered like D 2.1. It keeps the plan in `docs/plan.md`.

## Check your work

At the root of x-app:

- `pnpm test`: run the tests of the kit scripts.
- `template/scripts/dev/cleanenv.sh pnpm check:template`: make a sample app in a temp folder, install it and run its checks.

The template check needs pnpm and the Playwright browsers.
It writes its log to `check-logs/last-run/check-template.log`.

In a new app, run every check through `scripts/dev/cleanenv.sh`, for example `scripts/dev/cleanenv.sh pnpm test`.
That script points the data folder into a new temp folder and clears the variables of the app.
So a check never touches your real data.

- `pnpm typecheck` and `pnpm test`: after each code change.
- `pnpm check:app`: the web app in headless Chromium and WebKit, after a change to the app.
- `pnpm check:sync`: sync through a test hub, after a change to the hub or to sync.
- `pnpm check:desktop`: the real Electron app, started hidden, after a change to the desktop app.

Each step prints `PASS`, `FAIL` or `SKIP`. A `SKIP` counts as a failure.
The checks run in headless browsers or hidden windows, so they never take the focus from you.

## Publish the apps

`pnpm export:public` makes a clean public copy of each app, in `../x-public/<app>`, with one commit and no remote.
`pnpm export:public:history` keeps the whole history of the current branch, in `../x-public/history/<app>`.
It replaces each old binary file by its newest version, because a binary file cannot be scrubbed.
Both commands drop private folders, replace personal words and add a `LICENSE`. They stop when a personal word is left. Add `--dry-run` to see the plan first.
The list of personal words is a local JSON file. It stays outside this kit, by default in `../x-public/scrub.local.json`.
To update a copy, run the history command again. Old commit ids stay the same and new commits add to the end.
A change of a binary file or of the scrub file changes the ids from the first commit that it touches.
The report ends with "a plain push works" or "a force push is needed". The new copy keeps the old `origin` URL.
For a plain push, run `git push` in the copy. For a force push, ask the owner first. Push a copy only after the owner OKs the report.

## Devices

![The hub, the devices and the parts of one app](docs/figures/parts-and-devices.svg)

Each device is optional. Use the ones that you have.

- Mac: an Electron app. `pnpm install:mac` builds it from the HEAD commit, so commit first. It keeps one backup and rolls back on a failure.
- iPad and phone: the web app, installed over HTTPS from the hub. Run `pnpm cert` once to make the certificate with mkcert. Then open the hub address, install the CA file from its `/setup` page, and use Add to Home Screen.
- Linux: an AppImage. `pnpm install:linux` sends the repo to the Linux machine over SSH and builds it there. The Mac and Linux apps each use a hub on their own machine, so Linux does not sync with the hub on the Mac.
- The hub: `scripts/install-hub-service.sh` installs it as a background service on the Mac.

All machine names come from `machines.json`. `template/machines.example.json` shows its shape, with placeholders such as `<hub-host>`.

## Status on 2026-11-29

Done:

- the guideline, the lessons, the replacement method and the question bank
- the skeleton app x-starter, with the web app, the hub and the desktop shell
- `pnpm new-app` and the template self-check `pnpm check:template`

Not built yet:

- The first trial with a real target app. Nobody made a real app with this kit yet.
- The four common modules, the parts that many x-apps share:
  - the visual-issue tool, to mark a screen problem and leave a report for the agent
  - the budget check, to measure disk and RAM against the budget after each unit
  - the command table, which feeds the keys, the menus and the command palette
  - the toolbar editor, to hide, move and reset toolbar buttons
- The modules come after the trial. The trial shows which module you need first.

Built, but not verified yet:

- packaging with electron-builder
- a real install into `/Applications`
- the hub service on the Mac
- installs over SSH, and the Linux build
- HTTPS with a real certificate
- Node 20, pnpm 10 and pnpm 11

## Rules of the house

- Copy and adapt code from the family apps. Never import it.
- Keep personal detail out of `docs/` and `template/`. That means host names, user paths, emails, IP addresses and account names.
- Add no library without a measured reason and a license check.
- Keep every check out of your sight, and away from your real data.
- Do not push from a working repo. This is a local git repo with no remote.
- Push a public copy only after the owner OKs its report.
- Never write into x-editor, x-pdf, x-habit or x-browser. Read them only. Write public copies only into `../x-public/<app>`.

## License

MIT. See LICENSE.
