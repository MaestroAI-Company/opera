//pins the hub client release for android, ios and web

import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ASSETS = [
  'sampler-hub-client-arm64-v8a.so',
  'sampler_hub_client.kt',
  'sampler-hub-client-web.js',
  'sampler-hub-client-web.wasm',
  'sampler-hub-client-ios.xcframework.zip',
  'sampler_hub_client.swift',
  'sampler_hub_clientFFI.h',
];

const version = process.argv[2];
if (!/^v\d+\.\d+\.\d+(-beta\.\d+)?$/.test(version ?? '')) {
  console.error('usage: node scripts/pin-hub-client.mjs v0.2.0 (or v0.2.0-beta.1)');
  process.exit(1);
}
if (version.includes('-')) {
  console.warn(`warning: pinning beta sampler hub release ${version}, do not ship a stable opera release with it`);
}

const url = `https://github.com/MaestroAI-Company/Sampler-Hub/releases/download/${version}/SHA256SUMS`;
const response = await fetch(url);
if (!response.ok) throw new Error(`cannot download ${url}: ${response.status}`);

//sha256sum lines are hash then file
const sums = Object.fromEntries(
  (await response.text())
    .trim()
    .split('\n')
    .map((line) => line.trim().split(/\s+\*?/).reverse()),
);
const sha256 = Object.fromEntries(ASSETS.map((asset) => [asset, sums[asset]]));
const missing = ASSETS.filter((asset) => !sha256[asset]);
if (missing.length) throw new Error(`${version} has no ${missing.join(', ')}`);

const root = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
writeFileSync(join(root, 'sampler-hub-client.json'), JSON.stringify({ version, sha256 }, null, 2) + '\n');
//desktop builds the same release
const manifest = join(root, 'src-tauri', 'Cargo.toml');
writeFileSync(
  manifest,
  readFileSync(manifest, 'utf8').replace(/sampler-hub", tag = "v[^"]+"/g, `sampler-hub", tag = "${version}"`),
);
console.log(`pinned sampler hub client ${version}, run cargo update -p sampler-hub in src-tauri`);
