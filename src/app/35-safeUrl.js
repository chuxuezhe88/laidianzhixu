// ============================================================================
function safeUrl(v){
  var s=String(v==null?'':v).replace(/^\s+|\s+$/g,'');
  return /^https?:\/\/[^<>"'\s]+$/i.test(s)?s:'';
}
function linkHTML(v,plain){
  var s=safeUrl(v);
  if(!s)return plain?'<span class="muted">—</span>':'';
  var show=s.replace(/^https?:\/\//i,'');
  return '<a class="nt-link" href="'+esc(s)+'" target="_blank" rel="noopener noreferrer" title="'+esc(s)+'">'
    +esc(cut(show,42))+'</a>';
}

function cellHTML(ds,f,r){
  if(f.calc){var tv=f.calc(r),tc=f.color?f.color(r):'';return '<span'+(tc?(' style="color:'+tc+'"'):'')+'>'+esc(tv)+'</span>'}
  var v=r[f.key];
  if(f.type==='url')return linkHTML(v,true);
  if(f.type==='tags'){
    if(!isArr(v)||!v.length)return '<span class="muted">—</span>';
    var names=v.map(function(id){return fkName(f.key,id)}).filter(Boolean);
    return names.length?esc(cut(names.join('、'),36)):('<span class="muted">'+v.length+' 项</span>');
  }
  if(f.type==='reqs'){
    if(!isArr(v)||!v.length)return '<span class="muted">—</span>';
    return esc(cut(v.map(function(it){return (qualityName(it.qualityId)||'未指定')+'≥'+Number(it.threshold||0)}).join('、'),36));
  }
  if(f.key==='priority'){
    // 【v71·四象限】红 / 琥珀 / 绿 / 蓝四档色；表格格子里只放罗马数字，全称进 title
    if(v==null||v==='')return '<span class="muted">—</span>';
    return chipHTML(prioShort(v),PRIO_COLOR[String(v)]||'',{title:String(v)});
  }
  if(f.type==='select'){
    var lab=labelOf(ds,f.key,v);
    if(!lab)return '<span class="muted">—</span>';
    return chipHTML(lab,STCOLOR[lab]||'');
  }
  // 【v71·timeFmt】番茄钟的起止时间（'HH:MM' 文本）按设置显示：24 制原样 / 12 制「下午 2:30」。
  //   只在这一处收口 —— 表格、卡片、搜索都由 cellHTML / 各自的渲染点复用同一条口径。
  if((f.key==='startAt'||f.key==='endAt')&&f.type!=='date'){
    if(v==null||v==='')return '<span class="muted">—</span>';
    return esc(fmtTime(v));
  }
  if(f.type==='date')return dueHTML(ds,f,r);
  // 【v73·记账】金额单元格：空值是「—」而不是 0.00（空 ≠ 0），显示统一走 fmtCents。
  if(f.type==='money')return (v===''||v==null)?'<span class="muted">—</span>':esc(fmtCents(v));
  if(f.type==='number')return (v===''||v==null)?'<span class="muted">—</span>':esc(String(v));
  if(f.type==='textarea')return v?esc(cut(v,42)):'<span class="muted">—</span>';
  var s=labelOf(ds,f.key,v);
  return s?esc(cut(String(s),40)):'<span class="muted">—</span>';
}
function tblHTML(view){
  var ds=view.ds;
  var cols=colsOf(view);   // 【v77】列源统一走 colsOf（支持用户配置的显隐与顺序）
  var rows=rowsOf(view);
  // 【第八批·第五回·2026-10-15】表格视图的运行时分组/排序（2026-10-13 起支持）：
  //   分组 → 复用 buildBuckets，渲染为**表内分组头行**（保列不丢）；
  //   排序 → **已上移到 rowsOf 取数层统一做掉**（本行删掉了原来的二次 sort，避免双处维护——
  //   rowsOf 里 vcfg 排序覆盖全站消费方，表格只是其中之一）；vc 在此仅用于分组渲染。
  var vc=vcfgAllowed(view)?vcfgOf(view):null;
  // 【滴答一期】行内子行动：view.subrows={ds,fk} → 父行可展开，缩进渲染子记录（可就地勾选 / 回车速建）。
  //   展开态存 ui.expand['<父ds>:<父id>']（纯内存态，随会话；不持久化、不进 data）。
  var sub=view.subrows||null;
  // 【v120】核心派生列（倒计时）插在核心字段之后，其余派生列仍在末尾
  var coreEx=(view.extra||[]).filter(function(x){return !!x.core});
  var tailEx=(view.extra||[]).filter(function(x){return !x.core});
  var coreCols=cols.filter(function(f){return fieldCatOf(ds,f)==='core'});
  var otherCols=cols.filter(function(f){return fieldCatOf(ds,f)!=='core'});
  var totalCols=2+cols.length+(view.extra||[]).length+1;
  // 【v77】表格最上方插入行内快捷输入条（表头之前）
  var h=quickAddHTML(ds);
  // 【v124】视图级提示条（知识库「未挂主题笔记」从右侧卡片移到这里）
  if(typeof view.banner==='function'){var bn=view.banner();if(bn)h+='<div class="nt-hintbar">'+bn+'</div>'}

  // 【v85】四档打卡区（checkinTodoHTML）从 group 视图迁到这里：形态删掉后 group 不再存在，
  //   而它是「绿/黄/红/灰」唯一入口。声明 view.checkin 的表格视图会在表头之上多出这块。
  if(view.checkin)h+=checkinTodoHTML();
  h+='<div class="nt-tblwrap tbl-mcards"><table class="nt-tbl"><thead><tr>';
  h+='<th class="cb">'+(view.check?ic('check'):'')+'</th><th>名称</th>';
  coreCols.forEach(function(f){h+='<th>'+esc(f.label)+'</th>'});
  coreEx.forEach(function(x){h+='<th>'+esc(x.label)+'</th>'});
  otherCols.forEach(function(f){h+='<th>'+esc(f.label)+'</th>'});
  tailEx.forEach(function(x){h+='<th>'+esc(x.label)+'</th>'});
  h+='<th class="acts"></th></tr></thead><tbody>';
  if(!rows.length){
    h+='<tr><td colspan="'+totalCols+'"><div class="empty">'+emptyText(view,'还没有内容，点右上角「新建」添加第一条。')+'</div></td></tr>';
  }else{
    var rowHTML=function(r,i){
      var dn=isDone(ds,r);
      var exp=sub&&ui.expand[ds+':'+r.id];
      var h2='<tr class="row'+(dn?' done':'')+rowSel(ds,r.id)+'" data-open="1" data-ds="'+ds+'" data-id="'+r.id+'">';
      h2+='<td class="cb">'
        +(sub?('<span class="nt-caret" data-act="rowexp" data-ds="'+ds+'" data-id="'+r.id+'" title="展开 / 收起子行动">'+ic(exp?'chevd':'chev')+'</span>'):'')
        +(view.check?(view.checkFixed
          ?('<input type="checkbox" checked disabled title="已打卡">')
          :('<input type="checkbox" data-chk="'+ds+'" data-id="'+r.id+'"'+(dn?' checked':'')+(fieldWritable(ds,'_done')?'':' disabled')+'>')):'')+'</td>';
      h2+='<td class="nm" data-label="名称" title="'+esc(recTitle(ds,r))+'"><span class="nt-nm-txt">'+esc(cut(recTitle(ds,r),48))+'</span></td>';
      coreCols.forEach(function(f){h2+='<td data-label="'+esc(f.label)+'">'+cellHTML(ds,f,r)+'</td>'});
      coreEx.forEach(function(x){h2+='<td data-label="'+esc(x.label)+'">'+(x.html?x.html(r,i,rows):((x.fn?'':(x.raw?'':'<span class="muted">'))+esc(String(x.fn?x.fn(rows):x.get(r,i,rows)))+(x.fn||x.raw?'':'</span>')))+'</td>'});
      otherCols.forEach(function(f){h2+='<td data-label="'+esc(f.label)+'">'+cellHTML(ds,f,r)+'</td>'});
      tailEx.forEach(function(x){h2+='<td data-label="'+esc(x.label)+'">'+(x.html?x.html(r,i,rows):((x.fn?'':(x.raw?'':'<span class="muted">'))+esc(String(x.fn?x.fn(rows):x.get(r,i,rows)))+(x.fn||x.raw?'':'</span>')))+'</td>'});
      h2+='<td class="acts">'
        // 【P3-A】原 view.rowActs==='foodadd' 的「加入记录」按钮已删：没有任何视图声明 rowActs，
        //   且 dispatchAction 里从来没有 foodadd 的处理器 —— 真渲染出来也是一颗点了没反应的死按钮。
        //   是 _qa/p3_actions.js 的「字面量必须有处理器」静态检查把它翻出来的。
        +'<button class="nt-tb" data-act="open" data-ds="'+ds+'" data-id="'+r.id+'">打开</button>'
        +(recordCreatable(ds)&&!isMobileShell()?('<button class="nt-tb" data-act="del" data-ds="'+ds+'" data-id="'+r.id+'">'+ic('trash')+'</button>'):'')+'</td>';
      h2+='</tr>';
      if(sub&&exp){
        childrenOf(sub.ds,sub.fk,r.id).forEach(function(k){
          var kdn=isDone(sub.ds,k),cm=childMetaHTML(sub.ds,k);
          h2+='<tr class="nt-subrow'+(kdn?' done':'')+rowSel(sub.ds,k.id)+'" data-open="1" data-ds="'+sub.ds+'" data-id="'+k.id+'">'
            +'<td class="cb"></td>'
            +'<td class="nm" colspan="'+(totalCols-2)+'">'
            +(view.check?('<input class="nt-sub-check" type="checkbox" data-chk="'+sub.ds+'" data-id="'+k.id+'"'+(kdn?' checked':'')+(fieldWritable(sub.ds,'_done')?'':' disabled')+'>'):'')
            +'<span class="nt-nm-txt">'+esc(cut(recTitle(sub.ds,k),60))+'</span>'
            +(cm?('<span class="nt-chips">'+cm+'</span>'):'')
            +'</td></tr>';
        });
        h2+='<tr class="nt-subrow nt-subadd"><td class="cb"></td>'
          +'<td class="nm" colspan="'+(totalCols-2)+'"><input class="nt-qa-input" data-subqadd="'+r.id+'" placeholder="＋ 行动，回车即建" autocomplete="off"></td></tr>';
      }
      return h2;
    };
    if(vc&&vc.groupBy){
      buildBuckets(rows,vc.groupBy,ds).forEach(function(b){
        // 【v77】组头可点击折叠。折叠态按桶 key 存（不是 label —— label 会随选项改名而变）。
        var shut=!!(vc.collapsed&&vc.collapsed[b.key]);
        h+='<tr class="nt-grouprow" data-act="grptoggle" data-vk="'+esc(view.key)+'" data-bk="'+esc(b.key)+'" title="'+(shut?'展开':'收起')+'该分组">'
          +'<td colspan="'+totalCols+'"><span class="gt">'+ic(shut?'chev':'chevd')+' '+esc(b.label)+' · '+b.rows.length+'</span></td></tr>';
        if(shut)return;
        b.rows.forEach(function(r,i){h+=rowHTML(r,i)});
      });
    }else{
      rows.forEach(function(r,i){h+=rowHTML(r,i)});
    }
  }
  h+='</tbody></table></div>';
  if(recordCreatable(ds))h+='<div class="row" style="margin-top:8px"><button class="nt-tb" data-act="new">'+ic('plus')+' 新建</button></div>';
  return h;
}
function boardHTML(view){
  var ds=view.ds;
  // 【第九批·第二回·2026-10-16】看板接入 VCFG：右上角「分组」选中的字段优先作为分列依据（回落 view.boardBy）；
  //   列内排序由 rowsOf 的 vcfg 排序统一生效（本函数不再二次排序，保持「排序单一真相源」）。
  //   VCFG 分支下空值记录单独成列「未选择」，不塞进第一选项列——「空值归首列」只有 boardBy 的默认
  //   口径才成立（如 status 空值视为「待办」；而用户自选的分组字段空值没有「首列」语义）。
  var vc=vcfgAllowed(view)?vcfgOf(view):null;
  var useCfg=!!(vc&&vc.groupBy),by=useCfg?vc.groupBy:(view.boardBy||boardFieldOf(view));
  var f=fieldByKey(ds,by);
  // 【v72·需求 A2】白屏守卫。原实现直接 fieldOpts(f)，f 为 undefined 时 fieldOpts 里
  //   f.options 会抛 TypeError —— 不是渲染成空列，是**整页白屏**。
  //   形态切换把看板开放给 23 个数据集后，这条路径随时会被走到（比如某 ds 没有 select 字段
  //   而用户从别处继承了分组配置），所以守卫必须放在 fieldOpts **之前**。
  if(!f)return '<div class="empty">这个视图没有可分组的字段，看板分不出列。</div>';
  // 多值字段（tags / reqs）：boardHTML 用「相等」分列，数组永远不等于任何选项值 → 零卡片。
  //   用户仍可通过工具栏「分组」硬选到这类字段，所以这道守卫必须留在渲染器里。
  if(f.type==='tags'||f.type==='reqs')
    return '<div class="empty">「'+esc(f.label||f.key)+'」是多值字段，看板分不出列。</div>';
  var opts=fieldOpts(f).map(function(o){return (typeof o==='object')?o:{value:o,label:o}});
  var rows=rowsOf(view);
  // 【v72·需求 A1】筛到 0 条时，看板会渲染成「每一列都写『暂无』」—— 视觉上像数据整个丢了。
  //   有筛选时直接给一条统一空态说明；**无筛选时保持原样**（空看板仍显示各列，用户能看出
  //   这个视图按什么分列，信息量不为零）。
  if(!rows.length&&vfilterCount(view)>0)
    return '<div class="empty">'+emptyText(view,'')+'</div>';
  var colDefs=opts.slice();
  if(useCfg){
    var hasEmpty=false;
    rows.forEach(function(r){if(!r[by])hasEmpty=true});
    if(hasEmpty)colDefs.push({value:'__none__',label:'未选择'});
  }
  // 【v72】列定义为空 → 一张卡也渲染不出来（记录看起来"全没了"）。
  //   成因：分组字段是 tags / reqs 这类没有 options 的字段。必须显形，不能静默空板。
  if(!colDefs.length)return '<div class="empty">这个分组字段没有可选值，看板分不出列。</div>';
  var h='<div class="nt-board">';
  colDefs.forEach(function(op){
    var col;
    if(op.value==='__none__')col=rows.filter(function(r){return !r[by]});
    else col=rows.filter(function(r){return useCfg?((r[by]||'')===op.value):((r[by]||(opts[0]?opts[0].value:''))===op.value)});
    h+='<div class="nt-col"><div class="nt-col-h"><span>'+esc(op.label)+'</span><span>'+col.length+'</span></div>';
    if(!col.length)h+='<div class="hint" style="padding:4px 2px">暂无</div>';
    col.forEach(function(r){
      var next='';
      if(view.advance==='idea'){var i=IDEA_STAGES.indexOf(r.stage||'灵感');next=(i>=0&&i<IDEA_STAGES.length-1)?IDEA_STAGES[i+1]:''}
      else if(view.advance==='level'){next=LEVEL_NEXT[r.status||'plan']?labelOf('level','status',LEVEL_NEXT[r.status||'plan']):''}
      // 【2026-10-13】任务看板：status 直接是中文值，推进链见 TASK_NEXT（链末端无 next → 不渲染按钮）
      else if(view.advance==='task'){next=TASK_NEXT[r.status||'待开始']||''}
      // 【第九批·第一回·2026-10-16】行动看板：同一套「推进到 X」机制（链见 ACTION_NEXT）
      else if(view.advance==='action'){next=ACTION_NEXT[r.status||'待办']||''}
      h+='<div class="nt-card" data-open="1" data-ds="'+ds+'" data-id="'+r.id+'">';
      h+='<div class="ct">'+esc(cut(recTitle(ds,r),48))+'</div>';
      var cfB=cardColsHTML(view,r);   // null=没配（走默认），''/html=用户配了（按配置，哪怕全空）
      h+='<div class="cm">'+(cfB==null?cardMeta(ds,r):cfB)+'</div>';
      h+='<div class="ca">'
        +(recordCreatable(ds)&&!isMobileShell()&&next?('<button class="nt-tb" data-act="adv" data-kind="'+view.advance+'" data-id="'+r.id+'" style="color:var(--green)">推进到'+esc(next)+'</button>'):'')
        +(recordCreatable(ds)&&!isMobileShell()?('<button class="nt-tb" data-act="del" data-ds="'+ds+'" data-id="'+r.id+'" style="color:var(--tx3)">'+ic('trash')+'</button>'):'')+'</div>';
      h+='</div>';
    });
    h+='</div>';
  });
  h+='</div>';
  h+='<div class="row" style="margin-top:10px">'+(recordCreatable(ds)?('<button class="nt-tb" data-act="new">'+ic('plus')+' 新建</button>'):'')+'</div>';
  return h;
}
// 【v72·需求 A2】画廊形态：一屏看「有哪些东西」的卡片墙。
//   为什么不做缩略图位：全站没有一个统一的「封面」字段（收藏有封面但笔记/行动/关卡没有），
//   要补就得新增外键字段 + 允许外链图片 —— 直接破「单文件零外部依赖」这条硬约束。
//   所以卡片只承载「标题 + 行内子字段 pill + 删除」，信息密度与列表形态同源（都走 listRowMetaHTML），
//   差别只在排布：列表是纵向单列，画廊是自适应多列，扫读「有哪些」比逐行读更快。
function galleryCardHTML(view,ds,r){
  var dn=(typeof view.cardDim==='function')?!!view.cardDim(r):isDone(ds,r);
  var cfG=cardColsHTML(view,r);
  var meta=(cfG!=null)?cfG:((typeof view.cardMeta==='function')?view.cardMeta(r):listRowMetaHTML(ds,r));
  return '<div class="gl-card'+(dn?' done':'')+rowSel(ds,r.id)+'" data-open="1" data-ds="'+ds+'" data-id="'+r.id+'">'
    +'<div class="gl-t">'+esc(cut(recTitle(ds,r),46))+'</div>'
    +'<div class="gl-m">'+meta+'</div>'
    +(recordCreatable(ds)&&!isMobileShell()?('<div class="gl-a"><button class="nt-tb" data-act="del" data-ds="'+ds+'" data-id="'+r.id+'" title="删除" style="color:var(--tx3)">'+ic('trash')+'</button></div>'):'')
    +'</div>';
}
function galleryHTML(view){
  var ds=view.ds;
  var rows=rowsOf(view);
  if(!rows.length)return '<div class="empty">'+emptyText(view,'还没有内容，点右上角「新建」添加第一条。')+'</div>';
  var vc=vcfgAllowed(view)?vcfgOf(view):null;
  var by=(vc&&vc.groupBy)||'',f=by?fieldByKey(ds,by):null;
  var h='';
  if(f&&f.type==='select'&&fieldOpts(f).length){
    var opts=fieldOpts(f).map(function(o){return (typeof o==='object')?o:{value:o,label:o}});
    var seen={},groups=[];
    opts.forEach(function(o){
      if(seen[o.value])return;seen[o.value]=1;
      var rs=rows.filter(function(r){return (r[by]||'')===o.value});
      if(rs.length)groups.push({label:o.label,rows:rs});
    });
    var empty=rows.filter(function(r){return !r[by]});
    if(empty.length)groups.push({label:'未选择',rows:empty});
    h=groups.map(function(g){
      return '<div class="nt-grp"><div class="nt-grp-h"><b>'+esc(g.label)+'</b><span>'+g.rows.length+'</span></div>'
        +'<div class="nt-gl">'+g.rows.map(function(r){return galleryCardHTML(view,ds,r)}).join('')+'</div></div>';
    }).join('');
  }else{
    h='<div class="nt-gl">'+rows.map(function(r){return galleryCardHTML(view,ds,r)}).join('')+'</div>';
  }
  if(recordCreatable(ds))h+='<div class="row" style="margin-top:10px"><button class="nt-tb" data-act="new">'+ic('plus')+' 新建</button></div>';
  return h;
}
// 【v90】看板 / 画廊卡片上的「自定义字段」。
//   规则：用户在「字段」面板里配了 cols → 按它的顺序渲染 pill；没配 → 返回空串，
//   调用方回落到各自原来的固定 meta（默认视觉零变化，老用户不会觉得"更新后卡片变样了"）。
//   空值不出空 pill：卡片上「—」是最吵的东西，没值就别占位置。
function dateFieldText(key,v){
  var t=todayStr();
  if(key==='startDate'){
    if(v<t)return '已开始 '+Math.round((parseDay(t)-parseDay(v))/86400000)+' 天';
    if(v===t)return '今天开始';
    return Math.round((parseDay(v)-parseDay(t))/86400000)+' 天后开始';
  }
  if(key==='due'||key==='dueDate'||key==='targetDate'||key==='planDate'||key==='planAt')return cd(v);
  // 完成日 / 创建日 / 更新日等是事实日期，不是倒计时。
  return String(v);
}
function cardFieldText(ds,f,r){
  var v=r?r[f.key]:'';
  if(v===''||v==null)return '';
  var closed=isDone(ds,r)||isAbandoned(r);
  if(f.type==='money')return fmtCents(v);
  if(f.type==='date'){
    // 已完成/已放弃的卡片不显示时间压力；完成日等事实日期仍可显示。
    if(closed&&(f.key==='startDate'||f.key==='due'||f.key==='dueDate'||f.key==='targetDate'||f.key==='planDate'||f.key==='planAt'))return '';
    return dateFieldText(f.key,v);
  }
  if(f.type==='select')return labelOf(ds,f.key,v)||'';
  if(f.type==='tags'||f.type==='reqs')return isArr(v)?v.join('、'):String(v);
  return String(v);
}
function cardColsHTML(view,r){
  var vc=vcfgOf(view);
  var keys=(vc&&vc.cols&&vc.cols.length)?vc.cols:null;
  if(!keys)return null;    // ⚠️ null = **没配置**，调用方回落默认 meta；'' = 配了但全空（按配置渲染，空就是空）
  keys=sortKeysByCat(view.ds,keys);   // 【v118】按字段类别固定顺序
  var ds=view.ds,h='';
  keys.forEach(function(k){
    var f=fieldByKey(ds,k);
    if(!f)return;
    var t=cardFieldText(ds,f,r);
    if(!t)return;
    // 状态/结论这类有语义色的值沿用卡片既有配色（STCOLOR 按**标签**索引，与 cardMeta 同源）
    var cls='pill'+(f.type==='select'&&STCOLOR[t]?(' '+STCOLOR[t]):'');
    h+='<span class="'+cls+'" title="'+esc(f.label+'：'+t)+'">'+esc(cut(t,22))+'</span>';
  });
  if(!h&&(isDone(ds,r)||isAbandoned(r)))h='<span class="pill">'+esc(isAbandoned(r)?'已放弃':'已完成')+'</span>';
  return h;
}
function cardMeta(ds,r){
  var h='';
  if(ds==='idea'){
    if(r.platformId)h+='<span class="pill blue">'+esc(mediaPlatName(r.platformId))+'</span>';
  }else if(ds==='collection'){
    if(r.kind)h+='<span class="pill blue">'+esc(r.kind)+'</span>';
    if(r.progress)h+='<span class="pill">'+esc(r.progress)+'</span>';
    if(r.rating!==''&&r.rating!=null)h+='<span class="pill purple">'+Number(r.rating)+' 分</span>';
  }else if(ds==='level'){
    var lab=labelOf('level','status',r.status);
    if(lab)h+='<span class="pill '+(STCOLOR[lab]||'')+'">'+esc(lab)+'</span>';
    if(r.endingId)h+='<span class="pill purple">'+esc(endingName(r.endingId)||'未命名')+'</span>';
    h+='<span class="pill blue">'+levelStats(r.id).pct+'%</span>';
  }else if(ds==='ending'){
    // 【第八批·2026-10-15】结局看板卡片元信息：目标年 / 总进度 / 属性门槛达成数
    if(r.year)h+='<span class="pill blue">'+esc(String(r.year))+'</span>';
    var ep=endingProgress(r);
    h+='<span class="pill'+(ep.total?' blue':'')+'">'+(ep.total?(ep.pct+'%'):'未关联关卡')+'</span>';
    if(ep.reqs)h+='<span class="pill purple">门槛 '+ep.reqHit+' / '+ep.reqs+'</span>';
  }else if(ds==='task'){
    // 【2026-10-13 任务看板】卡片元信息：关卡名 / 截止（逾期红·今天蓝）/ 优先级
    var tclosed=isDone(ds,r)||isAbandoned(r);
    if(r.levelId)h+='<span class="pill blue">'+esc(levelName(r.levelId)||'未命名')+'</span>';
    if(r.due&&!tclosed){var dc=dueClass('task','due',r);h+='<span class="pill'+(dc?(' '+dc):'')+'">'+esc(cd(r.due))+'</span>'}
    if(r.priority)h+='<span class="pill purple">'+esc(String(r.priority))+'</span>';
    if(tclosed)h+='<span class="pill">'+esc(r.completedAt||(isAbandoned(r)?'已放弃':'已完成'))+'</span>';
  }else if(ds==='action'){
    // 【第九批·第一回·2026-10-16】行动看板卡片元信息：所属任务 / 状态 / 截止（逾期红·今天蓝）/ 优先级
    var aclosed=isDone(ds,r)||isAbandoned(r);
    if(r.taskId)h+='<span class="pill blue">'+esc(devTaskName(r.taskId)||'未命名')+'</span>';
    var alab=labelOf('action','status',r.status);
    if(alab)h+='<span class="pill '+(STCOLOR[alab]||'')+'">'+esc(alab)+'</span>';
    if(r.dueDate&&!aclosed){var adc=dueClass('action','dueDate',r);h+='<span class="pill'+(adc?(' '+adc):'')+'">'+esc(cd(r.dueDate))+'</span>'}
    if(r.priority)h+='<span class="pill purple">'+esc(String(r.priority))+'</span>';
  }
  return h;
}
function pageStats(pid){
  var t=todayStr(),ws=weekStart(),out=[];
  if(pid==='home'){
    var it=collectDue(),od=it.filter(function(i){return i.date<t}).length;
    out.push(['今天要处理',homeDueTotal()+' 项']);out.push(['其中逾期',od+' 项']);
    out.push(['关卡倒计时',nearLevels(7).length+' 个']);out.push(['习惯未打卡',liveRows(data.habit.defs).filter(function(hb){return !hasLogToday(hb.id)}).length+' 个']);
  }else if(pid==='review'){
    out.push(['未关联项',orphanCount()+' 处']);
    out.push(['结局',liveCount(data.ending.items)+' 个']);
    out.push(['关卡',liveCount(data.level.items)+' 个']);
    out.push(['任务',liveCount(data.dev.tasks)+' 条']);
  }else if(pid==='level'){
    out.push(['关卡总数',liveCount(data.level.items)+' 个']);
    out.push(['进行中',liveRows(data.level.items).filter(function(l){return l.status==='doing'}).length+' 个']);
    out.push(['已通关',liveRows(data.level.items).filter(function(l){return l.status==='done'}).length+' 个']);
  }else if(pid==='task'){
    // 【2026-10-11 删待办/缺陷】原「待修缺陷」「待办」两项已删。
    // 【第十一批·2026-10-19】「习惯」随习惯模块拆出（习惯页有自己的 overviewMetrics 分支）。
    out.push(['未完成任务',liveRows(data.dev.tasks).filter(function(x){return x.status!=='已完成'}).length+' 条']);
    out.push(['逾期任务',liveRows(data.dev.tasks).filter(function(x){return x.status!=='已完成'&&x.due&&x.due<t}).length+' 条']);
  }else if(pid==='action'){
    // 【行动状态合并·2026-10-13】「未完成行动」= 未关闭（已完成 / 放弃 都不算未完成；暂停仍算在册）
    out.push(['未完成行动',liveRows(data.dev.actions).filter(function(a){return !isClosed(a)}).length+' 条']);
    out.push(['今日打卡',liveRows(data.habit.logs).filter(function(l){return l.date===t}).length+' 次']);
    out.push(['习惯总数',liveCount(data.habit.defs)+' 个']);
  }else if(pid==='quality'){
    out.push(['属性',liveCount(data.quality.items)+' 项']);
  }else if(pid==='achieve'){
    out.push(['成就',liveCount(data.achieve.items)+' 个']);
    out.push(['已解锁',liveRows(data.achieve.items).filter(function(a){return !!a.unlocked}).length+' 个']);
  }else if(pid==='ending'){
    out.push(['结局',liveCount(data.ending.items)+' 个']);
    out.push(['已达成',liveRows(data.ending.items).filter(function(e){return e.status==='已达成'}).length+' 个']);
  }else if(pid==='library'){
    // 【收藏合并】读物与影音同表 → 统一计数；「类型数」按 kind 去重，反映用户自定义类型的丰富度
    var cl=liveRows(data.content.collection),kn={};
    cl.forEach(function(x){if(x.kind)kn[x.kind]=true});
    out.push(['收藏',cl.length+' 条']);
    out.push(['类型',Object.keys(kn).length+' 种']);
  }else if(pid==='knowledge'){
    out.push(['笔记',liveCount(data.content.notes)+' 篇']);
  }else if(pid==='content'){
    var tn=0;liveRows(data.content.topics).forEach(function(tp){tn+=backlinkCount(tp.id)});
    out.push(['主题',liveCount(data.content.topics)+' 个']);
    out.push(['已挂标签',tn+' 项']);
  }else if(pid==='qa'){
    // 【第二批·问答库】问答总数 / 本周新增（createdAt >= 本周一）/ 关联主题去重数
    // 【2026-10-28 修复】topicIds 已由多选 tags 改为单值 select，这里原写法「(x.topicIds||[]).forEach(…)」
    //   会把字符串当数组用 → 直接 TypeError（整块概览渲染中断）。单值只需判断非空。
    var qn=liveRows(data.content.qa),tk={};
    qn.forEach(function(x){if(x.topicIds)tk[x.topicIds]=true});
    out.push(['问答总数',qn.length+' 条']);
    out.push(['本周新增',qn.filter(function(x){return x.createdAt&&x.createdAt>=ws}).length+' 条']);
    out.push(['关联主题',Object.keys(tk).length+' 个']);
  }else if(pid==='report'){
    // 【第三批·复盘】日报 / 月报 篇数 + 本周专注分钟（date >= 本周一）
    var pm=0;
    liveRows(data.report.pomodoro).forEach(function(x){if(x.date&&x.date>=ws)pm+=Number(x.minutes||0)});
    out.push(['日报',liveCount(data.report.daily)+' 篇']);
    out.push(['月报',liveCount(data.report.monthly)+' 篇']);
    out.push(['本周专注',pm+' 分钟']);
  }else if(pid==='media'){
    out.push(['待写',liveRows(data.media.ideas).filter(function(x){return x.stage==='灵感'||x.stage==='写作中'}).length+' 条']);
    out.push(['待发布',liveRows(data.media.schedule).filter(function(x){return x.status==='待发布'}).length+' 条']);
    var mv=0,mw=0;liveRows(data.media.stats).forEach(function(x){mv+=Number(x.views||0);if(x.date&&x.date>=ws)mw++});
    out.push(['本周发布',mw+' 篇']);out.push(['总阅读',num(mv)]);
  }else if(pid==='settings'){
    out.push(['数据文件',(store.mode==='file'||store.mode==='host')?'已连接':'未连接']);
    out.push(['保存状态',store.saving?'保存中':'已就绪']);
  }
  return out;
}
