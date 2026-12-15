import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadApp, ROOT_DIR } from '../tools/lib/appvm.mjs';

const fixturePath = path.join(ROOT_DIR, 'test/fixtures/widget-today/comprehensive.json');

test('widgetTodayStat matches the native fixture contract', () => {
  const fixture = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));
  const A = loadApp(['widgetTodayStat']);
  assert.equal(JSON.stringify(A.widgetTodayStat(fixture.data, fixture.today)), JSON.stringify(fixture.expected));
});

test('widgetSnapshotFor stamps the supplied local date and time', () => {
  const A = loadApp(['widgetSnapshotFor']);
  const fixture = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));
  const now = new Date(2026, 11, 15, 9, 5, 0).getTime();
  const snap = A.widgetSnapshotFor(fixture.data, now);
  assert.equal(snap.date, '2026-12-15');
  assert.equal(snap.time, '09:05');
  assert.equal(JSON.stringify(snap.today), JSON.stringify(fixture.expected));
});
