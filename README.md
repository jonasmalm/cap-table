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

## Files & sharing

- **Save / Open** – cap tables are saved as `.captable` files (JSON inside; old `.json` saves still load).
  - `Ctrl/Cmd+S` saves, `Ctrl/Cmd+O` opens.
  - Next to Save: the save state (Saved / Unsaved / Save failed) above the file name. Problems (save failed, can't save, link too large) show as closable notices under the buttons.
  - In Chrome/Edge on desktop there's an **Autosave** switch: when on, changes are written to the open file automatically. When off, Save always asks where to save, so an existing file is never overwritten silently. Other browsers always download a new copy.
- **Drag and drop** – drop a `.captable` (or `.json`) file anywhere on the page to open it. If the current table has unsaved changes you're asked to save, discard or cancel first.
- **Share link** – the address bar always holds the whole table (`#d=…`, deflate-compressed and base64url-encoded), so copying the URL shares it, and reloading never loses work. Past 8,000 characters the table no longer fits and a warning appears. The data stays in the hash and is never sent to the server, but it is in your browser history and in every link you share.
- **Install as an app** – the site is a PWA. In Chrome/Edge, use *Install app* in the address bar; the installed app opens `.captable` files from your file manager (double-click / *Open with*) and works offline.

| | Chrome/Edge desktop | Chrome Android | Safari | Firefox |
|---|---|---|---|---|
| Install | ✅ | ✅ | ✅ Add to Dock / Home Screen | ❌ |
| Open `.captable` from the OS | ✅ installed app | ❌ | ❌ | ❌ |
| Save in place | ✅ | ❌ download | ❌ download | ❌ download |
| Shortcuts, drag and drop, share link | ✅ | ✅ | ✅ | ✅ |

## Module types (placeholders)

- **Priced round** – configure round name, valuation, amount raised, investors
- **Options pool** – set pool size and refresh rules
- **Totals & ownership %** – aggregated cap table with ownership percentages

Implement each module’s UI and logic as needed; the canvas and DnD wiring are in place.
