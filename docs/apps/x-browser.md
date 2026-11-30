# x-browser

x-browser is a web browser in the style of Arc. It replaces Arc.

## What it is

It serves one user on macOS, with Electron and Chromium.
Its goal is every feature of Arc, with no bloat.
It also aims for the lowest disk and RAM use.

## What it does

- Shows a side tab bar and a top tab bar, with pinned tabs, folders and favorites.
- Keeps spaces with their own tabs and color, and profiles with their own logins.
- Opens pages from a Command Bar, and shows 2 to 4 tabs in Split View.
- Archives a tab that you did not open for 12 hours. You can change this time.
- Puts a tab to sleep when you do not look at it for 15 minutes.
- Blocks ads with its built-in blocker, xBlock, which uses the Ghostery library.
- Saves passwords and highlights text. It has no passkeys.
- Shows PDF files and runs extensions that you turn on.
- Imports your spaces, tabs and history from Arc.
- Has a one-tab window, link previews, page captures and an incognito window.

## How it is built

- Packages:
  - `packages/desktop`: the Electron main process and preload code.
  - `packages/ui`: the browser screens, built with Vite.
- Devices: a Mac with Apple silicon only.
  - It has no hub and no sync.
- Ports, from the x-app guideline: no hub, and no port stated.

## State

The newest entry in `CHANGES.md` is dated 2026-11-29, for unit P30.12.
The README marks P30.12 done and approved, and names P30.13 as planned next.
A try of a real Google sign-in by the user is still open.

## What x-app took from it

- The replacement method comes from the way x-browser replaced Arc.
- The skeleton check library adapts x-browser code.
- The skeleton keeps a version number in its window state file.
- The skeleton pins TypeScript and Vitest from the x-browser versions.
- The size budget rule uses x-browser as its worked example.

## Read more

- `x-browser/README.md`
- `x-browser/AGENTS.md`
- `x-browser/CHANGES.md`
- `x-browser/docs/arc-features.md`
- `x-browser/docs/adr/0001-x-browser-architecture.md`
