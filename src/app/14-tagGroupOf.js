// ===== 多值字段（tags）的搜索 + 分组（2026-10-11）=====
// 起因：tags 字段一直是「候选平铺成芯片」，选项一多（收藏库一年 <2000 条）弹窗会被撑爆。
// 口径：
//   · **搜索框**：输入即筛选，纯客户端过滤，不改数据结构、不重渲染整个弹窗（避免输入框失焦）。
//   · **分组标题从选项 label 的「·」前缀派生**（如 "收藏 · 卡片笔记写作法" → 组「收藏」），
//     **不硬编码「收藏/笔记」** —— 这样所有 tags 字段都能自动受益，没有前缀的字段自动退化为平铺。
//   · 查询词只存在 ui.tagQ（内存态），不持久化：它是一次性筛选动作，不是用户偏好。
function tagGroupOf(label){
  var s=String(label==null?'':label);
  var i=s.indexOf('·');
  return (i>0)?s.slice(0,i).replace(/\s+$/,''):'';
}
function tagFilterOpts(ds,f,q){
  var list=fieldOpts(f);
  var k=String(q||'').trim().toLowerCase();
  if(!k)return list;
  return list.filter(function(o){
    var lab=(typeof o==='object')?o.label:o;
    return String(lab==null?'':lab).toLowerCase().indexOf(k)>=0;
  });
}
// 按组聚合：[{group:'', label:'', opts:[{value,label}]}]
function tagGroupedOpts(ds,f,q){
  var groups=[],index={};
  tagFilterOpts(ds,f,q).forEach(function(o){
    var val=(typeof o==='object')?o.value:o;
    var lab=(typeof o==='object')?o.label:o;
    var g=tagGroupOf(lab);
    var kk=g||'';
    if(!index[kk]){index[kk]={group:g,label:g,opts:[]};groups.push(index[kk])}
    index[kk].opts.push({value:val,label:lab});
  });
  return groups;
}

