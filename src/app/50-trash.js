// v133 回收站：只读墓碑，不新建数据集；恢复 = 清 deletedAt，彻底删除 = 物理移除。
// 入口在「数据与设置 → 回收站」。
var TRASH_DS_ALIAS={tasks:'task',actions:'action',releases:'release',platforms:'platform',ideas:'idea',schedule:'mplan',stats:'mstat',collection:'collection',notes:'note',topics:'topic',qa:'qa',sources:'source',models:'aimodel',defs:'habit',logs:'habitlog',daily:'daily',monthly:'monthly',yearly:'yearly',pomodoro:'pomodoro'};

function trashDsOf(key){
  var parts=String(key||'').split('/');
  var raw=parts[parts.length-1];
  if(raw==='items')return parts[0]||raw;
  return TRASH_DS_ALIAS[raw]||raw;
}
function trashLists(doc){
  doc=doc||data;
  var out=[];
  STRUCT.lists.forEach(function(k){out.push({key:k,list:doc[k]})});
  Object.keys(STRUCT.groups).forEach(function(g){
    (STRUCT.groups[g]||[]).forEach(function(k){out.push({key:g+'/'+k,list:doc[g]&&doc[g][k]})});
  });
  return out.filter(function(x){return isArr(x.list)});
}
function trashTitle(ds,rec){
  var t='';
  try{t=recordTitle(ds,rec)}catch(e){note('trash.title')}
  return t||rec.title||rec.name||rec.version||rec.date||rec.id||'未命名';
}
function trashEntries(doc){
  var out=[];
  trashLists(doc).forEach(function(x){
    x.list.forEach(function(rec){
      if(!isGone(rec))return;
      var ds=trashDsOf(x.key);
      out.push({key:x.key,ds:ds,label:(SCHEMA[ds]&&SCHEMA[ds].label)||x.key,rec:rec,title:trashTitle(ds,rec),at:Number(rec.deletedAt)||0});
    });
  });
  out.sort(function(a,b){return b.at-a.at});
  return out;
}
function trashFindList(doc,ds){
  var hit=null;
  trashLists(doc).some(function(x){if(trashDsOf(x.key)===ds){hit=x;return true}return false});
  return hit;
}
function trashRestoreRec(doc,ds,id){
  var x=trashFindList(doc,ds);if(!x)return false;
  var rec=findById(x.list,id);if(!rec||!isGone(rec))return false;
  rec.deletedAt='';rec.updatedAt=nowMs();return true;
}
function trashPurgeRec(doc,ds,id){
  var x=trashFindList(doc,ds);if(!x)return false;
  for(var i=0;i<x.list.length;i++){if(x.list[i].id===id&&isGone(x.list[i])){x.list.splice(i,1);return true}}
  return false;
}
function trashWhen(ts){
  var d=new Date(Number(ts));if(isNaN(d.getTime()))return '—';
  return ymd(d)+' '+pad(d.getHours())+':'+pad(d.getMinutes());
}
function setTrashHTML(){
  var entries=trashEntries(data),synced=syncMeta.rev!==0;
  var h='<section class="sec-card"><div class="sec-head"><div class="sec-tx"><h3>回收站</h3><p>删除的记录保留 90 天；恢复不会丢原有关联</p></div>'
    +'<div>'+(!synced&&entries.length?'<button class="nt-tb" data-act="trashcompact" type="button">清理 90 天前</button> <button class="nt-tb" data-act="trashclear" type="button">清空回收站</button>':'')+'</div></div><div class="sec-body">';
  if(!entries.length){
    h+='<div class="empty">回收站是空的。删除的记录会在这里保留 90 天，可随时恢复；彻底删除后不可恢复。</div></div></section>';return h;
  }
  h+='<div class="nt-list">';
  entries.forEach(function(e){
    h+='<div class="nt-li"><span class="t">'+esc(e.title)+'</span><span class="sp"></span>'
      +'<span class="meta">'+esc(e.label)+' · '+esc(trashWhen(e.at))+'</span>'
      +'<button class="nt-tb" data-act="trashrestore" data-ds="'+esc(e.ds)+'" data-id="'+esc(e.rec.id)+'" type="button">恢复</button>'
      +(!synced?'<button class="nt-tb" data-act="trashpurge" data-ds="'+esc(e.ds)+'" data-id="'+esc(e.rec.id)+'" type="button" title="彻底删除">彻底删除</button>':'')
      +'</div>';
  });
  h+='</div>';
  if(!synced)h+='<p class="hint" style="margin-top:10px">彻底删除会从本机数据文件移除，无法恢复。</p>';
  else h+='<p class="hint" style="margin-top:10px">此库同步过云端，保留墓碑以防删除被同步合并复活；不提供彻底删除。</p>';
  h+='</div></section>';
  return h;
}
function trashRestoreUI(ds,id){
  if(!recordCreatable(ds)){toast('手机端此模块只读（到电脑上恢复）');return}
  if(!trashRestoreRec(data,ds,id)){toast('记录不存在或已恢复');return}
  scheduleSave();refreshAll();toast('已恢复');
}
function trashPurgeUI(ds,id){
  if(syncMeta.rev!==0){toast('已同步过云端的库不提供彻底删除');return}
  if(!confirm('彻底删除这条记录？此操作不可恢复。'))return;
  if(!trashPurgeRec(data,ds,id)){toast('记录不存在');return}
  scheduleSave();refreshAll();toast('已彻底删除');
}
function trashClearUI(){
  if(syncMeta.rev!==0){toast('已同步过云端的库不提供清空回收站');return}
  if(!confirm('清空回收站？所有已删除记录将被彻底删除，无法恢复。'))return;
  var n=0;trashLists(data).forEach(function(x){
    for(var i=x.list.length-1;i>=0;i--){if(isGone(x.list[i])){x.list.splice(i,1);n++}}
  });
  scheduleSave();refreshAll();toast('已清空 '+n+' 条');
}
function trashCompactUI(){
  if(syncMeta.rev!==0){toast('已同步过云端的库不提供批量清理');return}
  var n=compactTombstones(90);
  scheduleSave();refreshAll();toast('已清理 '+n+' 条 90 天前的记录');
}
