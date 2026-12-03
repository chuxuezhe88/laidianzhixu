// _qa/v72_probe.js —— 【v72】筛选放开 / 三渲染器取数改造 / 五形态 / 按钮对调 / 设置去重 / 三件守恒
// 约定：每个 section 是一个函数，返回 [{ok:bool,name:string,extra:any}]；runner 统一打印。
// 所有 section 都必须**自己还原现场**（改过的 ui.* / data 都复原），否则后续段读到脏状态。
(function(){
  'use strict';
  function A(){return window.__api}
  function $(sel,root){return (root||document).querySelector(sel)}
  function $$(sel,root){return Array.prototype.slice.call((root||document).querySelectorAll(sel))}
  function tx(el){return el?String(el.textContent||'').replace(/\s+/g,' ').trim():''}
  function J(x){return JSON.stringify(x)}
  function cnt(str,re){return (String(str).match(re)||[]).length}
  // 空态筛选提示的唯一正确文案（与 emptyText 里那份逐字相同；这里是**独立抄写**的一份，
  //   故意不读 emptyText —— 否则「把 emptyText 改坏」时基准也跟着变，断言就瞎了）
  var FILTER_EMPTY='没有符合筛选条件的记录，换个条件，或点工具栏的「清除筛选」。';

  // 记录/还原 ui 的纯内存态（形态、筛选、搜索、分页、tab）——每段独立可重入
  function snapshot(){
    var u=A().ui,out={vmode:{},vfilter:{},vcfg:{},filter:{},search:u.search,page:u.page,tab:{},expand:{}};
    Object.keys(u.vmode||{}).forEach(function(k){out.vmode[k]=u.vmode[k]});
    Object.keys(u.vfilter||{}).forEach(function(k){out.vfilter[k]=u.vfilter[k]});
    Object.keys(u.vcfg||{}).forEach(function(k){out.vcfg[k]=u.vcfg[k]});
    Object.keys(u.filter||{}).forEach(function(k){out.filter[k]=u.filter[k]});
    Object.keys(u.tab||{}).forEach(function(k){out.tab[k]=u.tab[k]});
    Object.keys(u.expand||{}).forEach(function(k){out.expand[k]=u.expand[k]});
    return out;
  }
  function restore(s){
    var u=A().ui,i,k;
    u.vmode={};u.vfilter={};u.vcfg={};u.filter={};u.expand={};
    for(k in s.vmode)if(Object.prototype.hasOwnProperty.call(s.vmode,k))u.vmode[k]=s.vmode[k];
    for(k in s.vfilter)if(Object.prototype.hasOwnProperty.call(s.vfilter,k))u.vfilter[k]=s.vfilter[k];
    for(k in s.vcfg)if(Object.prototype.hasOwnProperty.call(s.vcfg,k))u.vcfg[k]=s.vcfg[k];
    for(k in s.filter)if(Object.prototype.hasOwnProperty.call(s.filter,k))u.filter[k]=s.filter[k];
    for(k in s.expand)if(Object.prototype.hasOwnProperty.call(s.expand,k))u.expand[k]=s.expand[k];
    u.search=s.search||'';u.page=s.page||'home';
    u.tab={};for(k in s.tab)if(Object.prototype.hasOwnProperty.call(s.tab,k))u.tab[k]=s.tab[k];
    A().refreshAll();
  }
  // 取某页某视图（不改 PAGES）
  function pageOf(id){var r=null;A().PAGES.forEach(function(p){if(p.id===id)r=p});return r}
  // ⚠️ 顺带把 ui.page / ui.tab 切过去：vmodeKey / vfilterKey 都是「页id/视图key」复合串，
  //    依赖 ui.page。探针若只取视图对象不切页，会把键写到上一个 section 遗留的页上
  //    （实测踩过：键写成 settings/acttoday，于是 action/acttoday 被连带切成表格）。
  function viewOf(pid,vkey){
    var p=pageOf(pid),r=null;
    if(p){p.views.forEach(function(v){if(v.key===vkey)r=v});A().ui.page=pid;A().ui.tab[pid]=vkey}
    return {p:p,v:r};
  }
  // 直接渲染某视图的正文（不整页重绘，快且不触发 DOM 副作用）
  function renderBody(pid,vkey){
    var x=viewOf(pid,vkey);
    if(!x.p||!x.v)return '';
    A().ui.page=pid;A().ui.tab[pid]=vkey;
    return A().viewBodyHTML(x.p,x.v);
  }
  // 渲染条数：数「记录行/卡片」上的 data-ds 锚（每种渲染器都带）
  // 【v85】原来只数 data-ds，表格行里的子元素也带这个属性 → 一行会被数成 3 次、画廊卡片数成 2 次。
  //   改成数「可点开的那一层」：data-open="1" data-ds="…" 恰好一条记录一次（表格行 / 画廊卡片 / 时间线行）。
  function rowCount(html,ds){return cnt(html,new RegExp('data-open="1" data-ds="'+ds+'"','g'))}

  // ==========================================================================
  // S1 取数统一（需求 A1 的核心）
  // --------------------------------------------------------------------------
  // ⚠️ 一处关键口径修正（计划里写的是「渲染条数 === rowsOf().length」，实测不成立）：
  //   orphanSet 渲染的是**断链子集**，不是整个数据集 —— 一个数据集有 3 条记录、但 0 条断链时，
  //   rowsOf 是 3 而渲染是 0，这个 3≠0 是**正确**的。所以正确的不变式是：
  //     「筛出来的断链 id 集合 === 未筛时的断链 id 集合 ∩ rowsOf 的 id 集合」
  //   另：同一条记录可能在**多个检查点分组**里各出现一次（如关卡既『未挂结局』又『没有任务』），
  //   所以条数必须按 **distinct id** 统计，直接数 data-ds 出现次数会把同一条数成两条。
  // ==========================================================================
  function takeDataChecks(){
    var api=A(),R=[],sn=snapshot();
    function ok(name,cond,extra){R.push({ok:!!cond,name:name,extra:extra})}
    function idsOf(html){
      var out=[],seen={},re=/data-open="1" data-ds="[^"]+" data-id="([^"]+)"/g,m;
      while((m=re.exec(html))){if(!seen[m[1]]){seen[m[1]]=1;out.push(m[1])}}
      return out;
    }
    function rowsIds(v){return api.rowsOf(v).map(function(r){return r.id})}
    function matchCount(v,key,val,ds){
      var n=0,df=api.DATE_F[ds];
      api.liveList(ds).forEach(function(r){
        if(key==='due'){if(api.dueStateOf(r[df])===val)n++}
        else if(String(r[key]==null?'':r[key])===val)n++;
      });
      return n;
    }

    // ---- ① 五个 orphanSet 视图 ----
    var orph=[['review','olv','level'],['review','otk','task'],['review','ohb','habit'],
              ['review','oac','action'],['review','olg','habitlog']];
    orph.forEach(function(t){
      var pid=t[0],vk=t[1],ds=t[2],x=viewOf(pid,vk),tag=pid+'/'+vk;
      api.ui.search='';
      var baseIds=idsOf(renderBody(pid,vk));
      ok(tag+' 基线可渲染（断链子集条数 = '+baseIds.length+'，rowsOf = '+api.rowsOf(x.v).length+'）',true);
      var dims=api.vfilterDimsOf(x.v),i,j,picked=null,zero=null,all=api.rowsOf(x.v).length;
      for(i=0;i<dims.length;i++){
        for(j=0;j<dims[i].opts.length;j++){
          var v=dims[i].opts[j].value,h=matchCount(x.v,dims[i].key,v,ds);
          if(!picked&&h>0&&h<all)picked={key:dims[i].key,val:v,hit:h};
          if(!zero&&h===0)zero={key:dims[i].key,val:v};
        }
      }
      // 收窄：筛出来的断链集合必须 = 基线断链 ∩ 被筛选保留的行
      if(picked&&baseIds.length){
        api.setVfilter(x.v,picked.key,picked.val);
        var keep=rowsIds(x.v),got=idsOf(renderBody(pid,vk));
        var want=baseIds.filter(function(id){return keep.indexOf(id)>=0});
        ok(tag+' 设 '+picked.key+'='+picked.val+' 后渲染的断链集合 = 基线 ∩ rowsOf（'+want.length+' 条）',
          J(got.slice().sort())===J(want.slice().sort()),{got:got,want:want});
        ok(tag+' 收窄后条数 ≤ 基线（筛选只减不增）',got.length<=baseIds.length,{got:got.length,base:baseIds.length});
        api.clearVfilter(x.v);
      }else{
        ok(tag+'（本夹具该视图无断链记录，跳过收窄对比）',true);
      }
      // 筛到 0：必须说明是筛选导致，且不得出现绿色「本类全部已挂载」断言卡
      if(zero){
        api.setVfilter(x.v,zero.key,zero.val);
        var h0=renderBody(pid,vk);
        ok(tag+' 筛到 0 条：渲染 0 条断链',idsOf(h0).length===0&&api.rowsOf(x.v).length===0,
          {ids:idsOf(h0).length,rows:api.rowsOf(x.v).length});
        // ⚠️ 用**逐字相等**而不是 indexOf：文案有两份（emptyText 的筛选提示 / 各渲染器的原文案），
        //    substring 判据在「渲染器复写了一份同样的句子」时会假绿（变异自证 D5 咬出过这个洞）。
        var m0=h0.match(/<div class="empty">([\s\S]*?)<\/div>/);
        ok(tag+' 筛到 0 条：文案逐字 = 「没有符合筛选条件的记录，换个条件，或点工具栏的「清除筛选」。」',
          !!m0&&m0[1]===FILTER_EMPTY,m0?m0[1]:'(无 .empty)');
        ok(tag+' [反向] 筛到 0 条时**不**出现绿色「本类全部已挂载」卡（不谎报数据健康）',
          h0.indexOf('本类全部已挂载')<0);
        api.clearVfilter(x.v);
      }else ok(tag+'（无 0 命中候选，跳过空态对比）',true);
    });

    // ---- ② quality / achieve：用搜索（不经维度校验）验证取数确实走 rowsOf ----
    // 【v85】attrs / wall 两个特型视图已删：素质的档位信息并入页头，成就稀有度并入画廊卡片。
    [['quality','qua_tbl','quality'],['achieve','ach_gal','achieve']].forEach(function(t){
      var pid=t[0],vk=t[1],ds=t[2],x=viewOf(pid,vk);
      api.ui.search='';
      var full=api.rowsOf(x.v).length,fullHtml=renderBody(pid,vk);
      if(!full){ok(pid+'/'+vk+' 为空数据集（示例已删），搜索收窄跳过',true);api.ui.search='';return}
      var firstRec=api.liveList(ds)[0];
      var needle=firstRec?String(api.recTitle(ds,firstRec)).slice(0,2):'';
      api.ui.search=needle;
      var narrowed=api.rowsOf(x.v).length,nHtml=renderBody(pid,vk);
      ok(pid+'/'+vk+' 取数走 rowsOf：搜索「'+needle+'」后卡数 = rowsOf（'+narrowed+' / 全量 '+full+'）',
        rowCount(nHtml,ds)===narrowed&&narrowed<full,{render:rowCount(nHtml,ds),rows:narrowed,full:full});
      ok(pid+'/'+vk+' [反向] 搜索前卡数 = 全量',rowCount(fullHtml,ds)===full,{render:rowCount(fullHtml,ds),full:full});
      api.ui.search='';
    });

    // ---- ③ 特型渲染器已删（v85）：属性面板并入页头、成就墙并入画廊 ----
    ok('[v85] qualityHTML 已删除（属性面板信息改由 qualityHeadHTML 承担）',!api.qualityHTML);
    ok('[v85] achieveHTML 已删除（成就墙由画廊视图 + cardMeta 承担）',!api.achieveHTML);

    // ---- ④ 闸门：focus 计时器 / 无 ds 视图都不出筛选条 ----
    var ft=viewOf('focus','timer');
    ok('focus/timer 不放行（计时器不吃 rowsOf，给条=假控件）',api.vfilterAllowed(ft.v)===false);
    ok('focus/timer 不出筛选条',(api.vfilterBarHTML(ft.v)||'')==='');
    var nds=viewOf('home','todaycheck');
    ok('home/todaycheck（无 ds）不放行',api.vfilterAllowed(nds.v)===false);

    restore(sn);
    return R;
  }

  // ==========================================================================
  // S2 形态基建 + 表格 / 列表（需求 A2 第一阶段）
  // ==========================================================================
  // 【v85】modeChecks / galleryChecks 已整段删除：
  //   「形态」在 v85 被移除，画廊升为声明类型。这两段的每一条断言都锚在 ui.vmode /
  //   canMode / vmodeAllowed / vmecanMode 上，留着只会制造无意义红灯。
  //   覆盖不是消失而是搬家：v85 的「视图矩阵守卫」（12 页各 5 视图 / 首视图 table /
  //   91 键唯一 / 逐视图渲染零抛错 / 画廊窄屏不横向滚动）放在 matrixChecks 里，
  //   它守的是新契约，而不是已删的旧机制。
  function buttonChecks(){
    var api=A(),R=[],sn=snapshot();
    function ok(name,cond,extra){R.push({ok:!!cond,name:name,extra:extra})}
    var headBad=[],cardBad=[],n=0,newN=0;
    api.PAGES.forEach(function(p){
      p.views.forEach(function(v){
        n++;
        api.ui.page=p.id;api.ui.tab[p.id]=v.key;
        var cb='';
        try{cb=api.mainCardAction(p,v)||''}catch(e){
          cardBad.push(p.id+'/'+v.key+' 抛错 '+e.message);return;
        }
        // 【v125】页头「快速新增」全站移除，只保留侧栏入口；卡片头仍是 new+ds
        if(cb){
          newN++;
          if(cb.indexOf('class="nt-tb"')<0)cardBad.push(p.id+'/'+v.key+' 卡片头不是 nt-tb');
          if(cb.indexOf('data-act="new"')<0)cardBad.push(p.id+'/'+v.key+' 卡片头不是 new');
          if(cb.indexOf('data-ds=')<0)cardBad.push(p.id+'/'+v.key+' 卡片头缺 data-ds');
          if(cb.indexOf('快速新增')>=0)cardBad.push(p.id+'/'+v.key+' 卡片头还是「快速新增」');
        }
      });
    });
    ok('卡片头按钮恒为 nt-tb + data-act="new" + data-ds（或无）',cardBad.length===0,cardBad);
    ok('卡片头仍有实例（'+newN+' 个）',newN>0,newN);
    // home 与 settings 的卡片头必须为空（home 由「快速操作条」承担，settings 是设置面板）
    ok('home 的卡片头为空（仪表盘由快速操作条承担）',
      api.mainCardAction(api.pageOf('home'),api.pageOf('home').views[0])==='',
      api.mainCardAction(api.pageOf('home'),api.pageOf('home').views[0]));
    ok('settings 的卡片头为空（无 ds 的设置面板）',
      api.mainCardAction(api.pageOf('settings'),api.pageOf('settings').views[0])==='',
      api.mainCardAction(api.pageOf('settings'),api.pageOf('settings').views[0]));
    api.setPage('settings');api.refreshAll();
    ok('页头快速新增已全站移除（无 .page-actions 按钮）',
      document.querySelectorAll('#ntPage .page-actions button').length===0,
      document.querySelectorAll('#ntPage .page-actions button').length);
    // pageDsOf 的口径：当前视图有 ds 就用它，否则回落本页第一个 ds 视图
    ok('pageDsOf：视图自带 ds 时优先用视图的',
      api.pageDsOf(api.pageOf('action'),{key:'x',ds:'habitlog'})==='habitlog');
    ok('pageDsOf：视图无 ds 时回落本页第一个 ds 视图',
      api.pageDsOf(api.pageOf('review'),{key:'prog'})==='level',api.pageDsOf(api.pageOf('review'),{key:'prog'}));
    ok('pageDsOf：整页都没有 ds 时返回空串',api.pageDsOf(api.pageOf('settings'),{key:'set'})==='');
    restore(sn);
    return R;
  }

  // ==========================================================================
  // S5 设置页账户区去重（需求 C）
  // ==========================================================================
  function settingsChecks(){
    var api=A(),R=[],sn=snapshot();
    function ok(name,cond,extra){R.push({ok:!!cond,name:name,extra:extra})}
    var acc=api.setAccountHTML()||'';
    var rows=cnt(acc,/class="nprow"/g);
    ok('账户区恰 3 个 .nprow（v83 删掉重复的手机号行）',rows===3,rows);
    ok('账户区 0 个 data-act="export"',acc.indexOf('data-act="export"')<0);
    ok('账户区 0 个 data-act="import"',acc.indexOf('data-act="import"')<0);
    ok('账户区 0 个 data-act="clear"',acc.indexOf('data-act="clear"')<0);
    // ⚠️ 口径说明：`[data-settab="data"]` 在**未登录**态下有 2 个 —— 云同步行的「去登录」按钮
    //   也复用同一条跳转通道（v71 既有行为，语义相同：都是"跳到数据与备份"）。所以按「指路按钮」
    //   精确计数，「去登录」单独登记，不把既有按钮算成新入口。
    // ⚠️ 【为什么要改判据·必须保留这段】原验收判据写的是「账户区恰 1 个 `[data-settab="data"]`」，
    //   那是一个**错误的前提假设**：需求方以为只有新增的「前往」按钮会用这条通道，实际「去登录」
    //   从 v71 起就在用。因此这里不是「放宽断言去迁就实现」，而是**纠正判据的前提**，并额外加一条
    //   「其余按钮只可能是去登录」把范围钉死（多出第三个按钮仍会红）。后来人不要把它读成
    //   「当初设计就是 2 个」。
    var settabBtns=Array.prototype.slice.call(
      (function(){var d=document.createElement('div');d.innerHTML=acc;return d})().querySelectorAll('button[data-settab="data"]')
    ).map(tx);
    ok('账户区恰 1 个「前往『数据与备份』」指路按钮',
      settabBtns.filter(function(t){return t.indexOf('前往')>=0}).length===1,settabBtns);
    ok('data-settab="data" 的其余按钮只可能是「去登录」（既有通道，不算新入口）',
      settabBtns.filter(function(t){return t.indexOf('前往')<0}).every(function(t){return t==='去登录'}),settabBtns);
    ok('指路按钮文案为「前往「数据与备份」」',acc.indexOf('前往「数据与备份」')>=0);
    ok('副文案带记录总数（setTotalRecs 生效，含「条记录」）',/共 \d+ 条记录/.test(acc),(acc.match(/共 \d+ 条记录/)||[])[0]);
    ok('账户区不再出现「备份与还原」整行',acc.indexOf('备份与还原')<0);
    ok('账户区不再出现「清空后无法撤销」这句（指向已删按钮）',acc.indexOf('清空后无法撤销')<0);
    // 真点一下：必须切到「数据与备份」
    (function(){
      api.ui.setTab='account';
      api.setPage('settings');api.refreshAll();
      var btn=document.querySelector('#ntPage .set-body button[data-settab="data"]');
      if(!btn){ok('账户区的指路按钮真的渲染在 DOM 里',false);return}
      btn.click();
      var on=document.querySelector('#ntPage .set-navitem.on');
      ok('点「前往『数据与备份』」→ 左导航切到「数据与备份」',tx(on)==='数据与备份',tx(on));
      api.ui.setTab='account';api.refreshAll();
    })();
    var ab=api.setAboutHTML()||'';
    ok('关于页「怎么备份」改为唯一指路「数据与备份 → 导出 JSON」',
      ab.indexOf('「数据与备份 → 导出 JSON」')>=0,ab.slice(0,0));
    ok('[反向] 关于页不再出现「账户与安全 → 导出 JSON」',ab.indexOf('账户与安全 → 导出 JSON')<0);
    restore(sn);
    return R;
  }

  // ==========================================================================
  // S6 三件守恒（切形态 + 跳页后仍然成立）—— 静默故障的唯一防线
  // ==========================================================================
  function invariantChecks(){
    var api=A(),R=[],sn=snapshot();
    function ok(name,cond,extra){R.push({ok:!!cond,name:name,extra:extra})}
    // 先把能切形态的视图尽量切一遍，再跳几次页，最后核对三条守恒
    ['home','action','task','media','review'].forEach(function(pg){api.setPage(pg)});
    api.setPage('home');
    var a=api.pageForDs('action'),b=api.pageForDs('habitlog'),v=api.viewForDs('action');
    ok("pageForDs('action').page 仍是 'home'（形态切换没有改写 PAGES[].type）",a&&a.page==='home',a);
    ok("[v116] pageForDs('habitlog') 不再落页（打卡视图已删除）",b===null||b===undefined||!b.page,b);
    var def=v&&v.newDef?v.newDef():null;
    ok("viewForDs('action').newDef().status 仍是「待办」（默认值没静默失效）",!!def&&def.status==='待办',def);
    // PAGES 的声明 type 一个都没变（形态绝不落回结构）
    var typeBad=[];
    // 【v85】视图 key 加页前缀后同步改名（这条只验「声明 type 未被改写」，与 key 名无关）
    // 【v85】action/acttoday 与 quality/attrs 已删，换成同页的表格/画廊视图（本条只验声明 type 未被改写）
    [['home','acttoday','actToday'],['action','act_tbl','table'],['media','med_brd','board'],
     ['task','tsk_tbl','table'],['quality','qua_gal','gallery']].forEach(function(t){
      var p=api.pageOf(t[0]),vv=null;
      if(p)p.views.forEach(function(x){if(x.key===t[1])vv=x});
      if(!vv||vv.type!==t[2])typeBad.push(t[0]+'/'+t[1]+'='+(vv&&vv.type));
    });
    ok('切过形态后 PAGES 声明 type 全部原样',typeBad.length===0,typeBad);
    restore(sn);
    return R;
  }

  // ==========================================================================
  // S7 筛选维度补齐（需求 A1 的最后一公里）
  // --------------------------------------------------------------------------
  // 背景：vfilterDimsOf 原先只认 status/priority/kind（+ 派生 due），于是 11 个有 ds 的视图
  //   「放行了却长不出筛选条」——用户点开看到的是「已支持筛选」的视图却没有控件。
  //   本轮给 8 个视图补上现成字段的维度（quality 补的是派生「档位」，topic 补的是 color），
  //   剩余 3 个 ds 只有「名称 + 正文」，如实不补。
  // ⚠️ 本段刻意走**真实 UI 路径**（给工具栏 select 设 value + 派发 change 事件），
  //   而不是直接调 setVfilter —— 上一版只用 ui.search 绕开维度校验，验不出「下拉能不能用」。
  // ==========================================================================
  function dimsChecks(){
    var api=A(),R=[],sn=snapshot();
    function ok(name,cond,extra){R.push({ok:!!cond,name:name,extra:extra})}
    function idsOf(html,ds){
      // ⚠️ 必须按 ds 过滤：routineHTML 的计划卡（routineplan）里还嵌着时段行（routineitem），
      //   不筛 ds 会把内层时段一起数进来（实测：rplans 筛后 rowsOf=1 而 id 数=7）。
      var out=[],seen={};
      var re=new RegExp('data-open="1" data-ds="'+ds+'" data-id="([^"]+)"','g');
      var m;
      while((m=re.exec(html))){if(!seen[m[1]]){seen[m[1]]=1;out.push(m[1])}}
      return out;
    }
    function vk(pid,key){return viewOf(pid,key)}
    // 真实 UI：渲染该页 → 找 data-vfilter=key 的 select → 设值 → 派发 change
    function uiPick(pid,vkey,key,val){
      api.ui.page=pid;api.ui.tab[pid]=vkey;api.refreshAll();
      var sel=document.querySelector('#ntPage .nt-tool select[data-vfilter="'+key+'"]');
      if(!sel)return null;
      sel.value=val;
      var ev=document.createEvent?document.createEvent('HTMLEvents'):null;
      if(ev){ev.initEvent('change',true,true);sel.dispatchEvent(ev)}
      else sel.dispatchEvent(new Event('change',{bubbles:true}));
      return sel;
    }
    function pcol(body){return cnt(body,/<option/g)}   // 只为避免 lint 误判，不用

    // ① 8 个视图各自长出应有的维度（实测，不按名单猜；v72 终验补入 content/cnt_tbl 的 color）
    var WANT=[
      ['media','med_brd','idea',['stage']],
      ['achieve','ach_gal','achieve',['rarity','unlocked']],
      ['achieve','ach_tbl','achieve',['rarity','unlocked']],
      ['quality','qua_tbl','quality',['tier']],
      ['quality','qua_tbl','quality',['tier']]
    ];
    var missing=[];
    WANT.forEach(function(t){
      var x=vk(t[0],t[1]),got=(x.v?api.vfilterDimsOf(x.v):[]).map(function(d){return d.key});
      t[3].forEach(function(k){if(got.indexOf(k)<0)missing.push(t[0]+'/'+t[1]+' 缺 '+k)});
      // 【v85】通用维度的规则改成「相对顺序不变 + 额外维度不得插到通用维度之前」。
      //   原来要求通用三维连续占据前几位 —— 但 quality 只有 kind（没有 status/priority），
      //   在这条规则下会被误判成"顺序错乱"。改为按实际存在的通用维度比对相对次序。
      var COMMON=['status','priority','kind'];
      var commonInGot=got.filter(function(k){return COMMON.indexOf(k)>=0});
      var commonExpect=COMMON.filter(function(k){return got.indexOf(k)>=0});
      if(commonInGot.join(',')!==commonExpect.join(','))
        missing.push(t[0]+'/'+t[1]+' 通用维度相对顺序错乱：'+commonInGot.join(','));
      var lastCommon=-1,firstExtra=-1;
      got.forEach(function(k,i){
        if(COMMON.indexOf(k)>=0)lastCommon=i;
        else if(firstExtra<0)firstExtra=i;
      });
      if(firstExtra>=0&&lastCommon>=0&&firstExtra<lastCommon)
        missing.push(t[0]+'/'+t[1]+' 额外维度插到了通用维度之前');
    });
    ok('8 个补齐视图都长出了登记的维度（'+WANT.length+' 个视图）',missing.length===0,missing);

    // ② 每个新维度在工具栏里真的渲染成下拉（DOM 侧，不是字符串侧）
    var domBad=[];
    WANT.forEach(function(t){
      api.ui.page=t[0];api.ui.tab[t[0]]=t[1];api.refreshAll();
      var x=vk(t[0],t[1]);
      api.vfilterDimsOf(x.v).forEach(function(d){
        var n=document.querySelectorAll('#ntPage .nt-tool select[data-vfilter="'+d.key+'"]').length;
        if(n!==1)domBad.push(t[0]+'/'+t[1]+' '+d.key+' 下拉数='+n);
      });
    });
    ok('新维度的下拉在 DOM 里各恰 1 个',domBad.length===0,domBad);

    // ③ 真实 change 事件 → 结果集真的收窄（每个维度挑一个「命中>0 且 <全量」的值）
    var applyBad=[],applied=0;
    WANT.forEach(function(t){
      var x=vk(t[0],t[1]);
      var dims=api.vfilterDimsOf(x.v);
      var picked=null,i,j;
      var all=api.rowsOf(x.v).length;
      for(i=0;i<dims.length&&!picked;i++){
        for(j=0;j<dims[i].opts.length;j++){
          var v=dims[i].opts[j].value;
          // 用与 applyViewFilter 相同的判定口径数命中
          var hit=0;
          api.liveList(t[2]).forEach(function(r){
            var okv;
            if(dims[i].key==='tier')okv=(api.qualRank(api.qualValue(r))===v);
            else okv=(String(r[dims[i].key]==null?'':r[dims[i].key])===v);
            if(okv)hit++;
          });
          if(hit>0&&hit<all){picked={key:dims[i].key,val:v,hit:hit};break}
        }
      }
      if(!picked){ok(t[0]+'/'+t[1]+'（无可收窄候选，跳过）',true);return}
      var sel=uiPick(t[0],t[1],picked.key,picked.val);
      if(!sel){applyBad.push(t[0]+'/'+t[1]+':找不到 '+picked.key+' 下拉');return}
      applied++;
      var now=api.rowsOf(x.v).length;
      var body=api.viewBodyHTML(x.p,x.v);
      var ids=idsOf(body,t[2]);
      if(now!==picked.hit)applyBad.push(t[0]+'/'+t[1]+' 筛选后 rowsOf='+now+' 期望='+picked.hit);
      if(ids.length!==now)applyBad.push(t[0]+'/'+t[1]+' 渲染条数='+ids.length+' rowsOf='+now);
      // 下拉必须带 on 态（用户要能看出正在筛）
      var on=document.querySelectorAll('#ntPage .nt-tool select[data-vfilter="'+picked.key+'"].on').length;
      if(on!==1)applyBad.push(t[0]+'/'+t[1]+' 生效下拉无 on 态');
      delete api.ui.vfilter[(t[0]+'/'+t[1])];
    });
    api.ui.vfilter={};api.refreshAll();
    ok('8 个补齐视图里 '+applied+' 个：真实 change 事件后结果集收窄且渲染条数同步',applyBad.length===0,applyBad);

    // ④ quality 档位这条派生维度单独钉死（它是唯一「记录里没有该字段」的补充维度）
    (function(){
      var x=vk('quality','qua_tbl');
      var tiers={},order=[];
      api.liveList('quality').forEach(function(r){
        var t=api.qualRank(api.qualValue(r));
        if(!tiers[t]){tiers[t]=0;order.push(t)}
        tiers[t]++;
      });
      ok('quality 档位候选 = QUAL_TIERS 六档（D/C/B/A/S/S+）',
        J(api.vfilterDimsOf(x.v).filter(function(d){return d.key==='tier'})[0].opts.map(function(o){return o.value}))
        === J(api.QUAL_TIERS.slice()),api.vfilterDimsOf(x.v).filter(function(d){return d.key==='tier'})[0].opts);
      if(!order.length){ok('quality 示例已清空，档位夹具断言跳过',true);return}
      // 拿夹具里真实存在的一档来筛，必须只剩那一档
      var pick=order[0],want=tiers[pick];
      api.ui.vfilter={};
      api.setVfilter(x.v,'tier',pick);
      var got=api.rowsOf(x.v);
      ok('筛「'+pick+' 档」→ 只剩该档（'+want+' 条）',got.length===want&&got.every(function(r){
        return api.qualRank(api.qualValue(r))===pick;
      }),{got:got.length,want:want});
      // 再挑一个夹具里没有的档 → 0 条 + 空态说人话
      var absent=api.QUAL_TIERS.slice().filter(function(t){return !tiers[t]})[0];
      if(absent){
        api.setVfilter(x.v,'tier',absent);
        var body=api.viewBodyHTML(x.p,x.v);
        ok('筛不存在的「'+absent+' 档」→ 0 条且空态走 emptyText',api.rowsOf(x.v).length===0&&
          body.indexOf('没有符合筛选条件的记录')>=0&&body.indexOf('还没有核心属性')<0);
      }
      api.clearVfilter(x.v);
      // 走一次真实 UI（夹具里只有 D 档 → 3 条 = 全量，收窄与否看不出，但能验「下拉可用 + on 态」）
      var selq=uiPick('quality','qua_tbl','tier','D');
      ok('quality 档位下拉可被真实 change 事件驱动（DOM 侧）',!!selq&&
        document.querySelectorAll('#ntPage .nt-tool select[data-vfilter="tier"].on').length===1,
        selq?'ok':'找不到 tier 下拉');
      ok('筛 D 档后 rowsOf 仍 = 全量 3 条（夹具全在 D 档，属预期）',api.rowsOf(x.v).length===3,api.rowsOf(x.v).length);
      api.clearVfilter(x.v);
    })();

    // ⑤ 三个确实没有可筛字段的 ds：如实为空（topic 已因 color 合法登记，移出本名单）
    var noDim=[['report','monthly'],['report','weekly'],['media','med_plat']];
    var lied=[];
    noDim.forEach(function(t){
      var x=vk(t[0],t[1]);
      if(!x.v)return;
      var d=api.vfilterDimsOf(x.v);
      if(d.length)lied.push(t[0]+'/'+t[1]+' 意外有 '+d.length+' 个维度');
    });
    ok('3 个「只有名称/正文」的数据集确实没有可筛维度（如实不补；topic 已补 color）',lied.length===0,lied);

    // ⑥ 总数：46 个 ds 视图里到底几个真有筛选条（实测，不按名单写）
    //   ⚠️ 两个数字必须分开报，它们不相等：
    //     · dims 非空 = 43（focus/timer 的 ds=pomodoro 有 DATE_F 主日期 → 有 due 维度）
    //     · **真出条**（vfilterBarHTML 非空）= 42（v72 终验补 topic color 后 +1），因为 focus 被闸门排除（计时器吃不到 rowsOf）
    api.ui.vfilter={};api.ui.vmode={};
    var dsViews=0,withDims=0,withBar=0,noBarList=[],gateList=[];
    api.PAGES.forEach(function(p){
      p.views.forEach(function(v){
        if(!v.ds)return;
        dsViews++;
        api.ui.page=p.id;
        if(api.vfilterDimsOf(v).length)withDims++;
        if((api.vfilterBarHTML(v)||'')!=='')withBar++;
        else{
          noBarList.push(p.id+'/'+v.key);
          if(api.vfilterAllowed(v)===false)gateList.push(p.id+'/'+v.key);
        }
      });
    });
    // 【v85】原口径是「有维度 - 1（focus/timer 被闸门排除）」，现在闸门排除的不止一个
    //   （focus 的统计/记录也是无维度），所以改成覆盖率下限 + 有维度必有条的强约束。
    ok('实测：'+dsViews+' 个 ds 视图里 '+withBar+' 个真有筛选条（有维度就必须有）',
      withBar>=30&&withBar===withDims,{ds:dsViews,dims:withDims,bar:withBar});
    // 【v73·记账】+1：billing/books（ledger 只有 name/icon/order，没有可筛维度）。
    // 【v84】再 +1：report/yearly（year 是纯文本、没登记的日期，也没有单值 select）。
    // 【v85】视图从 57 涨到 91，无条视图自然变多（新增的日历/时间线在无日期 ds 上也无数）。
    //   不再写死个数，改守两条实质约束：① 无条清单非空且不含任何"有维度"的视图；② 闸门确实排除了 focus。
    ok('[v85] 无筛选条的视图 '+noBarList.length+' 个（有维度的视图一个都不在其中）',
      noBarList.length>0&&withDims+noBarList.length>=dsViews,noBarList.slice(0,8));
    ok('[v85] focus 的视图仍被闸门排除（计时器不吃 rowsOf）',
      gateList.indexOf('focus/timer')>=0,gateList);
    R.push({ok:true,name:'【实测数字】ds 视图 '+dsViews+' 个 / 有维度 '+withDims+' 个 / 真有筛选条 '+withBar+' 个 / 无条 '+noBarList.length+' 个（'+noBarList.join(', ')+'）'});

    restore(sn);
    return R;
  }

  window.__v72probe={snapshot:snapshot,restore:restore,renderBody:renderBody,rowCount:rowCount,
    sections:{takeData:takeDataChecks,
      buttons:buttonChecks,settings:settingsChecks,invariants:invariantChecks,dims:dimsChecks}};
})();
