# SheltNet Apps Telegram Bridge

Telegram Mini App bridge connecting the SheltNet subscription page with the backend API.

## Features

- Telegram Mini App authentication
- User and subscription information
- Configurable application catalog
- Subscription page integration

## Stack

TypeScript, Node.js, Express, Telegram Mini Apps, Docker.

## Configuration

```bash
cp .env.example .env
mkdir -p data
cp app-config.example.json data/app-config.json
```

Configure `.env` and `data/app-config.json`.

## Docker Compose

### Registry image

```bash
docker compose up -d --pull always
```

The image can be changed using the `IMAGE` environment variable.

### Local image

```bash
git submodule update --init --recursive

docker build -t apps-tg-bridge:local .

IMAGE=apps-tg-bridge:local docker compose up -d --pull never
```

### Logs

```bash
docker compose logs -f
```

## Local Development

Requires Node.js 22+ and npm.

```bash
git submodule update --init --recursive

npm ci
npm run build
npm start
```

## Testing

```bash
npm test

docker build -t apps-tg-bridge:smoke .
npm run smoke:test
```

## License

[SheltNet Personal Use License 1.0](LICENSE).
