# Convertibles and SAFEs

A convertible is money invested now that becomes shares later, usually in the next priced round. A SAFE is one type of convertible.

## Terms

- **Cap:** the highest valuation the convertible converts at. It can be pre-money, post-money or left out (uncapped).
- **Discount:** how much cheaper the shares are than in the round.
- **Interest:** added to the invested amount before it converts. The app uses simple interest: amount × rate × days / 365.
- **Floor:** the lowest valuation the convertible converts at. The app treats it as a pre-money valuation.

YC's standard SAFE has been post-money since 2018. Older SAFEs are often pre-money. YC's SAFEs have no interest and no floor.

## Check your own terms

The app is a simplified model. Two agreements with the same cap can still count shares differently.

One example is new options. YC's post-money SAFE counts the existing option pool, but usually not options added as part of the round. [See how to model that](options.md#before-or-after-a-conversion).

## Convertible debt or SAFE

Both convert the same way in the app. The difference is what happens if the company is sold or closed **before** they convert.

- **In the US,** a convertible loan (CLA or convertible note) is debt. It is paid back before SAFEs. SAFEs rank alongside preferred shares.
- **In some other countries,** SAFEs and similar instruments also count as debt until they convert.

This depends on the country and the contract, so ask a lawyer. The app does not model who gets paid first.

## How the price is set

There are up to three prices:

- **Discount price** = round price × (1 − discount)
- **Cap price** = the share price at the cap
- **Floor price** = floor / capitalization before conversion

The investor gets the **lower** of the discount price and the cap price. If there is a floor, the price never goes below the floor price.

```
price = MAX(floor price, MIN(discount price, cap price))
```

New shares = amount / price, rounded down.

### What a convertible is worth

A discount makes the convertible worth more than the money that went in. With a 20% discount, the investor pays 0.80 for something worth 1.00. So 1m becomes 1m / 0.8 = **1.25m**, or 1.25x.

This matters because the round's pre-money includes the converted shares. The more the convertible is worth, the less is left for existing owners, and the lower the round price.

```
round price = (pre-money − value of convertibles) / capitalization before conversion
```

## Pre-money and post-money caps

**Post-money cap:** ownership is simply amount / cap. 1m on a 5m cap gives 20%. Other convertibles don't change that. The round does dilute it.

**Pre-money cap:** the price is cap / capitalization before conversion. Every other convertible dilutes the investor.

Say two investors each put in 1m on a 5m cap, with no discount. Before the new round money they own:

| | Investor 1 | Investor 2 | Existing owners |
|---|---|---|---|
| Post-money cap | 20.0% | 20.0% | 60.0% |
| Pre-money cap | 14.3% | 14.3% | 71.4% |

Open in the app: [post-money caps](examples/two-post-money-caps.captable) or [pre-money caps](examples/two-pre-money-caps.captable).

## Examples

All examples use:

- a 1m convertible
- a round of 2m at 8m pre-money
- 1m shares and options before the conversion

| Example | Round price | Convertible price | New shares | Owns after round |
|---|---|---|---|---|
| [1. Uncapped, no discount](#1-uncapped-no-discount) | 7.00 | 7.00 | 142,857 | 10.0% |
| [2. Uncapped, 20% discount](#2-uncapped-20-discount) | 6.75 | 5.40 | 185,185 | 12.5% |
| [3. 10m cap, 20% discount](#3-10m-post-money-cap-20-discount) | 6.75 | 5.40 | 185,185 | 12.5% |
| [4. 5m cap, 20% discount](#4-5m-post-money-cap-20-discount) | 6.40 | 4.00 | 250,000 | 16.0% |

### 1. Uncapped, no discount

The convertible should get the same price as the round.

**The wrong way:** 8m / 1m shares = 8.00. At that price the convertible gets 125,000 shares. But now there are 1,125,000 shares, and 8m / 1,125,000 = 7.11. The two prices don't match.

**The right way:** take the convertible out of the pre-money first.

- Round price = (8m − 1m) / 1m shares = **7.00**
- New shares = 1m / 7.00 = 142,857
- Check: 8m / 1,142,857 shares = 7.00

[Open in the app](examples/uncapped.captable)

### 2. Uncapped, 20% discount

The convertible is now worth 1m / 0.8 = 1.25m.

- Round price = (8m − 1.25m) / 1m shares = **6.75**
- Convertible price = 6.75 × 0.8 = **5.40**
- New shares = 1m / 5.40 = 185,185
- Check: 185,185 shares × 6.75 = 1.25m

[Open in the app](examples/discount-20.captable)

With a 6m floor, the price can't go below 6m / 1m shares = 6.00. The convertible then converts at 6.00 instead of 5.40. [Open in the app](examples/floor-6m.captable)

### 3. 10m post-money cap, 20% discount

The round is 10m post-money and the cap is 10m post-money. So the convertible converts at the cap? No. The investor gets the lower of the two prices.

**Cap price:** the investor gets 1m / 10m = 10%. The 1m existing shares are the other 90%. 90% of 10m is 9m, so the price is 9m / 1m shares = **9.00**.

**Discount price:** 5.40, as in example 2.

5.40 is lower, so the discount decides and the cap does nothing. [Open in the app](examples/cap-10m.captable)

The cap's post-money is before the round's new money, so compare it to the round's **pre-money**. With a 20% discount, the 10m cap only matters when the round is above 10m / 0.8 = 12.5m pre-money.

### 4. 5m post-money cap, 20% discount

- The investor gets 1m / 5m = 20%. Existing shares are worth 80% of 5m = 4m.
- Cap price = 4m / 1m shares = **4.00**
- New shares = 1m / 4.00 = 250,000
- Round price = 8m / 1.25m shares = **6.40**
- Discount price = 6.40 × 0.8 = 5.12

4.00 is lower, so the cap decides. The investor owns 20% before the round's new money and 16% after. [Open in the app](examples/cap-5m.captable)
