// ============================================================================
var MOBILE_WRITE={action:'*',habitlog:'*',note:'*',qa:'*',
  // 【v99】mobile 可写：进度已拆成 total/done，白名单跟着换（progress 已不是字段，gen-schema 会报错指）
  collection:['status','total','done','rating'],task:['status','completedAt']};
  // 【v94】记账模块删除：原「手机端可写流水」的 entry 例外随之移除
var MOBILE_CREATE={action:1,habitlog:1,note:1,qa:1};

// 【v80】宿主判据：只有**原生移动壳**才进受限模式。
//   ⚠️ 权限判据绝对不能用 innerWidth，三个理由：
//     1) 桌面窗口可缩放，拖到 820 以下会让整个应用静默变成「手机端只读」；
//     2) innerWidth 是 CSS 像素 —— 1440 逻辑宽在 175% 系统缩放下 ≈ 823，不拖窗口也会进只读；
//     3) 只读是给「没有键盘、没有鼠标」的壳用的，与窗口宽度无关。
//   宽度仍然决定**交互形态**（拖柄是否渲染、删除是否用 confirm），那是 CSS 级的事，见下面三处。
//   ⚠️ Windows 壳的桥名必须是 WBHost 之类，**不能**叫 WBWidget ——
//      否则桌面端会被误判成移动壳，全应用只读。
function isMobileShell(){
  return !!(window.WBWidget||window.AndroidWidget||window.HarmonyWidget);
}
function mobileViewOn(){return window.innerWidth<=820}
function fieldWritable(ds,key){
  if(isSysReadonlyField(ds,fieldByKey(ds,key)))return false;
  if(!isMobileShell())return true;   // 【v80】权限只看宿主，不看窗口宽度
  var m=MOBILE_WRITE[ds];
  if(m==null)return false;
  if(m==='*')return true;
  var k=(key==='_done')?'status':key;     // 勾选框对应完成态字段（status 型数据集）
  return m.indexOf(k)>=0;
}
function recordCreatable(ds){return !isMobileShell()||!!MOBILE_CREATE[ds]}   // 【v80】同上
function mobileBack(){
  var handled=true;
  if(ui.mfilterOpen){ui.mfilterOpen=false;refreshPage()}
  else if(ui.modal){closeModal()}
  else if(ui.detail){closeDetail()}
  else if($('#nt')&&$('#nt').classList.contains('sideopen')){$('#nt').classList.remove('sideopen')}
  else handled=false;
  window.__wbBackHandled=handled;
}
function nativeShadowWrite(json){
  try{
    if(!isMobileShell())return;
    var h=window.WBWidget||window.AndroidWidget||window.HarmonyWidget;
    if(h&&typeof h.saveData==='function')h.saveData(json);
  }catch(e){note('native.shadow.write')}
}
function nativeShadowRead(){
  try{
    if(!isMobileShell())return null;
    var h=window.WBWidget||window.AndroidWidget||window.HarmonyWidget;
    if(!h||typeof h.readData!=='function')return null;
    var raw=h.readData();
    if(!raw)return null;
    return JSON.parse(String(raw));
  }catch(e){note('native.shadow.read');return null}
}
function mobileReadonlyBanner(ds){
  if(!isMobileShell()||MOBILE_WRITE[ds]!=null)return '';   // 【v80】同上
  return '<div class="nt-hintbar">📱 手机端此模块只读（结构与门槛请到电脑上编辑）</div>';
}
