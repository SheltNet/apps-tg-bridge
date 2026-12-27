#!/usr/bin/env node

import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { setTimeout } from 'node:timers/promises';
import { sign } from '@tma.js/init-data-node';

const apiKey = 'test-api-key';
const botToken = 'test-bot-token';
const subUrl = 'https://sub.example.test';
const baseUrl = 'http://127.0.0.1:3000';

mkdirSync('data', { recursive: true });

writeFileSync('data/app-config.json', JSON.stringify({
  branding: { name: 'Docker Demo' },
  platforms: {},
  platformKeys: [],
  currentPlatform: null,
  loading: false,
  locale: 'en',
  translations: {},
  supportedLocales: ['en'],
  defaultLocale: 'en',
}));

const mockApi = createServer((req, res) => {
  if (
    req.url === '/users/tgId/777' &&
    req.headers['authorization'] === `Bearer ${apiKey}`
  ) {
    res.writeHead(200, {
      'content-type': 'application/json',
    });
    res.end(JSON.stringify({
      response: { id: 'sub-1' },
    }));
    return;
  }

  res.writeHead(404);
  res.end();
});

await new Promise((resolve, reject) => {
  mockApi.once('error', reject);
  mockApi.listen(0, '127.0.0.1', resolve);
});

const server = spawn(process.execPath, ['server/dist/index.js'], {
  stdio: 'inherit',
  env: {
    ...process.env,
    API_URL: `http://127.0.0.1:${mockApi.address().port}`,
    SUB_URL: subUrl,
    API_KEY: apiKey,
    BOT_TOKEN: botToken,
    HTTP_PORT: '3000',
  },
});

async function waitForReady() {
  for (let i = 0; i < 40; i++) {
    if (server.exitCode !== null) {
      throw new Error('Server exited unexpectedly');
    }

    try {
      const response = await fetch(baseUrl, {
        signal: AbortSignal.timeout(1000),
      });

      if (response.ok) return;
    } catch {
      // Retry
    }

    await setTimeout(250);
  }

  throw new Error('Server did not become ready');
}

try {
  await waitForReady();

  const authData = sign(
    { user: { id: 777, first_name: 'Ada' } },
    botToken,
    new Date(),
  );

  const headers = {
    authorization: `tma ${authData}`,
  };

  const root = await fetch(`${baseUrl}/`);
  assert.equal(root.status, 200);

  const html = await root.text();
  assert.match(html, /Docker Demo/);
  assert.match(html, /__STATE__/);
  console.log('GET / OK');

  const auth = await fetch(`${baseUrl}/auth`, { headers });
  assert.equal(auth.status, 200);
  assert.deepEqual((await auth.json()).user, {
    first_name: 'Ada',
    id: 777,
  });
  console.log('GET /auth OK');

  const info = await fetch(`${baseUrl}/info`, { headers });
  assert.equal(info.status, 200);
  assert.deepEqual(await info.json(), {
    user: { id: 'sub-1' },
    sub: `${subUrl}/sub-1`,
  });
  console.log('GET /info OK');

  const redirect = await fetch(`${baseUrl}/redirect`);
  assert.equal(redirect.status, 200);
  assert.match(await redirect.text(), /redirect/);
  console.log('GET /redirect OK');

  console.log('Docker smoke test passed');
} finally {
  server.kill();
  mockApi.closeAllConnections();
  mockApi.close();
}
