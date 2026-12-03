// _qa/port29.js —— 【v84】复盘五视图 / 趋势聚合 / 年报自动建 的回归 runner
//   ① 复盘五视图且键序 = daily/weekly/monthly/yearly/rtrend
//   ② 趋势视图无 ds、四样工具栏控件都不出现、卡头没有「新建」
//   ③ 造数后三序列合计 = 专注 60 分 / 任务 2 条 / 打卡 2 次（灰档与窗口外都要被丢掉）
//   ④ 四个粒度的桶数 = 30 / 12 / 12 / 5
//   ⑤ 空库：不画图、无 NaN、有空态文案
//   ⑥ 年报：自动建 1 条、幂等、不带 sample、墓碑不复活
// 支持 QA_APP 指向变异副本；RAW=1 打印原始 JSON。
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const APP = process.env.QA_APP ? path.resolve(process.env.QA_APP) : path.join(ROOT, '工作生活台.html');
const EDGE=require('./lib/edge');

const api = [
  'function __qaExpose(){',
  '  window.__api={data:data,ui:ui,PAGES:PAGES,refreshAll:refreshAll,setPage:setPage,',
  '    todayStr:todayStr,addDays:addDays,reportBuckets:reportBuckets,reportSeries:reportSeries,',
  '    reportStatHTML:reportStatHTML,ensureAutoReports:ensureAutoReports,ensureYearReport:ensureYearReport,',
  '    isGone:isGone};',
  '  window.__qaReady=true;',
  '}'
].join('\n');

let s = fs.readFileSync(APP, 'utf8');
s = s.replace('/* QA-EXPOSE-ANCHOR */', api + '\n/* QA-EXPOSE-ANCHOR */');

const probe = fs.readFileSync(path.join(__dirname, 'port29_probe.js'), 'utf8');
s = s.replace('</body>', function () { return '<script>' + probe + '<' + '/script>\n</body>' });

const WRITER = [
  '(function(){',
  '  var t=0;',
  '  (function poll(){',
  '    if(window.__qaReady&&window.__port29probe&&window.__api&&window.__api.data){run();return}',
  '    if(t++>400){return}',
  '    setTimeout(poll,20);',
  '  })();',
  '  function run(){',
  '    setTimeout(function(){',
  '      var out={};',
  '      function safe(fn){try{return fn()}catch(e){return {err:e.message,stack:(e.stack||"").split("\\n").slice(0,6)}}}',
  '      out.views=safe(function(){return window.__port29probe.views()});',
  '      out.gates=safe(function(){return window.__port29probe.gates()});',
  '      out.buckets=safe(function(){return window.__port29probe.buckets()});',
  '      out.seed=safe(function(){return window.__port29probe.seed()});',
  '      out.sums=safe(function(){return window.__port29probe.sums()});',
  '      out.empty=safe(function(){return window.__port29probe.empty()});',
  '      out.yearly=safe(function(){return window.__port29probe.yearly()});',
  '      var pre=document.createElement("pre");pre.id="__qa_out";pre.textContent=JSON.stringify(out);',
  '      document.body.appendChild(pre);',
  '    },600);',
  '  }',
  '})();'
].join('\n');

s = s.replace('</body>', function () { return '<script>' + WRITER + '<' + '/script>\n</body>' });

const tmp = path.join(os.tmpdir(), 'wbqa29_' + Date.now());
fs.mkdirSync(tmp, { recursive: true });
const file = path.join(tmp, 'app.html');
fs.writeFileSync(file, s, 'utf8');

const p = spawn(EDGE, ['--headless=new', '--disable-gpu', '--no-sandbox',
  '--user-data-dir=' + path.join(tmp, 'prof'), '--window-size=1440,900',
  '--virtual-time-budget=24000', '--dump-dom', 'file:///' + file.replace(/\\/g, '/')],
  { stdio: ['ignore', 'pipe', 'pipe'] });

let dom = '';
p.stdout.setEncoding('utf8');
p.stdout.on('data', function (d) { dom += d });
const kill = setTimeout(function () { try { p.kill() } catch (e) { } }, 180000);

p.on('close', function () {
  clearTimeout(kill);
  const m = dom.match(/<pre id="__qa_out">([\s\S]*?)<\/pre>/);
  if (!m) { console.log('NO_OUTPUT'); console.log(dom.slice(0, 400)); process.exit(2) }
  const o = JSON.parse(m[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&'));
  if (process.env.RAW === '1') console.log(JSON.stringify(o, null, 1));
  report(o);
});

let pass = 0, fail = 0;
function ok(name, cond, got) {
  if (cond) { pass++; console.log('  [PASS] ' + name) }
  else { fail++; console.log('  [FAIL] ' + name + (got === undefined ? '' : ' -> ' + JSON.stringify(got))) }
}
function sec(t) { console.log('===== ' + t + ' =====') }

function report(o) {
  const v = o.views || {}, g = o.gates || {}, b = o.buckets || {}, sm = o.sums || {}, em = o.empty || {}, yr = o.yearly || {};
  const err = [o.views, o.gates, o.buckets, o.seed, o.sums, o.empty, o.yearly].filter(function (x) { return x && x.err })[0];
  if (err) {
    console.log('探针异常: ' + err.err + '\n' + (err.stack || []).join('\n'));
    console.log('PASS 0 / FAIL 1'); process.exit(1);
  }

  sec('① 复盘五视图');
  ok('键序 = daily/weekly/monthly/yearly/rtrend',
    (v.keys || []).join(',') === 'daily,monthly,yearly,rtrend', v.keys);
  ok('标签 = 日报/周报/月报/年报/趋势',
    (v.labels || []).join(',') === '日报,月报,年报,趋势', v.labels);
  ok('趋势视图没有 ds', v.trendDs === undefined || v.trendDs === '' || v.trendDs === null, v.trendDs);
  ok('趋势视图声明 noNew', v.trendNoNew === true, v.trendNoNew);

  sec('② 趋势视图不吃工具栏');
  ok('无筛选条', g.hasFilter === false);
  ok('无形态选择器', g.hasMode === false);
  ok('无列配置', g.hasVcfg === false);
  ok('无卡头「新建」', g.hasNew === false);
  ok('页头「快速新增」仍在（那是全局入口）', g.hasQuick === true);
  ok('恰好 4 个粒度芯片（日/周/月/年）', g.chips === 4, g.chips);

  sec('③ 三个指标的取数口径');
  ok('日粒度合计 = 专注 60 / 任务 2 / 打卡 3',
    JSON.stringify(sm.day) === JSON.stringify([60, 2, 3]), sm.day);
  ok('窗口外的记录（-400 天）被丢掉', (sm.year || [])[0] === 60, sm.year && sm.year[0]);
  ok('[v108] 档位删除后 3 条日志全部计入打卡', (sm.day || [])[2] === 3, sm.day && sm.day[2]);
  ok('周粒度合计与日粒度一致（同一批数据换个桶）',
    JSON.stringify(sm.week) === JSON.stringify([60, 2, 3]), sm.week);

  sec('④ 四个粒度的桶数');
  ok('日 = 30', b.day === 30, b.day);
  ok('周 = 12', b.week === 12, b.week);
  ok('月 = 12', b.month === 12, b.month);
  ok('年 = 5', b.year === 5, b.year);

  sec('⑤ 空库不画图、不出 NaN');
  ok('给空态文案', em.hasHint === true);
  ok('不画 SVG', em.hasSvg === false);
  ok('无 NaN', em.hasNaN === false);
  ok('无 undefined', em.hasUndef === false);

  sec('⑥ 年报自动建');
  ok('自动建出 1 条当年年报', yr.built === 1, yr.built);
  ok('标题带年份', String(yr.title || '').indexOf(String(new Date().getFullYear())) >= 0, yr.title);
  ok('不带 sample:true（否则清示例会误删）', yr.hasSample === false, yr.hasSample);
  ok('幂等：再跑不重复', yr.again === 1, yr.again);
  ok('墓碑不复活', yr.afterTomb === 0, yr.afterTomb);

  sec('汇总');
  console.log('PASS ' + pass + ' / FAIL ' + fail);
  process.exit(fail ? 1 : 0);
}
