// 一次性（临时）：让 sandbox_probe ⑥c 输出首个差异路径，用于定位
'use strict';
const fs = require('fs');
const path = require('path');
const p = path.join(__dirname, 'sandbox_probe.js');
let s = fs.readFileSync(p, 'utf8');
const a = "      chk('⑥c 导入结果与 normalize(emptyData()) 逐字段相等',\n        JSON.stringify(A.getData()) === JSON.stringify(A.normalize(emp)),\n        { got: recCount(A.getData()), want: recCount(A.normalize(emp)) });";
const b = "      (function(){\n"
  + "        var g=A.getData(), w=A.normalize(emp);\n"
  + "        var dif=[];\n"
  + "        (function walk(x,y,path){\n"
  + "          if(dif.length>=8)return;\n"
  + "          if(x===y)return;\n"
  + "          var tx=Object.prototype.toString.call(x), ty=Object.prototype.toString.call(y);\n"
  + "          if(tx!==ty){dif.push(path+' 类型 '+tx+' ≠ '+ty);return}\n"
  + "          if(tx==='[object Array]'){\n"
  + "            if(x.length!==y.length){dif.push(path+' 长度 '+x.length+' ≠ '+y.length);return}\n"
  + "            for(var i=0;i<x.length;i++)walk(x[i],y[i],path+'['+i+']');\n"
  + "            return;\n"
  + "          }\n"
  + "          if(tx==='[object Object]'){\n"
  + "            var ks={},i;for(i in x)ks[i]=1;for(i in y)ks[i]=1;\n"
  + "            for(i in ks){\n"
  + "              if(!(i in x)){dif.push(path+'.'+i+' 只在 want');continue}\n"
  + "              if(!(i in y)){dif.push(path+'.'+i+' 只在 got');continue}\n"
  + "              walk(x[i],y[i],path+'.'+i);\n"
  + "            }\n"
  + "            return;\n"
  + "          }\n"
  + "          dif.push(path+' '+JSON.stringify(x)+' ≠ '+JSON.stringify(y));\n"
  + "        })('', 0, '');\n"
  + "      })();\n"
  + "      chk('⑥c 导入结果与 normalize(emptyData()) 逐字段相等',\n"
  + "        JSON.stringify(A.getData()) === JSON.stringify(A.normalize(emp)),\n"
  + "        (function(){var g=A.getData(),w=A.normalize(emp),dif=[],L=[];\n"
  + "          (function walk(x,y,path){\n"
  + "            if(dif.length>=6)return; if(x===y)return;\n"
  + "            var tx=Object.prototype.toString.call(x),ty=Object.prototype.toString.call(y);\n"
  + "            if(tx!==ty){dif.push(path+':类型 '+tx+'≠'+ty);return}\n"
  + "            if(tx==='[object Array]'){if(x.length!==y.length){dif.push(path+':长度 '+x.length+'≠'+y.length);return}for(var i=0;i<x.length;i++)walk(x[i],y[i],path+'['+i+']');return}\n"
  + "            if(tx==='[object Object]'){var ks={},i;for(i in x)ks[i]=1;for(i in y)ks[i]=1;for(i in ks){if(!(i in x)){dif.push(path+'.'+i+':只在want');continue}if(!(i in y)){dif.push(path+'.'+i+':只在got');continue}walk(x[i],y[i],path+'.'+i)}return}\n"
  + "            dif.push(path+':'+JSON.stringify(x)+'≠'+JSON.stringify(y));\n"
  + "          })('',0,'');\n"
  + "          return dif.join(' | ');})() );";
if (s.indexOf(a) < 0) throw new Error('⑥c 锚点未找到');
s = s.split(a).join(b);
fs.writeFileSync(p, s, 'utf8');
console.log('patched (debug)');
