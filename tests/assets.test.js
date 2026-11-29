import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ASSET_MANIFEST, getImage } from '../src/assets.js';

test('ASSET_MANIFEST points to existing files in public/', () => {
  const keys = Object.keys(ASSET_MANIFEST);
  assert.ok(keys.length > 0, 'Manifest should not be empty');

  for (const [key, relPath] of Object.entries(ASSET_MANIFEST)) {
    const cleanPath = relPath.replace(/^\.\//, '');
    const fullPath = path.resolve(process.cwd(), 'public', cleanPath);
    assert.ok(fs.existsSync(fullPath), `Missing asset file for "${key}": ${fullPath}`);
  }
});

test('getImage returns null when an asset has not been loaded', () => {
  assert.equal(getImage('ila/idle'), null);
  assert.equal(getImage('nonexistent/asset'), null);
});
