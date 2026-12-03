# 一键构建 Windows 安装包
# 用法：cd native/windows; .\build.ps1
# 前置：verify-env.ps1 四项全绿 + 已生成 src-tauri/icons/icon.ico

param(
    [switch]$Dev,        # 传 -Dev 走 cargo tauri dev（热重载前端）
    [switch]$SkipCopy    # 传 -SkipCopy 跳过复制（dist 已是最新时）
)

$ErrorActionPreference = 'Stop'
# 输出编码：脚本被重定向到文件/管道时，中文与装饰符不变乱码
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch {}
$OutputEncoding = [System.Text.Encoding]::UTF8

# Tauri CLI 有两种装法，命令名不同：
#   cargo install tauri-cli --version "^2"  → 提供 cargo-tauri，用 `cargo tauri ...`
#   npm i -g @tauri-apps/cli@^2            → 提供 tauri，用 `tauri ...`
# 这里自动探测，避免脚本写死某一种。
$cargoTauri = Get-Command 'cargo-tauri' -ErrorAction SilentlyContinue
$plainTauri = Get-Command 'tauri' -ErrorAction SilentlyContinue
if (-not $cargoTauri -and -not $plainTauri) {
    Write-Host "  ✗ 未找到 Tauri CLI。装法二选一：" -ForegroundColor Red
    Write-Host "      cargo install tauri-cli --version \"^2\" --locked" -ForegroundColor Yellow
    Write-Host "      npm i -g @tauri-apps/cli@^2" -ForegroundColor Yellow
    exit 1
}
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$root = Resolve-Path (Join-Path $here '..\..')
$srcHtml = Join-Path $root '工作生活台.html'
$distDir = Join-Path $here 'dist'
$distHtml = Join-Path $distDir 'index.html'
$stDir = Join-Path $here 'src-tauri'

function Step($n, $msg) { Write-Host "──── [$n] $msg ────" -ForegroundColor Cyan }
function Fail($msg)     { Write-Host "  ✗ $msg" -ForegroundColor Red; exit 1 }
function Done($msg)     { Write-Host "  ✓ $msg" -ForegroundColor Green }

# ---------- 1. 源文件 ----------
Step 1 "校验源文件"
if (-not (Test-Path $srcHtml)) { Fail "找不到 $srcHtml" }
$srcSize = (Get-Item $srcHtml).Length
Done ("工作生活台.html  " + [math]::Round($srcSize/1KB,1) + " KB")

# ---------- 2. 生成制品（唯一入口：tools/build.mjs） ----------
# 【2026-11-18 工程整改 A4】原先这里自己 Copy-Item，与 sync-page.sh 构成**两个复制实现**；
#   加上 android / harmony 各一份副本，一共四份可以各自漂移（实测确实漂成了 v83 / v85 / v87 三版）。
#   现在「版本注入 + 同步」只由 tools/build.mjs 做，本脚本只负责调它并抽回产物大小。
if (-not $SkipCopy) {
    Step 2 "生成制品（node tools/build.mjs）"
    Push-Location $root
    try { & node (Join-Path $root 'tools\build.mjs') }
    finally { Pop-Location }
    if ($LASTEXITCODE -ne 0) { Fail "tools/build.mjs 失败（exit $LASTEXITCODE）" }
} else {
    Step 2 "跳过制品生成（-SkipCopy）"
}
if (-not (Test-Path $distHtml)) { Fail "dist/index.html 不存在：先去掉 -SkipCopy 跑一次 node tools/build.mjs" }
Done ("dist/index.html  " + [math]::Round((Get-Item $distHtml).Length/1KB,1) + " KB")


# ---------- 3. 图标 ----------
Step 3 "校验图标"
$ico = Join-Path $stDir 'icons\icon.ico'
if (-not (Test-Path $ico)) {
    Write-Host "  ✗ 缺少 src-tauri/icons/icon.ico" -ForegroundColor Red
    Write-Host "    生成方法：npx @tauri-apps/cli icon .\icon-source.png" -ForegroundColor Yellow
    Write-Host "    （icon-source.png 用 1024×1024 的方图即可）" -ForegroundColor Yellow
    exit 1
}
Done "icons/icon.ico"

# ---------- 4. 构建 ----------
if ($Dev) {
    Step 4 "cargo tauri dev（Ctrl+C 退出）"
    Push-Location $stDir
    $ea = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    try { if ($cargoTauri) { & cargo tauri dev } else { & tauri dev } }
    finally { $ErrorActionPreference = $ea; Pop-Location }
    exit 0
}

Step 4 "cargo tauri build"
$t0 = Get-Date
Push-Location $stDir
try {
    # ⚠️ Tauri CLI 把 Info/Warning 写到 stderr —— 在 ErrorActionPreference=Stop 下
    #     PowerShell 会把它当 NativeCommandError 直接终止（实测首轮就是这么挂的）。
    #     所以这里临时切 Continue，只看 $LASTEXITCODE。
    $ea2 = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    try { if ($cargoTauri) { & cargo tauri build } else { & tauri build } }
    finally { $ErrorActionPreference = $ea2 }
    if ($LASTEXITCODE -ne 0) { Fail "构建失败（exit $LASTEXITCODE）" }
} finally {
    Pop-Location
}
$elapsed = [math]::Round(((Get-Date) - $t0).TotalMinutes, 1)
Done ("构建完成，耗时 " + $elapsed + " 分钟")

# ---------- 5. 产物 ----------
Step 5 "产物"
$bundle = Join-Path $stDir 'target\release\bundle'
$exe = Join-Path $stDir 'target\release\来点秩序.exe'
if (-not (Test-Path $exe)) { $exe = Join-Path $stDir 'target\release\LaidianZhixu.exe' }
if (Test-Path $exe) { Write-Host ("  exe:    " + $exe) -ForegroundColor White }

$setup = Get-ChildItem -Path $bundle -Filter '*-setup.exe' -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1
if ($setup) {
    Write-Host ("  安装包: " + $setup.FullName) -ForegroundColor White
    Write-Host ("  大小:   " + [math]::Round($setup.Length/1MB,1) + " MB") -ForegroundColor White
} else {
    Write-Host "  未找到 NSIS 安装包（检查 tauri.conf.json 的 bundle.targets）" -ForegroundColor Yellow
}

Write-Host "──── 下一步：装到本机试三件事 —— ────" -ForegroundColor Cyan
Write-Host "  1) 改一条数据 → %APPDATA%\com.xiren.worklife\data.json 是否随之更新"
Write-Host "  2) 点外链 → 系统浏览器是否被拉起（不是窗口内跳转）"
Write-Host "  3) 点「导出 JSON」→ 下载目录是否出现 JSON，且 toast 给出真实路径"
Write-Host "  4) 列面板拖拽能否换序（dragDropEnabled 是否真的生效）"
Write-Host "  任一条不过，先别谈体验 —— 这四条都是「静默失效」型问题。`n"
