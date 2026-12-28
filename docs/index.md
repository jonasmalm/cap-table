# Cap table docs

A cap table shows who owns how much of a company. This app shows how it changes when you raise money, convert SAFEs or add options.

This is not legal advice. Your agreements may work differently from the app. Always check them.

## Contents

- [Convertibles and SAFEs](convertibles.md)
  - [YC SAFE](convertibles.md#yc-safe)
  - [How the price is set](convertibles.md#how-the-price-is-set)
  - [Pre-money and post-money caps](convertibles.md#pre-money-and-post-money-caps)
  - [Examples](convertibles.md#examples)
- [Priced rounds](priced-rounds.md)
  - [Pro-rata](priced-rounds.md#pro-rata)
  - [Why target and actual differ](priced-rounds.md#why-target-and-actual-differ)
  - [YC SAFE side letter](priced-rounds.md#yc-safe-pro-rata-side-letter)
- [Options](options.md)
  - [Before or after a conversion](options.md#before-or-after-a-conversion)
  - [Promised options](options.md#promised-options-term-specific-to-yc-safes)
- [Use with an AI agent](#use-with-an-ai-agent)

## How to use the app

A table is built from modules. Each module is one event, such as a round. The app calculates from left to right, so the order matters.

Drag modules in from the top bar. Drag a module by its header to move or remove it.

| Module | What it does | Link it to |
|---|---|---|
| Convertible | Money invested now that becomes shares later | A Conversion |
| YC SAFE | YC's standard SAFEs: post-money cap, discount, both, MFN or the old pre-money cap | A Conversion |
| Conversion | Turns convertibles and SAFEs into shares | A Priced round, or enter a valuation |
| Priced round | Sells new shares at a set price | – |
| New Options | Adds options to an option program | In automatic mode: the module where the target % should hold |
| Stock split | Multiplies all shares and options | – |
| Totals | Shows shares and ownership | – |

To link, click the round dot in the module, then click the module to link to. You can only link to modules further right.

[Open an example](examples/discount-20.captable) with a convertible, a conversion and a round. Examples open in a new tab and leave your own table alone.

## Key terms

**Shares** are owned today. **Options** are a right to buy shares later, usually for employees. An option program is often called an ESOP.

**Non-fully diluted (nfd)** counts shares only. **Fully diluted (fd)** counts shares and options.

**Capitalization** is the number of shares and options, so the same as fully diluted. Prices in the app are always based on it.

**Pre-money** is what the company is worth before the new money. **Post-money** is pre-money plus the new money.

```
post-money = pre-money + invested amount
  = 8m + 2m = 10m
ownership = invested amount / post-money
  = 2m / 10m = 20%
```

## Save and share

- **Your work stays in your browser.** Nothing is sent to a server. It survives a refresh.
- **File:** Save gives you a `.captable` file. Drop it on the page to open it.
- **Autosave:** Chrome and Edge on a computer can keep writing to the same file. Turn it on in the menu next to Save.
- **Link:** Copy sharable link puts the whole table in a link. Anyone with the link can see the table. They get their own copy, so their changes don't reach you.
- **App:** in Chrome and Edge, click Install in the address bar. The app works offline and opens `.captable` files.

## Use with an AI agent

An AI agent can make a cap table for you and give you a link, or change one that you share with it. Install the skill:

- **Claude Desktop and other apps:** [download the skill](https://captable.malm.foo/.well-known/agent-skills/cap-table.zip) and upload it in the app's settings for skills.
- **Claude Code, Codex and other CLI agents:** run this command.

```bash
npx skills add captable.malm.foo
```

Then ask for what you need, such as "model a 2m seed round at 8m pre-money with a 10% option pool". To change a table, paste its link.

The skill uses the same calculations as the app. What you tell the agent, including links, goes to the agent's provider.
