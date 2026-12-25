# syntax=docker/dockerfile:1.10
ARG PNPM_VERSION=10.33.2
FROM node:24-bookworm-slim AS build

ARG PNPM_VERSION
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable && corepack prepare pnpm@${PNPM_VERSION} --activate

WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json .npmrc ./
COPY apps/api/package.json apps/api/package.json
COPY apps/client/package.json apps/client/package.json
COPY packages/contracts/package.json packages/contracts/package.json
COPY packages/mcp-views/package.json packages/mcp-views/package.json
COPY packages/tracker/package.json packages/tracker/package.json
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store,sharing=locked \
    --mount=type=secret,id=NODE_AUTH_TOKEN,env=NODE_AUTH_TOKEN \
    pnpm install --frozen-lockfile

COPY apps/api apps/api
COPY apps/client apps/client
COPY packages/contracts packages/contracts
COPY packages/mcp-views packages/mcp-views
COPY packages/tracker packages/tracker
RUN --mount=type=secret,id=NODE_AUTH_TOKEN,env=NODE_AUTH_TOKEN \
    pnpm --filter @mimorii/contracts build \
    && pnpm --filter @mimorii/mcp-views build \
    && pnpm --filter @mimorii/tracker build \
    && pnpm --filter @mimorii/api build \
    && pnpm --filter @mimorii/client build \
    && pnpm --filter @mimorii/api --prod deploy /prod/mimorii

FROM node:24-bookworm-slim AS runtime

RUN apt-get update \
    && apt-get install --no-install-recommends --yes iputils-ping \
    && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production
ENV MIMORII_API_PORT=4310
ENV MIMORII_CLIENT_DIST=/app/client
ENV MIMORII_DATA_DIR=/var/lib/mimorii

WORKDIR /app
COPY --from=build --chown=node:node /prod/mimorii ./
COPY --from=build --chown=node:node /app/apps/client/dist ./client
RUN mkdir -p /var/lib/mimorii && chown node:node /var/lib/mimorii

EXPOSE 4310
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "--eval", "fetch('http://127.0.0.1:4310/api/health').then((response)=>process.exit(response.ok?0:1)).catch(()=>process.exit(1))"]
USER node
CMD ["node", "dist/main.js"]

FROM runtime AS release
COPY --chown=node:node THIRD_PARTY_NOTICES.md ./client/THIRD_PARTY_NOTICES.md
