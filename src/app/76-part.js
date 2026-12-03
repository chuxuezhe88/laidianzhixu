// ============================================================================
// 【2026-11-18 工程整改 B1】测试出口：让 QA 读运行时，而不是往源码里塞字符串
// ----------------------------------------------------------------------------
// 旧做法（_qa/run.js）：对源码做文本替换，把暴露函数插到 boot 定义之前，并在末尾加一次调用。
//   它靠「boot 的无参签名」这个字面量定位。签名一改，18 个套件集体**静默失效**：
//   页面渲染完全正常，报告却是 NO_OUTPUT（实测踩过一次，极难定位）。
// 新做法：页面自己暴露，且**只在 URL 带 ?qa=1 时**执行；探针仍由套件追加在 body 结束标签之前，
//   套件用 lastIndexOf 定位该标签 —— 追加不锚定函数，也不怕注释里出现同名文本。
// ⚠️ 本段注释与代码里都不得出现反引号：ES5 纯度门禁按全文子串计数，注释里也算违规。
// ⚠️ 本段注释里也不得出现「function 名字(」形态：data.js 的 S0.4 反向守卫会把它判成"声明被注释吞掉"。
// 发行构建可 node tools/build.mjs --strip-qa 把 #if QA 段整段删掉，生产包零残留。

// ============================================================================
// 【v116】复盘摘要：按日报/月报/年报的周期，从现有记录派生「完成 / 超时 / 放弃」。
//   纯只读；「填入总结」只追加到 summary，绝不覆盖用户手写内容。不做 AI 生成。
// ============================================================================
function reviewPeriodOf(ds,r){
  if(ds==='daily'){var d=(r&&r.date)||todayStr();return {start:d,end:d}}
  if(ds==='monthly'){
    var m=String((r&&r.month)||todayStr().slice(0,7));
    if(!/^\d{4}-\d{2}$/.test(m))return null;
    var y=Number(m.slice(0,4)),mm=Number(m.slice(5,7));
    var last=new Date(y,mm,0),ld=last.getDate();
    return {start:m+'-01',end:y+'-'+(mm<10?'0':'')+mm+'-'+(ld<10?'0':'')+ld};
  }
  if(ds==='yearly'){
    var yy=String((r&&r.year)||new Date().getFullYear());
    if(!/^\d{4}$/.test(yy))return null;
    return {start:yy+'-01-01',end:yy+'-12-31'};
  }
  return null;
}
function reviewIn(d,p){return !!d&&!!p&&d>=p.start&&d<=p.end}
function reviewDays(a,b){return Math.round((parseDay(a)-parseDay(b))/86400000)}
function reviewDigest(ds,r){
  var p=reviewPeriodOf(ds,r);
  if(!p)return {period:null,done:[],late:[],drop:[]};
  var done=[],late=[],drop=[];
  // 当前周期只评估到「今天」：月末尚未到的截止日不能算超时
  var cut=(p.end>todayStr())?todayStr():p.end;
  function push(list,title,meta){list.push({t:title,m:meta||''})}
  data.dev.tasks.forEach(function(t){
    if(isGone(t))return;
    if(t.status==='已完成'&&reviewIn(t.completedAt,p))push(done,'任务 · '+(t.title||'未命名'),'完成于 '+t.completedAt);
    if(t.due&&t.due<=cut){
      var closed=t.status==='已完成'&&t.completedAt&&t.completedAt<=cut;
      if(!closed){
        var lateDone=t.completedAt&&t.completedAt>cut;
        push(late,'任务 · '+(t.title||'未命名'),(lateDone?'逾期完成 · 晚 '+reviewDays(t.completedAt,t.due)+' 天':'截止 '+t.due+' · 未完成'));
      }
    }
  });
  data.dev.actions.forEach(function(a){
    if(isGone(a))return;
    if(a.status==='已完成'&&reviewIn(a.completedAt,p))push(done,'行动 · '+(a.name||'未命名'),'完成于 '+a.completedAt);
    if(a.status==='放弃'){
      var ad=a.abandonedAt||(a.updatedAt?ymd(new Date(a.updatedAt)):'');
      if(reviewIn(ad,p))push(drop,'行动 · '+(a.name||'未命名'),'放弃于 '+ad+(a.dueDate?' · 原定 '+a.dueDate:''));
      return;
    }
    if(a.dueDate&&a.dueDate<=cut){
      var aclosed=a.status==='已完成'&&a.completedAt&&a.completedAt<=cut;
      if(!aclosed){
        var alate=a.completedAt&&a.completedAt>cut;
        push(late,'行动 · '+(a.name||'未命名'),(alate?'逾期完成 · 晚 '+reviewDays(a.completedAt,a.dueDate)+' 天':'截止 '+a.dueDate+' · 未完成'));
      }
    }
  });
  data.level.items.forEach(function(l){
    if(isGone(l))return;
    if(l.status==='done'&&reviewIn(l.achievedAt,p))push(done,'关卡 · '+(l.name||'未命名'),'达成为 '+l.achievedAt);
    if(l.targetDate&&l.targetDate<=cut){
      var lclosed=l.status==='done'&&l.achievedAt&&l.achievedAt<=cut;
      if(!lclosed){
        var llate=l.achievedAt&&l.achievedAt>cut;
        push(late,'关卡 · '+(l.name||'未命名'),(llate?'逾期达成 · 晚 '+reviewDays(l.achievedAt,l.targetDate)+' 天':'截止日期 '+l.targetDate+' · 未完成'));
      }
    }
  });
  data.ending.items.forEach(function(e){
    if(isGone(e))return;
    if(e.status==='已达成'&&reviewIn(e.achievedAt,p))push(done,'结局 · '+(e.name||'未命名'),'达成为 '+e.achievedAt);
    if(e.status==='已搁置'){
      var ed=e.shelvedAt||(e.updatedAt?ymd(new Date(e.updatedAt)):'');
      if(reviewIn(ed,p))push(drop,'结局 · '+(e.name||'未命名'),'搁置于 '+ed);
    }
  });
  return {period:p,done:done,late:late,drop:drop};
}
function reviewDigestText(ds,r){
  var d=reviewDigest(ds,r);
  if(!d.period)return '';
  function lines(arr){return arr.length?arr.map(function(x){return '- '+x.t+(x.m?('（'+x.m+'）'):'')}).join('\n'):'- 无'}
  return '【完成】'+d.done.length+' 项\n'+lines(d.done)+
    '\n【超时】'+d.late.length+' 项\n'+lines(d.late)+
    '\n【放弃】'+d.drop.length+' 项\n'+lines(d.drop);
}
function reviewDigestHTML(ds,r){
  var d=reviewDigest(ds,r);
  if(!d.period)return '';
  function sec(label,arr,cls){
    var list=arr.slice(0,8);
    return '<div class="rd-sec"><div class="rd-sh">'+esc(label)+' <b>'+arr.length+'</b></div>'
      +(list.length?list.map(function(x){return '<div class="rd-li"><span class="rd-t">'+esc(x.t)+'</span><span class="rd-m">'+esc(x.m)+'</span></div>'}).join('')
        :'<div class="rd-empty">无</div>')
      +(arr.length>8?'<div class="rd-empty">…等 '+arr.length+' 项</div>':'')+'</div>';
  }
  return '<div class="rd-card"><div class="rd-head"><b>复盘数据</b>'
    +'<span class="hint">'+esc(d.period.start)+' ~ '+esc(d.period.end)+' · 自动统计</span>'
    +'<button class="nt-tb" data-act="rdfill" style="margin-left:auto;border:1px solid var(--bd2);padding:3px 10px">填入总结</button></div>'
    +sec('完成',d.done,'done')+sec('超时',d.late,'late')+sec('放弃',d.drop,'drop')+'</div>';
}
