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
