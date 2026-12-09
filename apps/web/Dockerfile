# The web app's image: the app built by Vite,
# served as static files by Caddy. Built from the root of the repository,
# since the app uses the shared module packages/core:
#   docker build -f apps/web/Dockerfile -t kingofthemine-web .
# The app talks to the game server at /api and to the chain at /rpc, on its
# own origin: the proxy in front routes both (deploy/king-of-the-mine.caddy).
FROM node:24-alpine AS build

WORKDIR /app
RUN corepack enable

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/core/package.json packages/core/
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile --filter @kingofthemine/web...

COPY packages/core packages/core
COPY apps/web apps/web
# The app's public/art is a link to the drawings at the root of the repository.
COPY art art

# The chain the app signs for (a wallet, the device's key) and where its pages are.
ARG VITE_CHAIN_ID=onyx-1
ARG VITE_GNOWEB_URL=https://onyx.testnets.gno.land
ENV VITE_CHAIN_ID=$VITE_CHAIN_ID VITE_GNOWEB_URL=$VITE_GNOWEB_URL
# The design mockups (public/mockups) are for choosing screens in development:
# the published site leaves them out.
RUN pnpm --filter @kingofthemine/web build && rm -rf apps/web/dist/mockups

FROM caddy:2-alpine
COPY --from=build /app/apps/web/dist /srv
# Plain HTTP inside the network: the proxy in front holds the certificate.
# The fonts of the sign-in email (public/email) load from the mail apps, on
# another origin: they need CORS.
RUN printf ':80 {\n\troot * /srv\n\tencode zstd gzip\n\theader /email/* Access-Control-Allow-Origin *\n\ttry_files {path} /index.html\n\tfile_server\n}\n' > /etc/caddy/Caddyfile
EXPOSE 80
