// Tauri 构建脚本：读取 tauri.conf.json、生成前端资源清单与权限 schema。
// 不做任何自定义逻辑 —— 保持为空实现是最省心的，升级 Tauri 时无需改这里。
fn main() {
    tauri_build::build()
}
