# x-app guideline (outline for review)

Status: outline, 2026-11-27. The full text comes after the user approves the outline.
Base: `/Users/you/git_repo/x-browser/docs/x-app-guideline.md` (2026-11-21, from x-editor, x-pdf, x-habit).
New input: a review of all four apps on 2026-11-27, x-browser included.
Marks: Kept = the section stays as it is. Changed = the section changes. New = the section or rule is new.

## 0. How to use x-app (New)

- A new user names the target app. The agent follows `docs/replacement-method.md`.
- Two paths (Q-A 1.3):
  - oc2 path: Q-A tool, evolving plan, references, unit cards.
  - Plain path: any agent. Decisions go to `docs/decisions.md`, the plan goes to `docs/plan.md`.

## 1. What an x-app is (Changed)

- New: an x-app replaces one app that the user uses now. It keeps the daily jobs and drops the bloat.
- Kept: one owner, personal machines, no accounts, unsigned, built from the repo.
- Changed: devices are a Mac Electron app, an iPad or phone web app from the hub, and a Linux build. Each part is optional (Q-A 1.4).

## 2. Philosophy (Kept, two rules New)

- Kept: all quotes of the user and the rules under them.
- New: replace the jobs, not the app. Each feature row traces to a job of the user.
- New: measure the target app first. A budget is a number, not a wish.

## 3. Stack and layout (Changed)

- Changed: versions move to the exact pins of x-browser (Electron 45.4.1, electron-builder 26.18.0, Vite 8.3.8, Vitest 5.1.1, TypeScript 7.0.2, Playwright 1.61.0). A survey updates them at app start.
- Changed: the layout is the layout of `template/`.
- Changed: ports. One block for each app. The new-app script picks a free block from the port table.
- New: machines. One machines file, filled at setup. No host name in code (Q-A 1.3).

## 4. Architecture patterns (Kept, five rules New)

- Kept: data and sync, hub, offline and updates, Electron shell, TLS.
- New: one present-window function, and a test that bans every other show or focus call (x-editor).
- New: a versioned state file that converts at load (x-browser).
- New: an IndexedDB write guard as an option (x-pdf).
- New: a hub that imports app data code restarts when that code changes (x-habit).
- New: erase forever is an allowed exception to "never destroy data". It needs a store compaction (x-habit).

## 5. UI and UX rules (Kept, five rules New)

- New: a theme contract test (every theme sets the same tokens) and a 4.5:1 test for every color pair.
- New: a settings registry with search, and a test that every shortcut has a row.
- New: one action table for keys, menu and command palette, with a coverage test.
- New: the toolbar editor module (hide, move, reset).
- New: the visual-issue tool for screen problem reports of the user.

## 6. Performance and size (Changed: now a rule)

- Changed: every app sets a budget from the baseline of its target app.
- New: the x-browser example. Arc used 872 MB disk and 2,201 MB RAM. The budget is 240 MB disk and 220 MB RAM for 20 tabs.
- New: `scripts/check-budget.mjs` measures each row three times, keeps the middle value, and fails above the budget.

## 7. Repo contract (Kept, three rules New)

- New: `docs/<target>-features.md`, the feature inventory.
- New: `docs/agents/<module>.md`, one guide for each module.
- New: a cite check. x-editor cited Q-A records that do not exist.

## 8. Development process (Changed)

- Changed: phase A is the replacement method. Phase B is the unit loop of today (spike, ADR, mockup, card, build, verify, install, try, record).
- New: an optimize loop (budget each unit) and a customize loop (visual-issue reports, builder choices to confirm).

## 9. Checks (Kept, six rules New)

- New: a check library with guards. A guard fails a check that opens the real data folder.
- New: the focus watch counts a process only while its start time stays the same.
- New: a check app exits fast in check mode, and it ends when its check script dies.
- New: a new check row must fail with the rule turned off.
- New: a real-data copy test after each unit (x-habit).
- New: a test that each path named in a doc exists in the code.

## 10. Install and operations (Kept, two rules New)

- New: the Linux build. x-editor builds an AppImage on the Linux machine over SSH.
- New: one backup. Make the new backup first, then delete the older one.

## 11. Writing rules (Kept)

## 12. Pitfalls (Kept, about 12 rows New)

- Examples: a misread answer gave two identical tab bars (x-browser). Passkeys do not work in an unsigned app (x-browser). A check app ran for 6 hours (x-browser). A service worker kept a page process alive for 20 s (x-browser).

## 13. Where the apps differ (Changed: four apps)

## 14. Checklist for a new x-app (Changed: uses `pnpm new-app <name>`)
