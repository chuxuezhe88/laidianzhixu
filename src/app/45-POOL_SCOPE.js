// ============================================================================
// 【v113】类型池集中管理：从各模块页工具栏收回「数据与设置 → 类型选项」。
//   两池同屏：关卡/任务/行动共用 level|kind、图书馆 collection|kind。
//   AI 模型已独立为「内容 → AI模型」模块；kindadd/kinddel 处理器未变。
// ============================================================================
var POOL_LIST=['level|kind','collection|kind'];
var POOL_META={
  'collection|kind':{title:'收藏类型',desc:'图书馆「类型」下拉的选项，可自由增删；改动立即对全站生效',ph:'如 播客 / 漫画 / 专辑'},
  'level|kind':{title:'类型（关卡 / 任务 / 行动）',desc:'关卡、任务、行动三处「类型」下拉共用的同一份选项',ph:'如 科研 / 学习 / 生活 / 健康'},
};
// chip 列表 + 新增行。withHint=false 时不重复打印底部警告（设置页统一说明一次）。
function kindsBodyHTML(scope,ph,withHint){
  var parts=String(scope).split('|'),ds=parts[0],key=parts[1];
  var h='<div class="nt-kinds">';
  kindOptsOf(ds,key).forEach(function(k){
    h+='<span class="nt-kindchip"><span class="n">'+esc(k)+'</span>'
      +'<span class="c">'+kindUsedIn(ds,key,k)+' 条</span>'
      +'<button class="nt-tb" data-act="kinddel" data-scope="'+esc(scope)+'" data-v="'+esc(k)+'" title="删除该类型">'+ic('close')+'</button></span>';
  });
  // 收藏节保留原 id="newKind"（既有探针/断言锚定它），其余节用 data-kindadd 定位
  var idAttr=(scope==='collection|kind')?' id="newKind"':'';
  h+='</div>'
    +'<div class="row" style="margin-top:12px">新增类型 <input class="nt-tsel"'+idAttr+' data-kindadd="'+esc(scope)+'" placeholder="'+esc(ph)+'">'
    +'<button class="nt-new" data-act="kindadd" data-scope="'+esc(scope)+'">添加</button></div>';
  if(withHint!==false){
    h+='<p class="hint" style="margin-top:10px;line-height:1.7">'
      +'删除只影响选项本身，不会动已有记录的数据；若某类型下还有记录，需先在记录弹窗里改成别的类型再删，否则那些记录的类型会变成无法在下拉里选中的值。</p>';
  }
  return h;
}
// 设置页「类型选项」一格：三池同屏 + 统一删除说明
function typesSettingsHTML(){
  var h='<section class="sec-card" style="margin-bottom:16px">'
    +'<div class="sec-head"><div class="sec-tx"><h3>类型选项</h3>'
    +'<p>收藏 / 关卡-任务-行动两份选项集中在这里管理，改动立即全站生效</p></div></div>'
    +'<div class="sec-body"><p class="hint" style="margin:0;line-height:1.7">'
    +'删除只影响选项本身，不会动已有记录的数据；若某类型下还有记录，需先在记录弹窗里改成别的类型再删，否则那些记录的类型会变成无法在下拉里选中的值。</p></div></section>';
  POOL_LIST.forEach(function(scope){
    var meta=POOL_META[scope]||{title:'类型',desc:'',ph:''};
    h+='<section class="sec-card" style="margin-bottom:16px">'
      +'<div class="sec-head"><div class="sec-tx"><h3>'+esc(meta.title)+'</h3><p>'+esc(meta.desc)+'</p></div></div>'
      +'<div class="sec-body">'+kindsBodyHTML(scope,meta.ph,false)+'</div></section>';
  });
  return h;
}
