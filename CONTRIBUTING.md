# 参与贡献

## 开始之前

- 不要提交真实个人数据、导出 JSON、截图、签名材料或 token
- 功能改动先开 Issue 说明目标和验收方式
- 数据契约变更必须同步 `src/manifest.json` 与相关测试

## 本地验证

```bash
node tools/build.mjs
node tools/build.mjs --check
node tools/check-src.mjs
node tools/gen-schema.mjs --check
node _qa/data.js
node tools/check-assertions.mjs --check
node --test test/*.test.mjs
```

完整门禁：

```bash
node tools/gate.mjs --full
```

## 提交约定

- 一个提交只做一件事
- 提交信息使用中文或英文均可，但要说明“为什么”
- 不直接修改根目录 `工作生活台.html`；它是构建产物
- 不修改 `vendor/` 中的第三方文件；升级需同时更新校验值

## Pull Request

请说明：

1. 解决什么问题
2. 改了哪些文件
3. 如何验证
4. 是否有数据迁移/兼容性影响
5. 是否涉及隐私或第三方许可证

## 许可证

贡献代码默认按 MIT 许可证提交。
