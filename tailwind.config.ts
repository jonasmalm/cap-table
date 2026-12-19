import type { Config } from "tailwindcss";

export default {
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        display: ["var(--font-archivo)", "system-ui", "sans-serif"],
        mono: ["var(--font-azeret)", "ui-monospace", "monospace"],
      },
      colors: {
        ink: {
          bg: "#0a0a0a",
          raise: "#121212",
          line: "#2c2c2c",
          hair: "#1e1e1e",
          text: "#ededed",
          soft: "#bdbdbd",
          muted: "#8f8f8f",
          dim: "#3a3a3a",
        },
        mod: {
          priced: "#61afef",
          convertible: "#e5c07b",
          pool: "#98c379",
          conversion: "#c678dd",
          split: "#56b6c2",
          error: "#e06c75",
        },
      },
    },
  },
  plugins: [],
} satisfies Config;
