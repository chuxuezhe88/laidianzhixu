// ============================================================================
// 【v107】更新检查：只做「提示」，不自动下载 / 不自动安装。
//
// 为什么先只做提示：自动下载安装需要 Tauri updater 插件 + 一套签名的更新源
//   （更新包必须用另一个签名私钥签，和安装包 Authenticode 不是一回事）。当前还没有
//   发布基础设施，先把「知道有新版本」这条链路做通；下载安装仍走手动覆盖安装。
//
// 更新源 = 一份静态 JSON（默认关闭，发布到 GitHub 后把 UPDATE_URL 指过去）：
//   { "version": "v107", "url": "https://github.com/<owner>/<repo>/releases/tag/v107",
//     "notes": "本次更新…" }
//
// 比较口径：只比主版本号（v107 > v106）。patch（如 106.3.1）属于工具链发版，
//   产品页不变（APP_VERSION 仍是 v106），不应该弹给用户。
//
// 自动检查每 24 小时最多一次（localStorage 记时间）；手动检查不受限。
// 失败只改 About 里的状态文案，不弹错误弹窗、不影响启动。
// ============================================================================
var UPDATE_URL='';                       // 例：https://raw.githubusercontent.com/<owner>/<repo>/main/latest.json
var UPDATE_EVERY_MS=24*3600*1000;
var UPDATE={state:'idle',latest:'',url:'',notes:'',err:'',checkedAt:0,busy:false};

function updMajor(v){var m=String(v==null?'':v).match(/(\d+)/);return m?Number(m[1]):0}
function updIsNewer(remote,local){return updMajor(remote)>updMajor(local)}
function updShouldAutoCheck(last,now){return !last||(now-last)>=UPDATE_EVERY_MS}
function updSrc(){return lsGet('wb.update.url')||UPDATE_URL}
function updLast(){return Number(lsGet('wb.update.last')||0)||0}
function updTouch(){lsSet('wb.update.last',String(Date.now()))}
function updSetUrl(u){lsSet('wb.update.url',String(u||''))}

// 关于页那一行的内容（由 setAboutHTML 调用；状态由 UPDATE 驱动）
function updRowHTML(){
  var src=updSrc(),s=UPDATE.state;
  if(!src)return '<span class="muted">更新源未配置（发布到 GitHub 后会指向最新版本清单）</span>';
  var btn='<button class="nt-tb" data-act="updcheck"'+(s==='checking'?' disabled':'')+'>检查更新</button>';
  if(s==='checking')return '<span class="muted">检查中…</span> '+btn;
  if(s==='new')return '<b>发现新版本 '+esc(UPDATE.latest)+'</b> <a class="nt-tb" target="_blank" href="'+esc(UPDATE.url||'#')+'" style="text-decoration:none">打开发布页</a> '+btn;
  if(s==='error')return '<span style="color:var(--red)">检查失败：'+esc(UPDATE.err)+'</span> '+btn;
  if(s==='current')return '<span class="muted">已是最新（'+esc(APP_VERSION)+'）</span> '+btn;
  return '<span class="muted">未检查</span> '+btn;
}

function updCheck(manual){
  var src=updSrc();
  if(!src){UPDATE.state='unconfigured';return Promise.resolve(UPDATE.state)}
  if(UPDATE.busy)return Promise.resolve(UPDATE.state);
  UPDATE.busy=true;UPDATE.state='checking';UPDATE.err='';
  if(manual)refreshAll();
  return fetch(src,{cache:'no-store'}).then(function(r){
    if(!r||!r.ok)throw new Error('HTTP '+((r&&r.status)||'?'));
    return r.json();
  }).then(function(man){
    UPDATE.busy=false;UPDATE.checkedAt=Date.now();
    UPDATE.latest=String((man&&man.version)||'');
    UPDATE.url=String((man&&man.url)||'');
    UPDATE.notes=String((man&&man.notes)||'');
    UPDATE.state=updIsNewer(UPDATE.latest,APP_VERSION)?'new':'current';
    updTouch();refreshAll();
    if(manual)toast(UPDATE.state==='new'?('发现新版本 '+UPDATE.latest):'已是最新版本');
    else if(UPDATE.state==='new')toast('发现新版本 '+UPDATE.latest+'（设置 → 关于）');
    return UPDATE.state;
  }).catch(function(e){
    UPDATE.busy=false;UPDATE.state='error';
    UPDATE.err=String((e&&e.message)||e||'网络错误');UPDATE.checkedAt=Date.now();
    updTouch();refreshAll();
    if(manual)toast('检查更新失败：'+UPDATE.err);
    return 'error';
  });
}

// boot 末尾调用：有源、且距上次 ≥24h 才静默检查
function updBootCheck(){
  if(!updSrc()||!updShouldAutoCheck(updLast(),Date.now()))return;
  try{updCheck(false)}catch(e){note('update.boot')}
}
