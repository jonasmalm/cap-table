# Cap Table Simulator

A Next.js webapp to simulate cap tables for startups. Use an empty canvas where you drag in modules from a top menu: priced rounds, options pool, totals & ownership %, etc. You can zoom and pan the canvas and reorder modules by dragging.

## Stack

- **Next.js 16** (App Router) + TypeScript + Tailwind
- **react-zoom-pan-pinch** – pan and zoom the canvas
- **@dnd-kit** – drag modules from the palette and reorder them on the canvas

## Getting started

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Drag a module from the top bar and drop it on the canvas (or between existing modules). Use mouse/trackpad to pan and zoom.

## Quickstart guide

The guide opens on the first visit and again after two weeks away (`cap-table-last-visit` in localStorage). It can always be reopened from the **?** button in the bottom right. It ends with an optional example that runs on its own table, so the user's table is not touched.

- **Edit the text** in `content/guide.ts`. It holds every page, example step and button label.
- The example's steps and numbers are in `lib/exampleTour.ts`.

## Files & sharing

- **Save / Open** – cap tables are saved as `.captable` files (JSON inside; old `.json` saves still load).
  - `Ctrl/Cmd+S` saves, `Ctrl/Cmd+O` opens.
  - Next to Save: the save state (Saved / Unsaved / Save failed) above the file name. Problems (save failed, can't save, link too large) show as closable notices under the buttons.
  - In Chrome/Edge on desktop there's an **Autosave** switch: when on, changes are written to the open file automatically. When off, Save always asks where to save, so an existing file is never overwritten silently. Other browsers always download a new copy.
- **Drag and drop** – drop a `.captable` (or `.json`) file anywhere on the page to open it. If the current table has unsaved changes you're asked to save, discard or cancel first.
- **Your work survives a refresh** – each tab keeps its own table, file name and save state (sessionStorage), so several tabs can work on different tables or files without overwriting each other. In Chrome/Edge the tab also remembers its file, so Save and Autosave keep writing to it after a refresh (the browser may ask once to allow editing again). A new tab starts from an untitled copy of the table you edited most recently. **New** (left of Save) asks first, then starts over from the starting table.
- **Share link** – Save ▾ → **Copy sharable link** copies a link holding the whole table (`#d=…`, deflate-compressed and base64url-encoded). Opening it loads a copy of the table and removes the data from the address bar. Tables over 8,000 characters don't fit in a link: you're told so when copying, and should share a file instead. The data in a link is never sent to the server, but it is in every link you share.
- **Phones** – the header keeps to Add module, **Share link**, undo/redo and a ⋯ menu (theme, New, GitHub). Save, Open and Autosave are left out on touch devices; work is kept in the browser and passed on as a link. A narrow desktop window (mouse or trackpad) still has Save and Open in the ⋯ menu.
- **Install as an app** – the site is a PWA. In Chrome/Edge, use *Install app* in the address bar; the installed app opens `.captable` files from your file manager (double-click / *Open with*) and works offline.

| | Chrome/Edge desktop | Chrome Android | Safari | Firefox |
|---|---|---|---|---|
| Install | ✅ | ✅ | ✅ Add to Dock / Home Screen | ❌ |
| Open `.captable` from the OS | ✅ installed app | ❌ | ❌ | ❌ |
| Save in place | ✅ | ❌ download | ❌ download | ❌ download |
| Shortcuts, drag and drop, share link | ✅ | ✅ | ✅ | ✅ |

## Docs

The docs explain the modules and the calculations. They are the markdown files in [`docs/`](docs/index.md), shown in the app at `/docs` (**?** → Docs) and readable on GitHub.

- **Edit or add a page** – edit or add a `.md` file in `docs/`. The first `#` heading is the title. The menu follows the order of the links in `docs/index.md`.
- **Link to a page** – `[text](convertibles.md#examples)`.
- **Link to an example** – save a table from the app into `docs/examples/` and link to it: `[Open in the app](examples/name.captable)`. The build turns it into a share link that opens the table.
- **Write a calculation** – use a ``` block without a language. Each term gets its own colour, and so do the numbers on the lines below it, matched by position (`components/Formula.tsx`).
- A link to a missing file fails the build.

## Agent skill

Agents can make and edit cap tables with a skill: `npx skills add captable.malm.foo`. For apps where you upload a skill, such as Claude Desktop, there is a zip at `/.well-known/agent-skills/cap-table.zip`. Agents find the skill through `/llms.txt` and `/.well-known/agent-skills/index.json`.

`npm run build:skill` builds it into `public/` (not committed). `npm run dev` and `npm run build` do this first.

- **Instructions** – `skill/skill.src.md` becomes `SKILL.md`, and `skill/llms.txt` is copied. The source has another name so that installing from the repo can't give a skill without its script.
- **Script** – `skill/cli.ts` is bundled with the app's own calculations into one file without dependencies. The build runs it on every file in `docs/examples/`.
- **File format** – `lib/captableSchema.ts` checks files strictly and gives `references/schema.json`. **Update it when `lib/serialization.ts` changes;** `npm test` fails if the fields differ, and the build if a setting has other choices.
- **Warnings** – `lib/diagnostics.ts` lists what the modules show in the app.
- **Docs** – `docs/` is included in the skill and served as markdown, such as `/docs/options.md`.
