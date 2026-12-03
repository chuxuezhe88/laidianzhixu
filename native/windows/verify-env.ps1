# Windows 端环境自检（Tauri 2）
# 用法：cd native/windows; .\verify-env.ps1
# 只读检查，不安装任何东西。

$ErrorActionPreference = 'Continue'

# rustup 把 cargo 装在 %USERPROFILE%\.cargo\bin，并写进用户 PATH ——
# 但当前终端进程是加装之前启动的，读不到。这里补一次，免得每次都要「重开终端」。
$cargoBin = Join-Path $env:USERPROFILE '.cargo\bin'
if ((Test-Path $cargoBin) -and ($env:PATH -notlike "*$cargoBin*")) {
    $env:PATH = "$cargoBin;$env:PATH"
}
$fail = 0

function Ok($msg)   { Write-Host "  [OK]   $msg" -ForegroundColor Green }
function Bad($msg)  { Write-Host "  [缺]   $msg" -ForegroundColor Red; $script:fail++ }
function Warn($msg) { Write-Host "  [注意] $msg" -ForegroundColor Yellow }

Write-Host "════ 《来点秩序》Windows 构建环境自检 ════" -ForegroundColor Cyan

# --- 1. Rust ---
Write-Host "──── 1. Rust 工具链 ────"
$rustc = Get-Command rustc -ErrorAction SilentlyContinue
$cargo = Get-Command cargo -ErrorAction SilentlyContinue
if ($rustc) {
    Ok ("rustc " + (& rustc --version))
} else {
    Bad "rustc 未找到。装 Rust：winget install Rustlang.Rustup（国内先设 RUSTUP_DIST_SERVER 镜像）"
}
if ($cargo) {
    Ok ("cargo " + (& cargo --version))
} else {
    Bad "cargo 未找到（与 rustc 同源，装 rustup 即可）"
}

# --- 2. MSVC 链接器 ---
Write-Host "──── 2. MSVC 工具链（Rust 在 Windows 上默认用 msvc target） ────"
$vswhere = "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe"
$hasMsvc = $false
if (Test-Path $vswhere) {
    $p = & $vswhere -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath 2>$null
    if ($p) { $hasMsvc = $true; Ok ("Visual Studio Build Tools: " + $p) }
}
if (-not $hasMsvc) {
    $link = Get-Command link.exe -ErrorAction SilentlyContinue
    if ($link) { $hasMsvc = $true; Ok ("link.exe: " + $link.Source) }
}
if (-not $hasMsvc) {
    Bad "未找到 MSVC C++ 工具。装：winget install Microsoft.VisualStudio.2022.BuildTools，勾选「使用 C++ 的桌面开发」"
}

# --- 3. Node / npm（生成图标与 CLI 用）---
Write-Host "──── 3. Node / npm ────"
$node = Get-Command node -ErrorAction SilentlyContinue
if ($node) { Ok ("node " + (& node --version)) } else { Warn "node 未找到（仅在用 npx 生成图标/CLI 时需要）" }
$npm = Get-Command npm -ErrorAction SilentlyContinue
if ($npm) { Ok ("npm " + (& npm --version)) } else { Warn "npm 未找到（可改用 cargo install tauri-cli）" }

# --- 4. WebView2 运行时 ---
Write-Host "──── 4. WebView2 运行时（Tauri 2 的渲染引擎依赖） ────"
$guids = @('{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}')
$wv = $null
foreach ($g in $guids) {
    foreach ($root in @('HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients',
                        'HKLM:\SOFTWARE\Microsoft\EdgeUpdate\Clients',
                        'HKCU:\SOFTWARE\Microsoft\EdgeUpdate\Clients')) {
        $k = Join-Path $root $g
        if (Test-Path $k) {
            $v = (Get-ItemProperty $k -ErrorAction SilentlyContinue).pv
            if ($v) { $wv = $v; break }
        }
    }
}
if ($wv) {
    Ok ("WebView2 " + $wv)
} else {
    Bad "WebView2 运行时未检测到。Win11 自带；Win10 需装 Evergreen Runtime"
}

# --- 5. 工程文件完整性 ---
Write-Host "──── 5. 工程文件 ────"
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$need = @(
    'src-tauri\Cargo.toml',
    'src-tauri\build.rs',
    'src-tauri\tauri.conf.json',
    'src-tauri\src\main.rs',
    'src-tauri\src\lib.rs',
    'src-tauri\capabilities\default.json'
)
foreach ($f in $need) {
    if (Test-Path (Join-Path $here $f)) { Ok $f } else { Bad ("缺失：" + $f) }
}

$icon = Join-Path $here 'src-tauri\icons\icon.ico'
if (Test-Path $icon) {
    Ok "src-tauri\icons\icon.ico"
} else {
    Warn "src-tauri\icons\icon.ico 缺失 —— 构建前必须生成：npx @tauri-apps/cli icon .\icon-source.png"
}

$src = Join-Path $here '..\..\工作生活台.html'
if (Test-Path $src) {
    Ok ("源文件在：" + (Resolve-Path $src).Path)
} else {
    Bad "找不到 ../../工作生活台.html"
}

# --- 6. 端口占用（cargo tauri dev 用 1420）---
Write-Host "──── 6. 开发端口 ────"
$busy = Get-NetTCPConnection -LocalPort 1420 -State Listen -ErrorAction SilentlyContinue
if ($busy) { Warn "端口 1420 被占用，cargo tauri dev 会失败" } else { Ok "端口 1420 空闲" }

# --- 汇总 ---
Write-Host "════ 结论 ════" -ForegroundColor Cyan
if ($fail -eq 0) {
    Write-Host "  ✅ 环境已就绪，可以执行 .\build.ps1" -ForegroundColor Green
    exit 0
} else {
    Write-Host ("  ❌ " + $fail + " 项缺失，先补齐再构建") -ForegroundColor Red
    exit 1
}
