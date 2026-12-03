#!/usr/bin/env node
/*
 * tools/history.mjs —— 把 87 个「工作生活台-vNN-备份.html」重建成可 bisect 的 git 历史
 *
 * 为什么：工程长期用「备份文件」当版本库（87 份 / 29 MB），无法 diff/blame/bisect。
 *   本脚本把它们按版本序逐个提交成 commit + tag，然后建 baseline 提交（当前工作区全部源码），
 *   最后把备份文件与一次性临时目录移出工作区（内容已进历史）。
 *
 * 用法：
 *   node tools/history.mjs --list          只打印将要提交的顺序（不写仓库）
 *   node tools/history.mjs                 真正执行（要求目标目录尚无 .git）
 *   node tools/history.mjs --repo <dir>    指定工程目录（默认脚本上一级）
 *
 * 纪律：
 *   · 只在 history 分支上重建，最后切到 main 建 baseline；不改任何文件内容。
 *   · 内容重复的相邻版本不产生空提交，只在当前 HEAD 上打 tag。
 *   · 全程只 `git add 工作生活台.html`，其余文件留给 baseline 一次提交。
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const LIST_ONLY = argv.includes('--list');
const repoArg = argv.indexOf('--repo');
const REPO = repoArg >= 0 ? path.resolve(argv[repoArg + 1]) : path.resolve(__dirname, '..');
const APP = '工作生活台.html';

const BACKUP_RE = /^工作生活台-v(\d+)(?:-([A-Za-z0-9]+))?-备份\.html$/;

function rank(sub) {
  if (!sub) return 0;                       // v72-备份（无后缀）排在同号最前
  const m = /^[st](\d+)$/.exec(sub);
  if (m) return 1 + Number(m[1]);           // v72-s1 / v73-t01
  if (/^final$/i.test(sub)) return 99;      // v73-final 收尾
  if (/^M(\d+)$/i.test(sub)) return 1 + Number(sub.slice(1)); // v86-M1
  return 50;
}

function listBackups() {
  const out = [];
  for (const f of fs.readdirSync(REPO)) {
    const m = BACKUP_RE.exec(f);
    if (!m) continue;
    out.push({ file: f, major: Number(m[1]), sub: m[2] || '', rank: rank(m[2] || '') });
  }
  out.sort((a, b) => a.major - b.major || a.rank - b.rank || a.file.localeCompare(b.file));
  return out;
}

const tagOf = (b) => 'v' + b.major + (b.sub ? '-' + b.sub : '');

function git(args, opts) {
  return execFileSync('git', ['-C', REPO].concat(args), Object.assign({
    encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
  }, opts || {})).trim();
}

function stagedChanges() {
  try {
    execFileSync('git', ['-C', REPO, 'diff', '--cached', '--quiet']);
    return false;                            // exit 0 = 无暂存改动
  } catch (e) {
    if (e.status === 1) return true;          // exit 1 = 有改动
    throw e;
  }
}

const backups = listBackups();
if (!backups.length) {
  console.error('✗ 没有找到任何 *-备份.html：确认 --repo 指向工程根目录');
  process.exit(1);
}

console.log('===== 待重建 ' + backups.length + ' 个版本 =====');
for (const b of backups) console.log('  ' + tagOf(b).padEnd(12) + b.file);

if (LIST_ONLY) { console.log('\n（--list 模式：未写任何文件）'); process.exit(0); }

// ---- 前置检查 ----
if (fs.existsSync(path.join(REPO, '.git'))) {
  console.error('✗ 目标目录已有 .git：本脚本只用于首次建库。要重来请先删除 .git。');
  process.exit(1);
}
if (!fs.existsSync(path.join(REPO, APP))) {
  console.error('✗ 找不到 ' + APP);
  process.exit(1);
}

const ORIGINAL = fs.readFileSync(path.join(REPO, APP));   // 当前工作区内容（备份之后可能还有改动）
const tmpFile = path.join(REPO, '.history-current.tmp');
fs.writeFileSync(tmpFile, ORIGINAL);

// ---- 建库 ----
git(['init', '-b', 'history', '.']);
git(['config', 'core.autocrlf', 'false']);
git(['config', 'core.quotepath', 'false']);
console.log('\n===== 逐个提交备份 =====');

let commits = 0;
for (const b of backups) {
  fs.copyFileSync(path.join(REPO, b.file), path.join(REPO, APP));
  git(['add', '--', APP]);
  const tag = tagOf(b);
  if (stagedChanges()) {
    git(['commit', '-q', '-m', 'snapshot ' + tag + '（来自 ' + b.file + '）']);
    commits++;
    console.log('  commit  ' + tag);
  } else {
    console.log('  tag     ' + tag + '（内容与上一版相同，不产生空提交）');
  }
  git(['tag', '-f', tag]);
}

// ---- 恢复当前工作区内容，建 baseline ----
fs.copyFileSync(tmpFile, path.join(REPO, APP));
fs.unlinkSync(tmpFile);

// 移出工作区：备份文件 / release / 一次性临时目录（内容仍在 history 分支的提交里）
const removed = [];
for (const b of backups) {
  fs.rmSync(path.join(REPO, b.file), { force: true });
  removed.push(b.file);
}
for (const dir of ['release', '_tmp_notion', '_tmp_notion_arch', '_tmp_page']) {
  const p = path.join(REPO, dir);
  if (fs.existsSync(p)) { fs.rmSync(p, { recursive: true, force: true }); removed.push(dir + '/'); }
}

git(['checkout', '-q', '-b', 'main']);
git(['add', '-A']);
git(['commit', '-q', '-m', 'baseline: v87 工作区（源码 / 文档 / QA / 三端壳；备份文件已移入 git 历史）']);

console.log('\n===== 完成 =====');
console.log('  备份版本提交: ' + commits + ' 个 commit，' + backups.length + ' 个 tag');
console.log('  移出工作区: ' + removed.length + ' 项');
console.log('  当前分支: ' + git(['rev-parse', '--abbrev-ref', 'HEAD']));
console.log('  提交总数: ' + git(['rev-list', '--count', 'HEAD']));
console.log('\n下一步：node tools/build.mjs --check（校验四份制品是否一致）');
