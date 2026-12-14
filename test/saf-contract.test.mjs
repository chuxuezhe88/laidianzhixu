import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loadApp, ROOT_DIR } from '../tools/lib/appvm.mjs';

const A = loadApp(['unwrapExportDoc', 'looksLikeDataDoc', 'EXPORT_FORMAT', 'EXPORT_VERSION']);

const JS = fs.readFileSync(path.join(ROOT_DIR, 'src/app/17-inSandbox.js'), 'utf8');
const KOTLIN = fs.readFileSync(
  path.join(ROOT_DIR, 'native/android/app/src/main/java/com/xiren/worklife/MainActivity.kt'),
  'utf8'
);

test('future exportVersion is rejected before import', () => {
  const future = {
    format: A.EXPORT_FORMAT,
    exportVersion: A.EXPORT_VERSION + 1,
    data: { settings: {} },
  };
  assert.equal(A.unwrapExportDoc(future).error, 'unsupported_export');
  assert.equal(A.looksLikeDataDoc(future), false);
});

test('current export wrapper remains importable', () => {
  const doc = {
    format: A.EXPORT_FORMAT,
    exportVersion: A.EXPORT_VERSION,
    data: { settings: {}, media: {} },
  };
  assert.equal(A.unwrapExportDoc(doc).error, '');
  assert.equal(A.looksLikeDataDoc(doc), true);
});

test('SAF JS distinguishes cancel / empty / read / write / too large', () => {
  for (const reason of ['canceled', 'empty', 'too_large', 'read', 'picker', 'write']) {
    assert.ok(JS.includes(`'${reason}'`), `missing reason ${reason}`);
  }
  assert.ok(JS.includes("reason==='empty'"));
  assert.ok(JS.includes("reason==='too_large'"));
  assert.ok(JS.includes("reason==='read'"));
  assert.ok(JS.includes("reason==='write'"));
  assert.ok(JS.includes('window.__wbFileCb=function(ok,text,reason)'));
  const fn=JS.slice(JS.indexOf('function nativeFileImport'),JS.indexOf('function exportJSON'));
  assert.ok(fn.indexOf('unwrapExportDoc(obj)')<fn.indexOf('looksLikeDataDoc(obj)'));
});

test('Android SAF enforces size cap and returns reasons', () => {
  assert.ok(KOTLIN.includes('MAX_JSON_BYTES'));
  assert.ok(KOTLIN.includes('readJsonText'));
  for (const reason of ['canceled', 'empty', 'too_large', 'read', 'write', 'picker']) {
    assert.ok(KOTLIN.includes(`"${reason}"`), `missing native reason ${reason}`);
  }
});
