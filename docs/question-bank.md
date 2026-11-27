# Question bank

This file holds the standard questions of a new x-app (Q-A 1.5, Q-A 3.4).
`docs/replacement-method.md` names the section to use in each phase.
Each entry has an id, the question, the default with its gain and cost, and when to skip it.

Rules for every batch:

- Check the earlier decisions first. Do not ask a question that an answer settled.
- Start each question with a one-line summary of what you need from the user.
- Put the facts and the source into the question. The user does not read other files to answer.
- Give one recommended option, first, with its gain and cost. Give each other option its gain and cost too.
- Define each new term at its first use, in under ten words.
- Ask the questions with the highest cost of a mistake first.
- Restate each short answer in one sentence and store it as the reading.

## 1. Intake

Ask these in the first batch of a new app.

- QB 1.1 Target app
  - Question: which app does the new app replace, which version, and on which devices do you run it?
  - Default: none. The user names the app.
  - Skip: never.
- QB 1.2 Daily jobs
  - Question: what do you do in the target app on a normal day? Name three to ten jobs.
  - Default: none. Offer the common jobs of the target app as options, from its help pages.
  - Skip: never. The jobs pick the rows of the inventory (Q-A 2.1).
- QB 1.3 Pains and deal-breakers
  - Question: what annoys you in the target app, and what must the new app never do?
  - Default: slow start, high RAM, and features that you do not use.
  - Gain: the pains become budget rows and drop decisions. Cost: none.
  - Skip: never.
- QB 1.4 Data and export
  - Question: which data do you keep in the target app, and how can you export it?
  - Default: the export formats that the help pages name.
  - Skip: if the user starts with no data.
- QB 1.5 Devices of the new app
  - Question: which devices does the new app need: Mac, iPad, phone, Linux?
  - Default: the Mac app, plus the devices of QB 1.1 (guideline section 1).
  - Gain: each device you leave out removes its build and its checks. Cost: adding a device later costs one unit.
  - Skip: never.
- QB 1.6 Machines
  - Question: which machine runs the hub, and which other Macs and Linux machines get the app? Give the name of each one.
  - Default: this Mac runs the hub. No other machine.
  - Output: `machines.json` (guideline section 3).
  - Skip: if the app has no hub and runs on one Mac only.
- QB 1.7 Taste defaults
  - Question: the guideline has the taste rules of the family owner (guideline section 2). Keep them, or change some?
  - Default: keep them all (Q-A 3.2). Name each one in the question: no bloat, small icon buttons, desktop first, edit where it shows.
  - Gain: no extra questions. Cost: a user with another taste must say so here.
  - Skip: never.
- QB 1.8 Method path
  - Question: does your agent have the oc2 tools, or do we keep decisions in `docs/decisions.md`?
  - Default: the oc2 path if the tools exist, else the plain path (Q-A 1.3).
  - Skip: if the agent knows its tools.

## 2. Inventory

- QB 2.1 Use of each feature
  - Question: how often do you use each feature of this group: daily, weekly, rare or never?
  - Form: one question for each group of features, by screen or by job (Q-A 3.3).
  - Default: none. The user marks each row.
  - Result: daily and weekly rows get walked. Rare rows become `later`. Never rows become `out` (Q-A 2.1).
  - Skip: never.
- QB 2.2 Missing features
  - Question: which job of yours does the list not cover?
  - Default: none. A new row gets the source "user".
  - Skip: if the user named no job that the list lacks.

## 3. Baseline and budget

- QB 3.1 Working load
  - Question: which load is a normal busy day for you? Examples: 20 tabs, one 300-page PDF, 200 notes.
  - Default: the load that the pains of QB 1.3 name.
  - Skip: never. The baseline measures this load.
- QB 3.2 Budget numbers
  - Question: here is the baseline of the target app. Which limit do you set for each row?
  - Default: the x-browser ratio. Disk about 28% of the target, RAM at the working load about 10% (Q-A 3.3).
  - Gain: a number that the budget check can test. Cost: a tight number can block a feature later.
  - Skip: never.

## 4. Walk

Ask the general questions for every walked row. Then ask the questions of each flag that the row has.

- QB 4.1 Keep and drop (every row)
  - Question: which parts of this feature do you keep, and which do you drop?
  - Default: keep what your daily jobs use. Drop the rest.
  - Skip: never.
- QB 4.2 Where it shows (flag UI)
  - Question: where does this feature show, and which control starts it?
  - Default: one small icon button or a menu item, plus a command in the palette (guideline section 5).
  - Gain: one control in one place. Cost: none.
  - Ask too: does the phone need it, and in which form?
  - Skip: if the row has no screen.
- QB 4.3 What is stored (flag data)
  - Question: what does this feature store, and where: synced to all devices, or on this device only?
  - Default: user data syncs. View state, theme and window size stay on the device (guideline section 4.1).
  - Ask too: what does Undo bring back? Can the user erase it forever?
  - Skip: if the row stores nothing.
- QB 4.4 Own code or a library (flag engine)
  - Question: do we write this part ourselves, or use a library?
  - Default: own code, unless a measured need and a license check point to a library (guideline sections 2 and 3).
  - Facts to give: the library size, its license, and the load on demand plan.
  - Skip: if the row has no core part.
- QB 4.5 Model or service (flag AI)
  - Question: does this feature use a model? Which one, local or remote, and what happens offline?
  - Default: leave the AI part out, unless a daily job needs it.
  - Skip: if the row has no AI part.
- QB 4.6 Internet use (flag network)
  - Question: which service does this feature call, and what does the app show with no network?
  - Default: the feature works offline where it can. It shows a clear state when it cannot.
  - Skip: if the row needs no internet.
- QB 4.7 Keys and permissions (flag security)
  - Question: which key, password or permission does this feature touch, and where is it kept?
  - Default: keep secrets out of the repo and out of Yjs. Probe the feature on the unsigned build first (`docs/lessons.md`).
  - Skip: if the row touches no secret.
- QB 4.8 Size of the feature (flag scope)
  - Question: this feature can grow large. Which small part comes first?
  - Default: the part that the daily jobs use. The rest becomes `later`.
  - Skip: if the row is small.

## 5. Data import

- QB 5.1 Export to use
  - Question: which export of the target app do we read?
  - Default: the export with the most structure, for example JSON or Markdown over PDF.
  - Skip: if the user has no data.
- QB 5.2 Allowed losses
  - Question: the import cannot keep these parts. Is that acceptable?
  - Default: list each lost part with the count from a test run on a copy (method phase 5).
  - Gain: no surprise after the switch. Cost: none.
  - Skip: if the import keeps every part.

## 6. Unit loop

- QB 6.1 Mockup approval
  - Question: here is the look-only mockup of this unit. Approve it, or say what to change.
  - Give: the full path of the mockup and of each screenshot.
  - Skip: if the unit has no screen.
- QB 6.2 Builder pick (oc2 path)
  - Question: which model, level and provider card does the builder use?
  - Give: the usage of each card, the pick first with its reason, one option for each usable card.
  - Skip: on the plain path.
- QB 6.3 Builder choices to confirm
  - Question: the builder chose these points that no answer covered. Keep each one, or change it?
  - Form: one option for each choice, with its gain and cost.
  - Skip: if the builder chose nothing new.
- QB 6.4 Try on a device
  - Question: please try these points on the real device. Which ones work?
  - Ask only for a test that a script cannot do: a real device, a real stylus or the eyes of the user (guideline section 2).
  - Give: the app copy that the agent started, its temp data folder, and the list of points.
  - Skip: if a script covers every point.
