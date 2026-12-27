# Priced rounds

In a priced round, investors buy new shares at a set price.

```
share price = pre-money / capitalization
```

Capitalization is all shares and options before the round, including converted convertibles.

## Valuation method

- **Pre-money:** you set the pre-money. Ownership follows from how much is invested.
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

Pro-rata lets existing owners invest in the round to keep their share of the company. Turn it on in the round's settings and tick who takes part.

- **Target size:** the round has a fixed size. Pro-rata investors get their share of it. Investors marked **Lead** split what is left.
- **On top:** pro-rata investors invest on top of the other money. The round grows until they keep their ownership.

**Pro-rata based on** decides how ownership is counted: with options (fully diluted) or without.

## Why target and actual differ

Investing exactly 1,000,000 is rarely possible:

- **You can't buy part of a share.** The number of shares is rounded down.
- **You can't pay 0.123123 per share.** The price is rounded, to two decimals by default. You can change this to 0–10 decimals in the settings, but I'd recommend keeping it at two decimals as this is what you actually can wire.

So the actual pre-money and investment end up slightly off target. In the 15% example, 1m becomes 999,995.22.

### Pick a good number of shares

**Too few shares** make each one expensive. With 100 shares at 9m pre-money, a share costs 90,000. An investor with 500k can buy 5 shares, for 450k. [Open in the app](examples/too-few-shares.captable)

**Too many shares** make the price tiny, so rounding it changes the valuation a lot. The app warns you if the pre-money moves by more than 5%. Use more decimals.

If you have too few shares, consider adding a Stock split before the round.
