// _qa/v72fp_probe.js —— 【v72·阶段 0/4】51 视图 viewBodyHTML 输出的逐字节指纹
// 目的：阶段 4 在 viewBodyHTML 开头插入形态分支后，**auto 路径必须与阶段 0 逐字节一致**。
// 之所以要 SHA1 而不是直接比字符串：51 个视图的 HTML 合计约 200KB，dump-dom 单行 JSON 扛不住；
//   而 SHA1 是确定性的，长度一并记录 → 任何字节级差异都会同时改变 sha1（双保险）。
// ⚠️ 不用 crypto.subtle：file:// 不是安全上下文，headless Edge 里 crypto.subtle 可能为 undefined。
//    这里自带一份纯 JS SHA1（UTF-8 编码 + 标准分组），与外部 sha1sum 结果一致。
(function(){
  'use strict';
  function utf8Bytes(str){
    var bytes=[];
    for(var i=0;i<str.length;i++){
      var c=str.charCodeAt(i);
      if(c<0x80){bytes.push(c)}
      else if(c<0x800){bytes.push(0xc0|(c>>6),0x80|(c&0x3f))}
      else if(c<0xd800||c>=0xe000){bytes.push(0xe0|(c>>12),0x80|((c>>6)&0x3f),0x80|(c&0x3f))}
      else{
        i++;
        var c2=str.charCodeAt(i);
        var cp=0x10000+(((c&0x3ff)<<10)|(c2&0x3ff));
        bytes.push(0xf0|(cp>>18),0x80|((cp>>12)&0x3f),0x80|((cp>>6)&0x3f),0x80|(cp&0x3f));
      }
    }
    return bytes;
  }
  function sha1(str){
    var bytes=utf8Bytes(String(str));
    var ml=bytes.length*8;
    bytes.push(0x80);
    while(bytes.length%64!==56)bytes.push(0);
    var hi=Math.floor(ml/4294967296),lo=ml>>>0;
    bytes.push((hi>>>24)&0xff,(hi>>>16)&0xff,(hi>>>8)&0xff,hi&0xff);
    bytes.push((lo>>>24)&0xff,(lo>>>16)&0xff,(lo>>>8)&0xff,lo&0xff);
    var h0=0x67452301,h1=0xEFCDAB89,h2=0x98BADCFE,h3=0x10325476,h4=0xC3D2E1F0;
    var w=new Array(80);
    for(var off=0;off<bytes.length;off+=64){
      for(var t=0;t<16;t++){
        w[t]=((bytes[off+t*4]<<24)|(bytes[off+t*4+1]<<16)|(bytes[off+t*4+2]<<8)|bytes[off+t*4+3])|0;
      }
      for(t=16;t<80;t++){
        var x=w[t-3]^w[t-8]^w[t-14]^w[t-16];
        w[t]=(x<<1)|(x>>>31);
      }
      var a=h0,b=h1,cc=h2,d=h3,e=h4;
      for(t=0;t<80;t++){
        var f,k;
        if(t<20){f=(b&cc)|((~b)&d);k=0x5A827999}
        else if(t<40){f=b^cc^d;k=0x6ED9EBA1}
        else if(t<60){f=(b&cc)|(b&d)|(cc&d);k=0x8F1BBCDC}
        else{f=b^cc^d;k=0xCA62C1D6}
        var tmp=((((a<<5)|(a>>>27))+f+e+k+w[t])|0);
        e=d;d=cc;cc=((b<<30)|(b>>>2))|0;b=a;a=tmp;
      }
      h0=(h0+a)|0;h1=(h1+b)|0;h2=(h2+cc)|0;h3=(h3+d)|0;h4=(h4+e)|0;
    }
    function hex(n){return ('00000000'+((n>>>0).toString(16))).slice(-8)}
    return hex(h0)+hex(h1)+hex(h2)+hex(h3)+hex(h4);
  }

  // 全部 20 页 × 51 视图：设好 ui.page / ui.tab 再调 viewBodyHTML（rowsOf 依赖 ui.page 的页级 sel）
  function fingerprints(){
    var api=window.__api,out={},bad=[];
    api.PAGES.forEach(function(p){
      p.views.forEach(function(v){
        var key=p.id+'/'+v.key;
        try{
          api.ui.page=p.id;
          api.ui.tab[p.id]=v.key;
          var html=api.viewBodyHTML(p,v);
          if(typeof html!=='string'){bad.push({key:key,err:'not a string: '+typeof html});return}
          out[key]={sha1:sha1(html),len:html.length};
        }catch(e){
          bad.push({key:key,err:e.message,stack:(e.stack||'').split('\n').slice(0,4)});
        }
      });
    });
    // 还原到首页，避免后续段读到脏的 ui.page
    api.ui.page='home';api.ui.tab.home=(api.PAGES[0].views[0]||{}).key;
    var n=0;
    Object.keys(out).forEach(function(){n++});
    return {views:n,totalLen:Object.keys(out).reduce(function(a,k){return a+out[k].len},0),
      fp:out,bad:bad};
  }
  window.__v72fp={sha1:sha1,fingerprints:fingerprints};
})();
