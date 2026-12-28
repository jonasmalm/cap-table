# Convertibles and SAFEs

A convertible is money invested now, without determining the valuation, that becomes shares later, usually in the next priced round. A SAFE is one type of convertible with standardized terms.

## Terms

A convertible has a few key terms:
- **Cap:** the highest valuation the convertible converts at. It can be pre-money, post-money or left out (uncapped).
- **Discount:** how much cheaper the shares are than in the round.
- **Interest:** added to the invested amount before it converts. The app uses simple interest.
- **Floor:** the lowest valuation the convertible converts at. The app treats it as a pre-money valuation.

```
interest = invested amount × interest rate × days / 365
```

Some also have a maturity date, when they convert at a set price - and in some cases the company could even repay them. SAFEs do not. The main thing is that the conversion is modelled in the same way.

## YC SAFE

YC's SAFEs are standardized, so they have their own module: **YC SAFE**. None of them has interest or a floor.

- **Post-money cap:** a cap, no discount.
- **Discount:** a discount, no cap. YC's form states what the investor pays instead: a "Discount Rate" of 80% is a 20% discount here.
- **MFN:** no cap, no discount. But with a Most Favored Nation (MFN) clause, investors can switch to the terms of a SAFE raised later if they are better. If they do, change the type to match.
- **Post-money cap & discount:** both, and the investor gets the lower of the two prices. YC no longer recommends this form, but it is still around.
- **Pre-money cap (legacy):** YC's form from before 2018. A cap, and some also have a discount. Leave it at 0% if yours doesn't. If yours has only a discount or MFN, use those types.

Use **Convertible** for everything else.

### The old pre-money cap

In YC's old SAFE, the cap price also counts the options added as part of the round. This gives a lower price, so the new options don't dilute the SAFE investors.

```
cap price = cap / (capitalization before conversion + new options)
```

## Check your own terms

The app is a simplified model. Two agreements with the same cap could still work differently.

One example is new options. YC's post-money SAFE counts the existing option pool when calculating the conversion price, but not options added as part of the round. [See how to model that](options.md#before-or-after-a-conversion).

## Convertible debt or SAFE

US founders might object to calling a SAFE a convertible, but both convert using the same mechanics. The difference is what happens if the company is sold or closed **before** they convert.

- **In the US,** a convertible loan (CLA or convertible note) is debt. It is paid back before SAFEs, which rank alongside preferred shares.
- **In some other countries,** SAFE-like instruments and convertibles are both treated as debt in a wind-down or exit until they convert, ranking senior to all shares.

This depends on the country and the contract, so ask a lawyer.

## How the price is set

There are up to three prices:

- **Discount price:** the round price minus the discount
- **Cap price:** the share price at the cap, [see below](#pre-money-and-post-money-caps)
- **Floor price:** the share price at the floor

```
discount price = round price × (1 − discount)
floor price = floor / capitalization before conversion
```

The investor gets the **lower** of the discount price and the cap price (if there is no discount, the discount price is equal to the round price). If there is a floor, the price never goes below the floor price.

```
convertible price = MAX(floor price, MIN(discount price, cap price))
```

```
new shares = invested amount / convertible price
```

New shares are rounded down, as investors can't get fractional shares.

The convertible price is **not** rounded by default. In a priced round, someone has to wire the money, and you can't wire fractions of a cent, so the share price is usually rounded. With a convertible, the money is already paid, and the price only decides how many shares it becomes. If your agreement says the price is rounded, turn on **Round the conversion price** in the Conversion module's settings.

If there is a Stock split between the Conversion and the round, the app adjusts the round price for it. With a 10:1 split, a round price of 0.70 is 7.00 per share before the split.

### Economic value: What a convertible is worth

A term we'll need later is economic value. A discount makes the convertible worth more than the money that went in. With a 20% discount, the investor pays 0.80 for something worth 1.00. So 1m becomes 1.25m, an instant 1.25x multiple for the investor.

```
economic value = invested amount / (1 − discount)
  = 1m / (1 − 20%) = 1.25m
```

This matters because the investors in the priced round will invest on a set pre-money valuation that includes the converted convertible investments, while the share price for the convertible investors is based on the price in the round (if we don't convert at the cap).

This is a bit confusing, but some examples soon!

```
round price = (pre-money − economic value of all convertibles) / capitalization before conversion
```

## Pre-money and post-money caps

**Post-money cap:** ownership is simply the invested amount / cap. Investors are not diluted by other convertibles.

```
ownership = invested amount / cap
  = 250k / 5m = 5%
```

**Pre-money cap:** the price is set by the shares that exist before any convertible converts. Here, investors are diluted by all other convertibles.

```
cap price = cap / capitalization before conversion
  = 5m / 1m = 5.00
```

The new money in the round dilutes both types.

Say two investors each put in 250k on a 5m cap, with no discount. Before the new round money they own:

| | Investor 1 | Investor 2 | Existing owners |
|---|---|---|---|
| Post-money cap | 5.0% | 5.0% | 90.0% |
| Pre-money cap | 4.5% | 4.5% | 90.9% |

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

Here, the convertible investors and the priced round investors should have the same share price.

**The wrong way:** price the convertible as if it didn't exist.

```
convertible price = pre-money / capitalization before conversion
  = 8m / 1m = 8.00
new shares = invested amount / convertible price
  = 1m / 8.00 = 125,000
round price = pre-money / (capitalization before conversion + new shares)
  = 8m / (1m + 125,000) = 7.11
```

The two prices don't match: 8.00 for the convertible investors and 7.11 for the priced round investors.

**The right way:** take the convertible out of the pre-money first. There is no discount, so the economic value is the 1m that was invested.

```
round price = (pre-money − economic value) / capitalization before conversion
  = (8m − 1m) / 1m = 7.00
convertible price = round price × (1 − discount)
  = 7.00 × (1 − 0%) = 7.00
new shares = invested amount / convertible price
  = 1m / 7.00 = 142,857
```

Check: 8m / 1,142,857 shares = 7.00.

Now both the convertible investors and the priced round investors get the same share price - 7.00.

[Open in the app](examples/uncapped.captable)

### 2. Uncapped, 20% discount

The discount makes the convertible worth more than 1m.

```
economic value = invested amount / (1 − discount)
  = 1m / (1 − 20%) = 1.25m
round price = (pre-money − economic value) / capitalization before conversion
  = (8m − 1.25m) / 1m = 6.75
convertible price = round price × (1 − discount)
  = 6.75 × (1 − 20%) = 5.40
new shares = invested amount / convertible price
  = 1m / 5.40 = 185,185
```

Check: 185,185 shares × 6.75 = 1.25m.

[Open in the app](examples/discount-20.captable)

**With a 6m floor,** the convertible converts at 6.00 instead of 5.40.

```
floor price = floor / capitalization before conversion
  = 6m / 1m = 6.00
convertible price = MAX(floor price, discount price)
  = MAX(6.00, 5.49) = 6.00
```

(Sidenote: the discount price is now 5.49, not 5.40. The floor gives the convertible fewer shares, which raises the round price from 6.75 to 6.86.)

[Open in the app](examples/floor-6m.captable)

### 3. 10m post-money cap, 20% discount

The round is 10m post-money and the cap is 10m post-money. So the convertible converts at the cap? Actually not: the investor gets the lower of the discount share price and the cap share price.

**Cap price:** the investor gets 10%. The existing shares are the other 90%, so they are worth 90% of the cap.

```
ownership = invested amount / cap
  = 1m / 10m = 10%
cap price = cap × (1 − ownership) / capitalization before conversion
  = 10m × (1 − 10%) / 1m = 9.00
```

**Discount price:** 5.40, as in example 2.

```
convertible price = MIN(discount price, cap price)
  = MIN(5.40, 9.00) = 5.40
```

The discount decides and the cap does nothing. [Open in the app](examples/cap-10m.captable)

The cap's post-money is before the round's new money, so compare it to the round's **pre-money**. With a 20% discount, the 10m cap only matters when the round is above 10m / 0.8 = 12.5m pre-money.

### 4. 5m post-money cap, 20% discount

Now the cap is low enough to matter. When the cap decides, the share count is known, so the round price is simple.

```
ownership = invested amount / cap
  = 1m / 5m = 20%
cap price = cap × (1 − ownership) / capitalization before conversion
  = 5m × (1 − 20%) / 1m = 4.00
new shares = invested amount / cap price
  = 1m / 4.00 = 250,000
round price = pre-money / (capitalization before conversion + new shares)
  = 8m / (1m + 250,000) = 6.40
```

Check that the discount doesn't give a lower price:

```
discount price = round price × (1 − discount)
  = 6.40 × (1 − 20%) = 5.12
convertible price = MIN(discount price, cap price)
  = MIN(5.12, 4.00) = 4.00
```

The cap decides. The investor owns 20% before the round's new money and 16% after. [Open in the app](examples/cap-5m.captable)
