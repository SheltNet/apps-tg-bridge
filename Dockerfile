# ---- build ----
FROM node:22.20.0-alpine AS build
WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY apps-page/package*.json ./webapp/
RUN cd webapp && npm ci

COPY . .
RUN npm run build:client
RUN npm run build:server

# ---- runtime ----
FROM node:22.20.0-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production \
    IS_DOCKER=true \
    HTTP_PORT=3000

COPY --from=build /app/webapp/dist ./dist
COPY --from=build /app/server/dist ./server/dist

COPY package*.json ./
RUN npm ci --omit=dev

EXPOSE $HTTP_PORT
CMD ["node", "server/dist/server.js"]