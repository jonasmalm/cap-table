# Priced rounds

In a priced round, investors buy new shares at a set price.

```
share price = pre-money / capitalization
```

Capitalization is all shares and options before the round, including converted convertibles.

## Valuation method

- **Pre-money:** you set the pre-money. Ownership follows from how much is invested.
- **Post-money:** you set the pre-money plus the invested amount. The pre-money follows from how much is invested.
- **Dilution:** you set how much of the company the round should sell. The pre-money follows from how much is invested.

### Example: 1m at 5m pre-money

There are 1m shares and options before the round.

```
share price = pre-money / capitalization
  = 5m / 1m = 5.00
new shares = invested amount / share price
  = 1m / 5.00 = 200,000
post-money = pre-money + invested amount
  = 5m + 1m = 6m
ownership = invested amount / post-money
  = 1m / 6m = 16.67%
```

[Open in the app](examples/round-1m-at-5m.captable)

### Example: 1m at 6m post-money

There are 1m shares and options before the round.

```
pre-money = post-money − invested amount
  = 6m − 1m = 5m
share price = pre-money / capitalization
  = 5m / 1m = 5.00
```

The post-money stays at 6m if more is invested, so more money means a lower pre-money. It must be higher than the invested amount.

### Example: 15% dilution

There are 1m shares and options before the round, and 1m is invested.

```
post-money = invested amount / dilution
  = 1m / 15% = 6.67m
pre-money = post-money − invested amount
  = 6.67m − 1m = 5.67m
share price = pre-money / capitalization
  = 5.67m / 1m = 5.67
```

The dilution stays at 15% if more is invested, so more money means a higher valuation:

| Invested | Post-money | Pre-money | Share price |
|---|---|---|---|
| 1m | 6.67m | 5.67m | 5.67 |
| 2m | 13.33m | 11.33m | 11.33 |

Open in the app: [1m](examples/dilution-15-1m.captable) or [2m](examples/dilution-15-2m.captable).

## When a round is not possible

Convertibles and automatic option pools take their part of the pre-money first. If they need all of it, nothing is left for the existing shares, and no share price works.

Example: 1m at 1m pre-money, with an uncapped 1m convertible at 20% discount.

```
economic value = invested amount / (1 − discount)
  = 1m / (1 − 20%) = 1.25m
```

That is more than the 1m pre-money. The app shows an error and doesn't calculate the round. Raise the pre-money, or use a smaller option pool.

## Pro-rata

Pro-rata lets existing owners invest in the round to keep their share of the company. Turn it on in the round's settings and tick who takes part. The target round size starts as the sum of the investments you have already entered.

- **Target size:** the round has a fixed size. Pro-rata investors get their share of it. Investors marked **Lead** split what is left.
- **On top:** pro-rata investors invest on top of the other money. The round grows until they keep their ownership.

**Pro-rata based on** decides how ownership is counted: with options (fully diluted) or without, or by the [YC SAFE side letter](#yc-safe-pro-rata-side-letter). The side letter is the default when a YC SAFE with a post-money cap converts in the round.

## Why target and actual differ

Investing exactly 1,000,000 is rarely possible:

- **You can't buy part of a share.** The number of shares is rounded down.
- **You can't pay 0.123123 per share.** The price is rounded, to two decimals by default. You can change this to 0–10 decimals in the settings, but I'd recommend keeping it at two decimals as this is what you actually can wire.

So the actual pre-money and investment end up slightly off target. In the 15% example, 1m becomes 999,995.22.

### Pick a good number of shares

**Too few shares** make each one expensive. With 100 shares at 9m pre-money, a share costs 90,000. An investor with 500k can buy 5 shares, for 450k. [Open in the app](examples/too-few-shares.captable)

**Too many shares** make the price tiny, so rounding it changes the valuation a lot. The app warns you if the pre-money moves by more than 5%. Use more decimals.

If you have too few shares, consider adding a Stock split before the round.

## YC SAFE pro-rata side letter

YC's post-money SAFE has no pro-rata right in itself. It comes from a separate agreement, the Pro Rata Side Letter, which counts ownership in its own way. To use it, set **Pro-rata based on** to **YC SAFE side letter**.

```
pro-rata = shares from the investor's post-money cap SAFEs / Company Capitalization
```

**Company Capitalization** is all shares and options right before the round, including all converted convertibles, but without the options added as part of the round.

Only shares from YC SAFE modules with a post-money cap that convert in this round give pro-rata:

- **Counts:** a SAFE with a post-money cap, with or without a discount. This is also true if the cap doesn't decide the price.
- **Doesn't count:** shares from discount and MFN SAFEs, pre-money caps and Convertible modules, and any other shares the investor has. They are still part of the Company Capitalization.

If you tick someone without such a SAFE, they get no pro-rata and the app shows a warning.

### Example

An investor has 500k in a SAFE with a 5m post-money cap. There are 900,000 shares and 100,000 options. The round is 2m at 8m pre-money, and 100,000 new options are added as part of it.

```
SAFE shares = 10% of the company = 111,111
Company Capitalization = 900,000 + 100,000 + 111,111 = 1,111,111
pro-rata = 111,111 / 1,111,111 = 10%
investment = 2m × 10% = 200k
```

The other ways to count give a different amount:

| Pro-rata based on | Options counted | Pro-rata | Investment |
|---|---|---|---|
| Non-fully diluted | None | 10.99% | 220k |
| YC SAFE side letter | Existing | 10.00% | 200k |
| Fully diluted | Existing and new | 9.17% | 183k |

The investor owns 9.3% after the round and not 10%, as the new options still dilute them.

[Open in the app](examples/yc-side-letter.captable)

### Good to know

- **YC's old SAFE with a pre-money cap** had a pro-rata right of its own, but for the round **after** the one it converts in.
- **Place New Options after the Conversion** if the options are part of the round. Options before the Conversion count as existing. [See how to place them](options.md#where-to-place-it).
- **Promised options** that the existing pool has no room for should be added before the Conversion, so that they count. [See promised options](options.md#promised-options-term-specific-to-yc-safes).
- **Other pro-rata rights in the same round,** for example from an earlier priced round, are counted differently. Leave those investors unticked and enter their amounts by hand.
