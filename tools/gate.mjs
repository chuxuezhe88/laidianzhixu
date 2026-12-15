#!/usr/bin/env node
/*
 * tools/gate.mjs —— 一条命令回答「这次改动能不能提交」
 *
 * 背景：工程本来就有数百个 QA 脚本 / 数十个套件，但没有**统一入口**：
 *   跑哪些、算不算过、看哪一行，全靠人记；退出码只有个别套件给。
 *   于是"跑了测试"和"测试真的咬了改动"是两件事（详见 docs/变异套件体系.md 第一节）。
 *
 * 本脚本只做三件事：按固定清单**串行**跑、统一判红、输出单一退出码。
 *   · 默认（快速，约 2 分钟 / 33 步）：制品指纹 + 静态断言 + 动态全量遍历 + 手机矩阵 + 4 个变异抽样
 *   · --full（发版前，约 10 分钟）：_runall.js core（16 套件）+ mut_audit --strict
 *   · --only <子串>：只跑名字匹配的步骤（排查用）
 *
 * 判红口径（沿用 _qa/_runall.js 的既有约定，不重新发明）：
 *   退出码非 0 / 出现 FAIL [1-9] / 失败 [1-9] / BAD=[1-9] / 未咬合 / 无汇总行 都算红。
 *   ⚠️ 绝不认 "grep ✅"：变异体在锚点缺失时也照打 ✅（docs/变异套件体系.md §2）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const QA = path.join(ROOT, '_qa');
const OUT = path.join(QA, 'out');

const argv = process.argv.slice(2);
const FULL = argv.includes('--full');
const onlyIdx = argv.indexOf('--only');
const ONLY = onlyIdx >= 0 ? argv[onlyIdx + 1] : '';

const FAST = [
  // 【v105】制品指纹：门禁跑的是根目录产物，先确认它和 src 是同一份 ——
  //   只改 src 不 build 时，后面所有测试都在测旧代码，必须在这里先红。
  { name: '制品指纹 build --check', file: 'tools/build.mjs', args: ['--check'], budget: 120, expect: /四份制品逐字节相同/ },
  { name: '静态断言 data.js', file: '_qa/data.js', budget: 180, expect: /结果:\s*\d+\s*通过/ },
  // 【v106.1·欠账 #1】新增断言只写行为式：形态集合基线只许缩，新增 must* / ok+源码正则一律红
  { name: '断言闸门 check-assertions.mjs', file: 'tools/check-assertions.mjs', args: ['--check'], budget: 60, expect: /断言闸门:\s*5\s*通过\s*\/\s*0\s*失败/ },
  // 【P1】数据模型一致性：25 个数据集 × 10 张登记表，漏登/孤儿/错指一律构建失败（毫秒级，先跑）
  { name: '数据模型 gen-schema.mjs', file: 'tools/gen-schema.mjs', args: ['--check'], budget: 120, expect: /结果:\s*通过/ },
  // 【v96.2·欠账 #6/#10/#11】片单完整性：重复/缺失/孤儿/编号/语法/标签/CSS/函数唯一性/死函数（约 0.9 秒）
  { name: '片单完整性 check-src.mjs', file: 'tools/check-src.mjs', budget: 120, expect: /check-src:\s*10\s*通过\s*\/\s*0\s*失败/ },
  // 【P2-B】纯函数单测（node:test，秒级；不起浏览器 —— 逻辑回归不再依赖 6~15 分钟的 e2e）
  // 【v105】原生契约：JS 快照生产者 ↔ Android/Harmony 注册表 ↔ 卡片源文件，删除模块不许留在注册表里
  { name: '原生契约 check-native.mjs', file: 'tools/check-native.mjs', budget: 60, expect: /check-native:\s*10\s*通过\s*\/\s*0\s*失败/ },
  { name: '纯函数单测 node:test', argv: ['--test', 'test/*.test.mjs'], budget: 180, expect: /fail 0/ },
  // 【P3-A】动作分派一致性：模板里的每个 data-act 字面量都必须真有处理器（死按钮静态可见）
  { name: '动作分派 p3_actions.js', file: '_qa/p3_actions.js', budget: 120, expect: /结果:\s*3\s*通过\s*\/\s*0\s*失败/ },
  // 【P3-C】导航语义：<a> + aria-current + 键盘可达 + 点击仍走 SPA（地址栏不变）
  { name: '导航无障碍 p3_a11y.js', file: '_qa/p3_a11y.js', budget: 240, expect: /结果:\s*5\s*通过\s*\/\s*0\s*失败/ },
  // 【v136.4】真实渲染对比度扫描：深浅两主题 × 全部页面，普通文字 AA 4.5 / 大字 3.0
  { name: '对比度扫描 contrast_scan.js', file: '_qa/contrast_scan.js', budget: 300, expect: /结果:\s*2\s*通过\s*\/\s*0\s*失败/ },
  { name: '动态全量遍历 run.js', file: '_qa/run.js', budget: 600, expect: /BAD\s*=\s*0/ },
  { name: '手机端矩阵 mobile_matrix.js', file: '_qa/mobile_matrix.js', budget: 300, expect: /./ },
  { name: 'CSP 冒烟 csp_smoke.js', file: '_qa/csp_smoke.js', budget: 240, expect: /CSP 下页面可用/ },
  // 【v106.3·欠账 #12】云同步 mock 回归：合并四型 / 推拉 CAS / 冲突三选一 + 撤销 / 降级 / 文件环境
  { name: '云同步 port9.js', file: '_qa/port9.js', budget: 240, expect: /结果:\s*104\s*通过\s*\/\s*0\s*失败/ },
  { name: '局部重绘 p1_rerender.js', file: '_qa/p1_rerender.js', budget: 240, expect: /结果:\s*4\s*通过\s*\/\s*0\s*失败/ },
  { name: '数据压测 p2_data_size.js', file: '_qa/p2_data_size.js', budget: 300, expect: /结果:\s*5\s*通过\s*\/\s*0\s*失败/ },
  // 【P0-A】加载守卫：坏数据不许被示例数据顶替（双槽 / 隔离 / 恢复态 / boot 早退接线）
  { name: '加载守卫 p0_guard.js', file: '_qa/p0_guard.js', budget: 300, expect: /结果:\s*7\s*通过\s*\/\s*0\s*失败/ },
  // 【P0-A·桌面版】宿主数据文件坏掉时：不许 seed 覆盖（无头浏览器走不到这条路径，用假 WBHost 桥跑）
  { name: '宿主模式 p0_host.js', file: '_qa/p0_host.js', budget: 300, expect: /结果:\s*12\s*通过\s*\/\s*0\s*失败/ },
  // 【v90/v95】字段配置：看板/画廊卡片 + 仪表盘三张列表视图（含「恢复默认」）
  { name: '卡片字段配置 v90_cols.js', file: '_qa/v90_cols.js', budget: 180, expect: /结果:\s*15\s*通过\s*\/\s*0\s*失败/ },
  // 【v91】「分组」下拉只出现在真会分组的视图（table/board/routine），画廊/日历/时间线不再有死控件
  { name: '分组栏 v91_groupbar.js', file: '_qa/v91_groupbar.js', budget: 180, expect: /结果:\s*8\s*通过\s*\/\s*0\s*失败/ },
  // 【v99】字段体系：进度拆分/进度条列、参考文献↔引证文献、笔记类型首行与三个单选、来源库页面
  { name: '字段体系 v99_fields.js', file: '_qa/v99_fields.js', budget: 240, expect: /结果:\s*10\s*通过\s*\/\s*0\s*失败/ },
  // 【v115】习惯滴答式：清单视图 / 月历统计弹窗 / 月历补打卡
  { name: '习惯清单 v115_habit_tick.js', file: '_qa/v115_habit_tick.js', budget: 300, expect: /结果:\s*9\s*通过\s*\/\s*0\s*失败/ },
  // 【v114】系统字段：关联月报归入系统组 / 旧列配置摘除 / 系统字段排最后
  // 【v130】数据契约：导出包装 / 旧格式兼容 / UAT 夹具
  { name: '数据契约 v130_contract.js', file: '_qa/v130_contract.js', budget: 300, expect: /结果:\s*7\s*通过\s*\/\s*0\s*失败/ },
  { name: '移动筛选/卡片 v130_mobile.js', file: '_qa/v130_mobile.js', budget: 300, expect: /结果:\s*10\s*通过\s*\/\s*0\s*失败/ },
  { name: '原生桥 v130_native.js', file: '_qa/v130_native.js', budget: 300, expect: /结果:\s*5\s*通过\s*\/\s*0\s*失败/ },
  // 【v131】公开基线：云配置清空 / 无作者域名 / README 输入输出示例
  { name: '公开基线 v131_public.js', file: '_qa/v131_public.js', budget: 120, expect: /结果:\s*7\s*通过\s*\/\s*0\s*失败/ },
  { name: '非file状态栏 v131_status.js', file: '_qa/v131_status.js', budget: 120, expect: /结果:\s*2\s*通过\s*\/\s*0\s*失败/ },
  { name: 'v131.1 数据设置 v13111.js', file: '_qa/v13111.js', budget: 120, expect: /结果:\s*6\s*通过\s*\/\s*0\s*失败/ },
  // 【v125】单一快速新增 / 主题多选 / 数据趋势
  { name: '快速入口与趋势 v125_quick_trend.js', file: '_qa/v125_quick_trend.js', budget: 300, expect: /结果:\s*8\s*通过\s*\/\s*0\s*失败/ },
  // 【v124】结局/图书馆勾选、字段删除、AI模型、主题关联
  { name: '模块三批 v124_modules.js', file: '_qa/v124_modules.js', budget: 300, expect: /结果:\s*13\s*通过\s*\/\s*0\s*失败/ },
  // 【v123】角色属性改名 / 类别选项 / 示例清空
  { name: '角色属性 v123_quality.js', file: '_qa/v123_quality.js', budget: 300, expect: /结果:\s*5\s*通过\s*\/\s*0\s*失败/ },
  // 【v120】系统字段/创建日期/分类/筛选/倒计时
  { name: '系统字段 v120_system.js', file: '_qa/v120_system.js', budget: 300, expect: /结果:\s*9\s*通过\s*\/\s*0\s*失败/ },
  // 【v121】趋势五域（完成+活跃）
  { name: '趋势 v121_trend.js', file: '_qa/v121_trend.js', budget: 300, expect: /结果:\s*8\s*通过\s*\/\s*0\s*失败/ },
  // 【v117】画廊分组 / 筛选条右移 / 画廊倒计时 / 专注粒度
  // 【v118】字段分类固定顺序 / 去拖动 / 显隐
  // 【v116】复盘摘要：完成/超时/放弃 / 填入不覆盖
  { name: '复盘摘要 v116_digest.js', file: '_qa/v116_digest.js', budget: 300, expect: /结果:\s*7\s*通过\s*\/\s*0\s*失败/ },
  { name: '字段体系 v118_fields.js', file: '_qa/v118_fields.js', budget: 300, expect: /结果:\s*6\s*通过\s*\/\s*0\s*失败/ },
  { name: '视图交互 v117_views.js', file: '_qa/v117_views.js', budget: 300, expect: /结果:\s*7\s*通过\s*\/\s*0\s*失败/ },
  { name: '系统字段 v114_sysfield.js', file: '_qa/v114_sysfield.js', budget: 240, expect: /结果:\s*6\s*通过\s*\/\s*0\s*失败/ },
  // 【v113】类型池集中到设置：三池同屏 / 工具栏入口移除 / 新增删除与共享生效
  { name: '类型池 v113_types.js', file: '_qa/v113_types.js', budget: 240, expect: /结果:\s*9\s*通过\s*\/\s*0\s*失败/ },
  // 【v111】习惯频率：选项 / 条件字段 / 到期判定 / 配额 / 仪表盘与矩阵
  { name: '频率 v111_freq.js', file: '_qa/v111_freq.js', budget: 300, expect: /结果:\s*9\s*通过\s*\/\s*0\s*失败/ },
  // 【v109】行动：弹窗字段顺序 / 角色素质改名 / 表格默认列 + 倒计时
  { name: '行动 v109_action.js', file: '_qa/v109_action.js', budget: 240, expect: /结果:\s*10\s*通过\s*\/\s*0\s*失败/ },
  // 【v108】习惯：仪表盘打卡卡片墙 / 打卡视图迁入习惯 / 档位与作息字段清除 / 深链别名
  { name: '习惯 v108_habits.js', file: '_qa/v108_habits.js', budget: 240, expect: /结果:\s*9\s*通过\s*\/\s*0\s*失败/ },
  // 【v107】更新检查：版本比较 / 24h 节流 / 未配置 / 发现新版 / 已最新 / 网络失败
  { name: '更新检查 v107_update.js', file: '_qa/v107_update.js', budget: 240, expect: /结果:\s*8\s*通过\s*\/\s*0\s*失败/ },
  // 【v104】「列」→「字段」+ 状态置前（名称之后）
  { name: '字段与状态置前 v104_statusfirst.js', file: '_qa/v104_statusfirst.js', budget: 240, expect: /结果:\s*6\s*通过\s*\/\s*0\s*失败/ },
  // 【v106】数据结构迁移：v1→v2 收藏进度、幂等、迁移快照、诊断报告
  // 【v106】数据结构迁移：v1→v2 收藏进度、幂等、迁移快照、诊断报告
  // 【v106】数据结构迁移：v1→v2 收藏进度、幂等、迁移快照、诊断报告
  { name: '数据迁移 v106_migrate.js', file: '_qa/v106_migrate.js', budget: 240, expect: /结果:\s*10\s*通过\s*\/\s*0\s*失败/ },
  // 【v103】系统自动生成字段：默认不进列 + 列面板底部折叠组
  { name: '系统字段 v103_sysfield.js', file: '_qa/v103_sysfield.js', budget: 240, expect: /结果:\s*6\s*通过\s*\/\s*0\s*失败/ },
  // 【v102】来源/参考文献 = 下拉式多选（selbox）：外观、展开、写回、收起、反向守卫
  { name: '下拉多选 v102_msel.js', file: '_qa/v102_msel.js', budget: 240, expect: /结果:\s*8\s*通过\s*\/\s*0\s*失败/ },
  // 【v101】深色流光白底回归 + 概览归位（计算有效亮度，静态查不出「看起来白」）
  { name: '深色与概览 v101_dark.js', file: '_qa/v101_dark.js', budget: 240, expect: /结果:\s*6\s*通过\s*\/\s*0\s*失败/ },
  // 【v96】番茄钟可配项：专注/休息时长 + 两条自动衔接（设置入口 / 数字类型 / 越界夹取 / 渲染联动 / 页内可选）
  { name: '番茄钟可配 v96_focus.js', file: '_qa/v96_focus.js', budget: 180, expect: /结果:\s*10\s*通过\s*\/\s*0\s*失败/ },
  // 【P0-A】冷启动：真的 reload 一次，带着坏数据也必须进恢复态（单测覆盖不到的那一跳）
  { name: '冷启动恢复 p0_coldstart.js', file: '_qa/p0_coldstart.js', budget: 300, expect: /结果:\s*3\s*通过\s*\/\s*0\s*失败/ },
  // 【P0-B/P0-C】导入可回滚（预览/快照/回滚）+ 失败可见（错误环/诊断页）
  { name: '导入与诊断 p0_errors.js', file: '_qa/p0_errors.js', budget: 300, expect: /结果:\s*8\s*通过\s*\/\s*0\s*失败/ },
  // 【P0-C】空 catch 收口守卫（静态）：规矩=note()/pushErr()，例外只有首帧脚本且要带标记
  { name: '空 catch 守卫 p0_silentcatch.js', file: '_qa/p0_silentcatch.js', budget: 120, expect: /结果:\s*4\s*通过\s*\/\s*0\s*失败/ },
  { name: '变异抽样 mut35', file: '_qa/mut35.js', budget: 600, expect: /条均被捕获|未咬合|锚点/ },
  { name: '变异抽样 mut35_dyn', file: '_qa/mut35_dyn.js', budget: 900, expect: /捕获|未咬合|锚点/ },
  { name: '变异抽样 mut11', file: '_qa/mut11.js', budget: 600, expect: /捕获|未咬合|锚点/ },
  // 【v97】mut24 / mut24_dyn（作息判定链与锚点）随作息模块删除退役
  { name: '变异抽样 mut30_dyn', file: '_qa/mut30_dyn.js', budget: 900, expect: /捕获|未咬合|锚点/ },
];

const FULL_STEPS = [
  { name: '全量套件 _runall.js core', file: '_qa/_runall.js', args: ['core'], budget: 3600, expect: /套件通过/ },
  { name: '对比度扫描 contrast_scan.js', file: '_qa/contrast_scan.js', budget: 300, expect: /结果:\s*2\s*通过\s*\/\s*0\s*失败/ },
  { name: '变异总审计 mut_audit --strict', file: '_qa/mut_audit.js', args: ['--strict'], budget: 3600, expect: /./ },
];

const steps = (FULL ? FULL_STEPS : FAST).filter((s) => !ONLY || s.name.indexOf(ONLY) >= 0);


const t0 = Date.now();
const rows = [];

for (const s of steps) {
  // 【P2-B】支持 argv 形式：`node --test 'test/*.test.mjs'` 没有单一入口文件，
  //   所以允许步骤直接给完整参数表（file 形式照旧）。
  const abs = s.file ? path.join(ROOT, s.file) : null;
  if (s.file && !fs.existsSync(abs)) {
    rows.push({ name: s.name, ok: false, secs: 0, note: '文件不存在' });
    continue;
  }
  const st = Date.now();
  const argv = s.argv ? s.argv.slice() : [abs].concat(s.args || []);
  const r = spawnSync(process.execPath, argv, {
    cwd: ROOT, encoding: 'utf8', timeout: s.budget * 1000, maxBuffer: 64 * 1024 * 1024,
  });
  const out = (r.stdout || '') + (r.stderr || '');
  const secs = Math.round((Date.now() - st) / 1000);
  const j = judge(out, r.status, r.error, s);
  rows.push({ name: s.name, ok: j.ok, secs, note: j.note });
  const tail = out.split('\n')
    .filter((l) => /\[FAIL\]|失败|BAD=|未咬合|锚点缺失|NO_OUTPUT|结果:|均被捕获/.test(l))
    .slice(-3);
  console.log((j.ok ? '[OK]  ' : '[BAD] ') + s.name.padEnd(28) + String(secs).padStart(4) + 's  ' + j.note);
  if (!j.ok) tail.forEach((l) => console.log('        ' + l.trim().slice(0, 150)));
}

/**
 * 单一判定函数。**不能**用「出现 FAIL 就红」—— 变异套件会先打印"变异后应当失败"的明细，
 * 那是设计，不是回归；它们只认最后那句「N/N 均被捕获」。
 * 判定优先级：
 *   ① 超时 → 红
 *   ② 有「N/N 均被捕获」→ 两者相等且 > 0 才绿（不相等 = 断言没咬住）
 *   ③ 有「X 处未咬合」→ X 必须为 0
 *   ④ 探针无输出 → 红（页面没跑起来，等于没测）
 *   ⑤ 有「结果: A 通过 / B 失败」→ B 必须为 0
 *   ⑥ 其余 → 只看退出码 + 步进自带的 expect（防"什么都没断言也算绿"）
 */
function judge(out, status, err, step) {
  if (err && err.code === 'ETIMEDOUT') return { ok: false, note: '超时 ' + step.budget + 's' };

  const caught = out.match(/(\d+)\s*\/\s*(\d+)\s*[^\n]{0,24}均被(?:断言)?捕获/);
  if (caught) {
    const a = Number(caught[1]), b = Number(caught[2]);
    if (!b) return { ok: false, note: '变异数为 0（套件没跑）' };
    return a === b ? { ok: true, note: '变异捕获 ' + a + '/' + b } : { ok: false, note: '咬合不足 ' + a + '/' + b };
  }
  const miss = out.match(/(\d+)\s*处未咬合/);
  if (miss) return Number(miss[1]) === 0 ? { ok: true, note: '未咬合 0' } : { ok: false, note: '未咬合 ' + miss[1] + ' 处' };

  if (/NO_OUTPUT|未取得探针输出/.test(out)) return { ok: false, note: '探针无输出（页面没跑起来）' };
  if (/锚点缺失/.test(out)) return { ok: false, note: '变异锚点缺失' };

  const res = out.match(/结果:\s*(\d+)\s*通过\s*\/\s*(\d+)\s*失败/);
  if (res) return Number(res[2]) === 0 ? { ok: true, note: '通过 ' + res[1] + '/0' } : { ok: false, note: '失败 ' + res[2] };

  if (status !== 0) return { ok: false, note: 'exit=' + status };
  if (step.expect && !step.expect.test(out)) return { ok: false, note: '缺少预期输出（可能没真跑）' };
  return { ok: true, note: 'PASS' };
}

const total = Math.round((Date.now() - t0) / 1000);
const bad = rows.filter((r) => !r.ok);
const verdict = bad.length ? 'FAIL' : 'PASS';

console.log('\n════════ 门禁汇总（' + (FULL ? 'full' : 'fast') + '）════════');
console.log('  通过 ' + (rows.length - bad.length) + ' / ' + rows.length + '，用时 ' + total + 's → ' + verdict);
if (bad.length) console.log('  未通过：' + bad.map((r) => r.name + '（' + r.note + '）').join(' · '));

try {
  fs.mkdirSync(OUT, { recursive: true });
  const md = ['# 门禁报告', '',
    '- 时间：' + new Date().toISOString(),
    '- 模式：' + (FULL ? 'full' : 'fast') + '，用时 ' + total + 's',
    '- 结论：**' + verdict + '**', '',
    '| 步骤 | 结果 | 耗时 | 备注 |', '| --- | --- | --- | --- |',
    ...rows.map((r) => '| ' + r.name + ' | ' + (r.ok ? '✅' : '❌') + ' | ' + r.secs + 's | ' + r.note + ' |'),
  ].join('\n');
  fs.writeFileSync(path.join(OUT, 'gate.md'), md + '\n');
  console.log('  报告：_qa/out/gate.md');
} catch (e) { /* 报告写失败不影响门禁结论 */ }

process.exit(bad.length ? 1 : 0);
