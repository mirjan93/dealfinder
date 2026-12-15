import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'nd-lock-'));
for (const k of ['APP_USER', 'APP_PASSWORD', 'APP_USERS']) delete process.env[k];
process.env.RENDER = 'true';
const { app } = await import('../app.js');
const server = app.listen(0, '127.0.0.1');
await new Promise(r => server.once('listening', r));
after(() => server.close());

test('online with no accounts set, the site stays locked', async () => {
  const r = await fetch(`http://127.0.0.1:${server.address().port}/api/checks`);
  assert.equal(r.status, 503);
  assert.match(await r.text(), /set APP_USER and APP_PASSWORD/);
  assert.equal((await fetch(`http://127.0.0.1:${server.address().port}/healthz`)).status, 200);
});
