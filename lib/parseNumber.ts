/**
 * Parse a number typed or pasted by the user, in any common notation: thousands grouped by comma,
 * dot, space or apostrophe, decimals after a dot or comma, with or without a currency.
 * Returns 0 when there is no number.
 *
 * Which separator is which:
 * - Both comma and dot: the last one is the decimal separator ("1,000.50", "1.000,50").
 * - The same one repeated: thousands ("1.000.000"), unless the last part isn't three digits.
 * - Only one: thousands if exactly three digits follow a group of 1–3 ("250.000"), else decimal
 *   ("12.5", "0,125", "1 000,500"). With `decimalOnly` it is always the decimal separator.
 */
export function parseNumberInput(input: string, { decimalOnly = false }: { decimalOnly?: boolean } = {}): number {
  // \s includes the non-breaking and thin spaces that spreadsheets use for grouping
  const compact = input.replace(/[\s'’]/g, "").replace(/[−–—]/g, "-");
  // Spreadsheets copy large numbers from narrow columns as "1E+06"
  if (/^-?\d+([.,]\d+)?e[+-]?\d+$/i.test(compact)) return Number(compact.replace(",", "."));

  const negative = /^[^\d]*-|^\(.*\)$/.test(compact);
  const s = compact
    .replace(/\p{L}+\.?/gu, "") // currency codes: "SEK", "kr."
    .replace(/[^\d.,]/g, "")
    .replace(/[.,]+$/, ""); // "1 000,-"

  const separators = s.match(/[.,]/g) ?? [];
  const last = Math.max(s.lastIndexOf(","), s.lastIndexOf("."));
  const lastSeparator = s[last];
  const mixed = new Set(separators).size > 1;

  let hasDecimals: boolean;
  if (separators.length === 0) hasDecimals = false;
  else if (mixed) hasDecimals = separators.filter((c) => c === lastSeparator).length === 1;
  else if (separators.length > 1) hasDecimals = s.length - last - 1 !== 3;
  else hasDecimals = decimalOnly || !/^[1-9]\d{0,2}[.,]\d{3}$/.test(s);

  const digits = (part: string) => part.replace(/[.,]/g, "");
  const normalized = hasDecimals ? `${digits(s.slice(0, last))}.${digits(s.slice(last))}` : digits(s);
  const value = parseFloat(normalized) || 0;
  return negative ? -value : value;
}

/** A share count: whole and never negative. */
export function parseShares(input: string): number {
  return Math.max(0, Math.floor(parseNumberInput(input)));
}

/** An amount of money: never negative. */
export function parseMoney(input: string): number {
  return Math.max(0, parseNumberInput(input));
}

/** The number in a percentage ("12,5%" is 12.5): never negative. */
export function parsePercent(input: string): number {
  return Math.max(0, parseNumberInput(input, { decimalOnly: true }));
}
