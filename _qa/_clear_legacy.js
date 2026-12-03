// 一次性（用完即删）：清空 mut_audit 的 LEGACY 表（P1/P2/P3 全部重建完成）
'use strict';
const fs = require('fs');
const path = require('path');
const p = path.join(__dirname, 'mut_audit.js');
let s = fs.readFileSync(p, 'utf8');
const a = s.indexOf('const LEGACY = {');
const b = s.indexOf('};', a);
if (a < 0 || b < 0) throw new Error('LEGACY 表未找到');
const note = [
  'const LEGACY = {',
  '  // 【v86·P1/P2/P3 全部完成】原 29 条已知断链已全部重建并移出本表。',
  '  //   保留空表与整套机制：将来若再发生「体系级改动导致老套件大面积失配」，',
  '  //   把失配套件登记在这里（写清 A/B/C 原因），门禁只认「新增断链」。',
  '  //   ⚠️ 纪律不变：只许缩小；加条目必须写明失效原因与重建批次。'
].join('\n');
s = s.slice(0, a) + note + s.slice(b);
fs.writeFileSync(p, s, 'utf8');
console.log('cleared LEGACY');
