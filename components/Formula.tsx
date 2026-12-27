/**
 * A calculation from a ``` block in docs/*.md. Every term has its own colour, and the numbers put in
 * its place get the same one:
 *
 *   round price = (pre-money − economic value) / capitalization
 *     = (8m − 1.25m) / 1m = 6.75
 *
 * Here 8m is coloured as pre-money and 6.75 as round price. Numbers are matched by position, so the
 * line needs as many values as the formula above it. `# …` is a comment.
 */

/** Colour per term (`--term-*` in globals.css); the first match wins. Terms used together need different colours. */
const TERM_COLORS: [RegExp, string][] = [
  [/^(round|share) price$/, "blue"],
  [/^(convertible )?price$/, "lime"],
  [/^discount price$/, "pink"],
  [/^cap price$/, "amber"],
  [/^floor price$/, "violet"],
  [/^(round )?pre-money$/, "amber"],
  [/^post-money$/, "pink"],
  [/^economic value/, "pink"],
  [/^capitalization/, "teal"],
  [/^(cap|floor|discount)$/, "coral"],
  [/^(ownership|combined ownership|dilution)$/, "blue"],
  [/^(invested )?amount$/, "violet"],
  [/^new shares$/, "plain"],
];
/** For terms not listed above: the first colour the block doesn't use yet. */
const FALLBACK = ["teal", "amber", "pink", "blue", "coral", "violet", "lime"];

/**
 * Names may hold spaces and hyphens ("pre-money"), so `-` and `x` only count as operators with a
 * space on both sides.
 */
const TOKEN =
  /(#.*$)|(\b[A-Z]{2,}\b(?=\s*\())|([=≈<>≤≥×*/+−÷]|(?<=\s)[-–x](?=\s))|([(),;])|((?<![\w-])\d+(?:[.,]\d+)*(?:%|[kmx]\b)?(?![\w]))/gu;
/** What each capture group in TOKEN is. */
const KINDS = ["comment", "fn", "op", "punct", "num"];

interface Token {
  kind: string;
  text: string;
  color?: string;
}

function tokenize(line: string): Token[] {
  const out: Token[] = [];
  let at = 0;
  const name = (text: string) => {
    if (!text) return;
    // Keep surrounding spaces out of the coloured part.
    const [, before, word, after] = /^(\s*)(.*?)(\s*)$/.exec(text)!;
    if (before) out.push({ kind: "space", text: before });
    if (word) out.push({ kind: "name", text: word });
    if (after) out.push({ kind: "space", text: after });
  };
  for (const m of line.matchAll(TOKEN)) {
    name(line.slice(at, m.index));
    out.push({ kind: KINDS[m.slice(1).findIndex((group) => group !== undefined)], text: m[0] });
    at = m.index + m[0].length;
  }
  name(line.slice(at));
  return out;
}

const isOperand = (t: Token) => t.kind === "name" || t.kind === "num";

/** Splits a line's tokens at each `=`: what is left of it, then each step. */
function sides(tokens: Token[]): Token[][] {
  const out: Token[][] = [[]];
  for (const t of tokens) {
    if (t.text === "=" || t.text === "≈") out.push([]);
    else if (isOperand(t)) out[out.length - 1].push(t);
  }
  return out;
}

function colorize(text: string) {
  const byName = new Map<string, string>();
  const colorOf = (term: string) => {
    const key = term.toLowerCase();
    let color = byName.get(key) ?? TERM_COLORS.find(([re]) => re.test(key))?.[1];
    if (!color) {
      const used = new Set(byName.values());
      color = FALLBACK.find((c) => !used.has(c)) ?? "plain";
    }
    byName.set(key, color);
    return color;
  };

  const lines = text.replace(/\n$/, "").split("\n").map((l) => tokenize(l.trim()));
  // Listed terms first, so a term that isn't listed never takes a colour used further down.
  const names = lines.flat().filter((t) => t.kind === "name").map((t) => t.text);
  for (const n of names) if (TERM_COLORS.some(([re]) => re.test(n.toLowerCase()))) colorOf(n);

  let result: string | undefined;
  let formula: Token[] = [];
  return lines.map((tokens) => {
    const [left, ...steps] = sides(tokens);
    const continued = left.length === 0 && steps.length > 0;
    for (const t of tokens) if (t.kind === "name") t.color = colorOf(t.text);
    if (!continued) {
      result = left.length === 1 ? left[0].color : undefined;
      formula = steps.shift() ?? [];
      if (left.length === 1 && formula.length) left[0].kind = "result";
    }
    for (const step of steps) {
      if (step.length === 1) {
        step[0].color = result;
        step[0].kind = "result";
      } else if (step.length === formula.length) {
        step.forEach((t, i) => (t.color ??= formula[i].color));
      }
    }
    return { continued, tokens };
  });
}

export function Formula({ text }: { text: string }) {
  return (
    <pre className="formula">
      <code>
        {colorize(text).map(({ continued, tokens }, i) => (
          <span key={i} className={`formula-line ${continued ? "formula-step" : ""}`}>
            {tokens.map((t, j) =>
              t.kind === "space" ? (
                t.text
              ) : (
                <span key={j} className={`formula-${t.kind}`} style={t.color ? { color: `var(--term-${t.color})` } : undefined}>
                  {t.text}
                </span>
              )
            )}
            {"\n"}
          </span>
        ))}
      </code>
    </pre>
  );
}
