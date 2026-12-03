// test/merge.test.mjs —— 三方合并的不变量（P2-B 的核心）
//
// 为什么先测它：syncMerge 是全项目唯一「出错也不会报错、但会把两台设备的数据合坏」的地方。
//   以前它只能靠云同步 e2e 顺带覆盖（要登录、要真机、要网络），几乎不可能穷举时序。
//
// 锁四条不变量（与 docs/开发方案 §7.3 一致）：
//   ① 墓碑不复活：任一端已删 → 合并结果仍是删
//   ② A 型并集：两端新增的记录都要在结果里（不许丢）
//   ③ B 型可判：只有一端改 → 用那一端；两端都改且内容不同 → 进 conflicts，不静默丢
//   ④ 确定性：同样的输入合并两次结果逐字节相同
//
// 另外补一条实现层的：syncNewer 用 updatedAt 比新旧（相等时取本端）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from '../tools/lib/appvm.mjs';

const T = loadApp(['emptyData', 'normalize', 'syncMerge', 'syncNewer', 'syncEq', 'syncCopy']);
const { syncMerge, emptyData, normalize, syncNewer, syncEq } = T;

function doc() { return normalize(emptyData()) }
// A 型：content/topics；B 型：dev/actions（见 SYNC_TYPES）
const A = (d) => d.content.topics;
const B = (d) => d.dev.actions;

const rec = (id, extra) => Object.assign({ id, updatedAt: 1000, deletedAt: '' }, extra);
const ids = (arr) => arr.map((r) => r.id).sort();
const byId = (arr, id) => arr.filter((r) => r.id === id)[0];

test('① A 型并集：两端各自新增，结果必须都有', () => {
  const local = doc(); const remote = doc(); const base = doc();
  A(local).push(rec('t-local', { name: '本端主题' }));
  A(remote).push(rec('t-remote', { name: '远端主题' }));
  const r = syncMerge(base, local, remote);
  // ⚠️ 跨 realm：结果里的数组来自 vm，宽松比较会因原型不同而假红，所以统一转字符串比
  assert.equal(ids(A(r.doc)).join(','), 't-local,t-remote');
  assert.equal(r.conflicts.length, 0, 'A 型不弹冲突');
});

test('① b 墓碑粘滞：一端删、另一端改（甚至更新时间更晚），结果仍是删除', () => {
  const local = doc(); const remote = doc(); const base = doc();
  B(local).push(rec('a1', { name: '删了', deletedAt: 2000, updatedAt: 2000 }));
  B(remote).push(rec('a1', { name: '还在改', deletedAt: '', updatedAt: 9999 }));
  const r = syncMerge(base, local, remote);
  assert.equal(byId(B(r.doc), 'a1').deletedAt, 2000, '删除不回生（与 updatedAt 谁更新无关）');
});

test('③ a B 型单边改：直接用改过的那一端，不弹冲突', () => {
  const local = doc(); const remote = doc(); const base = doc();
  B(base).push(rec('a2', { name: '旧' }));
  B(local).push(rec('a2', { name: '本端新', updatedAt: 2000 }));
  B(remote).push(rec('a2', { name: '旧', updatedAt: 1000 }));
  const r = syncMerge(base, local, remote);
  assert.equal(byId(B(r.doc), 'a2').name, '本端新');
  assert.equal(r.conflicts.length, 0);
});

test('③ b B 型双边改：必须进 conflicts，且不静默丢信息', () => {
  const local = doc(); const remote = doc(); const base = doc();
  B(base).push(rec('a3', { name: '旧' }));
  B(local).push(rec('a3', { name: '本端改', updatedAt: 2000 }));
  B(remote).push(rec('a3', { name: '远端改', updatedAt: 2000 }));
  const r = syncMerge(base, local, remote);
  assert.equal(r.conflicts.length, 1, '两边都改且内容不同 → 必须让用户选');
  const c = r.conflicts[0];
  assert.equal(c.id, 'a3');
  assert.equal(c.local.name, '本端改');
  assert.equal(c.remote.name, '远端改');
  assert.equal(c.path, 'dev/actions', '冲突要带路径，UI 才能落回正确的数据集');
  assert.equal(byId(B(r.doc), 'a3').name, '本端改', '用户选之前先保留本端');
});

test('③ c 无共同祖先：按 updatedAt 取新（无法判向时的兜底）', () => {
  const local = doc(); const remote = doc();
  B(local).push(rec('a4', { name: '本端', updatedAt: 1000 }));
  B(remote).push(rec('a4', { name: '远端', updatedAt: 5000 }));
  const r = syncMerge(null, local, remote);
  assert.equal(byId(B(r.doc), 'a4').name, '远端');
});

test('④ 确定性：同输入合并两次，结果逐字节相同', () => {
  const local = doc(); const remote = doc(); const base = doc();
  A(local).push(rec('t1', { name: 'x' }));
  A(remote).push(rec('t2', { name: 'y' }));
  B(local).push(rec('a1', { name: 'p', updatedAt: 10 }));
  B(remote).push(rec('a1', { name: 'q', updatedAt: 20 }));
  const r1 = syncMerge(base, local, remote);
  const r2 = syncMerge(base, local, remote);
  assert.equal(JSON.stringify(r1), JSON.stringify(r2));
});

test('输入不被就地改写（同步失败时不能把本机库弄脏）', () => {
  const local = doc(); const remote = doc(); const base = doc();
  A(local).push(rec('t1', { name: 'x' }));
  const before = JSON.stringify(local);
  syncMerge(base, local, remote);
  assert.equal(JSON.stringify(local), before);
});

test('syncNewer：updatedAt 相等时取本端（确定性），缺失按 0 处理', () => {
  const l = rec('x', { name: 'l', updatedAt: 100 });
  const r = rec('x', { name: 'r', updatedAt: 100 });
  assert.equal(syncNewer(l, r).name, 'l');
  assert.equal(syncNewer({ id: 'x' }, { id: 'x', updatedAt: 1 }).name, undefined, '缺 updatedAt 视为 0，取有值的一端');
});

// ---------- 随机属性测试：200 轮随机增/改/删，四类不变量都不许破 ----------
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('属性测试：200 轮随机合并后，ID 不丢、墓碑不复活、结果确定', () => {
  const rnd = mulberry32(20261121);
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  for (let round = 0; round < 200; round++) {
    const base = doc(); const local = doc(); const remote = doc();
    const pool = ['k1', 'k2', 'k3', 'k4'];

    // 共同祖先：一部分 id 已在 base 里
    pool.forEach((id, i) => {
      if (rnd() < 0.5) {
        const r0 = rec(id, { name: 'base' + i, updatedAt: 100 });
        A(base).push(r0); A(local).push(Object.assign({}, r0)); A(remote).push(Object.assign({}, r0));
      }
    });
    // 两端各自随机操作
    const op = (list, tag) => {
      pool.forEach((id, i) => {
        const r = rnd();
        if (r < 0.2) return;                                    // 这轮不碰
        const found = byId(list, id);
        if (!found) { if (rnd() < 0.5) list.push(rec(id, { name: tag + i, updatedAt: 200 + i })); return }
        if (r < 0.45) { found.name = tag + i + '-edit'; found.updatedAt = 500 + i }
        else if (r < 0.6) { found.deletedAt = 900 + i; found.updatedAt = 900 + i }
        // 其余：保持不动
      });
    };
    op(A(local), 'L'); op(A(remote), 'R');

    const r = syncMerge(base, local, remote);
    const merged = A(r.doc);

    // 不变量：两端出现过的 id，结果里一个都不许凭空消失（删除也算"在"，只是带墓碑）
    const want = new Set([...A(local).map((x) => x.id), ...A(remote).map((x) => x.id)]);
    want.forEach((id) => assert.ok(byId(merged, id), 'round ' + round + ' 丢了 id ' + id));

    // 不变量：任一端删了 → 结果仍是删
    want.forEach((id) => {
      const l = byId(A(local), id); const m = byId(merged, id);
      const rm = byId(A(remote), id);
      if ((l && l.deletedAt) || (rm && rm.deletedAt)) {
        assert.ok(m && m.deletedAt, 'round ' + round + ' 把 ' + id + ' 的删除复活了');
      }
    });

    // 不变量：确定性
    assert.equal(JSON.stringify(r), JSON.stringify(syncMerge(base, local, remote)), 'round ' + round + ' 结果不确定');
  }
});
