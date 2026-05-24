# ---- build ----
FROM node:22-alpine AS build
WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY apps-page/package*.json ./apps-page/
RUN cd apps-page && npm ci

COPY . .
RUN cd apps-page && npm run build
RUN npm run build:server

# ---- runtime ----
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production \
    IS_DOCKER=true \
    HTTP_PORT=3000

COPY --from=build /app/apps-page/dist ./dist
COPY --from=build /app/dist ./server/dist

COPY package*.json ./
RUN npm ci --omit=dev

EXPOSE $HTTP_PORT
CMD ["node", "server/dist/index.js"]