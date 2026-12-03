// _qa/lib/edge.js —— 无头浏览器路径的**唯一来源**
//
// 为什么要有它：59 个套件各自写死
//   const EDGE='C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
// 换机器 / 换 CI / 只装了 Chrome 时，全部套件集体报「ENOENT」，而人看到的只是"套件红了"。
// 现在统一从这里取：环境变量 WB_EDGE > Edge 常见路径 > Chrome 常见路径。
// 都找不到时**显式失败**（而不是静默跑出空报告 —— 空报告会被当成"0 失败"）。
'use strict';
const fs = require('fs');

const winEdge = (base) => base + '\\Microsoft\\Edge\\Application\\msedge.exe';
const winChrome = (base) => base + '\\Google\\Chrome\\Application\\chrome.exe';

const candidates = [
  process.env.WB_EDGE,
  process.env['ProgramFiles(x86)'] && winEdge(process.env['ProgramFiles(x86)']),
  process.env.ProgramFiles && winEdge(process.env.ProgramFiles),
  process.env['ProgramFiles(x86)'] && winChrome(process.env['ProgramFiles(x86)']),
  process.env.ProgramFiles && winChrome(process.env.ProgramFiles),
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/microsoft-edge',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter(Boolean);

const found = candidates.find((p) => { try { return fs.existsSync(p); } catch (e) { return false; } });

if (!found) {
  console.error('✗ 找不到 Chromium 内核浏览器。装 Edge/Chrome，或设 WB_EDGE=<浏览器 exe 的绝对路径> 后重跑。');
  process.exit(1);
}

module.exports = found;
