# x-app lessons

This file holds the incidents behind the rules of `docs/x-app-guideline.md`, and a table of how the four apps differ (Q-A 2.2).
The rule stays in the guideline. This file gives the reason.
A source in brackets names the repo, then a path in that repo.

## 1. Incidents and the rule that each one taught

### Data and sync

| Incident | Rule |
|---|---|
| A second "Round 1" took the taps of another device (x-habit main.ts:80-84) | Wait up to 4 s for the hub before you make first-run data |
| Two apps that saw one new folder made two groups in a loop (x-editor CHANGELOG.md:204) | Test two devices that see the same new item at once |
| IndexedDB refused a write at close (x-pdf CHANGES.md:31) | Write a refused write again at close (x-pdf write-guard.ts) |
| The hub imported app data code, and each change of it needed a hub restart (x-habit CHANGES.md:42, :83) | The hub imports no app code |
| A hub list lacked the view mode "Web" (x-editor CHANGELOG.md:20) | A test keeps each copied list equal to its source |

### Electron and focus

| Incident | Rule |
|---|---|
| `open -g` alone took the focus (x-pdf, x-habit) | Use `open -g`, `--no-focus` and `showInactive()` together |
| An install restart took the focus in 6 of 22 samples. The cause was the first `BrowserWindow.show()` (x-editor docs/development.md:1377-1383) | Show windows only through `presentWindow` |
| A check app took the focus at quit under heavy CPU load (x-browser CHANGES.md:28) | A check app exits fast in check mode |
| A check app ran for 6 hours after its check script died (x-browser CHANGES.md:182-185) | A check app ends when its check script dies |
| A check window showed on the ultrawide display for about 4.5 minutes (x-browser CHANGES.md:325) | Keep check windows hidden or off every display |
| A second quit after `preventDefault` did not end the app in Electron 44 (x-pdf main/index.ts:248-249) | Call `app.exit(0)` |
| Passkeys do not work in the unsigned app (x-browser CHANGES.md:10, x-browser Q-A 39.4) | Probe a platform feature on the unsigned build before you promise it |
| An absolute `/assets/` path failed under `file://` (x-editor) | Use Vite `base: './'` for the Electron build |
| Electron has no `confirm()` (x-habit) | Use an own ask dialog |

### Checks

| Incident | Rule |
|---|---|
| Install under `cleanenv.sh` started the real app on a throwaway data folder (x-pdf 6178b94) | Strip every `X_<APP>_*` variable before an app starts |
| A real diagram changed and broke a check (x-pdf) | Checks use made data, never the user's real files |
| A drag on a real-data copy logged a tap (x-habit CHANGES.md:74) | Run a real-data copy test after each unit |
| A doc named `scripts/dev/cleanenv.sh`, but x-editor has no such file (x-editor docs/visual-issues.md:119) | A test checks that each path named in a doc exists |
| A flaky WebKit row failed once, then passed (x-habit, x-pdf) | Wait for state. Write the row in "Not verified" |
| A direct `check:app` run took 927 s, over the 900 s limit (x-habit CHANGES.md:11) | Split a long check with `X_<APP>_CHECK_ONLY` |
| `pnpm 12` refuses `pnpm -s typecheck` (x-habit) | Write `pnpm -s run typecheck` |

### Budget and measurement

| Incident | Rule |
|---|---|
| A service worker kept each page process alive for about 20 s, and a spike read RAM too early (x-browser CHANGES.md:322) | Read RAM after the process count stops changing |
| The empty window target of 90 MB was not met. Chromium frees about 4.5 MB after 60 s, but the budget read at 38 s (x-browser CHANGES.md:132-133) | Write the settle time of each budget row in the ADR |

### UI and input

| Incident | Rule |
|---|---|
| A pinch with one early finger lift never ended and left white pages (x-pdf d35d8fc) | Give each gesture a safety timer and a rule for a single lift |
| Pages stayed empty with no error (x-pdf 49742a7) | Add a render watchdog, a visible retry and a client log |
| A pen tap was followed by a second, synthetic click (x-pdf CHANGES.md:23) | Drop a later click of the same tap |
| A full redraw reset a field that the user typed in (x-habit) | Redraw only the row. Update on a tap |
| White on light green had a contrast of 4.45:1 (x-habit) | Test every small button for 4.5:1 |
| Chromium has no `-apple-system` (x-habit) | Put `system-ui` first |
| Chrome on Android refuses `new Notification()` (x-habit) | Show alerts through the service worker |
| A phone got a 404 for the service worker file during a rebuild (x-habit) | Build into a side folder, then rename it |
| `$command.run()` of Milkdown acted on the editor that Milkdown created last (x-editor CHANGELOG.md:54) | With two instances of one library, test with both open |
| Two Ghostery scriptlets wrapped `Function.prototype.toString` twice and broke chatgpt.com (x-browser CHANGES.md:39-41) | Add a guard row for each break that a third-party script caused |

### Process

| Incident | Rule |
|---|---|
| A misread answer made both tab bars show the same tabs. About 40 check rows changed (x-browser CHANGES.md:157, :166, x-browser Q-A 26.2) | Restate each short answer in one sentence. Show a mockup before code |
| Docs cited Q-A records of a batch that closed with no answer (x-editor CHANGELOG.md:89) | Check that each new cite names a decision that exists |
| mkcert made a new CA under `XDG_DATA_HOME` (x-editor) | Set `CAROOT` in code. Refuse a CAROOT inside the repo |

## 2. Where the four apps differ

Decide each point in the ADR of a new app.

| Point | x-editor | x-pdf | x-habit | x-browser |
|---|---|---|---|---|
| Target app | Notion | GoodNotes | none named | Arc |
| Feature list | none (goal and 20 ideas) | Not verified | Not verified | `docs/arc-features.md`, 27 rows |
| Budget | none | none | none | 4 rows in the ADR |
| Devices | Mac, iPad, Ubuntu | Mac, iPad | Mac, Android phone | Mac |
| Hub | own process | inside the Mac app | LaunchAgent | none |
| Versions | ranges (`^`) | ranges (`^`) | ranges (`^`) | exact pins |
| Commit subject | `feat:` prefix, very long | `feat:` prefix, short | no prefix, ends with Q-A cites | `feat:` prefix |
| Who commits | the user says when | aki-main, per unit | aki-main, per unit | aki-main, per unit |
| Touch target | none stated | 44 px | 24 px (desktop first) | 24 px icons |
| Themes | 15 | 7 and High contrast | Light, Dark, System | Not verified |
| Update flow | build, then install-fleet | service worker, restart | update button on a tap | daily Electron patch check |
| Start of the repo | goal | pen test spike on both iPads | spec and mockup | feature list from Wikipedia |
