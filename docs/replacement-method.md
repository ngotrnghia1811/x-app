# Replacement method

This file tells an agent how to turn a target app into an x-app. The target app is the app that the user uses now.
The method has five phases: intake, inventory, baseline, walk and data import (Q-A 1.5).
It comes from the way x-browser replaced Arc (x-browser `docs/arc-features.md`).
Do the phases in order. Finish them before the first feature unit. Then follow `docs/x-app-guideline.md`, section 8.

## Two paths

Pick the path at the start (Q-A 1.3, Q-A 2.3).

- oc2 path: the agent asks question batches. Each answer is a Q-A record, cited as (Q-A n.m). The plan is the evolving plan.
- Plain path: any coding agent.
  - The agent asks its questions in the chat.
  - It writes each question, its options and the answer to `docs/decisions.md`, numbered D n.m. Batch n, question m.
  - It keeps the plan in `docs/plan.md`, with the buckets Open questions, Up next, Backlog, Blocked, Done.

A decision entry on the plain path:

```
## D 2.1 Which features get walked (2026-11-27)

- Question: for a big target app, which features do we design one by one?
- Options: your use picks the rows (recommended), walk every row, your jobs only.
- Answer: your use picks the rows.
- Reading: daily and weekly rows get walked. Rare rows become later. Never rows become out.
```

Both paths keep these rules:

- Ask the questions of one phase in one batch. Use `docs/question-bank.md`.
- Give each question a recommended option, the cost of each option, and the facts that the user needs.
- Restate each short answer in one sentence and store it as the reading.
- Cite the decision at each rule that it sets.

## Phase 1. Intake

Goal: know the target app, the jobs of the user, and the machines.

1. Ask the intake batch from `docs/question-bank.md`, section 1:
   - the target app, its version, and the devices where the user runs it
   - the daily jobs of the user in that app
   - the pains and the deal-breakers
   - the data that the user keeps in it, and its export formats
   - the machines and their names for `machines.json` (Q-A 1.3)
   - the family taste rules of the guideline, section 2: keep them, or change some
2. Write the answers into the header of `docs/<target>-features.md`.
3. Write the machines into `machines.json`.

Done when: the header names the target, the jobs, the pains, the data and the machines.

## Phase 2. Inventory

Goal: one list of every feature of the target app, with the use of each one.

1. List the features from 2026 sources:
   - the official help pages or feature pages of the target app
   - the Wikipedia page, if one exists
   - the jobs of phase 1
2. Give each feature one row. Cite the source section at the end of the "What the source says" cell.
3. Ask the user in one batch how often they use each feature: daily, weekly, rare or never (Q-A 2.1).
   - Group the rows by screen or by job, so that one question covers a group.
4. Set the state from the use (Q-A 2.1):
   - daily and weekly: `open`. These rows get walked in phase 4.
   - rare: `later`, in one line, with no walk.
   - never: `out`, in one line, with no walk.

Columns of the table:

| Column | Content |
|---|---|
| ID | F01, F02 and so on |
| Feature | a short name |
| What the source says | one or two sentences, with the source section in brackets |
| Use | daily, weekly, rare or never |
| Flags | UI, data, engine, AI, network, security, scope |
| Design state | open, decided, built, later, dropped or out |

Flags:

- UI: a screen or a control.
- data: stored or synced data.
- engine: a core part, such as a renderer or an editor engine.
- AI: the feature needs a model or a service.
- network: the feature needs the internet.
- security: the feature touches keys, passwords or permissions.
- scope: the feature can grow large.

States:

- `open`: not designed yet.
- `decided`: designed in the walk, not built.
- `built in unit Pn, approved (Q-A n.m)`: built, and the user approved it.
- `later`: not now. The user can bring it back.
- `dropped`: the walk decided not to build it.
- `out`: the user never uses it.

Done when: every row has a use and a state.

## Phase 3. Baseline

Goal: the disk and RAM numbers of the target app, so that the budget is a number (guideline section 6).

1. Measure the target app on the user's machine with the same script that later checks the budget:
   - disk size of the installed app
   - RAM when idle with one empty window
   - RAM at a working load that the user names, for example "20 tabs" or "one 300-page PDF"
   - process count
   - start time to the first usable window
2. RAM is the sum of the resident memory of all processes of the app. Read it after the process count stops changing.
3. Measure each row three times. Keep the middle value.
4. If the target runs only on a device that a script cannot measure, write "Not measured" and the reason.
5. Write the baseline table in the ADR.
6. Ask the user to set the budget for each row. Offer the x-browser ratio as a start:
   - Arc used 872 MB of disk. The x-browser budget is 240 MB.
   - Arc used 2,201 MB of RAM in 34 processes. The x-browser budget for 20 tabs is 220 MB.

Done when: the ADR has the baseline table and a budget that the user set.

## Phase 4. Walk

Goal: a design decision for each `open` row.

1. Ask the user for the walk order. Default: daily rows first, grouped by screen.
2. Walk the rows in that order. Ask one batch for one or a few rows. Use `docs/question-bank.md`, section 4.
3. Write one section for each row under `## Feature decisions` in `docs/<target>-features.md`, in walk order:
   - the accepted defaults, one rule per line, with a cite on each line
   - the link to other rows and to the budget
   - the unit that builds it, once it exists
4. A feature that the target does not have goes in its own section: "(not a <target> feature, Q-A n.m)". It has Source, Keep, Drop and Build lines.
5. Move each walked row to `decided` or `dropped`.

A real walked row, shortened (x-browser `docs/arc-features.md`:212-221, cites of x-browser):

```
### F07 Split View

- Defaults accepted (Q-A 8.6):
  - Make: drag a tab onto the left, right, top or bottom edge of the page.
  - Up to 4 tabs, side by side or one above the other.
  - Undo: close one part, and its tab goes back to the tab list.
  - RAM: each visible part is an awake tab and never sleeps while visible (Q-A 7.4).
- Built in one unit with F03 and the volume per tab (Q-A 15.11).
```

Done when: no row is `open`.

## Phase 5. Data import

Goal: the user's data moves from the target app into the x-app, and the original stays unchanged.

1. Read the export formats of the target app. Ask the user for one export file, or a copy of the data folder.
2. Write the import as a unit with its own card and checks.
3. The import reads a copy. It never changes the original export.
4. The check compares the result with the source:
   - the count of items of each kind
   - a sample of items, field by field
   - the items that the import skipped, with the reason of each one
5. Write the known losses in README "Known limits".

Done when: the import runs on a copy of the user's real export and the check passes.

## After the method

- Develop: build the `decided` rows with the unit loop of the guideline, section 8.2.
- Optimize: the budget check runs at the end of each unit (guideline section 8.3).
- Customize: the user reports screen problems with the visual-issue tool and keeps or changes each builder choice (guideline section 8.4).
- A `later` row comes back when the user asks for it. It then gets its walk section first.
