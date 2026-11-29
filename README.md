# x-app

x-app is a kit for one job: build your own replacement for an app that you use now. Examples from the family:

| x-app | Replaces |
|---|---|
| x-editor | Notion |
| x-pdf | GoodNotes |
| x-browser | Arc |
| x-habit | no named app (its own habit tracker design) |

The kit helps an agent to develop the app, to optimize its disk and RAM use, and to customize it to your taste.

## Status

- 2026-11-27: the guideline, the lessons, the replacement method and the question bank are written.
- 2026-11-29: `template/` holds the skeleton app x-starter with a web app, a hub and a desktop app.
- 2026-11-29: `pnpm new-app` and `pnpm check:template` work (Q-A 9.3, Q-A 9.4).
- Not built yet: the common modules. No real app was made with the kit yet.

## How a new app starts

1. You name the target app to your agent.
2. The agent runs `pnpm new-app x-notes --target "<app>"` in this repo. It makes the new repo next to this one.
   - `docs/x-app-guideline.md`, section 12, lists the flags and the next steps.
   - Commit the new row of the port table in this repo.
3. In the new repo, run `pnpm install`, then `pnpm run setup`. Type `run`, because `pnpm setup` can mean a pnpm command.
4. The agent follows `docs/replacement-method.md`: intake, inventory, baseline, walk, data import.
5. You answer question batches. Each answer is a decision with a record number.
6. The agent builds the app from the skeleton, one unit at a time.

## Checks

- `pnpm test`: the tests of the kit scripts.
- `template/scripts/dev/cleanenv.sh pnpm check:template`: make a sample app in a temp folder and run its checks.
  - It needs pnpm and the Playwright browsers. A browser check installs a missing browser.

## Files

- `AGENTS.md`: the rules for agents in this repo.
- `docs/x-app-guideline.md`: the rules for every x-app.
- `docs/replacement-method.md`: the phases from target app to x-app.
- `docs/question-bank.md`: the standard questions of a new app.
- `docs/lessons.md`: the incidents behind the rules. A new app gets no copy of it.
- `template/`: the skeleton app that `pnpm new-app` copies.
- `scripts/`: `new-app.mjs`, `check-template.mjs` and their parts in `lib/`.
- `tests/`: the tests of `scripts/`.
- `CHANGES.md`: one entry for each unit, newest first.

## License

MIT. See LICENSE.
