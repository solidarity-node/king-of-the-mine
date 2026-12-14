# King of the Mine: the project's commands. `make` lists them.
# Locally: `make install`, then `make dev` starts Postgres, the chain, the server and the web app.

SHELL := /bin/bash
GNODEV ?= $(HOME)/go/bin/gnodev
GNOBIN ?= $(HOME)/go/bin
COMPOSE := docker compose
REALMS := ./p/nym-kingofthemine042/codec/v1 ./p/nym-kingofthemine042/packed/v1 ./p/nym-kingofthemine042/glossary/v1 ./r/nym-kingofthemine042/players ./r/nym-kingofthemine042/game/v2 ./r/nym-kingofthemine042/shop/v1 \
	./r/nym-kingofthemine042/campaign/v1 ./p/nym-kingofthemine042/elo/v1 ./p/nym-kingofthemine042/art/v1
# The local database of docker-compose.yml; a hosted server sets its own.
export DATABASE_URL ?= postgres://kingofthemine:kingofthemine@localhost:$(or $(DB_PORT),5432)/kingofthemine

.DEFAULT_GOAL := help
.PHONY: help install dev chain server web db db-stop db-reset db-psql db-import test check test-server test-core test-web test-gno typecheck lint format lint-gno tlin sim story-check verify up down logs image

help: ## Lists the commands
	@grep -E '^[a-z-]+:.*## ' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  make %-12s %s\n", $$1, $$2}'

install: ## Installs the dependencies
	pnpm install

dev: db ## Starts Postgres, the chain, the server and the web app together
	$(MAKE) -j3 chain server web

chain: ## Starts the local chain (gnodev) with the realms
	cd gno && $(GNODEV) local -no-watch -empty-blocks -empty-blocks-interval 2 $(REALMS)

server: db ## Starts the game server on the local chain, with gnodev's test key
	DEV=1 pnpm --filter @kingofthemine/server dev

web: ## Starts the web app (Vite), on http://localhost:5173
	pnpm --filter @kingofthemine/web dev

db: ## Starts Postgres in Docker and waits until it answers
	$(COMPOSE) up -d --wait db

db-stop: ## Stops Postgres; its data stays in the Docker volume
	$(COMPOSE) stop db

db-reset: ## Deletes the local database and its volume, then starts an empty one
	$(COMPOSE) down --volumes
	$(MAKE) db

db-psql: ## Opens a SQL prompt on the local database
	$(COMPOSE) exec db psql -U kingofthemine kingofthemine

db-import: db ## Copies the server's former JSON files (apps/server/.data) into Postgres, once
	pnpm --filter @kingofthemine/server db:import

test: test-server test-core test-web test-gno ## Runs every test: server (on Postgres too), core, web app and Gno

check: typecheck lint test lint-gno ## Runs every check before a commit: types, lint, every test, Gno's lint (as the CI does)

test-server: db
	pnpm --filter @kingofthemine/server test

test-core:
	pnpm --filter @kingofthemine/core test

test-web:
	pnpm --filter @kingofthemine/web test

test-gno:
	cd gno && PATH="$(GNOBIN):$$PATH" gno test ./...

typecheck: ## Checks the TypeScript of the server, the web app and core
	pnpm --filter @kingofthemine/server typecheck
	pnpm --filter @kingofthemine/core typecheck
	pnpm --filter @kingofthemine/web typecheck

lint: ## Checks the format and the lint of the TypeScript and the CSS (Biome)
	pnpm lint

format: ## Formats the TypeScript and the CSS (Biome)
	pnpm format

lint-gno: ## Lints the Gno code and checks its format
	cd gno && PATH="$(GNOBIN):$$PATH" gno lint ./... && PATH="$(GNOBIN):$$PATH" gno fmt -diff ./...

# tlin from its main branch, September 2026: the v1.1.0 release (2024) predates
# Gno's versioned paths and crossing functions. Install it with
# go install github.com/gnolang/tlin/cmd/tlin@ac35e584a687
# It passes with no remark; it stays out of
# `make lint-gno` only because it is installed apart from Gno.
tlin: ## Runs tlin, Gno's extra linter, on the Gno code
	cd gno && $(GNOBIN)/tlin .

sim: ## Runs the balance simulator (make sim ARGS="story 40")
	pnpm --filter @kingofthemine/server sim $(ARGS)

story-check: ## Checks that every story level holds its floors (make story-check ARGS="40 13-16"); ~15 minutes for all
	pnpm --filter @kingofthemine/server sim story check $(ARGS)

verify: ## Replays a ranked match from its published journal and checks it against the chain (make verify MATCH=12; SERVER_URL, RPC_URL)
	pnpm --filter @kingofthemine/server verify $(MATCH)

image: ## Builds the server's Docker image
	docker build -f apps/server/Dockerfile -t kingofthemine-server .

up: ## Starts Postgres and the server in Docker; the chain stays on the host
	DEV=1 $(COMPOSE) --profile app up -d --build --wait

down: ## Stops what `make up` started; the data stays
	$(COMPOSE) --profile app down

logs: ## Follows the logs of the server in Docker
	$(COMPOSE) --profile app logs -f server
