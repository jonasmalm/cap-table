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

## Before or after a conversion

If you have convertibles, the place of New Options matters:

- **After the Conversion:** the new options also dilute the convertible investors. This fits YC's post-money SAFE, which usually leaves out options added in the round.
- **Before the Conversion:** the new options count in the cap. The convertible price gets lower, and investors with a post-money cap are not diluted by them.

Check your agreement for which one applies.
