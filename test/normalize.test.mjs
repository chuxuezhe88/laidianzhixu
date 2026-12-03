// test/normalize.test.mjs —— 加载期规整（P2-B）
//
// 为什么测它：normalize 是所有入口的唯一收口（本地库 / 导入 / 云拉取 / 文件恢复），
//   它的白名单决定了「哪些数据会被静默丢掉」。这套语义以前只写在注释里。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from '../tools/lib/appvm.mjs';

const T = loadApp(['normalize', 'normalizeReport', 'emptyData', 'STRUCT']);
const { normalize, normalizeReport, emptyData, STRUCT } = T;

// 跨 realm 的数组/对象不能宽松比较，统一用 JSON 字符串
const J = (o) => JSON.stringify(o);
const keysOf = (o) => Object.keys(o).sort().join(',');

test('骨架：normalize({}) 补齐 STRUCT 声明的所有顶层组与数据集', () => {
  const d = normalize({});
  const groups = Object.keys(STRUCT.groups).sort();
  groups.forEach((g) => {
    assert.equal(keysOf(d[g]), (STRUCT.groups[g] || []).slice().sort().join(','), '组 ' + g + ' 的数据集集合不对');
  });
  STRUCT.lists.forEach((k) => assert.ok(Array.isArray(d[k]), '顶层数组 ' + k + ' 缺失'));
});

test('白名单只到"数据集级"：未知顶层键被丢弃，记录里的自定义字段保留', () => {
  const d = normalize({
    version: 3,
    settings: { name: '我的库' },
    memoTop: [1, 2],
    dev: { tasks: [{ id: 't1', title: '任务', myOwnField: '保留我' }] },
  });
  assert.equal(d.memoTop, undefined, '未声明的顶层分组必须丢弃');
  assert.equal(d.dev.tasks.length, 1);
  assert.equal(d.dev.tasks[0].myOwnField, '保留我', '记录级字段不在白名单里，必须原样保留');
});

test('normalizeReport：把"将被丢弃"的路径显式列出来（导入预览用它）', () => {
  const rep = normalizeReport({ dev: { tasks: [] }, memoTop: [1, 2, 3], settings: { dietTarget: 2000 } });
  const paths = rep.dropped.map((x) => x.path).join('|');
  assert.ok(rep.dropped.some((x) => x.path === 'memoTop'), '顶层未知键要报告：' + paths);
  assert.ok(rep.dropped.some((x) => x.path === '设置 / dietTarget'), 'settings 白名单外的键也要报告：' + paths);
});

test('幂等：normalize 两遍与一遍结果逐字节相同', () => {
  const src = { dev: { tasks: [{ id: 't1', title: '任务' }] }, content: { topics: [{ id: 'k1', name: '主题' }] } };
  const once = normalize(src);
  const twice = normalize(JSON.parse(J(once)));
  assert.equal(J(twice), J(once));
});

test('记录级元数据：updatedAt / deletedAt 一律补齐（同步靠它判新旧）', () => {
  const d = normalize({ dev: { tasks: [{ id: 't1', title: '任务' }] } });
  const r = d.dev.tasks[0];
  assert.equal(typeof r.updatedAt, 'number');
  assert.equal(r.deletedAt, '');
});

test('select 字段的数组历史值取首个（多选→单选的结构适配：这条以前是静默 no-op）', () => {
  const d = normalize({ dev: { tasks: [{ id: 't1', status: ['已完成', '待开始'] }] } });
  assert.equal(d.dev.tasks[0].status, '已完成', '数组值必须被规整成首元素，否则渲染与编辑会拿到数组');
});

// 【v94】记账模块删除：money 字段规整与「记账基础结构补齐」两个用例随数据集一起移除
//   （money 类型的规整逻辑仍在 normalize 里，但已无任何数据集使用 type:'money'）

test('emptyData 与 normalize({}) 骨架一致（两处默认值不许漂）', () => {
  assert.equal(keysOf(normalize({})), keysOf(normalize(emptyData())));
});
