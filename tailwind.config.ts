import type { Config } from "tailwindcss";

/**
 * Colour utilities backed by the design tokens in app/globals.css. color-mix keeps Tailwind's
 * opacity modifiers (`bg-mod-pool/20`) working with hex tokens.
 */
const token = (name: string) =>
  `color-mix(in srgb, var(--${name}) calc(<alpha-value> * 100%), transparent)`;

const ink = ["bg", "raise", "hair", "line", "dim", "input", "text", "soft", "muted", "on-text"];
const mods = ["priced", "convertible", "safe", "conversion", "pool", "split", "error"];

export default {
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  darkMode: ["selector", '[data-theme="dark"]'],
  theme: {
    extend: {
      fontFamily: {
        display: ["var(--font-archivo)", "system-ui", "sans-serif"],
        mono: ["var(--font-azeret)", "ui-monospace", "monospace"],
      },
      colors: {
        ink: Object.fromEntries(ink.map((n) => [n, token(`ink-${n}`)])),
        mod: Object.fromEntries(
          mods.flatMap((m) => [
            [m, token(`mod-${m}`)],
            [`${m}-on`, token(`mod-${m}-on`)],
            [`${m}-text`, token(`mod-${m}-text`)],
          ])
        ),
      },
    },
  },
  plugins: [],
} satisfies Config;
