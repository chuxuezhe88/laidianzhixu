// ============================================================================
// v136：移动端不再按数据集限制写权限。
// 桌面/移动共用同一套字段与系统字段规则；只读只由「系统生成字段」决定。
// 旧 MOBILE_WRITE / MOBILE_CREATE 白名单已移除。
function isMobileShell(){
  return !!(window.WBWidget||window.AndroidWidget||window.HarmonyWidget);
}
function mobileViewOn(){return window.innerWidth<=820}
function fieldWritable(ds,key){
  return !isSysReadonlyField(ds,fieldByKey(ds,key));
}
function recordCreatable(ds){return true}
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
function nativeShadowRestore(){
  try{
    var h=window.WBWidget||window.AndroidWidget||window.HarmonyWidget;
    if(!h||typeof h.readData!=='function'){toast('当前移动端不支持原生影子恢复');return false}
    var raw=h.readData();
    if(!raw){toast('没有可用的原生影子备份');return false}
    var doc=null;
    try{doc=JSON.parse(String(raw))}catch(e){toast('原生影子备份无法解析，未做任何改动');return false}
    if(!looksLikeDataDoc(doc)){toast('原生影子不像本应用数据，未做任何改动');return false}
    if(!confirm('从原生影子恢复会替换当前数据。\n恢复前会先留一份浏览器快照，确定继续吗？'))return false;
    var back=snapWrite('before-shadow-restore');
    if(!back.ok){toast('当前数据备份失败（'+back.err+'），未恢复');return false}
    var next=null;
    try{next=normalize(doc)}catch(e){toast('原生影子无法整理，未做任何改动');return false}
    data=next;scheduleSave();refreshAll();
    toast('已从原生影子恢复（当前状态也已留档）');
    return true;
  }catch(e){pushErr('native.shadow.restore',e);toast('原生影子恢复失败，未做任何改动');return false}
}
function mobileReadonlyBanner(ds){
  return '';
}
