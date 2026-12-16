# King of the Mine

**A short, competitive economy game on Gno.land.** Mine gems, raid your rival, and defend by tapping the intruders out of your mine. After 3 or 5 minutes, the biggest hoard wins.

You can play without a wallet and without GNOT. Only cosmetics are sold, so nothing you buy helps you win. The results of ranked matches, the Elo ratings, the rankings and the player names are stored on the chain.

| | |
|---|---|
| ▶️ Play | https://beta.king-of-the-mine.com |
| 🎬 Demo video | https://youtu.be/hAiOf-3COdo |
| ⛓️ Realms on the mainnet | [game/v2](https://gno.land/r/nym-kingofthemine042/game/v2) (rankings by season and matches) · [players](https://gno.land/r/nym-kingofthemine042/players) · [shop/v1](https://gno.land/r/nym-kingofthemine042/shop/v1) · [campaign/v1](https://gno.land/r/nym-kingofthemine042/campaign/v1) |
| ⛓️ The same realms on Onyx (testnet) | [game/v2](https://onyx.testnets.gno.land/r/nym-kingofthemine042/game/v2) (rankings by season and matches) · [players](https://onyx.testnets.gno.land/r/nym-kingofthemine042/players) · [shop/v1](https://onyx.testnets.gno.land/r/nym-kingofthemine042/shop/v1) · [campaign/v1](https://onyx.testnets.gno.land/r/nym-kingofthemine042/campaign/v1) |

Built for the [Gnome Tavern hackathon](https://dorahacks.io/hackathon/gnome-tavern/detail) on Gno v1.8.0-rc.1.

---

## The game

- **1v1 or 2v2**, in matches of **3 or 5 minutes**.
- **Your score is the gems in your stock at the end.** In 2v2, a team's score is the sum of its two players' stocks.
- **Spending lowers your score.** Buildings, heroes and attacks all cost gems, so each purchase has to earn back its price before the clock runs out. A 3-minute match rewards rushing and raiding. A 5-minute match rewards building an economy.
- Everyone starts with 100 gems and a free **Burrow** that mines 1 gem per second.

### Mine

- Tap the crystal to mine, up to 6 taps a second.
- The **Pickaxe** makes each tap worth more.
- **Instinct** adds to each tap a share of what your buildings mine.

### Build

- **Mines:** Prospector, Mine Shaft, Crystal Forge, and the Deep Drill in 5-minute matches. Each extra copy of a building costs 15 % more than the last.
- **Defenses:** the Strongbox keeps part of your stock away from thieves. The Guard post chases intruders for you.
- **Milestones:** each copy of a mine produces ×2 once you own 10 copies, ×4 at 25 and ×8 at 50.
- **Paths:** reaching a milestone opens a fork with two paths. For example, Deep Veins makes your Prospectors mine more, and Cheap Picks makes them cost less.

### Hire heroes

Each player has a **Tavern** of six heroes and can hire up to three of them. Every hero has a passive bonus and an active ability:

| Hero | Style | Active ability |
|---|---|---|
| Foreman | Economy | **Overtime**: buildings mine ×2 for a few seconds |
| Engineer | Economy | **Automaton**: taps for you |
| Rat Tamer | Attack | **Pack**: a free wave of Rats |
| Pilferer | Attack | **Wallwalk**: your next Raid is free and ignores Strongboxes |
| Sentinel | Defense | **Return to Sender**: the next attack goes back to whoever launched it |
| Ferret Breeder | Defense | **Hunt**: clears every rat, thief and trap from your mine |

### Raid and guard

An attack's price grows with the attacker's production, so attacks stay worth using late in a match.

| Attack | What arrives in the target's mine | Effect |
|---|---|---|
| Rats | 6 rats | Each rat diverts part of the target's production to the attacker until it is chased |
| Raid | 5 thieves | The thieves grab gems and run for the bridge. Gems that cross it go to the attacker |
| Cave-in | 4 rocks | Stops the target's best building until every rock is cleared |
| Trap | 1 trap | Cuts the target's production: a lot for a short time, or a little for a long time |
| Quake (5 min) | 4 tremors | Halves what the target's buildings mine for a while |

**You defend by tapping the intruders where they are.** Taps come from the same budget as mining, so every tap spent on a rat is a tap that doesn't mine. Chasing a whole attack costs about as many gems as the attack itself cost, which makes defending a choice rather than a reflex.

### Play as a team (2v2)

- **Send** gems to your teammate at once, for a 20 % fee.
- Or send a **Convoy**: the fee is only 8 %, but the convoy takes time to arrive and the other team can **intercept** it.
- A **Fake convoy** carries nothing and costs about as much as an attack. It makes the other team guess which convoy is real.

The **Tunnel Troll** comes out twice a match. Players who beat it together share a chest of gems. If it survives, it takes gems from whoever hit it least.

### Pick a race

| Race | Style | Bonus | Drawback |
|---|---|---|---|
| Crystal Growers | Economy | Buildings mine 3 % more | Attacks cost 25 % more |
| Gem Slimes | Attack | Raids steal 50 % more, attacks land 30 % sooner, thieves reach the bridge 8 % sooner, the Quake costs 50 % less | — |
| Rock Golems | Defense | Strongboxes protect 20 % more, taps on intruders count 30 % more | — |
| Spark Wisps | Taps | Taps give 6.5 % more | Buildings cost 7 % more |

Races are chosen blind. The server keeps each choice secret until the lobby is full, so the last player to join can't pick a counter. The races were balanced with a simulator that plays thousands of matches between bots, using the real referee.

---

## Ways to play

- **Story:** 64 levels in 16 chapters, each one a match against a bot, with a goal and 1 to 3 stars. Some levels change the rules: a set race, taps turned off, a richer bot…
- **Bots:** play a match right away against Easy, Normal or Hard bots.
- **Find a player:** matchmaking for 1v1 and 2v2. If nobody joins within 30 seconds, bots fill the empty seats.
- **Friends:** invite a friend to a private match.

**Accounts.** A guest plays at once, with a key the browser creates. Signing in with an **email** (a magic link, no password) or an **Adena wallet** keeps your progress on every device and lets you enter the rankings.

**Ranked matches** are matches found by *Find a player* in which every player is signed in, at level 5 or more, and no seat is a bot. Only ranked matches change Elo and go on the chain. The Elo of the rankings goes by **season**: every player starts a season at 1000, and the rankings of the seasons gone stay on chain; the all-time Elo carries on across the seasons. Leaving a ranked match closes *Find a player* for 5 minutes.

**Progress:** experience and levels, unlockable races and avatars, daily challenges, medals, and nuggets that you earn by playing and spend on cosmetics. **Diamonds**, the premium currency, also buy only cosmetics. On the mainnet, a wallet pays diamond packs in GNOT with Adena; on the testnet, they come from a demo payment page that charges nothing.

**Help & support**, in the player's menu: pick what a ticket is about (bug, account, purchase, match, idea, other), write the message, and the game server keeps it and emails it to the team (`SUPPORT_EMAIL`), who answer by email. Nothing of it goes on the chain.

---

## How it uses Gno

**The game server referees the matches, and the chain keeps what has to last.** A move is a free HTTP request, not a transaction. When a ranked match ends, the server writes its result on the chain in **one transaction, which the server pays**. Players never pay gas to play.

| Package | Role |
|---|---|
| [`r/nym-kingofthemine042/players`](https://gno.land/r/nym-kingofthemine042/players) | Players: their addresses (up to 16 keys each), names, all-time Elo ratings, guest and verified marks. Deployed once, so it holds every function the game will need |
| [`r/nym-kingofthemine042/game/v2`](https://gno.land/r/nym-kingofthemine042/game/v2) | Results of ranked matches, Elo by season (every season's rankings and each player's seasons stay on chain) and the all-time Elo in `players`, rankings (1v1 and 2v2 of the season, level), experience and levels, avatars, and the gnoweb pages |
| [`r/nym-kingofthemine042/shop/v1`](https://gno.land/r/nym-kingofthemine042/shop/v1) | The premium catalogue, diamond balances and the items players own |
| [`r/nym-kingofthemine042/campaign/v1`](https://gno.land/r/nym-kingofthemine042/campaign/v1) | The story's chapters and levels |
| [`p/nym-kingofthemine042/elo/v1`](https://gno.land/p/nym-kingofthemine042/elo/v1) | Elo in integers: starts at 1000, K = 32, team average in 2v2 |
| [`p/nym-kingofthemine042/packed/v1`](https://gno.land/p/nym-kingofthemine042/packed/v1) | A sorted table stored in compact pages, which keeps the storage deposit of the rankings low |
| [`p/nym-kingofthemine042/art/v1`](https://gno.land/p/nym-kingofthemine042/art/v1) | The game's SVG art, shown on the realms' pages |
| [`p/nym-kingofthemine042/codec/v1`](https://gno.land/p/nym-kingofthemine042/codec/v1) | Helpers the realms share: id keys, numbers, and a JSON writer that escapes every string |
| [`p/nym-kingofthemine042/glossary/v1`](https://gno.land/p/nym-kingofthemine042/glossary/v1) | The names of the formats and races, as the realms' pages show them |

What to look at:

- **Proof of each match.** The server keeps a journal of every move it applies. When the match is settled, it publishes the journal's SHA-256 with the result, in the `MatchRecorded` event and in `ResultJSON`. Anyone can download the journal (`GET /matches/{id}/journal`), hash it, compare the hash with the chain, and replay the match with the referee, whose code is in this repository. **`make verify MATCH=<id>` does all of it**: it reads the result on chain, checks the journal's hash against it, replays every move from what the chain recorded (format, length, start, each seat's team and race), and compares the end, seat by seat. It trusts only the chain and this code:

  ```bash
  SERVER_URL=https://beta.king-of-the-mine.com/api RPC_URL=https://rpc.gno.land:443 make verify MATCH=12
  ```
- **`Render()` is a full interface.** The pages are a home page, `match/{id}`, `player/{id}`, `ranking` and `ranking?season={n}` for a season gone. They show podiums, player cards and SVG art stored on the chain, and use gnoweb's columns, buttons and alerts. Every name a player types goes through `p/nt/markdown/sanitize/v0`.
- **A free wallet sign-in.** Adena signs a message (tm2's sign-data format, no transaction, no fee) that names a game key of the device; the server checks it and lets the key play for the wallet. The wallet reaches the chain at its first ranked result, which the server pays. A wallet can also attach a key on chain with `AuthorizeKey` and revoke it with `RevokeKey`.
- **Gas is measured, not guessed.** The server has the node simulate each transaction (free), then asks for the gas used plus a margin.
- **Nothing personal goes on the chain:** no emails, IP addresses or payment ids.

### Read the chain from a terminal

```bash
RPC=https://rpc.gno.land:443     # the mainnet; https://rpc.onyx.testnets.gno.land:443 for Onyx, 127.0.0.1:26657 for the local chain
GAME=gno.land/r/nym-kingofthemine042/game/v2

gnokey query vm/qeval   -remote $RPC -data "$GAME.ResultCount()"
gnokey query vm/qeval   -remote $RPC -data "$GAME.ResultJSON(1)"          # one of the 20 latest results
gnokey query vm/qeval   -remote $RPC -data "$GAME.RankingJSON(0, 0, 10)"  # this season: 0: 1v1 Elo, 1: 2v2 Elo; 2: level
gnokey query vm/qeval   -remote $RPC -data "$GAME.SeasonJSON()"           # the season running, its start and end
gnokey query vm/qeval   -remote $RPC -data "$GAME.SeasonsJSON(1)"         # the seasons of player 1: rating and rank in each
gnokey query vm/qrender -remote $RPC -data "$GAME:ranking"                # the ranking page, as gnoweb shows it
```

---

## Architecture

```
 Web app (React, Three.js)                       Gno chain (mainnet, Onyx, or gnodev locally)
   │  moves over HTTP, in a signed session         ▲  one transaction per ranked match
   ▼                                               │  (RecordMatch, paid by the server)
 Game server (NestJS, Postgres) ───────────────────┘
   referee: apps/server/src/game                   reads rankings, cards, the shop and
   bots, matchmaking, results, accounts            the story levels with vm/qeval
```

The rules live in one place only, `apps/server/src/game/`. Production is computed on demand, without a scheduler: each move first resolves the match up to "now", then applies. The web app and the bots read the match view that the server sends, and draw the stocks between two reads without a copy of the rules.

```
gno/               the realms and packages (Gno)
apps/server/       the game server: referee, bots, matchmaking, results on chain, accounts, shop
apps/web/          the web app: React, Vite and a Three.js arena, built for phones too
packages/core/     shared TypeScript: game server client, Gno client, match types
art/               the SVG sources of the art
deploy/            production setup: Docker Compose, Caddy, deployment to Onyx and the mainnet
```

---

## Run it locally

You need **Node 22+**, **pnpm 10**, **Docker** (for Postgres) and **Go**, to build the Gno tools at v1.8.0-rc.1:

```bash
git clone --depth 1 --branch v1.8.0-rc.1 https://github.com/gnolang/gno.git .tools/gno
make -C .tools/gno install        # gno, gnokey and gnodev, in $(go env GOPATH)/bin
```

Then:

```bash
make install    # the JavaScript dependencies
make dev        # Postgres, the local chain, the game server and the web app
```

- The game: http://localhost:5173. For a second player on the same machine, use http://player2.localhost:5173.
- The chain's pages (gnoweb): http://localhost:8888/r/nym-kingofthemine042/game/v2

Locally, the server signs with gnodev's public test key. That key is the realms' admin on gnodev, so the server adds the shop catalogue and the story levels at start. Email sign-in links appear in the app instead of being sent. `make` lists every command.

| Command | What it does |
|---|---|
| `make test` | Every test: game server (on Postgres too), core and Gno |
| `make typecheck` | Type-checks the server, the web app and core |
| `make lint-gno` | Lints the Gno code and checks its format |
| `make sim ARGS="story 40"` | Runs the balance simulator: bots playing with the real referee |
| `make verify MATCH=12` | Replays a ranked match from its published journal and checks it against the result on chain |

To put it online (the realms on Onyx or the mainnet, the server and the site on a server of yours), follow [deploy/README.md](deploy/README.md).

---

## License and credits

The code is under the [Apache License 2.0](LICENSE). The art in `art/` is under [CC BY-NC 4.0](art/LICENSE).

Third-party components:

| Component | License |
|---|---|
| React, React DOM | MIT |
| Three.js | MIT |
| Vite | MIT |
| Fredoka and Lilita One fonts, via Fontsource | SIL Open Font License 1.1 |
| buffer | MIT |
| NestJS (`@nestjs/common`, `@nestjs/core`, `@nestjs/platform-express`), with Express | MIT |
| `reflect-metadata`, RxJS (needed by NestJS) | Apache-2.0 |
| node-postgres (`pg`) | MIT |
| CosmJS (`@cosmjs/crypto`, `@cosmjs/amino`) | Apache-2.0 |
| `@gnolang/gno-js-client`, `@gnolang/tm2-js-client` | Apache-2.0 |
| Gno packages `p/nt/bptree/v0`, `p/nt/markdown/sanitize/v0` (imported on chain), and `p/nt/uassert/v0` and `p/nt/testutils/v0` (in tests) | GNO Network General Public License |

The race portraits are cut from a picture made with an image generator.

King of the Mine is an independent project. It has no official link with Gno.land or NewTendermint.
