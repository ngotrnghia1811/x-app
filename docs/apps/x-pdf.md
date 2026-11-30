# x-pdf

x-pdf is a PDF ink editor. In the x-app docs, it replaces GoodNotes.

## What it is

It serves one user with Macs and iPads.
You draw on PDF pages with a stylus, and the ink syncs live.
It also works offline.
Your original PDF bytes never change.

## What it does

- Lists PDFs in nested groups, with color tags, sorting, Recent and Trash.
- Finds a PDF by its name or its printed text. It has no OCR for scans.
- Draws with a pen and a highlighter, and erases a whole stroke or a part.
- Selects ink with a lasso to move, resize, recolor, duplicate or delete it.
- Adds text boxes, comments, pictures and text highlights.
- Adds, joins, rotates, moves and deletes pages, and keeps bookmarks.
- Makes new notebooks with lined, grid or blank pages.
- Writes a new PDF with your ink when you use Export.
- Keeps your PDFs in a folder on each Mac, in step with Finder.
- Shows project diagrams from your Macs, to view and edit in Excalidraw.

## How it is built

- Packages:
  - `packages/desktop`: the Electron app for the Mac.
  - `packages/editor`: the web page, built on pdf.js, pdf-lib, Yjs and Excalidraw.
  - `packages/hub`: the sync hub, which also serves files and makes the certificate.
  - `packages/pen-test`: a test page for the stylus.
- Devices: a Mac app, and a web app on the iPad Home Screen.
  - A hub is a small sync server on your home Wi-Fi.
  - It runs inside the Mac app, or you start it with `pnpm editor`.
- Ports, from the x-app guideline:
  - Hub ports: 17027 for the Macs and 17028 (HTTPS) for the iPad.
  - Other ports: 17025, 17026, 17047, 17048, 17057, 17058, 17077 and 17078.

## State

The newest entry in `CHANGES.md` is dated 2026-11-25, for unit 4.13.
The README also describes figures (unit 4.14), and git has newer commits up to 2026-11-29.
The README has no status section.

## What x-app took from it

- The skeleton hub frees an idle room, as the x-pdf hub does.
- The Mac install script adapts x-pdf and x-habit code.
- The clean test wrapper `cleanenv.sh` adapts x-pdf and x-browser code.
- A check fails if it brings its own app to the front. This rule comes from x-pdf.
- A lesson: write a refused database write again when the app closes.

## Read more

- `x-pdf/README.md`
- `x-pdf/AGENTS.md`
- `x-pdf/CHANGES.md`
