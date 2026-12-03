// ============================================================================
// 用户输入（元，字符串）→ 整数分。返回 '' 表示空；返回 null 表示非法（调用方拒绝写入）。
// 为什么用「字符串切分 + 整数运算」而不是「Number(x)*100 再取整」：
//   ⚠️ 本条曾是错误立论（原文写「17.68*100 会得到 1767 分」），已更正 —— 那是**没取整**的结果，
//      Math.round 会正确归到 1768。真正的失败模式是**截断**，实测（Node，两位小数全域）：
//        · 0.29*100 === 28.999999999999996 → Math.floor/parseInt 给 28（错），Math.round 给 29（对）
//        · 0.00~200.00 共 20001 个两位小数里，floor / parseInt 错 **1145** 个（5.72%），round 错 0 个
//      → 所以「用 round」在当前输入域内是安全的；这条换算的正当性不在"修 round 的错"，而在下面四点：
//   ① **截断类实现（floor / parseInt / 位或 0）在两位小数上就错 5.7%** —— 这是最常见的手写方式，
//      本实现让"乘 100 之后怎么取整"这个选择彻底不存在；
//   ② **负数**：符号由字符串的 '-' 前缀显式判定，再对绝对值做整数运算，不依赖 Math.round
//      "向 +∞ 取整"的行为（Math.round(-50.5) === -50，方向与直觉相反，是另一个坑）；
//   ③ **格式判定本就在字符串层**（'17.' 补零成 1768 分、'.5' 判为非法、千分位与 ¥ 前缀要先剥掉），
//      换算与校验共用同一次词法分析，不出现"校验在字符串、换算在浮点"两套口径；
//   ④ **将来放宽正则时仍然精确**：正则一旦允许三位小数，1.005*100 === 100.49999999999999 →
//      Math.round 给 100，而正确值是 101（round 在这里就错了）。整数切分不存在这个边界。
function parseCents(raw){
  var s=String(raw==null?'':raw).replace(/^\s+|\s+$/g,'');
  if(!s)return '';
  s=s.replace(/^[¥￥]\s*/,'');            // 容许误输入货币符号
  s=s.replace(/,/g,'');                   // 容许千分位
  // 只认「可选负号 + 1~9 位整数 + 可选 . + 0~2 位小数」
  //   1.005 → 3 位小数 → 拒；1e3 → 含 e → 拒；12..5 → 两个点 → 拒；.5 → 无整数部分 → 拒
  if(!/^-?\d{1,9}(\.\d{0,2})?$/.test(s))return null;
  var neg=s.charAt(0)==='-';
  if(neg)s=s.slice(1);
  var dot=s.indexOf('.');
  var ip=dot<0?s:s.slice(0,dot);
  var fp=dot<0?'':s.slice(dot+1);
  while(fp.length<2)fp+='0';              // '17.6'→'60'；'17.'→'00'；'17'→'00'
  var cents=Number(ip)*100+Number(fp);    // 整数 × 整数 + 整数 → 精确
  return neg?-cents:cents;
}
// 整数分 → 显示串。opt.yen 为真时带 ¥（P0 恒不带：调用方一律不传 opt）。
// 依赖「/100 与 %100 对整数精确」——不引入任何浮点乘法。
function fmtCents(c,opt){
  if(c===''||c==null)return '';
  var n=Number(c);
  if(!isFinite(n))return '';
  var neg=n<0;
  if(neg)n=-n;
  n=Math.round(n);                        // 兜底：脏数据里的非整数先取整（幂等）
  var ip=Math.floor(n/100),fp=n%100;      // 整数除法 / 取模：对整数精确
  var ips=String(ip).replace(/\B(?=(\d{3})+(?!\d))/g,',');
  return (neg?'-':'')+((opt&&opt.yen)?'¥':'')+ips+'.'+(fp<10?'0':'')+fp;
}
function findById(arr,id){var r=null;arr.forEach(function(x){if(x.id===id)r=x});return r}
// 【2026-10-11 删待办数据集】原 findToday()（走 data.today 点引用）随 todayitem 一并删除。
// 【一期·1.4】通用关联判定：数组型外键（levelIds/topicIds/achievementIds）与单值外键统一走这里。
// 禁止在业务代码里散落 === 去判断数组；内部判 Array + indexOf。
function linkMatch(rec,via,id){
  var v=rec?rec[via]:null;
  if(Object.prototype.toString.call(v)==='[object Array]')return v.indexOf(id)>=0;
  return v===id;
}

var IC={
 home:'<path d="M4 11.5 12 4l8 7.5"/><path d="M6 10v8h12v-8"/>',
 check:'<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8 12.4l2.6 2.6L16.4 9.6"/>',
 pen:'<path d="M4 20l3.6-.9L18 8.7l-2.7-2.7L4.9 16.4z"/><path d="M14.6 6.6l2.8 2.8"/>',
 code:'<path d="M9 8l-4 4 4 4"/><path d="M15 8l4 4-4 4"/>',
 brief:'<rect x="3" y="7.5" width="18" height="12.5" rx="2"/><path d="M9 7.5V5.5h6v2"/>',
 dumb:'<path d="M4 9.5v5M7 7.5v9M17 7.5v9M20 9.5v5M7 12h10"/>',
 food:'<path d="M6 3v7a2 2 0 0 0 4 0V3"/><path d="M8 10v11"/><path d="M17 3c-1.5 1-2.4 3-2.4 5.4S15.5 13 17 13v8"/>',
 game:'<rect x="2.5" y="8" width="19" height="10" rx="5"/><path d="M8 11v4M6 13h4"/><circle cx="16" cy="12" r="1"/><circle cx="18.5" cy="14.5" r="1"/>',
 gear:'<circle cx="12" cy="12" r="3"/><path d="M12 3v2.2M12 18.8V21M3 12h2.2M18.8 12H21M5.6 5.6l1.6 1.6M16.8 16.8l1.6 1.6M18.4 5.6l-1.6 1.6M7.2 16.8l-1.6 1.6"/>',
 search:'<circle cx="11" cy="11" r="6"/><path d="M15.6 15.6 20 20"/>',
 plus:'<path d="M12 5v14M5 12h14"/>',
 close:'<path d="M6 6l12 12M18 6L6 18"/>',
 chev:'<path d="M9 6l6 6-6 6"/>',
 chevd:'<path d="M6 9.5l6 6 6-6"/>',
 filter:'<path d="M4 6.5h16M7 12h10M10 17.5h4"/>',
 sort:'<path d="M7 4.5v15M4 7.5l3-3 3 3"/><path d="M17 19.5v-15M14 16.5l3 3 3-3"/>',
 star:'<path d="M12 4l2.4 5 5.6.8-4.1 4 1 5.6-4.9-2.7-4.9 2.7 1-5.6-4.1-4 5.6-.8z"/>',
 down:'<path d="M12 4.5v10.5"/><path d="M8 11.5l4 4 4-4"/><path d="M5 19.5h14"/>',
 menu:'<path d="M4 7h16M4 12h16M4 17h16"/>',
 panel:'<rect x="3" y="4.5" width="18" height="15" rx="2.5"/><path d="M9 4.5v15"/>',
 page:'<path d="M7 3.5h6.5L18 8v12.5H7z"/><path d="M13.5 3.5V8H18"/>',
 db:'<ellipse cx="12" cy="6.2" rx="7" ry="2.9"/><path d="M5 6.2v11.6c0 1.6 3.1 2.9 7 2.9s7-1.3 7-2.9V6.2"/>',
 trash:'<path d="M5 7h14M9.5 7V5h5v2M7 7l1 13h8l1-13"/>',
 ext:'<path d="M14 5h5v5"/><path d="M19 5l-8 8"/><path d="M18 13.5V19H5V6h5.5"/>',
 clock:'<circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/>',
 // 【第八批·第五回】番茄钟/计时器图标：表盘 + 顶部旋钮 + 指针（24×24 线性，与全站同风格）
 timer:'<circle cx="12" cy="13.5" r="7"/><path d="M12 10v3.5l2.4 1.6"/><path d="M9.5 3.5h5"/><path d="M12 3.5V6"/>',
 // 【第十批·2026-10-19】作息图标：太阳（一天的节律）。与 clock（行动）/ timer（专注）区分开，
 //   避免侧栏出现三个表盘类图标。
 sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2.8v2.2M12 19v2.2M2.8 12h2.2M19 12h2.2M5.5 5.5l1.6 1.6M16.9 16.9l1.6 1.6M18.5 5.5l-1.6 1.6M7.1 16.9l-1.6 1.6"/>',
 // 【2026-10-28·三态主题】深色主题的月亮图标（原来只有 sun）
 moon:'<path d="M20 14.5A8.2 8.2 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/>',
 tag:'<path d="M4 11V4h7l9 9-7 7z"/><circle cx="7.5" cy="7.5" r="1.2"/>',
 chart:'<path d="M4 19.5h16"/><path d="M7 16V9M12 16V5M17 16v-5"/>',
 // 【第二批·AI问答】对话气泡（单 path，stroke 风格同全站；无 fill）
 chat:'<path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7A2.5 2.5 0 0 1 17.5 16h-6l-4.3 3.4c-.6.5-1.2.1-1.2-.6V16h-.5A2.5 2.5 0 0 1 4 13.5z"/>'
};
function ic(n,cls){return '<svg class="ic'+(cls?' '+cls:'')+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">'+IC[n]+'</svg>'}

var data=null;
var store={mode:'local',handle:null,pending:null,path:'',saving:false,lastSaved:null,error:'',migrated:null};   // migrated：本次会话最近一次数据结构迁移报告（诊断页用）
