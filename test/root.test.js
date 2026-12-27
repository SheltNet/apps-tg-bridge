const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const REQUIRED_ENV = {
  API_URL: 'https://api.example.test',
  SUB_URL: 'https://sub.example.test',
  API_KEY: 'test-api-key',
  BOT_TOKEN: 'test-bot-token',
  HTTP_PORT: '0',
};

function setRequiredEnv() {
  for (const [key, value] of Object.entries(REQUIRED_ENV)) {
    process.env[key] = value;
  }
}

function loadServerModule() {
  const modulePath = require.resolve('../dist/index.js');
  delete require.cache[modulePath];
  return require(modulePath);
}

async function listenOnRandomPort(app) {
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const {port} = server.address();
  return {server, port};
}

function makeTempAppConfig(config) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'apps-tg-bridge-'));
  const file = path.join(dir, 'app-config.json');
  fs.writeFileSync(file, JSON.stringify(config));
  return file;
}

function patchInitDataNode(overrides = {}) {
  const mod = require('@tma.js/init-data-node');
  const original = {
    validate: mod.validate,
    parse: mod.parse,
  };

  if (overrides.validate) mod.validate = overrides.validate;
  if (overrides.parse) mod.parse = overrides.parse;

  return () => {
    mod.validate = original.validate;
    mod.parse = original.parse;
  };
}

test('GET / serves bootstrapped fallback state', async () => {
  setRequiredEnv();
  const {createApp} = loadServerModule();
  const configPath = makeTempAppConfig({
    branding: {name: 'Demo'},
    platforms: {},
    platformKeys: [],
    currentPlatform: null,
    loading: false,
    locale: 'en',
    translations: {},
    supportedLocales: ['en'],
    defaultLocale: 'en',
  });

  const app = createApp({
    configPath,
    mainPageHtml: '<html><body><!--STATE--></body></html>',
    redirectHtml: '<html><body>redirect</body></html>',
    staticRoots: [],
  });

  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const {port} = server.address();

  let response;
  try {
    response = await fetch(`http://127.0.0.1:${port}/`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }

  assert.equal(response.status, 200);
  const body = await response.text();
  assert.match(body, /__STATE__/);
  assert.match(body, /"platforms":\{\}/);
});

test('GET / returns 500 when config is missing', async () => {
  setRequiredEnv();
  const {createApp} = loadServerModule();

  const app = createApp({
    configPath: path.join(os.tmpdir(), 'missing-app-config.json'),
    mainPageHtml: '<html><body><!--STATE--></body></html>',
    redirectHtml: '<html><body>redirect</body></html>',
    staticRoots: [],
  });

  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const {port} = server.address();

  try {
    const response = await fetch(`http://127.0.0.1:${port}/`);
    assert.equal(response.status, 500);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('GET / returns 500 when config json is invalid', async () => {
  setRequiredEnv();
  const {createApp} = loadServerModule();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'apps-tg-bridge-'));
  const configPath = path.join(dir, 'app-config.json');
  fs.writeFileSync(configPath, '{not-json');

  const app = createApp({
    configPath,
    mainPageHtml: '<html><body><!--STATE--></body></html>',
    redirectHtml: '<html><body>redirect</body></html>',
    staticRoots: [],
  });

  const {server, port} = await listenOnRandomPort(app);

  try {
    const response = await fetch(`http://127.0.0.1:${port}/`);
    assert.equal(response.status, 500);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('GET /auth rejects missing auth header', async () => {
  setRequiredEnv();
  const {createApp} = loadServerModule();

  const app = createApp({
    mainPageHtml: '<html><body><!--STATE--></body></html>',
    redirectHtml: '<html><body>redirect</body></html>',
    staticRoots: [],
  });

  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const {port} = server.address();

  try {
    const response = await fetch(`http://127.0.0.1:${port}/auth`);
    assert.equal(response.status, 401);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('GET /auth returns init data for valid tma auth', async () => {
  setRequiredEnv();
  const restoreInitData = patchInitDataNode({
    validate: () => undefined,
    parse: () => ({user: {id: 777}}),
  });
  const {createApp} = loadServerModule();

  const app = createApp({
    mainPageHtml: '<html><body><!--STATE--></body></html>',
    redirectHtml: '<html><body>redirect</body></html>',
    staticRoots: [],
  });

  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const {port} = server.address();

  try {
    const response = await fetch(`http://127.0.0.1:${port}/auth`, {
      headers: {authorization: 'tma fake-token'},
    });

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {user: {id: 777}});
  } finally {
    await new Promise((resolve) => server.close(resolve));
    restoreInitData();
  }
});

test('GET /auth rejects malformed init data', async () => {
  setRequiredEnv();
  const {createApp} = loadServerModule();

  const app = createApp({
    mainPageHtml: '<html><body><!--STATE--></body></html>',
    redirectHtml: '<html><body>redirect</body></html>',
    staticRoots: [],
  });

  const {server, port} = await listenOnRandomPort(app);

  try {
    const response = await fetch(`http://127.0.0.1:${port}/auth`, {
      headers: {authorization: 'tma not-a-valid-init-data'},
    });

    assert.equal(response.status, 401);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('GET /auth rejects expired init data', async () => {
  setRequiredEnv();
  const {sign} = require('@tma.js/init-data-node');
  const {createApp} = loadServerModule();

  const app = createApp({
    mainPageHtml: '<html><body><!--STATE--></body></html>',
    redirectHtml: '<html><body>redirect</body></html>',
    staticRoots: [],
  });

  const {server, port} = await listenOnRandomPort(app);
  const expiredAuth = sign({user: {id: 777, first_name: 'Ada'}}, process.env.BOT_TOKEN, new Date(Date.now() - 1000 * 60 * 60 * 2));

  try {
    const response = await fetch(`http://127.0.0.1:${port}/auth`, {
      headers: {authorization: `tma ${expiredAuth}`},
    });

    assert.equal(response.status, 401);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('GET /info returns upstream user data', async () => {
  setRequiredEnv();
  const restoreInitData = patchInitDataNode({
    validate: () => undefined,
    parse: () => ({user: {id: 777}}),
  });
  const {createApp} = loadServerModule();

  const app = createApp({
    mainPageHtml: '<html><body><!--STATE--></body></html>',
    redirectHtml: '<html><body>redirect</body></html>',
    staticRoots: [],
    fetchImpl: async (url, config) => {
      assert.equal(url, 'https://api.example.test/users/tgId/777');
      assert.equal(config.headers['Authorization'], 'Bearer test-api-key');
      return {
        ok: true,
        json: async () => ({response: {id: 'sub-1'}}),
      };
    },
  });

  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const {port} = server.address();

  try {
    const response = await fetch(`http://127.0.0.1:${port}/info`, {
      headers: {authorization: 'tma fake-token'},
    });

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      user: {id: 'sub-1'},
      sub: 'https://sub.example.test/sub-1',
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    restoreInitData();
  }
});

test('GET /info returns 502 on upstream failure', async () => {
  setRequiredEnv();
  const restoreInitData = patchInitDataNode({
    validate: () => undefined,
    parse: () => ({user: {id: 777}}),
  });
  const {createApp} = loadServerModule();

  const app = createApp({
    mainPageHtml: '<html><body><!--STATE--></body></html>',
    redirectHtml: '<html><body>redirect</body></html>',
    staticRoots: [],
    fetchImpl: async () => ({
      ok: false,
      json: async () => ({error: 'boom'}),
    }),
  });

  const {server, port} = await listenOnRandomPort(app);

  try {
    const response = await fetch(`http://127.0.0.1:${port}/info`, {
      headers: {authorization: 'tma fake-token'},
    });

    assert.equal(response.status, 502);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    restoreInitData();
  }
});

test('GET /info returns 502 on fetch error', async () => {
  setRequiredEnv();
  const restoreInitData = patchInitDataNode({
    validate: () => undefined,
    parse: () => ({user: {id: 777}}),
  });
  const {createApp} = loadServerModule();

  const app = createApp({
    mainPageHtml: '<html><body><!--STATE--></body></html>',
    redirectHtml: '<html><body>redirect</body></html>',
    staticRoots: [],
    fetchImpl: async () => {
      throw new Error('network down');
    },
  });

  const {server, port} = await listenOnRandomPort(app);

  try {
    const response = await fetch(`http://127.0.0.1:${port}/info`, {
      headers: {authorization: 'tma fake-token'},
    });

    assert.equal(response.status, 502);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    restoreInitData();
  }
});

test('GET /redirect serves template content', async () => {
  setRequiredEnv();
  const {createApp} = loadServerModule();

  const app = createApp({
    mainPageHtml: '<html><body><!--STATE--></body></html>',
    redirectHtml: '<html><body>redirect-ok</body></html>',
    staticRoots: [],
  });

  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const {port} = server.address();

  try {
    const response = await fetch(`http://127.0.0.1:${port}/redirect`);
    assert.equal(response.status, 200);
    assert.match(await response.text(), /redirect-ok/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
