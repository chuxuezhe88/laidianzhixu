// 断言闸门的自测：新增形态断言必须被咬住；纯行为式必须放行；--update 拒绝增长。
// 进 `node --test test/*.test.mjs`（门禁第 5 步），防止闸门本身退化成"永远绿"。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const TOOL = path.resolve(import.meta.dirname, '..', 'tools', 'check-assertions.mjs');

function fixture(dataSrc, baseline, tiers) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'guard-'));
  const data = path.join(dir, 'data.js');
  const base = path.join(dir, 'baseline.json');
  const tier = path.join(dir, 'tiers.json');
  fs.writeFileSync(data, dataSrc);
  fs.writeFileSync(base, JSON.stringify(baseline));
  fs.writeFileSync(tier, JSON.stringify(tiers));
  return { dir, data, base, tier };
}

function run(args) {
  return spawnSync(process.execPath, [TOOL, ...args], { encoding: 'utf8' });
}

const BEHAVIOR_ONLY = "ok('行为A', 1===1);\nok('行为B', data.x>0);\n";
const WITH_MUST = BEHAVIOR_ONLY + "must('形态A',/renderX\\(/.test(s));\n";
const WITH_SOURCEY_OK = BEHAVIOR_ONLY + "ok('源码A', s.indexOf('renderX')>=0);\n";

const EMPTY_TIERS = { struct: [] };

test('新增 must 形态断言 → 红，并点名', () => {
  const f = fixture(WITH_MUST, { shape: [], sourceyOk: [] }, EMPTY_TIERS);
  const r = run(['--check', '--data', f.data, '--baseline', f.base, '--tiers', f.tier]);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /新增形态断言/);
  assert.match(r.stdout, /形态A/);
});

test('新增「ok + 源码正则」→ 红', () => {
  const f = fixture(WITH_SOURCEY_OK, { shape: [], sourceyOk: [] }, EMPTY_TIERS);
  const r = run(['--check', '--data', f.data, '--baseline', f.base, '--tiers', f.tier]);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /新增「ok \+ 源码正则」/);
  assert.match(r.stdout, /源码A/);
});

test('纯行为式 ok → 绿（闸门不误伤）', () => {
  const f = fixture(BEHAVIOR_ONLY, { shape: [], sourceyOk: [] }, EMPTY_TIERS);
  const r = run(['--check', '--data', f.data, '--baseline', f.base, '--tiers', f.tier]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /形态 0/);
});

test('--update 拒绝新增形态（只许缩）', () => {
  const f = fixture(WITH_MUST, { shape: [], sourceyOk: [] }, EMPTY_TIERS);
  const r = run(['--update', '--data', f.data, '--baseline', f.base, '--tiers', f.tier]);
  assert.equal(r.status, 2);
  assert.match(r.stdout, /拒绝更新基线/);
});

test('--update 允许收缩基线', () => {
  const f = fixture(BEHAVIOR_ONLY, { shape: ['旧形态'], sourceyOk: [] }, EMPTY_TIERS);
  const r = run(['--update', '--data', f.data, '--baseline', f.base, '--tiers', f.tier]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const b = JSON.parse(fs.readFileSync(f.base, 'utf8'));
  assert.deepEqual(b.shape, []);
});
