/** Rounding rules for share prices and share counts. */

export function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

/**
 * Whole shares `amount` buys at `price`: fractions are dropped.
 *
 * An exact division can be stored slightly too low ($7.00 / $0.07 gives 99.99999999999999), so a
 * tiny margin is added first. It grows with the count because the error does too.
 */
export function wholeShares(amount: number, price: number): number {
  if (!(price > 0)) return 0;
  const shares = amount / price;
  return Math.floor(shares + Math.max(1e-6, shares * 1e-15));
}
