# Krikbuzz Live API. Build from the repository root:
#   docker build -f apps/api/Dockerfile -t krikbuzz-api .
FROM node:20-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production

RUN apt-get update -y && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN npm ci --workspace=@krikbuzz/api --include-workspace-root --no-audit --no-fund

COPY apps/api apps/api
COPY packages/shared packages/shared
WORKDIR /app/apps/api
RUN npx prisma generate

EXPOSE 4000
# Apply committed migrations before serving. Seeding is a separate, idempotent step (npm run db:seed).
CMD ["sh", "-c", "npx prisma migrate deploy && npm start"]
