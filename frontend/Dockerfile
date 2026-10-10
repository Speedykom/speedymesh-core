FROM node:22-alpine AS deps

# Check https://github.com/nodejs/docker-node/tree/b4117f9333da4138b03a546ec926ef50a31506c3#nodealpine to understand why libc6-compat might be needed.
RUN apk add --no-cache libc6-compat

WORKDIR /frontend

COPY package.json package-lock.json ./

# The npm cache lives in the shared buildkitd, so a lockfile change only
# downloads the packages that changed instead of all of them.
RUN --mount=type=cache,id=speedymesh-frontend-npm,target=/root/.npm \
    npm ci --prefer-offline --no-audit --no-fund

# Production-only node_modules
FROM node:22-alpine AS prod-deps

RUN apk add --no-cache libc6-compat

WORKDIR /frontend

COPY package.json package-lock.json ./

RUN --mount=type=cache,id=speedymesh-frontend-npm,target=/root/.npm \
    npm ci --omit=dev --prefer-offline --no-audit --no-fund

# Rebuild the source code only when needed
FROM node:22-alpine AS builder

WORKDIR /frontend

COPY . .
COPY --from=deps /frontend/node_modules ./node_modules

# No NEXT_PUBLIC_* build args: every deployment's public configuration is
# read at runtime (src/common/config/public-env.ts), so one image per commit
# serves them all.
# `COPY . .` above changes on every commit, so this step always reruns; the
# cache mount keeps Next's compiler cache between builds so it starts warm.
# It also keeps .next/cache out of the image (the runner stage copies .next).
# Locked: two builds writing one webpack cache at once could corrupt it.
RUN --mount=type=cache,id=speedymesh-frontend-next,target=/frontend/.next/cache,sharing=locked \
    npm run build --loglevel verbose

# Production image, copy all the files and run next
FROM node:22-alpine AS runner

RUN su root && apk add gettext

WORKDIR /frontend

ENV NODE_ENV production

COPY --from=builder /frontend/public ./public
COPY --from=builder /frontend/.next ./.next
COPY --from=prod-deps /frontend/node_modules ./node_modules
COPY --from=builder /frontend/package.json ./package.json
COPY --from=builder /frontend/next.config.js ./next.config.js

RUN addgroup -g 1001 -S nodejs
RUN adduser -S nextjs -u 1001
RUN chown -R nextjs:nodejs /frontend/.next

EXPOSE 3000

CMD npm run start

# Dev image, copy all the files and run next
FROM node:22-alpine AS dev

RUN su root && apk add gettext

WORKDIR /frontend

ENV NODE_ENV development
COPY --from=builder /frontend ./

EXPOSE 3000

CMD npm run dev

# Storybook image
FROM node:22-alpine AS storybook

RUN apk add --no-cache libc6-compat

WORKDIR /frontend

COPY package.json package-lock.json ./

RUN npm ci

COPY . .

EXPOSE 6006

CMD npm run storybook -- --ci -h 0.0.0.0
