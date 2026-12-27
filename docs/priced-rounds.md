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

- Share price = 5m / 1m shares = **5.00**
- New shares = 1m / 5.00 = 200,000
- Post-money = 5m + 1m = 6m
- The investor gets 1m / 6m = **16.67%**

[Open in the app](examples/round-1m-at-5m.captable)

### Example: 15% dilution

| | 1m invested | 2m invested |
|---|---|---|
| Post-money = invested / 0.15 | 6.67m | 13.33m |
| Pre-money = post-money − invested | 5.67m | 11.33m |
| Share price = pre-money / 1m shares | 5.67 | 11.33 |

The dilution stays at 15%. More money means a higher valuation.

Open in the app: [1m](examples/dilution-15-1m.captable) or [2m](examples/dilution-15-2m.captable).

## Pro-rata

Pro-rata lets existing owners invest in the round to keep their share of the company. Turn it on in the round's settings and tick who takes part.

- **Target size:** the round has a fixed size. Pro-rata investors get their share of it. Investors marked **Lead** split what is left.
- **On top:** pro-rata investors invest on top of the other money. The round grows until they keep their ownership.

**Pro-rata based on** decides how ownership is counted: with options (fully diluted) or without.

## Why target and actual differ

Investing exactly 1,000,000 is rarely possible:

- **You can't buy part of a share.** The number of shares is rounded down.
- **You can't pay 0.123123 per share.** The price is rounded, to two decimals by default. You can change this to 0–4 decimals in the settings.

So the actual pre-money and investment end up slightly off target. In the 15% example, 1m becomes 999,995.22.

### Pick a good number of shares

**Too few shares** make each one expensive. With 100 shares at 9m pre-money, a share costs 90,000. An investor with 500k can buy 5 shares, for 450k. [Open in the app](examples/too-few-shares.captable)

**Too many shares** make the price tiny, so rounding it changes the valuation a lot. Use more decimals.

At least 100,000 shares is a good rule of thumb. If you have too few, add a Stock split before the round.
