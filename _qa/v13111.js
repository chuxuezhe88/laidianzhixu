// v131.1 数据与设置守卫：合并/覆盖、重置、诊断、快照下载、问答库命名
'use strict';
const fs=require('fs'),path=require('path');const ROOT=path.resolve(__dirname,'..');const read=p=>fs.readFileSync(path.join(ROOT,p),'utf8');
const imp=read('src/app/17-inSandbox.js'),act=read('src/app/60-onFileDrag.js'),jsonio=read('src/app/18-JSONIO_TA_STYLE.js'),set=read('src/app/46-SET_TABS.js'),title=read('src/app/20-TITLE.js'),src=read('src/app/20-TITLE.js')+read('src/app/56-recordModalBody.js')+read('src/app/46-SET_TABS.js');
let pass=0,fail=0;function ok(n,c,x){if(c){pass++;console.log('  [PASS] '+n)}else{fail++;console.log('  [FAIL] '+n+(x?'  → '+x:''))}}
ok('① 导入支持合并/覆盖两条路径',/function applyImport\(mode,opts\)/.test(imp)&&/function mergeImportedDoc/.test(imp)&&/data-act="impmerge"/.test(imp)&&/data-act="impok"/.test(imp));
ok('② 动作分派包含 impmerge',/a==='impmerge'/.test(act)&&/applyImport\('merge'\)/.test(act));
ok('③ 彻底重置与演示数据重置有实现',/function factoryReset/.test(jsonio)&&/function resetDemo/.test(jsonio)&&/data-act="factoryreset"/.test(set)&&/data-act="resetdemo"/.test(set));
ok('④ 诊断复制与快照下载有实现',/function diagCopy/.test(jsonio)&&/function snapDownload/.test(jsonio)&&/data-act="diagcopy"/.test(set)&&/data-act="snapdownload"/.test(set));
ok('⑤ 快照仍显示时间/大小并增加下载入口',/diagTimeText\(s\.ts\)/.test(set)&&/s\.bytes/.test(set)&&/snapdownload/.test(set));
ok('⑥ 公开文案统一为问答库',/label:'问答库'/.test(title)&&/问答库/.test(src)&&!/AI问答/.test(src));
console.log('===== 结果: '+pass+' 通过 / '+fail+' 失败 =====');process.exit(fail?1:0);
