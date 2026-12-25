import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  DEFAULT_PASSKEY_ORIGIN,
  DEFAULT_PASSKEY_RP_ID,
  resolvePasskeyTarget,
  resolvePlatformPasskeyTarget,
} from '../src/services/hub/passkeyTarget.ts';

const DEFAULT_TARGET = {
  rpId: DEFAULT_PASSKEY_RP_ID,
  origin: DEFAULT_PASSKEY_ORIGIN,
  baseUrl: DEFAULT_PASSKEY_ORIGIN,
};

test('resolvePasskeyTarget resolves valid configured URLs and normalizes output', () => {
  assert.deepEqual(resolvePasskeyTarget('opera.alice.fr'), {
    rpId: 'opera.alice.fr',
    origin: 'https://opera.alice.fr',
    baseUrl: 'https://opera.alice.fr',
  });

  assert.deepEqual(resolvePasskeyTarget('https://opera.alice.fr/app/'), {
    rpId: 'opera.alice.fr',
    origin: 'https://opera.alice.fr',
    baseUrl: 'https://opera.alice.fr/app',
  });

  assert.deepEqual(resolvePasskeyTarget('https://opera.alice.fr/app/?foo=1#bar'), {
    rpId: 'opera.alice.fr',
    origin: 'https://opera.alice.fr',
    baseUrl: 'https://opera.alice.fr/app',
  });

  assert.deepEqual(resolvePasskeyTarget('  HTTPS://OPERA.ALICE.FR/  '), {
    rpId: 'opera.alice.fr',
    origin: 'https://opera.alice.fr',
    baseUrl: 'https://opera.alice.fr',
  });
});

test('resolvePasskeyTarget rejects invalid or non-HTTPS URLs and falls back to default', () => {
  const rejected = [
    undefined,
    null,
    '',
    '   ',
    'http://opera.alice.fr',
    'https://192.168.1.5',
    'https://[::1]',
    'https://localhost',
    'https://intranet',
    'intranet',
    'javascript:alert(1)',
    'https://bad host.example',
    'https://',
    'not a valid url://',
  ];

  for (const input of rejected) {
    assert.deepEqual(resolvePasskeyTarget(input), DEFAULT_TARGET, `expected default for ${String(input)}`);
  }
});

test('resolvePlatformPasskeyTarget resolves target per platform', () => {
  assert.deepEqual(
    resolvePlatformPasskeyTarget({
      platform: 'web',
      isTauri: false,
      windowHostname: 'web.alice.fr',
      windowOrigin: 'https://web.alice.fr',
      configuredUrl: 'https://other.example.com',
    }),
    {
      rpId: 'web.alice.fr',
      origin: 'https://web.alice.fr',
      baseUrl: 'https://web.alice.fr',
    },
  );

  assert.deepEqual(
    resolvePlatformPasskeyTarget({
      platform: 'web',
      isTauri: true,
      windowHostname: 'localhost',
      windowOrigin: 'http://localhost:8081',
      configuredUrl: 'https://opera.alice.fr',
    }),
    {
      rpId: 'localhost',
      origin: 'http://localhost:8081',
      baseUrl: 'http://localhost:8081',
    },
  );

  assert.deepEqual(
    resolvePlatformPasskeyTarget({
      platform: 'web',
      isTauri: true,
      windowHostname: 'tauri.localhost',
      windowOrigin: 'https://tauri.localhost',
      configuredUrl: 'https://opera.alice.fr/hub/',
    }),
    {
      rpId: 'opera.alice.fr',
      origin: 'https://opera.alice.fr',
      baseUrl: 'https://opera.alice.fr/hub',
    },
  );

  assert.deepEqual(
    resolvePlatformPasskeyTarget({
      platform: 'android',
      isTauri: false,
      configuredUrl: 'opera.alice.fr',
    }),
    {
      rpId: 'opera.alice.fr',
      origin: 'https://opera.alice.fr',
      baseUrl: 'https://opera.alice.fr',
    },
  );

  assert.deepEqual(
    resolvePlatformPasskeyTarget({
      platform: 'ios',
      isTauri: false,
      configuredUrl: 'https://opera.alice.fr',
    }),
    DEFAULT_TARGET,
  );
});

test('static wiring connects PasskeyService to Settings and passkeyTarget', () => {
  const root = path.resolve(import.meta.dirname, '..');
  const passkeyService = fs.readFileSync(path.join(root, 'src/services/hub/PasskeyService.ts'), 'utf8');

  assert.match(passkeyService, /import\s+\{\s*Settings\s*\}\s+from\s+['"]\.\.\/settings\/SettingsService['"]/);
  assert.match(passkeyService, /resolvePlatformPasskeyTarget/);
  assert.match(passkeyService, /Settings\.getCached\(\)\.operaInstanceUrl/);
});
