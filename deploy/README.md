# Deploying King of the Mine

King of the Mine runs in two places:

- **On Onyx**, the hackathon's testnet: the realms that keep the results, the ratings, the names, the shop and the story.
- **On a server**: Postgres, the game server (the referee) and the web app, in Docker, behind a Caddy that already serves other sites and holds the certificates. The site goes through Cloudflare.

Deploy from a commit, never from a work tree: the realms on Onyx and the server must come from the same code.

## 1. Two keys and their GNOT (your computer)

```bash
gnokey add kingofthemine-admin    # the admin key: write its seed phrase down, offline
gnokey add kingofthemine-server   # the game server key: its seed phrase goes in deploy/.env on the server
gnokey list                       # the g1… address of each
```

Ask GNOT on Onyx for both at https://faucet.gno.land: ~60 for the admin (the packages' storage), ~40 for the server (results, cards, shop).

## 2. The packages on Onyx (your computer)

```bash
git worktree add /tmp/kingofthemine-release HEAD
cd /tmp/kingofthemine-release
deploy/onyx-deploy.sh kingofthemine-admin
```

It asks the admin key's password once and checks it on your computer, then registers `nym-kingofthemine042` and adds the nine packages in order, each signed by the admin key. When Onyx does not answer, it tries again by itself. It sends the nine packages at once, then waits for Onyx's gpao oracle to activate them (https://gpas.onyx.testnets.gno.land): gpao enables a package once its imports are active. When that takes more than 5 minutes the script stops; the packages stay sent and activate by themselves when gpao runs. Running it again shows where they are, without sending a package twice.

## 3. The admin setup (your computer, in the repository)

Makes the server key the server of `r/players`, and adds the shop's packs and items and the story's levels. The admin key never goes on the server.

```bash
read -rs ADMIN_MNEMONIC && export ADMIN_MNEMONIC    # paste the admin seed phrase, then Enter
SERVER_ADDRESS=g1… pnpm --filter @kingofthemine/server exec tsx src/adminSetup.ts
unset ADMIN_MNEMONIC
```

## 4. The server

Send the commit (not the work tree):

```bash
git archive --format=tar.gz HEAD | ssh <server> 'mkdir -p /root/projects/king-of-the-mine && tar -xz -C /root/projects/king-of-the-mine'
```

Then on the server:

```bash
cd /root/projects/king-of-the-mine/deploy
cp .env.example .env && chmod 600 .env
openssl rand -hex 24        # the Postgres password
nano .env                   # DOMAIN, POSTGRES_PASSWORD, SERVER_MNEMONIC, MAILJET_API_KEY, MAILJET_SECRET_KEY and MAIL_FROM for email sign-in, and SUPPORT_EMAIL for support tickets
docker compose up -d --build
docker compose logs -f server
```

The log says `server g1… on :8787` and `chain https://rpc.onyx…: results go to …`. A warning about the server key means step 3 is not done.

## 5. The address

The game is at https://beta.king-of-the-mine.com.

1. In Cloudflare, for `king-of-the-mine.com`: add a DNS record `A`, name `beta`, the server's IP, **proxied**. Under SSL/TLS, set the mode to **Full (strict)** and create an origin certificate for `king-of-the-mine.com` and `*.king-of-the-mine.com`.
2. On the server, put that certificate in the proxy's `certs/` folder as `king-of-the-mine.com.pem` and its key as `king-of-the-mine.com.key`.
3. In the Caddy of the server, add the site and reload it. The other sites keep running.

```bash
cp /root/projects/king-of-the-mine/deploy/king-of-the-mine.caddy /root/projects/proxy/sites/
docker exec caddy caddy validate --config /etc/caddy/Caddyfile
docker exec caddy caddy reload --config /etc/caddy/Caddyfile
```

Caddy routes `/api` to the game server and the rest to the web app, whose own Caddy relays `/rpc` to the chain of `RPC_URL` (`apps/web/Caddyfile`). It passes Cloudflare's `CF-Connecting-IP` to the server as the client's address (`TRUST_PROXY=1`).

## 6. Backups

Postgres holds what the chain does not: accounts, experience, nuggets, challenges, friends. Save it every night:

```bash
(crontab -l 2>/dev/null; echo "30 3 * * * /root/projects/king-of-the-mine/deploy/backup.sh") | crontab -
```

## Updating

```bash
git archive --format=tar.gz HEAD | ssh <server> 'tar -xz -C /root/projects/king-of-the-mine'
ssh <server> 'cd /root/projects/king-of-the-mine/deploy && docker compose up -d --build'
```

A change to a realm needs a new version of its path (`game/v2`…), deployed in step 2.

## Moving to another chain (the mainnet)

The packages go on the mainnet with the same admin key as on the testnet. The mainnet has no faucet: measured on Onyx on 14 December, the nine packages and their data (the shop's items, the story's levels) hold ~54 GNOT of storage deposit, so the admin key needs ~60 GNOT with the fees. The server key pays the ranked results (~0.03 GNOT each): ~40 GNOT is ample to start.

1. **Once, while the game is still on the testnet**: update the server (Updating, above) and copy `deploy/king-of-the-mine.caddy` into the proxy again, then reload Caddy (step 5). The proxy now sends `/rpc` to the web app, which relays it to the chain of `.env`. The server's log says `postgres: the data is for chain onyx-1`.
2. **The packages** (your computer):

   ```bash
   git worktree add /tmp/kingofthemine-release HEAD
   cd /tmp/kingofthemine-release
   RPC=https://rpc.gno.land:443 CHAIN=gnoland-1 deploy/onyx-deploy.sh kingofthemine-admin
   ```

   Packages that pass the mainnet's checks are published by themselves (https://gpas.gno.land).
3. **The admin setup** (your computer, in the repository):

   ```bash
   read -rs ADMIN_MNEMONIC && export ADMIN_MNEMONIC
   RPC_URL=https://rpc.gno.land:443 SERVER_ADDRESS=g1… pnpm --filter @kingofthemine/server exec tsx src/adminSetup.ts
   unset ADMIN_MNEMONIC
   ```

4. **GNOT for the server key**, sent from a key that holds some.
5. **The switch** (on the server): in `deploy/.env`, set `RPC_URL=https://rpc.gno.land:443`, `CHAIN_ID=gnoland-1` and `GNOWEB_URL=https://gno.land`, then `docker compose up -d --build`. The web app is built again for the new chain.

At its start on the new chain, the server forgets what it learned from the old one: each chain counts its players from 1, so the old numbers would name other players. The email accounts bind again on the new chain with their next ranked result, every key keeps its progress (experience, nuggets, story, looks), and the experience goes to the new chain with the next result. Lost: the friend lists (kept by player number), the premium items and diamonds bought on the testnet, the first names and avatars saved on the testnet, and any result still waiting for the old chain. The log says `postgres: moved from chain onyx-1 to gnoland-1: …`, then `chain https://rpc.gno.land:443: results go to …`. The server sends nothing to a node of another chain than `CHAIN_ID`: a wrong pair in `.env` only delays the results, with a warning in the log.
