// _qa/nomigrate_probe.js —— v26 铲平迁移包袱 动态探针（注入到应用副本）
// ⚠️ 禁止出现 script 闭合标签样式子串（会截断内联脚本块），注释里也别写。
(function(){
  function $(s){return document.querySelector(s)}
  function $$(s){return Array.prototype.slice.call(document.querySelectorAll(s))}
  function badTokens(root){
    var txt=(root&&root.textContent)?root.textContent:'';var hits=[];
    ['undefined','NaN','[object Object]','[object Array]'].forEach(function(tk){if(txt.indexOf(tk)>=0)hits.push(tk)});
    return hits;
  }
  function A(){return window.__api}
  function waitData(cb){var t=0;(function poll(){if(window.__api&&window.__api.data){cb();return}if(t++>1500){console.log('PROBE_TIMEOUT');return}setTimeout(poll,20)})();}

  // 全量遍历：13 页 × 全部视图，确认删迁移/删键后不白屏
  function traverseAll(){
    var api=A(),main=$('#ntPage'),BAD=[],count=0;
    api.PAGES.forEach(function(p){p.views.forEach(function(v){
      try{api.ui.page=p.id;api.ui.tab[p.id]=v.key;api.refreshAll();count++;
        var hits=badTokens(main);if(hits.length)BAD.push({at:p.id+'/'+v.key,hits:hits});
      }catch(e){BAD.push({at:p.id+'/'+v.key,hits:['THROW:'+e.message]});}
    })});
    return {checked:count,bad:BAD};
  }

  // boot 后的真实运行态 + STRUCT 契约
  function bootChecks(){
    var api=A(),B=window.__qaApi2,R={};
    R.ready=!!(api&&api.data);
    R.bootErr=window.__bootErr||null;
    R.dataLoaded=!!(api.data&&api.data.content&&api.data.content.collection);
    var ST=B.struct;
    R.lists=ST.lists.slice();
    R.dev=ST.groups.dev.slice();
    R.content=ST.groups.content.slice();
    R.hasGame=!!ST.groups.game;
    R.hasToday=R.lists.indexOf('today')>=0;
    R.hasBugs=R.dev.indexOf('bugs')>=0;
    R.hasBooks=R.content.indexOf('books')>=0;
    R.hasReleases=R.dev.indexOf('releases')>=0;
    // 运行期数据集（空 localStorage → 走 seed）
    R.rtToday=typeof api.data.today;
    R.rtBugs=typeof api.data.dev.bugs;
    R.rtBooks=typeof api.data.content.books;
    R.rtGame=typeof api.data.game;
    R.rtReleasesLen=(api.data.dev.releases||[]).length;
    R.rtCollectionLen=(api.data.content.collection||[]).length;
    R.viewCount=(function(){var c=0;api.PAGES.forEach(function(p){c+=p.views.length});return c})();
    return R;
  }

  // 旧数据导入：带 content.books / game.watch / today / dev.bugs 的旧文件，
  // 经 normalize 后应被丢弃（数据集级白名单），不应静默留存。
  function legacyDrop(){
    var B=window.__qaApi2,R={};
    var old={version:1,memo:[{id:'m1',text:'旧备忘',done:false}],media:{platforms:[],ideas:[],schedule:[],stats:[]},
      dev:{tasks:[],bugs:[{id:'b1',title:'旧缺陷'}],releases:[],actions:[]},
      content:{collection:[],books:[{id:'bk1',name:'旧书',type:'书',status:'在读'}],notes:[],topics:[]},
      fitness:{body:[]},level:{items:[]},habit:{defs:[],logs:[]},achieve:{items:[]},
      ending:{items:[]},quality:{items:[]},today:[{id:'t1',title:'旧待办'}],
      game:{watch:[{id:'w1',name:'旧剧',kind:'剧集'}]}};
    var n=null;
    try{ n=B.normalize(old); R.normThrew=null; }catch(e){ R.normThrew=e.message; }
    if(n){
      R.normHasBooks=('books' in n.content);
      R.normHasWatch=!!n.game&&('watch' in n.game);
      R.normHasToday=('today' in n);
      // 【第八批·追加】memo 数据集已整套删除 → 旧文件里的 memo 顶层键应被数据集级白名单丢弃
      R.normHasMemo=('memo' in n);
      R.normCollectionLen=(n.content.collection||[]).length;
      R.normContentKeys=Object.keys(n.content);
    }
    return R;
  }

  window.__nomigrate={waitData:waitData,traverseAll:traverseAll,bootChecks:bootChecks,legacyDrop:legacyDrop,ready:true};
})();
