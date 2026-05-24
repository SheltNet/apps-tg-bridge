#!/usr/bin/env node

import {createServer} from 'node:http';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {sign} from '@tma.js/init-data-node';

const image = process.env.SMOKE_IMAGE || 'apps-tg-bridge:smoke';
const apiKey = process.env.SMOKE_API_KEY || 'test-api-key';
const botToken = process.env.SMOKE_BOT_TOKEN || 'test-bot-token';
const subUrl = process.env.SMOKE_SUB_URL || 'https://sub.example.test';
const containerName = `apps-tg-bridge-smoke-${Date.now()}`;

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    encoding: 'utf-8',
    stdio: ['ignore', 'pipe', 'pipe'],
    ...options,
  });

  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(' ')} failed\n${result.stderr || result.stdout}`);
  }

  return result.stdout.trim();
}

function cleanupContainer(name) {
  spawnSync('docker', ['rm', '-f', name], {stdio: 'ignore'});
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForReady(baseUrl) {
  for (let i = 0; i < 40; i++) {
    try {
      const response = await fetch(`${baseUrl}/`);
      if (response.status === 200) return;
    } catch {
      // retry
    }

    await wait(250);
  }

  throw new Error('container did not become ready');
}

async function main() {
  const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'apps-tg-bridge-smoke-'));
  const configPath = path.join(tmpDir, 'app-config.json');
  const baseUrl = 'http://127.0.0.1:3000';
  const mockApiServer = createServer((req, res) => {
    if (req.url === '/users/tgId/777' && req.headers['x-api-key'] === apiKey) {
      res.writeHead(200, {'content-type': 'application/json'});
      res.end(JSON.stringify({response: {id: 'sub-1'}}));
      return;
    }

    res.writeHead(404, {'content-type': 'application/json'});
    res.end(JSON.stringify({error: 'not found'}));
  });

  writeFileSync(configPath, JSON.stringify({
    branding: {name: 'Docker Demo'},
    platforms: {},
    platformKeys: [],
    currentPlatform: null,
    loading: false,
    locale: 'en',
    translations: {},
    supportedLocales: ['en'],
    defaultLocale: 'en',
  }, null, 2));

  await new Promise((resolve) => mockApiServer.listen(0, '0.0.0.0', resolve));
  const apiPort = mockApiServer.address().port;
  const authData = sign({user: {id: 777, first_name: 'Ada'}}, botToken, new Date());

  let containerStarted = false;
  try {
    run('docker', [
      'run', '-d', '--rm',
      '--name', containerName,
      '--add-host', 'host.docker.internal:host-gateway',
      '-p', '3000:3000',
      '-e', `API_URL=http://host.docker.internal:${apiPort}`,
      '-e', `SUB_URL=${subUrl}`,
      '-e', `API_KEY=${apiKey}`,
      '-e', `BOT_TOKEN=${botToken}`,
      '-e', 'HTTP_PORT=3000',
      '-v', `${configPath}:/app/data/app-config.json:ro`,
      image,
    ]);
    containerStarted = true;

    await waitForReady(baseUrl);

    const rootRes = await fetch(`${baseUrl}/`);
    const rootHtml = await rootRes.text();
    assert.equal(rootRes.status, 200);
    assert.match(rootHtml, /Docker Demo/);
    assert.match(rootHtml, /__STATE__/);

    const authRes = await fetch(`${baseUrl}/auth`, {
      headers: {authorization: `tma ${authData}`},
    });
    assert.equal(authRes.status, 200);
    const authJson = await authRes.json();
    assert.deepEqual(authJson.user, {first_name: 'Ada', id: 777});

    const infoRes = await fetch(`${baseUrl}/info`, {
      headers: {authorization: `tma ${authData}`},
    });
    assert.equal(infoRes.status, 200);
    const infoJson = await infoRes.json();
    assert.deepEqual(infoJson, {
      user: {id: 'sub-1'},
      sub: `${subUrl}/sub-1`,
    });

    const redirectRes = await fetch(`${baseUrl}/redirect`);
    const redirectHtml = await redirectRes.text();
    assert.equal(redirectRes.status, 200);
    assert.match(redirectHtml, /redirect/);

    console.log('docker smoke test passed');
  } catch (error) {
    console.error(error);

    if (containerStarted) {
      try {
        console.error(run('docker', ['logs', containerName]));
      } catch (logsError) {
        console.error(String(logsError));
      }
    }

    process.exitCode = 1;
  } finally {
    if (containerStarted) {
      cleanupContainer(containerName);
    }

    await new Promise((resolve) => mockApiServer.close(resolve));
    rmSync(tmpDir, {recursive: true, force: true});
  }
}

await main();
