# Cap Table Simulator

A flexible, modular app for modelling cap tables - for you or your agent. You can use the version live at **[captable.malm.foo](https://captable.malm.foo)** or host it yourself.

A priced round with a new option pool is easy to build in Excel (especially with a good template), but throwing in a convertible or two that convert in the round adds a lot of complexity and usually adds custom work on top of templates. This app allows you to quickly build complex cap table simulations.

- **Modular:** combine priced rounds, SAFEs, any custom convertible (pre/post-money, interest, floors etc), option pools and stock splits in any order.
- **Works with AI agents:** with the [agent skill](#agent-skill), your agent can build and edit complex, valid cap tables for you.
- **Private:** everything runs in your browser, and nothing is stored on a server. Save tables as files or share them as links that contain the whole table.

The [docs](docs/index.md) explain the modules and the calculations.

## Usage

### Hosted

Open [captable.malm.foo](https://captable.malm.foo). No account is needed.

In Chrome on a computer, you can also install it as an app (PWA): click **Install** in the address bar. The installed app works offline and can save changes to a local `.captable` file live as you make edits.

### Run it yourself

Requires Node.js 22.12 or later.

```bash
git clone https://github.com/jonasmalm/cap-table.git
cd cap-table
npm install
npm run build
npm start
```

Then open [localhost:3000](http://localhost:3000).

### Agent skill

The skill lets an agent create, check and edit cap tables, using the same calculations as the app.

- **CLI agents:** run `npx skills add captable.malm.foo`
- **Manually adding a skill .zip:** [download the skill](https://captable.malm.foo/.well-known/agent-skills/cap-table.zip) and upload to Claude Desktop / Codex etc

The agent creates a link you open or a .captable file, with nothing seen or stored by this app's backend.

## Correctness

The calculations are tested against the financing examples in Appendix II in [Y Combinator's Safe User Guide](https://bookface-static.ycombinator.com/assets/ycdc/SAFE%20User%20Guide-a47c6588327d73aa2799e61ed7c2cae9f1a0ee9acfa9c43b62039dc06e715832.pdf), covering post-money and pre-money SAFEs, option pool increases and pro-rata rights. I've also checked results by hand against Excel models from real rounds.

(This is not legal advice - some agreements, especially convertibles, have quirks which these calculations might miss. Check your terms !)

## Contributing

PRs are welcome :) For bugs and ideas, open an issue. If a calculation looks wrong, please attach an anonymized `.captable` file or share link.

```bash
npm run dev    # start the app locally
npm test       # run the tests
npm run lint   # check the code style
```

## License

[MIT](LICENSE) - would appreciate a shoutout if you use this in your product!
