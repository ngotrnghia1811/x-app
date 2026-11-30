# x-habit

x-habit is a habit tracker. It replaces no named app: it is its own design.

## What it is

It serves one user, on a MacBook and an Android phone.
You tap a habit, and its value adds to one total.
The total grows toward a goal, 10,000 points by default, in each round.
A round is a period of about 10 to 20 days.

## What it does

- Keeps habits as a tree of tasks with points that you gain or lose.
- Shows daily streaks, task streaks and bonuses for chains of taps.
- Undoes and redoes taps and edits, and logs each action with time and device.
- Lets you drag one-off and repeated tasks onto an hourly day timeline.
- Shows month and week calendars, with an optional weather forecast.
- Draws point charts, a heat map and the history of past rounds.
- Runs a Pomodoro focus timer for one task at a time.
- Sends alerts, for example a streak reminder or a reached round goal.
- Keeps taps offline and syncs them later.

## How it is built

- Packages:
  - `packages/app`: the web app, built with Vite and Yjs.
  - `packages/desktop`: the Electron app for the Mac.
  - `packages/hub`: the sync hub, which also sends phone alerts.
- Devices: a Mac app, and an installed web app on the Android phone.
  - A hub is a small sync server on your home Wi-Fi.
  - It runs on the MacBook as a background service, and both devices sync through it.
  - Phone alerts with the app closed need the MacBook awake and online.
- Ports, from the x-app guideline:
  - Hub ports: 17037 (HTTP) and 17038 (HTTPS).
  - Test ports: 17067, 17068, 17097 and 17098.

## State

The newest entry in `CHANGES.md` is dated 2026-11-22, for unit P41.
The status table in the README marks P41 as checked and installed.

## What x-app took from it

- The skeleton hub and desktop app are adapted from x-habit.
- The skeleton pins its sync libraries from the x-habit versions.
- A rule: wait up to 4 seconds for the hub before you make first-run data.
- A rule: the hub imports no app code.
- A lesson: run a test on a copy of real data after each unit.

## Read more

- `x-habit/README.md`
- `x-habit/AGENTS.md`
- `x-habit/CHANGES.md`
- `x-habit/docs/mockup.html`
