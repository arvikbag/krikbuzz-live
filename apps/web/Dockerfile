# Krikbuzz Live web. Build from the repository root:
#   docker build -f apps/web/Dockerfile -t krikbuzz-web \
#     --build-arg API_INTERNAL_URL=http://api:4000 \
#     --build-arg NEXT_PUBLIC_WS_URL=https://api.example.com .
# Next.js bakes rewrites and NEXT_PUBLIC_* values in at BUILD time, so set these args for the target environment.
FROM node:20-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1

ARG API_INTERNAL_URL=http://localhost:4000
ARG NEXT_PUBLIC_WS_URL=http://localhost:4000
ENV API_INTERNAL_URL=$API_INTERNAL_URL \
    NEXT_PUBLIC_WS_URL=$NEXT_PUBLIC_WS_URL

COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/
COPY apps/api/package.json apps/api/
COPY packages/shared/package.json packages/shared/
RUN npm ci --workspace=@krikbuzz/web --include-workspace-root --no-audit --no-fund

COPY apps/web apps/web
COPY packages/shared packages/shared
RUN npm run build --workspace=@krikbuzz/web

WORKDIR /app/apps/web
EXPOSE 3000
CMD ["sh", "-c", "npx next start -p 3000 -H 0.0.0.0"]
