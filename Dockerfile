# Production image for the web app and the background worker (same image, different command).
# Build:  docker build -t d2c-growth .
# NOT yet built or run by the author: treat as a starting point and test it before relying on it.
FROM node:24-slim AS base
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*

FROM base AS deps
COPY package.json package-lock.json ./
COPY prisma ./prisma
COPY prisma7.config.ts ./
RUN npm ci

FROM deps AS build
COPY . .
RUN npx prisma generate && NODE_OPTIONS=--max-old-space-size=4096 npm run build

FROM base AS run
ENV NODE_ENV=production
COPY --from=build /app ./
EXPOSE 3000
# Applies any new database migrations, then starts the web server. The worker service overrides this with: npm run worker
CMD ["sh", "-c", "npx prisma migrate deploy && npm run start"]
