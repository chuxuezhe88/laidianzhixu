// ===== 【第八批·2026-10-15】仪表盘三张新视图 + 打卡「今日待打卡」勾选区 =====

// 「今日行动」的唯一判定（行动页与仪表盘共用同一视图型 actToday）：
//   已完成/放弃（isClosed）· 暂停（isPaused）· 父任务已完成 —— 三类都不再出现。
function actTodayFilter(r){
  if(isClosed(r))return false;
  if(isPaused(r))return false;
  var tk=findById(data.dev.tasks,r.taskId);
  if(tk&&tk.status==='已完成')return false;
  return true;
}
// 【2026-10-21 本周行动】本周（周一至周日）到期的未关闭行动。
//   口径与 actTodayFilter 一致（已完成/放弃/暂停/父任务已完成 都不算），另加「dueDate 落在本周」；
//   无 dueDate 的行动不进本周视图（它属于「今日行动」的「截止未定」行）。
//   ⚠️ 日期比较一律用 'YYYY-MM-DD' 字符串（与全站其它日期判断同口径），不拿 new Date() 参与业务判断。
function weekActionFilter(r){
  if(isClosed(r)||isPaused(r))return false;
  var tk=findById(data.dev.tasks,r.taskId);
  if(tk&&tk.status==='已完成')return false;
  return !!r.dueDate && r.dueDate>=weekStart() && r.dueDate<=addDays(weekStart(),6);
}
// 行动状态的稳定排序位次（仅用于「同一天内按 status 排」；未登记值排最后）。
function actionStatusRank(s){
  var m={'待办':0,'进行中':1,'暂停':2,'已完成':3,'放弃':4};
  var v=m[String(s==null?'':s)];
  return v==null?9:v;
}
// 原「今日」视图里的「今日打卡」一半已被拆走（改由打卡视图顶部的勾选区承担），这里只管行动。
// ⚠️ 取数走 rowsOf(view)：页面级过滤条（如有）与 view.filter 同时生效，与列表页同口径。
// 【2026-10-16】行动页的 sel（原「全部主题」）已随主题字段删除——本页现无页级过滤条，rowsOf 自动少一层筛选。
function actionTodayHTML(view){
  var rows=view?rowsOf(view):data.dev.actions.filter(actTodayFilter);
  var h='<div class="gline"><span class="gt blue">今日行动 · '+rows.length+'</span></div>';
  if(!rows.length)return h+'<div class="empty">'+emptyText(view,'今天没有待做的行动，好轻松。')+'</div>';
  h+='<div class="nt-list">';
  rows.forEach(function(a){
    var adn=isDone('action',a);
    // 【2026-10-21】行内截止日：有日期 → 「MM-DD · 逾期 N 天/今天/N 天后」（逾期红/今天蓝/未来灰，
    //   颜色走全站唯一的 dueClass）；无日期 → muted 文案「截止未定」（不用 pill，避免被误读成状态）。
    var adc=dueClass('action','dueDate',a);
    // 【v95】配了「字段」就按配置渲染；没配（null）走原默认四件套 —— 默认视觉零变化
    var cf=cardColsHTML(view,a);
    h+='<div class="nt-li'+(adn?' done':'')+'" data-open="1" data-ds="action" data-id="'+a.id+'">'
      +'<input type="checkbox" data-chk="action" data-id="'+a.id+'"'+(adn?' checked':'')+(fieldWritable('action','_done')?'':' disabled')+'>'
      +'<span class="t">'+esc(cut(recTitle('action',a),60))+'</span><span class="sp"></span>'
      +(cf!=null?cf:(
        // 【2026-10-27】子字段四件套：所属任务 → 优先级 → 类型 → 截止日（空值：任务给中性占位、优先级/类型不出 pill）
        ownerPillHTML('action',a)
        +prioPillHTML(a.priority)
        +kindPillHTML(a.kind)
        +(a.dueDate
          ?('<span class="pill'+(adc?(' '+adc):'')+'">'+esc(mmdd(a.dueDate))+' · '+esc(cd(a.dueDate))+'</span>')
          :'<span class="meta">截止未定</span>')
      ))
      +'</div>';
  });
  return h+'</div>';
}
