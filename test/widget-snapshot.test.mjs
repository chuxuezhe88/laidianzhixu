import test from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from '../tools/lib/appvm.mjs';

test('widgetSnapshot returns a populated today card for seeded data', () => {
  const A = loadApp(['widgetSnapshot', 'data', 'seed']);
  Object.assign(A.data, A.seed());
  const snap = A.widgetSnapshot();
  assert.ok(snap && snap.today, 'today must not be null');
  assert.equal(typeof snap.today.actions, 'number');
  assert.equal(typeof snap.today.habitsTotal, 'number');
  assert.equal(typeof snap.today.tasksTotal, 'number');
});

test('widgetSnapshot does not throw on empty data', () => {
  const A = loadApp(['widgetSnapshot', 'data']);
  const snap = A.widgetSnapshot();
  assert.ok(snap && snap.today, 'today must not be null');
});
