FROM node:lts AS builder

WORKDIR /usr/src/app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:lts-slim

ENV NODE_ENV=production \
    IS_DOCKER=true \
    HTTP_PORT = 3000

EXPOSE $HTTP_PORT

WORKDIR /usr/src/app
COPY package*.json ./
RUN npm ci --production
COPY --from=builder /usr/src/app/dist ./dist
CMD [ "node", "dist/index.js" ]