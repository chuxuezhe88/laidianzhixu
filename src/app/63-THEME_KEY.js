// ============================================================================
var THEME_KEY='wb_xiren_theme_v1';
// 三档的唯一清单：设置页卡片顺序、文案、图标都从这里取，避免两处各写一份。
var THEME_OPTS=[{v:'dark',label:'深色',icon:'moon',desc:'暗底浅字'},
  {v:'light',label:'浅色',icon:'sun',desc:'亮底深字'},
  {v:'auto',label:'跟随系统',icon:'page',desc:'随系统亮暗自动切换'}];
function themePref(){
  var v='';
  try{v=localStorage.getItem(THEME_KEY)||''}catch(e){note('theme.read')}
  if(v==='system')v='auto';                     // 兼容更早的写法
  return (v==='light'||v==='auto')?v:'dark';    // 非法 / 空 → 深色（保持原观感）
}
function systemDark(){
  try{
    if(!window.matchMedia)return true;
    return !!window.matchMedia('(prefers-color-scheme: dark)').matches;
  }catch(e){return true}
}
function effectiveTheme(pref){
  var p=(pref==='light'||pref==='auto')?pref:'dark';
  if(p!=='auto')return p;
  return systemDark()?'dark':'light';
}
function applyTheme(pref){
  try{
    document.documentElement.setAttribute('data-appearance','notebook');
    document.documentElement.setAttribute('data-theme',effectiveTheme(pref));
  }catch(e){note('theme.apply')}
}
function setThemePref(pref){
  var p=(pref==='light'||pref==='auto')?pref:'dark';
  try{localStorage.setItem(THEME_KEY,p)}catch(e){pushErr('theme.save',e)}
  applyTheme(p);
  return p;
}
// 幂等：boot 调一次即可；addEventListener / addListener 双兼容（老 WebView 只有后者）
var _mqBound=false;
function bindSystemTheme(){
  if(_mqBound||!window.matchMedia)return;
  _mqBound=true;
  try{
    var mq=window.matchMedia('(prefers-color-scheme: dark)');
    var h=function(){if(themePref()==='auto')applyTheme('auto')};
    if(mq.addEventListener)mq.addEventListener('change',h);
    else if(mq.addListener)mq.addListener(h);
  }catch(e){note('theme.bind')}
}
function getTheme(){return effectiveTheme(themePref());}

// ============================================================================
// 【v132.2】首页风格：与「颜色」正交的第三个外观偏好，只决定仪表盘的排版。
//   · 三档共用同一份执行台数据（executionNowItems / executionTimeline / executionSummary），
//     只换容器 class → 不复制数据、不新增页签；
//   · 偏好写 localStorage（不进 data.settings）：换风格不该触发保存数据/同步；
//   · 非法值一律回落 flow（默认极简；与颜色三档同一套「未知值不崩」口径）。
var HOME_STYLE_KEY='wb_xiren_home_style_v1';
var HOME_STYLE_OPTS=[
  {v:'desk',label:'指挥台',icon:'panel',desc:'两栏：现在做在左，时间线在右'},
  {v:'cards',label:'卡片墙',icon:'db',desc:'三张卡片并排，一屏看全'},
  {v:'flow',label:'极简',icon:'page',desc:'单列窄版，只有文字和分隔线'}
];
function normalizeHomeStyle(v){return (v==='desk'||v==='cards')?v:'flow'}
function homeStylePref(){
  var v='';
  try{v=localStorage.getItem(HOME_STYLE_KEY)||''}catch(e){note('home.style.read')}
  return normalizeHomeStyle(v);
}
function homeStyleLabel(v){
  var s=normalizeHomeStyle(v),lab='极简';
  HOME_STYLE_OPTS.forEach(function(o){if(o.v===s)lab=o.label});
  return lab;
}
function applyHomeStyle(v){
  try{document.documentElement.setAttribute('data-home-style',normalizeHomeStyle(v))}catch(e){note('home.style.apply')}
}
function setHomeStylePref(v){
  var s=normalizeHomeStyle(v);
  // 写入统一走 lsSet()：全站 setItem 只允许出现在 lsSet 里一次（_qa/data.js S5）。
  if(!lsSet(HOME_STYLE_KEY,s))pushErr('home.style.save',new Error('localStorage 写入失败'));
  applyHomeStyle(s);
  return s;
}
