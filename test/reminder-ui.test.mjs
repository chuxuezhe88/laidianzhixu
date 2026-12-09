import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from '../tools/lib/appvm.mjs';

const A = loadApp(['data', 'emptyData', 'homeDeskHTML', 'reminderBannerHTML', 'reminderSummary', 'todayStr', 'addDays', 'isGone', 'isAbandoned', 'findById', 'uicfg']);
const t = A.todayStr();
const at9 = new Date(t + 'T09:30:00');

test('首页提醒条包含到期行动，关闭开关后消失', () => {
  const d = A.emptyData();
  d.dev.actions = [{ id: 'a1', name: '测试行动', status: '待办', dueDate: t, deletedAt: '' }];
  A.data.dev.actions = d.dev.actions;
  A.data.settings.reminderOn = '1';
  assert.equal(A.reminderSummary(A.data, t).total, 1);
  assert.ok(A.reminderBannerHTML(at9).indexOf('home-reminder') >= 0);
  A.data.settings.reminderOn = '0';
  assert.ok(A.reminderBannerHTML(at9).indexOf('home-reminder') < 0);
});
