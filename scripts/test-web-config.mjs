import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  createRuntimeConfigLoader,
  normalizeInstanceUrl,
  parseRuntimeConfig,
  resolveGoogleWebClientId,
  resolveOperaShareInstanceUrl,
  resolveSharePasteHost,
} from '../src/services/runtimeConfigParser.ts';

const DEFAULT_PASTE_HOST = 'https://privatebin.net/';
const DEFAULT_OPERA_URL = 'https://chat.maestroai.company/';
const FALLBACK_CLIENT_ID = 'fallback-web-client.apps.googleusercontent.com';

test('normalizeInstanceUrl normalizes valid URLs and rejects invalid values', () => {
  const cases = [
    ['paste.example.com', 'https://paste.example.com/'],
    ['  https://paste.example.com/bin  ', 'https://paste.example.com/bin/'],
    ['http://localhost:8080', 'http://localhost:8080/'],
    ['', 'FALLBACK'],
    ['   ', 'FALLBACK'],
    ['https://bad host.example', 'FALLBACK'],
    ['javascript:alert(1)', 'FALLBACK'],
    ['ftp://files.example.com', 'FALLBACK'],
    ['http://', 'FALLBACK'],
  ];

  for (const [input, expected] of cases) {
    assert.equal(normalizeInstanceUrl(input, 'FALLBACK'), expected);
  }
});

test('parseRuntimeConfig validates fields and tolerates invalid inputs', () => {
  for (const invalid of [null, undefined, 'str', 42, true, [], ['a']]) {
    assert.deepEqual(parseRuntimeConfig(invalid), {});
  }

  assert.deepEqual(
    parseRuntimeConfig({
      googleWebClientId: '  custom-client.apps.googleusercontent.com  ',
      shareInstanceUrl: 'paste.example.com',
    }),
    {
      googleWebClientId: 'custom-client.apps.googleusercontent.com',
      shareInstanceUrl: 'https://paste.example.com/',
    },
  );

  assert.deepEqual(
    parseRuntimeConfig({
      googleWebClientId: '   ',
      shareInstanceUrl: '',
    }),
    {},
  );

  //drop invalid url keep valid fields
  for (const badUrl of ['javascript:alert(1)', 'ftp://x', 'not a url', 'http://', 123]) {
    assert.deepEqual(
      parseRuntimeConfig({
        googleWebClientId: 'kept-client-id',
        shareInstanceUrl: badUrl,
      }),
      { googleWebClientId: 'kept-client-id' },
    );
  }
});

test('createRuntimeConfigLoader handles 404, invalid JSON, and network failure silently', async () => {
  const failureLoaders = [
    async () => new Response('Not Found', { status: 404 }),
    async () => new Response('{invalid-json', { status: 200, headers: { 'content-type': 'application/json' } }),
    async () => {
      throw new Error('network down');
    },
  ];

  for (const fetchFn of failureLoaders) {
    const loader = createRuntimeConfigLoader({
      isBrowserWeb: () => true,
      fetchFn,
    });
    await loader.loadRuntimeConfig();
    assert.deepEqual(loader.getRuntimeConfig(), {});
  }
});

test('createRuntimeConfigLoader aborts and resolves within bounded timeout', async () => {
  let aborted = false;
  const loader = createRuntimeConfigLoader({
    isBrowserWeb: () => true,
    timeoutMs: 25,
    fetchFn: (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          aborted = true;
          reject(new DOMException('Aborted', 'AbortError'));
        });
      }),
  });

  const startedAt = Date.now();
  await loader.loadRuntimeConfig();
  const elapsed = Date.now() - startedAt;

  assert.equal(aborted, true);
  assert.ok(elapsed < 500, `expected bounded abort time, got ${elapsed}ms`);
  assert.deepEqual(loader.getRuntimeConfig(), {});
});

test('createRuntimeConfigLoader deduplicates concurrent calls and caches valid config', async () => {
  let calls = 0;
  let observedInput = null;
  let observedCache = null;

  const loader = createRuntimeConfigLoader({
    isBrowserWeb: () => true,
    fetchFn: async (input, init) => {
      calls += 1;
      observedInput = input;
      observedCache = init?.cache ?? null;
      await new Promise((r) => setTimeout(r, 15));
      return new Response(
        JSON.stringify({
          googleWebClientId: 'runtime-client-id',
          shareInstanceUrl: 'bin.example.org',
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    },
  });

  await Promise.all([loader.loadRuntimeConfig(), loader.loadRuntimeConfig(), loader.loadRuntimeConfig()]);
  await loader.loadRuntimeConfig();

  assert.equal(calls, 1);
  assert.equal(observedInput, '/config.json');
  assert.equal(observedCache, 'no-store');
  assert.deepEqual(loader.getRuntimeConfig(), {
    googleWebClientId: 'runtime-client-id',
    shareInstanceUrl: 'https://bin.example.org/',
  });
});

test('createRuntimeConfigLoader skips fetch outside browser web', async () => {
  let calls = 0;
  const loader = createRuntimeConfigLoader({
    isBrowserWeb: () => false,
    fetchFn: async () => {
      calls += 1;
      return new Response('{}', { status: 200 });
    },
  });

  await loader.loadRuntimeConfig();
  assert.equal(calls, 0);
  assert.deepEqual(loader.getRuntimeConfig(), {});
});

test('resolveGoogleWebClientId prefers runtime override over fallback', () => {
  assert.equal(resolveGoogleWebClientId({ googleWebClientId: 'runtime-id' }, FALLBACK_CLIENT_ID), 'runtime-id');
  assert.equal(resolveGoogleWebClientId({}, FALLBACK_CLIENT_ID), FALLBACK_CLIENT_ID);
});

test('resolveSharePasteHost respects userSetting > runtimeConfig > DEFAULT_PASTE_HOST', () => {
  assert.equal(
    resolveSharePasteHost('user-bin.example.com', { shareInstanceUrl: 'https://runtime-bin.example.com/' }, DEFAULT_PASTE_HOST),
    'https://user-bin.example.com/',
  );
  assert.equal(
    resolveSharePasteHost('', { shareInstanceUrl: 'https://runtime-bin.example.com/' }, DEFAULT_PASTE_HOST),
    'https://runtime-bin.example.com/',
  );
  assert.equal(
    resolveSharePasteHost('invalid host', { shareInstanceUrl: 'http://localhost:8080/' }, DEFAULT_PASTE_HOST),
    'http://localhost:8080/',
  );
  assert.equal(resolveSharePasteHost('', {}, DEFAULT_PASTE_HOST), DEFAULT_PASTE_HOST);
});

test('resolveOperaShareInstanceUrl preserves 02-opera-instance-url precedence', () => {
  assert.equal(
    resolveOperaShareInstanceUrl('custom-opera.example.com', 'https://self.example.com/', DEFAULT_OPERA_URL),
    'https://custom-opera.example.com/',
  );
  assert.equal(
    resolveOperaShareInstanceUrl('', 'https://self.example.com/', DEFAULT_OPERA_URL),
    'https://self.example.com/',
  );
  assert.equal(
    resolveOperaShareInstanceUrl('', 'http://localhost:8081/', DEFAULT_OPERA_URL),
    DEFAULT_OPERA_URL,
  );
  assert.equal(resolveOperaShareInstanceUrl('', undefined, DEFAULT_OPERA_URL), DEFAULT_OPERA_URL);
});

test('static wiring preserves operaInstanceUrl and non-blocking runtime config loading', () => {
  const root = path.resolve(import.meta.dirname, '..');
  const shareService = fs.readFileSync(path.join(root, 'src/services/share/ShareService.ts'), 'utf8');
  const driveProvider = fs.readFileSync(path.join(root, 'src/services/cloud/GoogleDriveProvider.ts'), 'utf8');
  const layout = fs.readFileSync(path.join(root, 'src/app/_layout.tsx'), 'utf8');

  assert.match(shareService, /DEFAULT_OPERA_INSTANCE_URL/);
  assert.match(shareService, /export function resolveOperaInstanceUrl/);
  assert.match(shareService, /Settings\.getCached\(\)\.operaInstanceUrl/);
  assert.match(shareService, /await loadRuntimeConfig\(\)/);
  assert.match(driveProvider, /resolveGoogleWebClientId/);
  assert.match(driveProvider, /await loadRuntimeConfig\(\)/);
  assert.match(layout, /loadRuntimeConfig\(\)/);
  assert.doesNotMatch(layout, /await\s+loadRuntimeConfig\(\)/);
});
