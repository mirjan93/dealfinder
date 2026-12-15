import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'nd-store-'));
const store = await import('../lib/store.js');

test('checks are saved per account, newest first', () => {
  const a = { id: store.newId(), createdAt: '2026-12-14T10:00:00Z', turns: [] };
  const b = { id: store.newId(), createdAt: '2026-12-15T10:00:00Z', turns: [] };
  store.saveCheck('Mirjan', a); store.saveCheck('Mirjan', b);
  assert.deepEqual(store.allChecks('Mirjan').map(c => c.id), [b.id, a.id]);
  assert.equal(store.allChecks('someone else').length, 0);
  assert.equal(store.getCheck('someone else', a.id), null);
});

test('saved checks survive a restart (read from disk)', () => {
  const dir = path.join(process.env.DATA_DIR, 'u');
  assert.ok(fs.readdirSync(dir).length >= 1);
});

test('odd ids cannot reach other files', () => {
  assert.equal(store.getCheck('Mirjan', '../../etc/passwd'), null);
  assert.equal(store.readFile('Mirjan', '../x'), null);
});

test('a check cut off by a restart is marked, not left spinning', () => {
  const c = { id: store.newId(), createdAt: new Date().toISOString(), turns: [{ brain: { status: 'working' } }] };
  store.saveCheck('Mirjan', c);
  store.markInterrupted('Mirjan');
  const t = store.getCheck('Mirjan', c.id).turns[0].brain;
  assert.equal(t.status, 'error');
});

test('delete removes the check', () => {
  const c = { id: store.newId(), createdAt: new Date().toISOString(), turns: [] };
  store.saveCheck('Mirjan', c);
  store.removeCheck('Mirjan', c.id);
  assert.equal(store.getCheck('Mirjan', c.id), null);
});
