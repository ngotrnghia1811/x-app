# Replacement method (outline for review)

Status: outline, 2026-11-27. The full text comes after the user approves the outline.
Source: the x-browser way, `/Users/you/git_repo/x-browser/docs/arc-features.md` (Q-A 1.5).
Goal: turn one target app into an x-app that does the same daily jobs with less disk and RAM.

## Phase 1. Intake

- The agent asks one batch:
  - the target app, its version, and the devices where the user runs it
  - the daily jobs of the user in that app
  - the pains and the deal-breakers
  - the data that the user keeps in it, and its export formats
  - the machines and hosts for the setup step (Q-A 1.3)
- Output: the header of `docs/<target>-features.md`.

## Phase 2. Inventory

- The agent lists the features of the target app from 2026 sources: the official help pages, Wikipedia, and the jobs of phase 1.
- Output: the table of `docs/<target>-features.md`.
  - Columns: ID, Feature, What the source says, Use, Flags, Design state.
  - Use: daily, weekly, rare or never. The user sets it in one batch.
  - Flags: UI, data, engine, AI, network, security, scope (x-browser set).
  - States: open, decided, built, later, dropped, out (x-browser set).
- Pending decision: which rows the walk covers (batch 2).

## Phase 3. Baseline

- The agent measures the target app on the user's machine: disk size, RAM when idle, RAM at a working load, process count, start time.
- Output: the baseline table in the ADR.
- If the target runs only on a device that a script cannot measure, the row says "Not measured".
- The user sets the budget from the baseline. Example: Arc 872 MB disk became a 240 MB budget.

## Phase 4. Walk

- The agent walks the rows in the walk order that the user picks.
- Each feature gets one section under `## Feature decisions`, with Keep, Drop and Build defaults and Q-A cites.
- Each row ends in decided, later, dropped or out.
- The question bank gives the standard questions for each kind of feature.

## Phase 5. Data import

- The agent reads the export formats of the target app.
- One import unit reads a copy of the user's export and checks the result against the source.
- The import never changes the original export.

## After the method

- Develop: the unit loop of the guideline, section 8.
- Optimize: the budget check runs at the end of each unit.
- Customize: the user reports screen problems with the visual-issue tool and keeps or changes each builder choice.

## Two paths (Q-A 1.3)

- oc2 path: question batches, Q-A records (Q-A n.m), the evolving plan, references.
- Plain path: `docs/decisions.md` keeps numbered decisions (D n.m) with the question, the options and the answer. `docs/plan.md` keeps the plan.
