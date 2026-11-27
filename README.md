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

- 2026-11-27: repo set up. The guideline and the replacement method are outlines for review.
- Not built yet: the skeleton in `template/`, the common modules, and the new-app script.

## How a new app starts

1. You name the target app to your agent.
2. The agent follows `docs/replacement-method.md`: intake, inventory, baseline, walk, data import.
3. You answer question batches. Each answer is a decision with a record number.
4. The agent builds the app from the skeleton, one unit at a time.

## Files

- `AGENTS.md`: the rules for agents in this repo.
- `docs/x-app-guideline.md`: the rules for every x-app.
- `docs/replacement-method.md`: the phases from target app to x-app.
- `CHANGES.md`: one entry for each unit, newest first.

## License

MIT. See LICENSE.
