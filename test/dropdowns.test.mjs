import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from '../tools/lib/appvm.mjs';

const names = [
  'mpOpts', 'levelOpts', 'qualityOpts', 'endingOpts', 'taskOpts', 'habitOpts',
  'topicOpts', 'achieveOpts', 'collectionOpts', 'qaOpts', 'actionOpts',
  'dailyOpts', 'monthlyOpts', 'yearlyOpts', 'ideaOpts', 'mplanOpts',
  'sourceOpts', 'pubOpts', 'modelOpts', 'habitlogOpts'
];
const A = loadApp(['data', 'emptyData', 'todayStr', ...names]);

function labels(fn) {
  return fn().map((x) => String(x.label));
}

test('所有记录型下拉都不包含墓碑记录', () => {
  const d = A.emptyData();
  const t = A.todayStr();
  const live = (id, text, extra = {}) => ({ id, name: text, title: text, deletedAt: '', ...extra });
  const dead = (id, text, extra = {}) => ({ id, name: text, title: text, deletedAt: 1, ...extra });
  A.data.media.platforms = [live('p1', '活平台'), dead('p2', '删平台')];
  A.data.level.items = [live('l1', '活关卡'), dead('l2', '删关卡')];
  A.data.quality.items = [live('q1', '活属性'), dead('q2', '删属性')];
  A.data.ending.items = [live('e1', '活结局'), dead('e2', '删结局')];
  A.data.dev.tasks = [live('t1', '活任务'), dead('t2', '删任务')];
  A.data.dev.actions = [live('a1', '活行动', { status: '待办', dueDate: t }), dead('a2', '删行动', { status: '待办', dueDate: t })];
  A.data.habit.defs = [live('h1', '活习惯'), dead('h2', '删习惯')];
  A.data.content.topics = [live('tp1', '活主题'), dead('tp2', '删主题')];
  A.data.achieve.items = [live('ac1', '活成就'), dead('ac2', '删成就')];
  A.data.content.collection = [live('c1', '活收藏'), dead('c2', '删收藏')];
  A.data.content.qa = [live('qa1', '活问答'), dead('qa2', '删问答')];
  A.data.content.notes = [live('n1', '活笔记'), dead('n2', '删笔记')];
  A.data.report.daily = [live('d1', '活日报', { date: t }), dead('d2', '删日报', { date: t })];
  A.data.report.monthly = [live('m1', '活月报'), dead('m2', '删月报')];
  A.data.report.yearly = [live('y1', '活年报'), dead('y2', '删年报')];
  A.data.media.ideas = [live('i1', '活选题'), dead('i2', '删选题')];
  A.data.media.schedule = [live('s1', '活排期'), dead('s2', '删排期')];
  A.data.content.sources = [live('src1', '活来源'), dead('src2', '删来源')];
  A.data.content.models = [live('model1', '活模型', { vendor: 'v' }), dead('model2', '删模型', { vendor: 'v' })];
  A.data.habit.logs = [
    live('log1', '活打卡', { habitId: 'h1', date: t }),
    dead('log2', '删打卡', { habitId: 'h2', date: t })
  ];

  for (const name of names) {
    const ls = labels(A[name]);
    assert.equal(ls.some((x) => x.indexOf('删') >= 0), false, `${name}: ${ls.join('|')}`);
  }
});
