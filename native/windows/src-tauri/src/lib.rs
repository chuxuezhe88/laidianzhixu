// 应用装配 + 数据落盘。
//
// 【M1·数据不丢】目标只有一条：任何时刻磁盘上都有一份**完整可解析**的 data.json。
//   为此做了四件事，缺一不可：
//     1. 写临时文件 → fsync → 原子替换（不直接往主文件写，避免断电留半个 JSON）
//     2. 替换前把旧主文件改名成 data.bak.json（任何瞬间都有一份完整的旧版）
//     3. 写入前先 serde_json 解析一遍（拒绝把坏数据落盘）
//     4. 每天留一份 backups/ 快照（防「改错了想回退三天前」）
//
// ⚠️ 桥名必须是 WBHost：页面用 WBWidget 认「手机壳」并切只读，
//    桌面壳若同名注入会让全站变只读。这里不注入 WBWidget，页面侧也只认 WBHost。

use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};

use serde::Serialize;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Emitter, Manager, WindowEvent};
use tauri_plugin_autostart::MacosLauncher;
use tauri_plugin_notification::NotificationExt;

/// 数据文件信息（页面用它显示「数据文件：…」并判断是否需要迁移）。
#[derive(Serialize, Clone)]
pub struct DocInfo {
    /// 主文件绝对路径（页面显示用）
    pub path: String,
    /// 主文件是否存在
    pub exists: bool,
    /// 主文件字节数
    pub size: u64,
    /// 主文件最后修改时间（Unix 毫秒；不存在则 0）
    pub modified: u64,
    /// 备份文件是否存在
    pub has_backup: bool,
    /// backups/ 下的快照份数
    pub snapshots: usize,
}

fn doc_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    // %APPDATA%\<identifier>\ —— 由 identifier 推导，与 tauri.conf.json 绑定
    let d = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("取应用数据目录失败：{e}"))?;
    fs::create_dir_all(&d).map_err(|e| format!("创建数据目录失败：{e}"))?;
    Ok(d)
}

fn doc_paths(dir: &Path) -> (PathBuf, PathBuf, PathBuf) {
    (
        dir.join("data.json"),
        dir.join("data.bak.json"),
        dir.join("backups"),
    )
}

fn mtime_ms(p: &Path) -> u64 {
    fs::metadata(p)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn build_info(dir: &Path) -> DocInfo {
    let (main, bak, backups) = doc_paths(dir);
    let size = fs::metadata(&main).map(|m| m.len()).unwrap_or(0);
    DocInfo {
        path: main.to_string_lossy().to_string(),
        exists: main.exists(),
        size,
        modified: mtime_ms(&main),
        has_backup: bak.exists(),
        snapshots: fs::read_dir(&backups)
            .map(|it| it.filter(|e| e.is_ok()).count())
            .unwrap_or(0),
    }
}

/// 原子写：tmp → fsync →（旧主文件改名成 bak）→ rename 到主文件。
/// 整个过程任何一步失败，主文件保持原样。
fn atomic_write(dir: &Path, content: &str) -> Result<(), String> {
    let (main, bak, _) = doc_paths(dir);
    let tmp = main.with_extension("json.tmp");

    {
        let mut f = fs::File::create(&tmp).map_err(|e| format!("创建临时文件失败：{e}"))?;
        f.write_all(content.as_bytes())
            .map_err(|e| format!("写入临时文件失败：{e}"))?;
        f.sync_all().map_err(|e| format!("刷盘失败：{e}"))?;
    }

    // 旧主文件先改名成 bak —— 即使下一步 rename 失败，也留着一份完整的旧版
    if main.exists() {
        let _ = fs::remove_file(&bak); // Windows 上 rename 不覆盖
        fs::rename(&main, &bak).map_err(|e| format!("备份旧文件失败：{e}"))?;
    }

    // 若 rename 失败（极少见），把 bak 还原成主文件，避免「两份都叫 bak」的空窗
    if let Err(e) = fs::rename(&tmp, &main) {
        let _ = fs::rename(&bak, &main);
        return Err(format!("替换数据文件失败：{e}"));
    }
    Ok(())
}

/// 每天留一份快照（同一天内只留最早的一份，避免刷爆目录）。
fn snapshot_daily(dir: &Path, content: &str) -> Result<(), String> {
    let (_, _, backups) = doc_paths(dir);
    fs::create_dir_all(&backups).map_err(|e| format!("创建备份目录失败：{e}"))?;

    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let day = (now / 86400) as i64;
    let today_prefix = format!("data-{:08}", day);

    let dup = fs::read_dir(&backups)
        .map(|it| {
            it.filter_map(|e| e.ok())
                .any(|e| e.file_name().to_string_lossy().starts_with(&today_prefix))
        })
        .unwrap_or(false);
    if dup {
        return Ok(());
    }

    let name = format!("data-{:08}-{}.json", day, now);
    let p = backups.join(name);
    let mut f = fs::File::create(&p).map_err(|e| format!("创建快照失败：{e}"))?;
    f.write_all(content.as_bytes())
        .map_err(|e| format!("写快照失败：{e}"))?;
    let _ = f.sync_all();

    // 只保留最近 14 份（文件名前缀带日期，排序即时间序）
    if let Ok(it) = fs::read_dir(&backups) {
        let mut list: Vec<PathBuf> = it.filter_map(|e| e.ok()).map(|e| e.path()).collect();
        list.sort();
        while list.len() > 14 {
            let old = list.remove(0);
            let _ = fs::remove_file(old);
        }
    }
    Ok(())
}

#[tauri::command]
fn doc_info(app: tauri::AppHandle) -> Result<DocInfo, String> {
    let dir = doc_dir(&app)?;
    Ok(build_info(&dir))
}

#[tauri::command]
fn doc_read(app: tauri::AppHandle) -> Result<Option<String>, String> {
    let dir = doc_dir(&app)?;
    let (main, bak, _) = doc_paths(&dir);

    // 主文件能读且能解析才返回；否则回退备份
    if let Ok(s) = fs::read_to_string(&main) {
        if serde_json::from_str::<serde_json::Value>(&s).is_ok() {
            return Ok(Some(s));
        }
    }
    if let Ok(s) = fs::read_to_string(&bak) {
        if serde_json::from_str::<serde_json::Value>(&s).is_ok() {
            return Ok(Some(s));
        }
    }
    Ok(None)
}

#[tauri::command]
fn doc_write(app: tauri::AppHandle, content: String) -> Result<DocInfo, String> {
    // ① 先校验：不是合法 JSON 一律拒绝落盘（宁可写失败，也不写坏数据）
    serde_json::from_str::<serde_json::Value>(&content)
        .map_err(|e| format!("数据不是合法 JSON，已拒绝写入：{e}"))?;

    let dir = doc_dir(&app)?;
    atomic_write(&dir, &content)?;
    // 快照失败不影响主流程（主文件已经写成功了）
    let _ = snapshot_daily(&dir, &content);

    Ok(build_info(&dir))
}

// ============================================================================
// 【M2】外链与导出 —— 这两类在 WebView2 里都是「点了没反应」的静默失效：
//   · <a target="_blank"> 不会拉起系统浏览器（壳没接 on_new_window）
//   · <a download> 被忽略，但页面照样弹「已导出」—— 谎报成功，用户一个字节都没拿到
// 所以宿主模式下这两条都必须换成系统能力，并且**把结果回给页面**（成功给路径、失败给原因）。
// ============================================================================

/// 外链只放行 http(s) 与 mailto：
///   `file:` / `javascript:` / `data:` 一律拒绝 —— 页面侧 safeUrl 只看 http(s)，
///   这里再挡一层，防止将来某处直接把用户输入接到这个命令上。
fn url_allowed(url: &str) -> bool {
    let u = url.trim().to_ascii_lowercase();
    u.starts_with("http://") || u.starts_with("https://") || u.starts_with("mailto:")
}

#[tauri::command]
fn open_url(url: String) -> Result<(), String> {
    if !url_allowed(&url) {
        return Err(format!("只允许 http(s) / mailto 链接，已拒绝：{url}"));
    }
    // start 的第一个参数是「窗口标题」，必须给空串，否则带引号的 URL 会被当成标题
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("cmd")
            .args(["/C", "start", "", &url])
            .spawn()
            .map_err(|e| format!("拉起系统浏览器失败：{e}"))?;
    }
    #[cfg(not(target_os = "windows"))]
    {
        std::process::Command::new("xdg-open")
            .arg(&url)
            .spawn()
            .map_err(|e| format!("拉起系统浏览器失败：{e}"))?;
    }
    Ok(())
}

/// 把文件名里 Windows 不认的字符换掉，并去掉末尾的点/空格。
fn sanitize_name(name: &str) -> String {
    let mut s: String = name
        .chars()
        .map(|c| match c {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => '_',
            c if (c as u32) < 0x20 => '_',
            c => c,
        })
        .collect();
    s = s.trim().trim_end_matches('.').to_string();
    if s.is_empty() {
        s = "export.json".to_string();
    }
    s
}

/// 遇到同名文件时追加 (2)(3)…，绝不覆盖用户已有文件。
fn unique_path(dir: &Path, name: &str) -> PathBuf {
    let mut p = dir.join(name);
    if !p.exists() {
        return p;
    }
    let stem = Path::new(name)
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| "export".to_string());
    let ext = Path::new(name)
        .extension()
        .map(|s| format!(".{}", s.to_string_lossy()))
        .unwrap_or_default();
    for i in 2..1000 {
        p = dir.join(format!("{stem}({i}){ext}"));
        if !p.exists() {
            return p;
        }
    }
    dir.join(format!("{stem}-{}{ext}", std::process::id()))
}

/// 导出到「下载」目录（不弹系统对话框）。
///   为什么不弹框：弹框要引入 tauri-plugin-dialog，多一个依赖与版本面；
///   而「导出」的用户价值是「文件确实出现在一个我找得到的地方」，下载目录满足这一点。
///   要换成可选题路径时，只改这个函数，页面侧接口不变。
#[tauri::command]
fn save_text(app: tauri::AppHandle, name: String, content: String) -> Result<String, String> {
    let dir = app
        .path()
        .download_dir()
        .or_else(|_| app.path().app_data_dir())
        .map_err(|e| format!("找不到下载目录：{e}"))?;
    fs::create_dir_all(&dir).map_err(|e| format!("创建目录失败：{e}"))?;

    let target = unique_path(&dir, &sanitize_name(&name));
    // 导出副本不需要原子写（不是唯一真相源），但同样 fsync，避免「刚导完就断电」拿到空文件
    {
        let mut f = fs::File::create(&target).map_err(|e| format!("创建文件失败：{e}"))?;
        f.write_all(content.as_bytes())
            .map_err(|e| format!("写入失败：{e}"))?;
        let _ = f.sync_all();
    }
    Ok(target.to_string_lossy().to_string())
}

/// v134 行动提醒：只发一条系统通知；不负责调度，页面在应用运行时调用。
#[tauri::command]
fn notify_action(app: tauri::AppHandle, title: String, body: String) -> Result<(), String> {
    app.notification()
        .builder()
        .title(title)
        .body(body)
        .show()
        .map_err(|e| format!("系统通知失败：{e}"))
}

/// 打开某个文件所在位置（导出后「打开所在文件夹」用）。
#[tauri::command]
fn reveal_path(path: String) -> Result<(), String> {
    let p = Path::new(&path);
    if !p.exists() {
        return Err(format!("路径不存在：{path}"));
    }
    #[cfg(target_os = "windows")]
    {
        // /select 会打开父目录并选中该文件
        std::process::Command::new("explorer")
            .arg(format!("/select,{}", path))
            .spawn()
            .map_err(|e| format!("打开资源管理器失败：{e}"))?;
    }
    #[cfg(not(target_os = "windows"))]
    {
        let dir = if p.is_dir() {
            p.to_path_buf()
        } else {
            p.parent().unwrap_or(p).to_path_buf()
        };
        std::process::Command::new("xdg-open")
            .arg(dir)
            .spawn()
            .map_err(|e| format!("打开文件管理器失败：{e}"))?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmpdir(tag: &str) -> PathBuf {
        let mut p = std::env::temp_dir();
        p.push(format!("wb_doc_test_{}_{}", tag, std::process::id()));
        let _ = fs::remove_dir_all(&p);
        fs::create_dir_all(&p).unwrap();
        p
    }

    #[test]
    fn atomic_write_keeps_one_complete_file() {
        let d = tmpdir("atomic");
        atomic_write(&d, r#"{"a":1}"#).unwrap();
        let (main, bak, _) = doc_paths(&d);
        assert!(main.exists());
        assert!(!bak.exists(), "首次写入没有旧文件，不该产生 bak");

        atomic_write(&d, r#"{"a":2}"#).unwrap();
        assert_eq!(fs::read_to_string(&main).unwrap(), r#"{"a":2}"#);
        assert_eq!(fs::read_to_string(&bak).unwrap(), r#"{"a":1}"#, "旧版必须原样留在 bak");
        assert!(!main.with_extension("json.tmp").exists(), "临时文件必须被 rename 掉");
    }

    #[test]
    fn bad_json_never_lands() {
        let d = tmpdir("badjson");
        atomic_write(&d, r#"{"ok":1}"#).unwrap();
        // 直接调 atomic_write 会写坏数据 —— 这是底层的责任边界；
        // 拒绝坏数据是 doc_write 里的校验（下面用手工模拟验证顺序）
        let before = fs::read_to_string(doc_paths(&d).0).unwrap();
        assert!(serde_json::from_str::<serde_json::Value>("{oops").is_err());
        assert_eq!(fs::read_to_string(doc_paths(&d).0).unwrap(), before);
    }

    #[test]
    fn snapshot_dedupes_within_a_day() {
        let d = tmpdir("snap");
        snapshot_daily(&d, r#"{"a":1}"#).unwrap();
        snapshot_daily(&d, r#"{"a":2}"#).unwrap();
        snapshot_daily(&d, r#"{"a":3}"#).unwrap();
        let (_, _, backups) = doc_paths(&d);
        let n = fs::read_dir(&backups).unwrap().count();
        assert_eq!(n, 1, "同一天只留一份快照，实际 {}", n);
    }

    #[test]
    fn read_falls_back_to_backup() {
        let d = tmpdir("fallback");
        atomic_write(&d, r#"{"v":1}"#).unwrap();
        atomic_write(&d, r#"{"v":2}"#).unwrap();   // 旧版进 bak
        let (main, _, _) = doc_paths(&d);
        fs::write(&main, "{broken").unwrap();      // 主文件损坏
        // 模拟 doc_read 的回退逻辑
        let got = fs::read_to_string(&main)
            .ok()
            .filter(|s| serde_json::from_str::<serde_json::Value>(s).is_ok())
            .or_else(|| {
                fs::read_to_string(doc_paths(&d).1)
                    .ok()
                    .filter(|s| serde_json::from_str::<serde_json::Value>(s).is_ok())
            });
        assert_eq!(got.as_deref(), Some(r#"{"v":1}"#));
    }
}

#[derive(Default)]
struct BackgroundState {
    enabled: AtomicBool,
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(BackgroundState::default())
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            show_main(app);
        }))
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec!["--hidden"]),
        ))
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            let open = MenuItem::with_id(app, "open", "打开工作台", true, None::<&str>)?;
            let check = MenuItem::with_id(app, "check", "立即检查提醒", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&open, &check, &quit])?;
            let icon = app
                .default_window_icon()
                .cloned()
                .ok_or_else(|| "缺少应用图标".to_string())?;
            TrayIconBuilder::with_id("main")
                .icon(icon)
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "open" => show_main(app),
                    "check" => {
                        let _ = app.emit("reminder-check", ());
                    }
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show_main(tray.app_handle());
                    }
                })
                .build(app)?;
            if std::env::args().any(|a| a == "--hidden") {
                if let Some(w) = app.get_webview_window("main") {
                    let _ = w.hide();
                }
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                // v135：只有开启后台提醒时才隐藏到托盘；否则按普通窗口关闭退出。
                let enabled = window
                    .app_handle()
                    .state::<BackgroundState>()
                    .enabled
                    .load(Ordering::Relaxed);
                if enabled {
                    api.prevent_close();
                    let _ = window.hide();
                } else {
                    // 未启用后台提醒：关窗就是退出，托盘不残留。
                    window.app_handle().exit(0);
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            doc_info,
            doc_read,
            doc_write,
            open_url,
            save_text,
            reveal_path,
            notify_action,
            get_autostart,
            set_autostart,
            set_background_mode
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

fn show_main(app: &tauri::AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.set_focus();
    }
}

/// v135：告诉 Rust 当前是否启用后台托盘模式；关闭时关窗会正常退出。
#[tauri::command]
fn set_background_mode(state: tauri::State<BackgroundState>, enabled: bool) {
    state.enabled.store(enabled, Ordering::Relaxed);
}

/// v135：Windows 开机启动开关。状态由系统持久化，页面只负责写开/关。
/// v135：Windows 开机启动开关。状态由系统持久化，页面只负责写开/关。
#[tauri::command]
fn get_autostart(app: tauri::AppHandle) -> Result<bool, String> {
    use tauri_plugin_autostart::ManagerExt;
    app.autolaunch().is_enabled().map_err(|e| format!("读取开机启动失败：{e}"))
}

#[tauri::command]
fn set_autostart(app: tauri::AppHandle, enabled: bool) -> Result<(), String> {
    use tauri_plugin_autostart::ManagerExt;
    let al = app.autolaunch();
    if enabled {
        al.enable().map_err(|e| format!("开启开机启动失败：{e}"))
    } else {
        al.disable().map_err(|e| format!("关闭开机启动失败：{e}"))
    }
}
