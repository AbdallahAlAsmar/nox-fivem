FROM node:20-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    git \
    lua5.4 \
    python3 \
    make \
    g++ \
    libssl3 \
    && rm -rf /var/lib/apt/lists/*

RUN npm install -g pnpm@9

WORKDIR /app

# Copy workspace files
COPY pnpm-workspace.yaml ./
COPY package.json pnpm-lock.yaml ./
COPY packages/ ./packages/
COPY apps/orchestrator/ ./apps/orchestrator/
COPY apps/cloud-worker/sandbox/cfxlua_harness.lua /opt/noxes/cfxlua_harness.lua
COPY apps/cloud-worker/selene.toml /etc/noxes/selene.toml
COPY apps/cloud-worker/fivem.yml /etc/noxes/fivem.yml

# Install ALL deps
RUN pnpm install --frozen-lockfile

# Generate Prisma client for Linux binary
RUN cd packages/db && npx prisma generate --schema=./prisma/schema.prisma

EXPOSE 3001

CMD ["pnpm", "--filter", "@fivem-ai/orchestrator", "exec", "tsx", "src/index.ts"]
