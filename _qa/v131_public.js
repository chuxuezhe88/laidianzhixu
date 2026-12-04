// v131 公开基线守卫：云配置清空 / 无作者域名 / README 输入输出示例
'use strict';
const fs=require('fs'),path=require('path');
const ROOT=path.resolve(__dirname,'..');
const read=(p)=>fs.readFileSync(path.join(ROOT,p),'utf8');
const html=read('工作生活台.html');
const cfg=read('src/app/65-CLOUD_CFG.js');
const win=read('native/windows/src-tauri/tauri.conf.json');
const android=read('native/android/app/src/main/java/com/xiren/worklife/MainActivity.kt');
const gradle=read('native/android/app/build.gradle.kts');
const readme=read('README.md');
let pass=0,fail=0;
function ok(name,cond,note){if(cond){pass++;console.log('  [PASS] '+name)}else{fail++;console.log('  [FAIL] '+name+(note?'  → '+note:''))}}
const cfgLine=(cfg.match(/var CLOUD_CFG=\{([^}]*)\}/)||['',''])[1];
ok('① CLOUD_CFG 的 resourceId/endpoint/oauthRelayBaseUrl/publishableKey 已清空',
  /resourceId:''/.test(cfgLine)&&/endpoint:''/.test(cfgLine)&&/oauthRelayBaseUrl:''/.test(cfgLine)&&/publishableKey:''/.test(cfgLine),
  cfgLine.slice(0,120));
const leak=/wbpk_[A-Za-z0-9_]+|wbcs_[A-Za-z0-9_]+|work-life-desk-[a-z0-9]+/;
ok('② 源码/构建页不包含作者 publishableKey/resourceId/域名',!leak.test(cfg)&&!leak.test(html),'source='+leak.test(cfg)+' html='+leak.test(html));
ok('③ Windows CSP 不包含作者域名',!leak.test(win),'win='+leak.test(win));
ok('④ Android ASSET_HOST 不包含作者域名',!leak.test(android),'android='+leak.test(android));
ok('⑤ README 含“输入 / 输出示例”章节',/##\s*输入\s*\/\s*输出示例/.test(readme));
ok('⑥ README 示例包含 laidian / exportVersion 与 JSON',/format/.test(readme)&&/exportVersion/.test(readme)&&/JSON/.test(readme));
ok('⑦ Android versionCode/versionName 与 v132.2 对齐',/versionCode\s*=\s*1320002/.test(gradle)&&/versionName\s*=\s*"132\.2\.0"/.test(gradle),gradle.match(/versionCode[^\n]*|versionName[^\n]*/g));
console.log('===== 结果: '+pass+' 通过 / '+fail+' 失败 =====');
process.exit(fail?1:0);
