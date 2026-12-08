import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from '../tools/lib/appvm.mjs';

const A = loadApp(['data', 'emptyData', 'overviewMetrics', 'pageStats', 'liveCount', 'liveRows']);

test('统计口径忽略墓碑记录', () => {
  const d = A.emptyData();
  d.media.platforms = [
    { id: 'p1', name: '活平台', deletedAt: '' },
    { id: 'p2', name: '删平台', deletedAt: 1 }
  ];
  d.media.ideas = [
    { id: 'i1', title: '活选题', deletedAt: '' },
    { id: 'i2', title: '删选题', deletedAt: 1 }
  ];
  d.media.schedule = [
    { id: 's1', title: '活排期', status: '待发布', deletedAt: '' },
    { id: 's2', title: '删排期', status: '待发布', deletedAt: 1 }
  ];
  A.data.media.platforms = d.media.platforms;
  A.data.media.ideas = d.media.ideas;
  A.data.media.schedule = d.media.schedule;

  const map = {};
  A.overviewMetrics('media').forEach((x) => { map[x.k] = x.v; });
  assert.equal(map['平台'], '1');
  assert.equal(map['选题'], '1');
  assert.equal(map['待发布'], '1');
  assert.equal(A.liveCount(d.media.platforms), 1);
  assert.equal(A.liveRows(d.media.platforms).length, 1);
});
