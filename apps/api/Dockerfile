FROM node:22-alpine

WORKDIR /app
RUN corepack enable

COPY package.json pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/core/package.json ./packages/core/
COPY apps/api/package.json ./apps/api/
COPY data ./data

RUN pnpm install --filter @twiggy/api... --prod=false

COPY packages/core ./packages/core
COPY apps/api ./apps/api

ENV NODE_ENV=production
EXPOSE 8787

CMD ["pnpm", "--filter", "@twiggy/api", "start"]
