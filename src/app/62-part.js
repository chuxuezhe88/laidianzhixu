// ============================================================================
// 【v84·颜色三态】颜色 = 深色 / 浅色 / 跟随系统（用户拍板：原「主题」改名「颜色」）。
//   亮度层与皮肤层仍正交：data-theme 只管亮暗，data-appearance 固定 notebook。
//   浅色令牌在 22-style.css（Notion 中性白），
//   此前不可达只因首帧脚本写死 dark —— 所以这条不是"做新配色"，是解除写死。
//   ⚠️ THEME_KEY 复用老键 wb_xiren_theme_v1：以前存过的 'dark'/'light' 会被直接继承。
//   ⚠️ 绝不在 refreshAll() 里调 applyTheme：_qa/run.js 会手动设 data-appearance 验外观；
//      在那里被覆盖会让那组断言假红。
//   ⚠️ 「跟随系统」的 handler 只改两个 attribute，不 refreshAll：SVG 用 var() 自动重着色，
//      整页重绘会丢滚动位置与表单态。
