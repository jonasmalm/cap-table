# Cap Table Simulator

A Next.js webapp to simulate cap tables for startups. Use an empty canvas where you drag in modules from a top menu: priced rounds, options pool, totals & ownership %, etc. You can zoom and pan the canvas and reorder modules by dragging.

## Stack

- **Next.js 15** (App Router) + TypeScript + Tailwind
- **react-zoom-pan-pinch** – pan and zoom the canvas
- **@dnd-kit** – drag modules from the palette and reorder them on the canvas

## Getting started

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Drag a module from the top bar and drop it on the canvas (or between existing modules). Use mouse/trackpad to pan and zoom.

## Module types (placeholders)

- **Priced round** – configure round name, valuation, amount raised, investors
- **Options pool** – set pool size and refresh rules
- **Totals & ownership %** – aggregated cap table with ownership percentages

Implement each module’s UI and logic as needed; the canvas and DnD wiring are in place.
