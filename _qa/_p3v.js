// 一次性修复（用完即删）：sandbox ⑥c 改为「结构相等」比较（emptyData 每次生成新 id，全等不成立）
'use strict';
const fs = require('fs');
const path = require('path');
const p = path.join(__dirname, 'sandbox_probe.js');
let lines = fs.readFileSync(p, 'utf8').split('\n');

// 定位调试段：从第 357 行的 (function(){ 到第 393 行的 })() );
const a = 356;   // 0-based：第 357 行
if (lines[a].trim() !== '(function(){') throw new Error('调试段起点不符：' + lines[a]);
const b = 392;   // 0-based：第 393 行
if (lines[b].indexOf('return dif.join') < 0) throw new Error('调试段终点不符：' + lines[b]);

const block = [
  '      // 【v86】不能做 JSON 全等：emptyData() 会建默认账本/账户/分类，每次调用 uid 都不同，',
  '      //   id 必然不等（实测差异 41 vs 41 条、全部落在 id/updatedAt/deletedAt）。',
  '      //   改为**结构相等**：顶层组与数据集键集合、每个数据集条数、每条记录的键集合，逐项比对。',
  '      //   这样仍能守住「导入不丢组 / 不丢字段」，且与 id 生成无关。',
  '      (function(){',
  '        var g=A.getData(), w=A.normalize(emp), dif=[];',
  '        function keys(o){var r=[],k;for(k in o)r.push(k);return r.sort().join(',')}',
  '        function sig(list){',
  '          if(!list.length)return "(空)";',
  '          var ks=keys(list[0]);',
  '          for(var i=1;i<list.length;i++){ if(keys(list[i])!==ks)return "字段集不一致@索引"+i }',
  '          return "n="+list.length+" fields="+ks;',
  '        }',
  '        var gk=keys(g), wk=keys(w);',
  '        if(gk!==wk)dif.push("顶层组/数据集键集合不同: got["+gk+"] want["+wk+"]");',
  '        Object.keys(w).forEach(function(grp){',
  '          if(dif.length>=6)return;',
  '          if(!g[grp])return;',
  '          Object.keys(w[grp]).forEach(function(ds){',
  '            if(dif.length>=6)return;',
  '            if(!(ds in g[grp])){dif.push(grp+"/"+ds+" 缺失");return}',
  '            var sg=sig(g[grp][ds]), sw=sig(w[grp][ds]);',
  '            if(sg!==sw)dif.push(grp+"/"+ds+": got["+sg+"] want["+sw+"]");',
  '          });',
  '        });',
  '        chk(' + String.fromCharCode(39) + '⑥c 导入结果与 normalize(emptyData()) 结构相等（键集与条数，id 除外）' + String.fromCharCode(39) + ',',
  '          dif.length===0, dif.join(" | "));',
  '      })();'
];
lines.splice(a, b - a + 1, block.join('\n'));
fs.writeFileSync(p, lines.join('\n'), 'utf8');
console.log('patched');
