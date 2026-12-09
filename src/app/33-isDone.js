// ===== 滴答式列表改造（TICK-2）：集中判定 / 徽标 / 逾期 / 快捷输入字段 =====

// 唯一"完成态"判定：进 DONE_MAP 的数据集看 status 字符串，其余看 .done 布尔。禁止在渲染器里散写条件。
// 【2026-10-13 行动状态合并】action 已随 DONE_MAP 走 status==='已完成'（不再读 done 布尔）。
function isDone(ds,r){
  if(!r)return false;
  var m=DONE_MAP[ds];
  if(m)return r.status===m.on;
  return !!r.done;
}
// 【行动状态合并·2026-10-13】唯一「暂停」判定。语义：主动搁置 ≠ 拖延未做 ≠ 已放弃。
// 五态单一字段后「已完成 + 暂停」的矛盾组合在结构上不可能出现 → 不再需要让位判断。
function isPaused(r){
  if(!r)return false;
  return r.status==='暂停';
}
// 【行动状态合并·2026-10-13】唯一「已关闭」判定：已完成 ∪ 放弃 —— 二者都不进「今日待办」、
// 都不计入「未完成行动」类指标；「暂停」（主动搁置、可恢复）不算关闭，只是不提醒。
function isClosed(r){
  if(!r)return false;
  var st=r.status;
  return st==='已完成'||st==='放弃';
}
// 【第九批·第二回·2026-10-16】自动关联当日日报：确保今日日报存在（尊重删除：删过不重建）→
//   在 live 记录里找 date===今天的日报；找到返回其 id，找不到返回空串（调用方自行决定是否写入）。
//   「当日创建的日报」= date 字段为执行当天的日报（v49 的自动日报与用户手建的今天日报都命中；取第一条）。
function autoLinkDaily(){
  ensureDailyReport();
  var t=todayStr(),id='';
  liveList('daily').forEach(function(d){if(!id&&d&&d.date===t)id=d.id});
  return id;
}
// 行动「完成联动」唯一入口（单一真相源）：写完成日期=执行当天 + 自动关联当日日报。
//   调用方：勾选 setDone（on=true）与看板「推进到已完成」（adv 支线）——两处行为必须一致，禁散写。
function actionCompleteLink(r){
  r.completedAt=todayStr();
  var did=autoLinkDaily();
  if(did)r.dailyIds=did;   // 今日日报被删过（墓碑）→ did 为空 → 不动既有值（尊重删除）
}
// 【v134·C】完成任务前检查未完成行动：父任务完成不等于子行动自动完成。
// 暂停也算未完成（只是主动搁置）；已完成/放弃才算关闭。
function taskOpenActionCount(taskId){
  return liveRows(data.dev.actions).filter(function(a){
    return a&&a.taskId===taskId&&!isClosed(a);
  }).length;
}
function taskCompleteBlocked(task){
  var n=task?taskOpenActionCount(task.id):0;
  if(!n)return false;
  toast('还有 '+n+' 个行动未完成，请先完成或放弃它们');
  return true;
}
// 【素质 v2】任务「完成联动」统一入口：补写完成日期（completedAt，已有则不改）→ 返回当天是否超限。
//   返回 true = 当天番茄 >8 个 → 本日完成不计分，调用方负责 toast。
function taskCompleteLink(r){
  if(!r)return false;
  if(!r.completedAt)r.completedAt=todayStr();
  return dayOverCap(r.completedAt);
}
// 【素质 v2】关卡「完成联动」统一入口：补写达成日期（achievedAt，已有则不改）→ 返回当天是否超限。
function levelCompleteLink(r){
  if(!r)return false;
  if(!r.achievedAt)r.achievedAt=todayStr();
  return dayOverCap(r.achievedAt);
}
// 勾选/取消勾选时写入完成态（进 DONE_MAP 的数据集写 status，其余写 done 布尔）。
function setDone(ds,r,on){
  if(!r)return;
  var m=DONE_MAP[ds];
  if(m){
    r.status=on?m.on:m.off;
    // 【第九批·第一回·2026-10-16】行动完成联动：勾选 → 完成日期=执行动作的当天；取消勾选 → 清空完成日期。
    //   仅 action 有 completedAt 字段；完成态判定仍是 status==='已完成'，此写不产生第二真相源。
    // 【第九批·第二回】扩展：完成时自动关联当日日报（actionCompleteLink）；取消时连日报一并清空（成对回退）。
    if(ds==='action'){
      if(on)actionCompleteLink(r);
      else{r.completedAt='';r.dailyIds='';}
    }
    // 【素质 v2】任务完成联动：勾选 → 补完成日期并检查当日番茄门槛；取消 → 清空完成日期。
    if(ds==='task'){
      if(on){if(taskCompleteLink(r))toast('今日已超 8 个番茄，本次完成不计分');}
      else r.completedAt='';
    }
    if(ds==='collection'){ if(on)r.finishedAt=todayStr(); else r.finishedAt='' }
    if(ds==='ending'){ if(on)r.achievedAt=todayStr(); else r.achievedAt='' }
    return;
  }
  r.done=!!on;
}
// 统一的行内徽标输出：所有 inline chip 都走这里，不要散写 span。
function chipHTML(text,colorKey,opts){
  var o=opts||{};
  var t=(text==null?'':String(text));
  if(!t)return '';
  var cls='pill'+(colorKey?(' '+colorKey):'');
  var icHtml=o.icon?ic(o.icon):'';
  // 【v71】title：给「缩写展示 + 全称悬停」用（优先级 pill 只显示罗马数字）。
  var ti=o.title?(' title="'+esc(o.title)+'"'):'';
  return '<span class="nt-chip"><span class="'+cls+'"'+ti+'>'+icHtml+esc(t)+'</span></span>';
}
// 【第三批·进度条显示变体】把 0-100 的百分比渲染成一根 CSS 小条（Notion「（界面）」进度条的等价物）。
// 入参先做钳制与取整（非法/超界一律安全落到 0-100），避免污染 style 宽度。
function barHTML(p){
  p=Math.max(0,Math.min(100,Math.round(Number(p)||0)));
  return '<span class="nt-bar"><i style="width:'+p+'%"></i></span>';
}
// 【v99】进度百分比：total≤0 或非法 → null（调用方显示「—」，不画 0% 空条）。
//   done 允许大于 total（超额完成）→ 夹到 100；负数/非数字一律返回 null，不猜。
function progressPct(done,total){
  var t=Number(total),d=Number(done);
  if(!isFinite(t)||t<=0||!isFinite(d)||d<0)return null;
  return Math.max(0,Math.min(100,Math.round(d/t*100)));
}
// 逾期色档判定：逾期红 / 今天蓝 / 未来灰 / 空则空串。集中处理，避免在 cellHTML 里散写比较。
// ⚠️ 两种调用形态都要吃：cellHTML/dueHTML 传**字段对象**（f.key），childMetaHTML 传**字符串 key**。
//    2026-10-12 修复（pre-existing，v28–v30 同款）：原实现直接读 r[f.key]，传字符串时 f.key 为 undefined
//    → v 恒为 undefined → 恒返回空串 → 行动的逾期截止日在行内徽标里**从不标红**（表格列却正常）。
function dueClass(ds,f,r){
  if(typeof f==='string')f={key:f};        // 兼容字符串 key 的调用点（见上）
  if(f&&f.noDue)return '';                 // 【第三批】noDue 字段（记录类日期）不参与逾期着色
  var v=r?r[f.key]:null;
  if(!v)return '';
  var t=todayStr();
  if(v<t)return isDone(ds,r)?'':('red');   // 已完成的不标红
  if(v===t)return 'blue';
  return '';
}
// 日期单元格：逾期带 clock 图标红徽标 / 今天蓝 / 未来灰。
// 先做日期合法性判断：非法/空 → 与 cellHTML 其它分支统一的 <span class="muted">—</span> 兜底。
// 选正则而非 new Date：本表所有日期均由 ymd() 产出 YYYY-MM-DD，正则能严格校验格式与月/日范围，
// 并挡住 new Date 会静默滚动的非法值（如 '2026-13-40'）。
function isValidDateStr(v){
  var s=String(v==null?'':v);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;
  var mo=Number(s.slice(5,7)),day=Number(s.slice(8,10));
  return mo>=1&&mo<=12&&day>=1&&day<=31;
}
function dueHTML(ds,f,r){
  var v=r[f.key];
  if(!isValidDateStr(v))return '<span class="muted">—</span>';
  var cc=dueClass(ds,f,r);
  return chipHTML(v.slice(5),cc,{icon:cc==='red'?'clock':''});
}
// 快捷输入条要写入的主字段：取 SCHEMA[ds].fields 里第一个 required 的 key（不硬编码猜测）。
function quickAddField(ds){
  var fs=dsFields(ds),k='';
  fs.forEach(function(f){if(!k&&f.required)k=f.key});
  if(!k)k=TITLE[ds]||'title';
  return k;
}
// 快捷输入条 HTML（放在列表最前）；habitlog / 日报 / 番茄钟不显示。
function quickAddHTML(ds){
  if(QUICKADD_SKIP[ds])return '';
  if(!recordCreatable(ds))return '';   // 【S2.5】手机端对只读模块隐藏速建条
  var ph=QUICKADD_PH[ds]||SCHEMA[ds]&&SCHEMA[ds].label||'内容';
  return '<div class="nt-quickadd"><span class="nt-qa-ic">'+ic('plus')+'</span>'
    +'<input class="nt-qa-input" data-qadd="'+esc(ds)+'" type="text" placeholder="＋ 添加'+esc(ph)+'，回车即可" autocomplete="off"></div>';
}
// 快捷输入提交：写主字段 + 套用该视图 newDef 默认值；成功后重建并重新聚焦新输入条。
// 按 ds 优先在当前页视图里匹配 newDef 来源视图，匹配不到再退回全局 viewForDs / curView。
// 命名加 quickAdd 前缀，避免与全站通用的 viewForDs(ds) 重名冲突。
function quickAddViewForDs(ds){
  var p=pageOf(ui.page);
  if(p){
    var hit=null;
    p.views.forEach(function(x){if(!hit&&x.ds===ds)hit=x});
    if(hit)return hit;
  }
  return viewForDs(ds)||curView();
}
function quickAddCommit(ds,value){
  if(!recordCreatable(ds)){toast('手机端此模块只读（到电脑上新建）');return false}   // 【S2.5】
  var v=String(value==null?'':value).replace(/^\s+|\s+$/g,'');
  if(!v)return false;
  var view=quickAddViewForDs(ds);
  var def=(view&&view.newDef)?view.newDef():{};
  var rec={id:uid(),updatedAt:nowMs(),deletedAt:''};   // S1.2：新建即写元数据
  var kk;
  for(kk in def){if(Object.prototype.hasOwnProperty.call(def,kk))rec[kk]=def[kk]}
  rec[quickAddField(ds)]=v;
  ensureRecordMeta(ds,rec);
  dsList(ds).push(rec);
  scheduleSave();refreshPage();   // 【D3】快速新增：只改正文列表与概览条
  var el=$('[data-qadd="'+ds+'"]');if(el){try{el.focus()}catch(err){note('quickadd.focus')}}
  return true;
}
// 【滴答一期·2026-10-13】任务行内「＋ 行动」速建：回车即建一条挂在该任务下的行动（默认「待办」），
// 建完保留输入焦点以便连续录入（与 quickAddCommit 同款操作感）。
function subQuickAdd(taskId,value){
  if(!recordCreatable('action')){toast('手机端此模块只读（到电脑上新建）');return false}   // 【S2.5】
  var v=String(value==null?'':value).replace(/^\s+|\s+$/g,'');
  if(!v)return false;
  var rec={id:uid(),updatedAt:nowMs(),deletedAt:'',name:v,taskId:taskId,status:'待办',kind:'',startDate:todayStr(),note:''};
  ensureRecordMeta('action',rec);
  dsList('action').push(rec);
  scheduleSave();refreshPage();   // 【D3】行内子行动速建
  var el=$('[data-subqadd="'+taskId+'"]');
  if(el){try{el.focus()}catch(err){note('quickadd.focus')}}
  return true;
}

