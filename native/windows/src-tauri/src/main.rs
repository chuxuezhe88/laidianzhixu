// Windows 入口：唯一职责是把控制权交给 lib.rs 的 run()。
// windows_subsystem = "windows" 让 release 构建不弹控制台窗口；
// debug 构建保留控制台，方便看 panic 与日志。
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    worklife_lib::run()
}
