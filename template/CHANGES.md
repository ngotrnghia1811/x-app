# Changes

One entry for each unit, newest first. Each entry names the unit, the Q-A records and the last commit, and ends with a "Not verified" line.

## 2026-11-29 Mac app, install scripts and Linux build

- Add `packages/desktop`: the app in a window, with one function that shows it and a versioned state file (Q-A 7.2).
- Add `pnpm check:desktop`. It starts the real app hidden on a test hub (Q-A 7.3).
- Add `pnpm install:mac`, `scripts/install-hub-service.sh` and `pnpm install:linux` (Q-A 7.4).
- Change the web app for the Mac app: relative asset paths, the local hub address and no service worker.
- Not verified: a packaged app, a real install, the hub service, SSH, Linux and HTTPS.

## 2026-11-27 Web app and hub

- Add `packages/app`: one synced item list with add, rename, delete and undo, themes, Settings and an offline shell (Q-A 6.5).
- Add `packages/hub`: sync of one room, a setup page with the CA file, and the cert script (Q-A 6.6).
- Add `pnpm check:app` and `pnpm check:sync` with headless Chromium and WebKit.
- Not verified: HTTPS with a real certificate, an iPad or a phone, and Linux.
