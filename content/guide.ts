/**
 * All text in the quickstart guide and the example. Edit freely: no layout code here.
 *
 * Formatting: **bold**, `code`, [link text](url) and {mod} (shown as Ctrl, or ⌘ on a Mac).
 */

/** `only` limits a line to computers or to touch devices (phones and tablets). */
export type GuideLine = string | { text: string; only: "desktop" | "touch" };

export interface GuidePage {
  title: string;
  /** Leaves the page out on touch devices. */
  only?: "desktop";
  lines?: GuideLine[];
  /** Pairs of [what it does, keys]. */
  shortcuts?: [string, string][];
  footer?: string;
}

export const GUIDE_PAGES: GuidePage[] = [
  {
    title: "What this is",
    lines: [
      "A cap table calculator built from modules.",
      "All data stays locally in your browser. Nothing is sent to a server and no cookies are used.",
      "Open source - you can also host it yourself: [https://github.com/jonasmalm/cap-table](https://github.com/jonasmalm/cap-table).",
      "Disclaimer: This is not legal advice. Specific terms in your agreements may differ from how they work here."
    ],
  },
  {
    title: "Build a table",
    lines: [
      "To add shareholders or an option program, hover between two rows and click **+**.",
      "You can also copy columns from Excel or Google Sheets, just select a cell and paste.",
      "To add modules, click **+ Add module** and drag in a module. The table is calculated from left to right.",
      "Some modules need links to other modules, e.g. Convertible and YC SAFE. Click the **round dot** in the module, then click the module to link to.",
      "To change order of a module or remove it, drag on the module header."
    ],
  },
  {
    title: "Save and share",
    lines: [
      {
        text: "**Link:** open the menu next to Save and copy a link containing the whole table.",
        only: "desktop",
      },
      { text: "**File:** Save gives you a .captable file. Drop it on the page or click Open to open it.", only: "desktop" },
      { text: "**Autosave:** in Chrome you can continuously write to a local file, turn it on in the menu next to Save.", only: "desktop" },
      {
        text: "**App:** in Chrome, click Install in the address bar. It works offline and opens .captable files.",
        only: "desktop",
      },
      { text: "**Link:** tap Share to copy a link containing the whole table.", only: "touch" },
      { text: "Your table is kept in this browser.", only: "touch" },
      { text: "Use a computer to save and open .captable files.", only: "touch" },
    ],
  },
  {
    title: "Use with AI",
    only: "desktop",
    lines: [
      "Let an AI agent make and edit cap tables for you.",
      "**Claude Desktop and other apps:** [download the skill](/.well-known/agent-skills/cap-table.zip) and upload it in the app's settings for skills.",
      "**Claude Code, Codex and other CLI agents:** run `npx skills add captable.malm.foo`",
    ],
    footer: "Read more in the [docs](/docs#use-with-an-ai-agent).",
  },
  {
    title: "Shortcuts",
    only: "desktop",
    shortcuts: [
      ["Save / Open", "{mod}+S / {mod}+O"],
      ["Undo / Redo", "{mod}+Z / {mod}+Shift+Z"],
      ["Move between cells", "Arrow keys"],
      ["Select several cells", "Shift + arrow keys"],
      ["Edit / Stop editing", "Enter / Esc"],
      ["Clear cells", "Delete"],
    ],
    footer: "How the calculations work is explained in the [docs](/docs).",
  },
];

/** The example, one text per step. The steps themselves are in lib/exampleTour.ts. */
export const EXAMPLE_TEXT = {
  safe: "An angel invests 100k in a SAFE with a 2m post-money cap. Drag **YC SAFE** onto the canvas.",
  conversion:
    "The red bar means a link is missing. A SAFE needs a Conversion module. Drag **Conversion** in after it.",
  link: 'Link them. Click the **dot** next to "Converted in", then click the Conversion module.',
  round: "The angel now owns 5% fully diluted. Next, a VC invests 2m at 8m pre-money. Drag in **Priced round**.",
  options:
    "The VC owns 20% and the angel 4% fully diluted. We linked Conversion to the round and added Totals. Now drag in **New Options** so we get a 10% ESOP post-money.",
  /** Added to a step while the modules are hidden behind the Add module button. */
  openMenu: "Click the highlighted button to see the modules.",
  done: "Done. The ESOP is 10% after the round. The VC still owns 20%. The angel and founders are diluted. Change any number and everything updates.",
};

/** Buttons and labels. */
export const GUIDE_LABELS = {
  help: "Help",
  quickstart: "Quickstart",
  docs: "Docs",
  back: "Back",
  next: "Next",
  skip: "Skip",
  tryExample: "Try an example",
  /** Shown by the buttons, only if the user has changed the starting table. */
  exampleIsSafe: "The example won't overwrite your current table.",
  example: "Example",
  doIt: "Do it for me",
  exit: "Exit",
  backToTable: "Back to my table",
  keepExample: "Keep this example",
};
