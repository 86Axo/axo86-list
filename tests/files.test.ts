import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

// The Worker answers 404 for paths it does not know, so every folder of files has to bypass it
test('every public folder is served without the Worker', () => {
  const config = readFileSync('wrangler.jsonc', 'utf8'), online = JSON.parse(readFileSync('public/_routes.json', 'utf8')).exclude as string[];
  for (const d of readdirSync('public', { withFileTypes: true })) if (d.isDirectory()) {
    assert.ok(config.includes(`"!/${d.name}/*"`), d.name);
    assert.ok(online.includes(`/${d.name}/*`), `${d.name} on Pages`);
  }
});
