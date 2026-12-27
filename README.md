# SheltNet Apps Telegram Bridge

Telegram Mini App bridge connecting the SheltNet subscription page with the backend API.

## Features

- Telegram Mini App authentication
- User and subscription information
- Configurable application catalog
- Subscription page integration

## Stack

TypeScript, Node.js, Express, Telegram Mini Apps, Docker.

## Getting Started

Requires Node.js 22+ and npm.

```bash
git submodule update --init --recursive

cp .env.example .env
mkdir -p data
cp app-config.example.json data/app-config.json
```

Configure `.env` and `data/app-config.json`.

```bash
npm ci
npm run build
npm start
```

## Testing

```bash
npm test
```

## Docker

```bash
docker build -t shelt-apps-tg-bridge .

docker run --rm \
  --env-file .env \
  -p 3000:3000 \
  -v "$PWD/data:/app/data:ro" \
  shelt-apps-tg-bridge
```

## License

[SheltNet Personal Use License 1.0](LICENSE).
