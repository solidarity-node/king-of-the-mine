# The game server's image. Built from the root of
# the repository, since the server uses the shared module packages/core:
#   docker build -f apps/server/Dockerfile -t kingofthemine-server .
FROM node:24-alpine

WORKDIR /app
RUN corepack enable

# The workspace's manifests first, so that a change of code keeps the installed dependencies.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/core/package.json packages/core/
COPY apps/server/package.json apps/server/
RUN pnpm install --frozen-lockfile --filter @kingofthemine/server...

COPY packages/core packages/core
COPY apps/server apps/server

# The data folder holds the bots' keys, secrets kept out of the database: mount a volume there.
RUN mkdir -p apps/server/.data && chown node:node apps/server/.data
ENV NODE_ENV=production PORT=8787
EXPOSE 8787
USER node
CMD ["pnpm", "--filter", "@kingofthemine/server", "start"]
