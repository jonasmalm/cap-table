# Options

New Options adds options to an option program (an Employee Stock Option Pool, or ESOP for short).

- **Manual:** you enter the number of new options.
- **Automatic:** you enter a target, such as 10% fully diluted, and link to the module where it should hold. The app finds the number.

## A target after the round

Investors often ask for an option pool of, say, 10% fully diluted **after** the round. The round dilutes the pool, so it must be larger than 10% before it.

To model this:

1. Put New Options **before** the Priced round.
2. Set the mode to Automatic and the target to 10%.
3. Click the dot, then click the Priced round.

New options before the round lower the share price. Existing owners pay for them, not the new investor.

Example: 1m at 5m pre-money. Founders have 900,000 shares and there are 100,000 options.

| | Without new options | 10% after the round |
|---|---|---|
| New options | 0 | 22,722 |
| Share price | 5.00 | 4.89 |
| Founders | 75.0% | 73.3% |
| Options | 8.3% | 10.0% |
| Investor | 16.7% | 16.7% |

[Open in the app](examples/options-10.captable)

If a later New Options adds to the same program by hand, those options count towards the target too.

If the pool is already above the target, the app adds nothing and shows ⚠. It never removes options.

The target covers the whole row. If investors ask for 10% **unallocated** options, keep allocated and unallocated options in separate rows, and set the target on the unallocated one.

## Before or after a conversion

When raising a priced round, more options are usually added to the pool. If the round also has i) convertibles with caps and ii) they convert at the cap, the timing of when the new options are created matter:

**Options added before the conversion:** only the existing shareholders are diluted, not the convertible investors. The new options are included in the cap price. It becomes slightly lower, so the convertible investors get more shares.

```
cap price = cap / (capitalization before conversion + new options)
```

**Options added after the conversion:** the convertible investors are diluted too. The new options are not included in the cap price, so it is slightly higher.

```
cap price = cap / capitalization before conversion
```

The formulas are for a pre-money cap. With a post-money cap, the shares from the convertibles are also included, but the new options work in the same way.

This only matters if the investors convert at the cap. If they convert at the round price, with or without a discount, only the existing shareholders are diluted. The conversion price is tied to the round price, which already includes the new options, so the order makes no difference.

This is also true for a YC SAFE with a post-money cap. If the round price is lower than the cap price, it converts at the round price.

### Where to place it

| Your convertible | Place New Options |
|---|---|
| YC SAFE with a post-money cap | After |
| YC SAFE without a cap | Doesn't matter |
| YC's old SAFE with a pre-money cap (before 2018) | Before |
| Other convertibles with a cap | Usually after, but check your agreement |

To check your agreement, find how the share price at the cap is calculated. It is the cap divided by a number of shares. Does that number include the new options added in the priced round?

- **No:** place New Options after the Conversion.
- **Yes:** place New Options before the Conversion.

### Good to know

- **Options added before the round,** and not as part of it, should be placed before the Conversion.
- **The warning in New Options** shows when you add options between a convertible with a cap or floor and its Conversion. If your options should be there, you can ignore it.
- **Special case for YC post-money SAFEs - Promised options:** if you have promised more options than the pool has room for, the part of the pool increase needed to cover them doesn't dilute a post-money SAFE converting at its cap. Any increase beyond that does.
- **Both a YC post-money SAFE and an old YC pre-money SAFE:** black magic edge-case, no order is right for both. Place New Options after, but the old SAFE then gets too few shares.
- **Floor:** if a convertible converts at the floor, the order matters in the same way as for a cap.
