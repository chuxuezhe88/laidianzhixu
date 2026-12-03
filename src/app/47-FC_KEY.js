// ===== 【第八批·第五回·2026-10-15】番茄钟计时器（focus 页）=====
// 状态模型：ui.fc = {mode:'pomo'|'stop', total:秒, elapsed:秒(暂停时冻结), wall0:本轮启动墙钟,
//   running:bool, link:'action:<id>'|'habitlog:<id>'|'', timerId}
// 计时口径：真实时间差（wall0 + Date.now()），**不靠 setInterval 累加**——掉帧/后台节流不漂移。
// 持久化：localStorage FC_KEY（独立键，不进 data）；恢复时把「存储→现在」的流逝补进去（4h 封顶）。
var FC_KEY='wb_xiren_focus_v1';
var FOCUS_POMO_MIN=45;                 // 番茄计时时长的**兜底默认**（用户可在设置里改）
// 【v96】番茄钟配置：时长 + 两条自动衔接。全部从 data.settings 读，脏值/越界回落到默认。
//   为什么不在模块级缓存：设置页改完要立刻生效（缓存就得多一个失效点，这是全站的反面教材）。
//   【v96.1】参数 s 可选：传进来就按它算（单测用），不传就读全局 data.settings —— 依赖显式化。
function fcCfg(s){
  s=s||((typeof data!=='undefined'&&data&&data.settings)?data.settings:{});
  function num(v,d,lo,hi){
    var n=Math.round(Number(v));
    if(!isFinite(n)||n<lo)n=d;
    if(n>hi)n=hi;
    return n;
  }
  // 开关：**缺键 = 默认开**。写成 Number(v)?1:0 的话，老数据没有这两个键时
  //   Number(undefined)=NaN → 0，自动衔接会静默变关（v96.1 的单测抓到的就是这个）。
  function sw(v,d){
    if(v==null||v==='')return d;
    return Number(v)?1:0;
  }
  return {
    focus:num(s.pomoFocus,FOCUS_POMO_MIN,5,180),
    rest:num(s.pomoRest,10,1,60),
    autoRest:sw(s.pomoAutoRest,1),
    autoNext:sw(s.pomoAutoNext,1)
  };
}
// 【v96.1】到点决策抽成**纯函数**：只回答"这一轮结束后该做什么"，不碰 DOM / 定时器 / 存储 / toast。
//   返回 {commit, next, run}：
//     commit —— 这一轮要不要落一条 pomodoro 记录（只有番茄要）
//     next   —— 下一轮是什么模式（'pomo' / 'rest'）
//     run    —— 是否自动开始（两个开关关掉时都是 false，停在"待开始"）
//   为什么值得抽：自动衔接的三条分支（番茄→休息 / 番茄→停 / 休息→番茄）原先埋在 fcTick 里，
//   只能靠正则读字符串"验证"，抽出来之后可以用普通单测把四条路径逐个钉住。
function fcNextOnReach(mode,cfg){
  var c=cfg||fcCfg();
  if(mode==='pomo')return {commit:true,next:(c.autoRest?'rest':'pomo'),run:!!c.autoRest};
  if(mode==='rest')return {commit:false,next:'pomo',run:!!c.autoNext};
  return {commit:false,next:(mode==='stop'?'stop':'pomo'),run:false};
}
function fcFresh(keep,cfgIn){
  var k=keep||{};
  var mode=(k.mode==='stop')?'stop':(k.mode==='rest'?'rest':'pomo');
  var cfg=cfgIn||fcCfg();
  var total=(mode==='pomo')?(cfg.focus*60):(mode==='rest'?(cfg.rest*60):0);
  return {mode:mode,total:total,
    elapsed:0,wall0:0,running:false,link:(typeof k.link==='string'?k.link:''),timerId:null};
}
// 空闲（未开始、未走表）时，本轮总时长**跟随设置**：这样在设置页或专注页改时长能立刻看到。
// 一旦开始计时或已经走了一截，就绝不再改 total —— 改设置不许打断正在进行的这一轮。
function fcState(){
  if(!ui.fc)ui.fc=fcFresh();
  var f=ui.fc;
  if(!f.running&&Number(f.elapsed||0)===0){
    var c=fcCfg();
    var want=(f.mode==='pomo')?(c.focus*60):(f.mode==='rest'?(c.rest*60):f.total);
    if(f.mode!=='stop'&&f.total!==want)f.total=want;
  }
  return f;
}
function fcElapsed(){
  var f=fcState(),e=Number(f.elapsed)||0;
  if(f.running&&f.wall0)e+=(Date.now()-f.wall0)/1000;
  return Math.max(0,Math.floor(e));
}
function fcFmt(sec){
  var s=Math.max(0,Math.floor(sec)),m=Math.floor(s/60),r=s%60;
  return (m<10?'0':'')+m+':'+(r<10?'0':'')+r;
}
function fcHHMM(ts){
  var d=new Date(ts);
  return (d.getHours()<10?'0':'')+d.getHours()+':'+(d.getMinutes()<10?'0':'')+d.getMinutes();
}
// 【v71·设置项 timeFmt】时间显示格式化：'HH:MM' → 24 制原样 / 12 制「下午 2:30」。
//   ⚠️ 这是**纯显示层**：存储值永远是 'HH:MM'（fcHHMM、type:time 的 input 都按 24 制写），
//     只有渲染时才按设置改写 —— 否则 12 制的字符串会被写回数据，切回 24 制时无法还原。
//   ⚠️ 非法输入原样返回（'--:--' / '' / 12:5 之类），绝不抛错也绝不吞掉用户的原始字符串。
function fmtTime(s){
  var v=String(s==null?'':s);
  if(!/^[0-9]{1,2}:[0-9]{2}$/.test(v))return v;
  var twelve=false;
  try{if(data&&data.settings&&data.settings.timeFmt==='12')twelve=true}catch(e){twelve=false}
  if(!twelve)return v;
  var p=v.split(':'),h=Number(p[0]),mi=p[1];
  var ap=(h<12)?'上午':'下午';
  var h12=h%12;
  if(h12===0)h12=12;                      // 0 点 → 上午 12:xx；12 点 → 下午 12:xx
  return ap+' '+h12+':'+mi;
}
function fcDisplay(){
  var f=fcState(),e=fcElapsed();
  if(f.mode==='rest')return {text:fcFmt(Math.max(0,f.total-e)),sub:'休息 · 目标 '+Math.round(f.total/60)+' 分钟'};
  if(f.mode==='pomo')return {text:fcFmt(Math.max(0,f.total-e)),sub:'倒计时 · 目标 '+Math.round(f.total/60)+' 分钟'};
  return {text:fcFmt(e),sub:'正计时 · 已专注'};
}
function fcPersist(){
  try{
    var f=ui.fc;if(!f)return;
    localStorage.setItem(FC_KEY,JSON.stringify({
      savedAt:Date.now(),mode:f.mode,elapsed:fcElapsed(),running:f.running,link:f.link}));
  }catch(e){pushErr('fc.persist',e)}
}
function fcStopTimer(){var f=ui.fc;if(f&&f.timerId){clearInterval(f.timerId);f.timerId=null}}
// 开机恢复：running 的计时跨刷新续跑（刷新期间的真实流逝计入，4 小时封顶防"睡一觉"；
// 番茄模式到点落「待结束」态——跨会话的到点**不自动保存**，无法确认用户是否在场）。
function fcRestore(){
  ui.fc=fcFresh();
  var f=null;
  try{var raw=localStorage.getItem(FC_KEY);if(raw)f=JSON.parse(raw)}catch(e){f=null}
  if(!f||Object.prototype.toString.call(f)!=='[object Object]')return;
  ui.fc.mode=(f.mode==='stop')?'stop':'pomo';
  ui.fc.link=(typeof f.link==='string')?f.link:'';
  ui.fc.elapsed=Math.max(0,Number(f.elapsed)||0);
  if(f.running){
    var extra=Math.min(Math.max(0,(Date.now()-(Number(f.savedAt)||Date.now()))/1000),4*3600);
    ui.fc.elapsed+=extra;
  }
  if(ui.fc.mode==='pomo'&&ui.fc.elapsed>=ui.fc.total){ui.fc.elapsed=ui.fc.total;ui.fc.running=false}
  else ui.fc.running=!!f.running;
  if(ui.fc.running){ui.fc.wall0=Date.now();ui.fc.timerId=setInterval(fcTick,1000)}
}
function fcStart(){
  var f=fcState();
  if(f.running)return;
  f.running=true;f.wall0=Date.now();
  fcStopTimer();
  f.timerId=setInterval(fcTick,1000);
  fcPersist();refreshAll();
}
function fcPause(){
  var f=fcState();
  if(!f.running)return;
  f.elapsed=fcElapsed();f.wall0=0;f.running=false;
  fcStopTimer();fcPersist();refreshAll();
}
// 落记录（唯一写入口）：minutes 来自真实计时；时间段 startAt/endAt 由 minutes 反推；
// link 解析成 actionId / habitlogId（回链边各自登记在 BACKLINKS.action / .habitlog）。
function fcCommit(mins){
  var f=fcState();
  var rec={id:uid(),updatedAt:nowMs(),deletedAt:'',date:todayStr(),minutes:mins,note:''};
  var endTs=Date.now(),startTs=endTs-mins*60*1000;
  rec.startAt=fcHHMM(startTs);rec.endAt=fcHHMM(endTs);
  var parts=String(f.link||'').split(':');
  if(parts[0]==='action'&&parts[1])rec.actionId=parts[1];
  else if(parts[0]==='habitlog'&&parts[1])rec.habitlogId=parts[1];
  data.report.pomodoro.push(rec);
  scheduleSave();
}
function fcFinish(){
  var f=fcState(),e=fcElapsed(),mins=Math.round(e/60);
  f.elapsed=e;f.running=false;f.wall0=0;
  fcStopTimer();
  if(mins>=1){fcCommit(mins);toast('已记入专注 '+mins+' 分钟')}
  else toast('不足 1 分钟，未记入');
  ui.fc=fcFresh({mode:f.mode,link:f.link});
  fcPersist();refreshAll();
}
function fcReset(){
  var f=fcState();
  fcStopTimer();
  ui.fc=fcFresh({mode:f.mode,link:f.link});
  fcPersist();refreshAll();
}
function fcSetMode(m){
  var f=fcState();
  if(m!=='pomo'&&m!=='stop')return;
  if(f.running||fcElapsed()>0){toast('先结束或重置当前计时，再切换模式');return}
  f.mode=m;fcPersist();refreshAll();
}
// 每秒 tick：只改时钟数字（不重建 DOM）。
// 【v96】两种到点：番茄 → 记入 + （可选）自动进入休息；休息 → （可选）自动开始下一个番茄。
//   自动衔接的两条开关都在设置页，默认都开 —— 用户不想要"连轴转"可以各自关掉。
// 【v96.1】"该做什么"交给纯函数 fcNextOnReach，这里只做副作用（停表 / 落记录 / 换模式 / 提示 / 重绘）。
function fcTick(){
  var f=ui.fc;
  if(!f||!f.running)return;
  var e=fcElapsed(),cfg=fcCfg();
  if((f.mode==='pomo'||f.mode==='rest')&&e>=f.total){
    var nx=fcNextOnReach(f.mode,cfg);
    var mins=Math.round(f.total/60);
    var link=f.link;
    fcStopTimer();f.running=false;
    if(nx.commit)fcCommit(mins);
    ui.fc=fcFresh({mode:nx.next,link:link},cfg);
    if(nx.run){
      toast(nx.next==='rest'
        ?('番茄完成：已记入 '+mins+' 分钟 · 开始休息 '+cfg.rest+' 分钟')
        :'休息结束 · 开始下一个番茄');
      fcStart();
    }else{
      toast(nx.commit?('番茄完成：已记入专注 '+mins+' 分钟'):'休息结束');
      fcPersist();refreshAll();
    }
    return;
  }
  var d=fcDisplay();
  var el=$('#fcClock');if(el)el.textContent=d.text;
}
function fcLinkOpts(){
  var cur=fcState().link||'',h='';
  h+='<option value=""'+(cur===''?' selected':'')+'>不关联</option>';
  var acts=data.dev.actions.filter(function(a){return !isClosed(a)});
  if(acts.length){
    h+='<optgroup label="行动">';
    acts.forEach(function(a){
      var v='action:'+a.id;
      h+='<option value="'+esc(v)+'"'+(cur===v?' selected':'')+'>'+esc(cut(a.name||'未命名',30))+'</option>';
    });
    h+='</optgroup>';
  }
  var logs=data.habit.logs.slice().sort(function(a,b){
    var x=a.date||'',y=b.date||'';return x<y?1:(x>y?-1:0);
  }).slice(0,24);
  if(logs.length){
    h+='<optgroup label="打卡">';
    logs.forEach(function(l){
      var v='habitlog:'+l.id;
      h+='<option value="'+esc(v)+'"'+(cur===v?' selected':'')+'>'+esc((l.date||'').slice(5)+' '+(habitName(l.habitId)||'未关联'))+'</option>';
    });
    h+='</optgroup>';
  }
  return h;
}
function focusHTML(){
  var f=fcState(),e=fcElapsed(),d=fcDisplay();
  var t=todayStr(),cnt=0,min=0;
  data.report.pomodoro.forEach(function(x){if(x.date===t){cnt++;min+=Number(x.minutes||0)}});
  var h='<div class="fc-wrap">';
  h+='<div class="fc-modes">'
    +'<button class="fc-mode'+(f.mode==='pomo'?' on':'')+'" data-act="fcmode" data-m="pomo">番茄计时</button>'
    +'<button class="fc-mode'+(f.mode==='stop'?' on':'')+'" data-act="fcmode" data-m="stop">正计时</button>'
    +'</div>';
  // 【v96·v96.8】节奏：专注时长可以**就在本页**改（不再必须去设置页）。
  //   数据源仍是唯一的 data.settings.pomoFocus —— 这里只是同一设置的快捷入口，不引入第二份状态。
  //   运行中/已走了一截时改它：只写设置、不动本轮（本轮不打断，提示"下一轮生效"）。
  var cfg=fcCfg();
  var durOpts=[15,25,30,45,60,90];
  if(durOpts.indexOf(cfg.focus)<0){durOpts.push(cfg.focus);durOpts.sort(function(x,y){return x-y})}
  var durSel='<select class="nt-tsel fc-dursel" data-fcdur="1" title="本轮专注时长">'
    +durOpts.map(function(n){return '<option value="'+n+'"'+(n===cfg.focus?' selected':'')+'>'+n+'</option>'}).join('')
    +'</select>';
  h+='<div class="fc-cfg"><span class="fc-cfglab">专注</span>'+durSel
    +'<span>分钟 · 休息 '+cfg.rest+' 分钟 · 自动休息 '+(cfg.autoRest?'开':'关')
    +' · 自动下一个 '+(cfg.autoNext?'开':'关')+'</span></div>';
  h+='<div class="fc-dial"><div class="fc-clock" id="fcClock">'+esc(d.text)+'</div>'
    +'<div class="fc-dialsub">'+esc(d.sub)+'</div></div>';
  h+='<div class="fc-linkrow"><span class="fc-linklab">关联</span>'
    +'<select class="nt-tsel" data-fclink="1">'+fcLinkOpts()+'</select></div>';
  h+='<div class="fc-btns">';
  if(!f.running&&e===0)h+='<button class="fc-btn pri" data-act="fcstart">开始</button>';
  else if(f.running)h+='<button class="fc-btn" data-act="fcpause">暂停</button><button class="fc-btn pri" data-act="fcfinish">结束</button><button class="fc-btn" data-act="fcreset">重置</button>';
  else h+='<button class="fc-btn pri" data-act="fcstart">继续</button><button class="fc-btn" data-act="fcfinish">结束</button><button class="fc-btn" data-act="fcreset">重置</button>';
  h+='</div>';
  h+='<div class="fc-today">今天已专注 <b>'+cnt+'</b> / '+POMO_CAP+' 个番茄 · <b>'+esc(fmtFocusMin(min))+'</b>'
    +(cnt>POMO_CAP?'<span style="color:var(--red)"> · 已超限，本日完成不计分</span>':'')+'</div>';
  h+='</div>';
  return h;
}
