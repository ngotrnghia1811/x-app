# x-editor

x-editor is a Markdown editor. In the x-app docs, it replaces Notion.

## What it is

It serves one person with a few personal machines.
Each machine keeps a full copy of every document, so you can write with no network.
A hub is a small sync server on one of your machines.
It syncs every edit in real time on your local network.

## What it does

- Writes Markdown with a toolbar that you can arrange.
- Shows a page as Editor, Source, Side by side or Web view.
- Splits the window into 1 to 4 panes.
- Adds columns, text colors, text sizes, math and toggle blocks.
- Keeps documents in groups, with color tags, templates and a daily note.
- Links documents with `[[`, and shows a "Linked from" list on each one.
- Keeps version history on the hub, and keeps deleted documents in Trash for 30 days.
- Finds commands, titles and text in one search list.
- Saves each document as a `.md` file in a sync folder (desktop app).
- Uploads files to your Google Drive, up to 100 MB for each file.

## How it is built

- Packages:
  - `packages/desktop`: the Electron app.
  - `packages/editor`: the web editor, built with Vite, Milkdown and CodeMirror.
  - `packages/hub`: the sync server, with optional Google Drive storage.
  - `packages/sync`: the shared sync code, built on Yjs.
- Devices: Mac and Ubuntu desktop apps, and an iPad web app.
  - The hub runs inside the desktop app or as its own process.
  - The hub serves the iPad web app on your Wi-Fi. The iPad also works offline.
- Ports, from the x-app guideline:
  - Hub ports: 17017 for desktops and 17018 for the iPad web app.
  - Other port: UDP 21027, to find the hub on the network.

## State

`CHANGELOG.md` has an Unreleased part with unit 38J, which git dates to 2026-11-29.
The README names version 1.2.2. The changelog dates that release 2026-10-15.

## What x-app took from it

- The skeleton shows windows through one function, `presentWindow`.
- The skeleton web app adapts code from x-editor, x-habit and x-pdf.
- The Linux install script is adapted from an x-editor script.
- A guideline rule: keep Settings sections in one list that a search box filters.
- A lesson: test two devices that see the same new item at once.

## Read more

- `x-editor/README.md`
- `x-editor/AGENTS.md`
- `x-editor/CHANGELOG.md`
- `x-editor/docs/adr/0001-x-editor-architecture.md`
- `x-editor/docs/tutorial.md`
