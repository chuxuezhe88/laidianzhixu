// v132 捕获解析：纯函数，不读写 DOM / localStorage / 网络。
// 设计原则：能确定才归类；不确定进入收集箱，绝不猜成任务/行动。
function parseCapture(input,today){
  if(typeof input!=='string')return null;
  var raw=input;
  var text=input.replace(/^\s+|\s+$/g,'');
  if(!text)return null;
  var base=/^\d{4}-\d{2}-\d{2}$/.test(String(today||''))?today:todayStr();
  var kind='',explicit=false,inbox=false,due='',priority='',tags=[];
  var confidence=0.4;

  // 显式前缀优先。收集箱是唯一「不归类」的显式出口。
  var pm=text.match(/^(任务|行动|笔记|记录|备忘|收集箱)\s*[:：]\s*/);
  if(pm){
    explicit=true;
    if(pm[1]==='收集箱'){kind='note';inbox=true;}
    else kind=(pm[1]==='任务'?'task':(pm[1]==='行动'?'action':'note'));
    text=text.slice(pm[0].length);
  }

  // 优先级
  var pri=text.match(/!(重要且紧急|重要不紧急|不重要紧急|不重要不紧急)/);
  if(pri){
    var PM={'重要且紧急':'Ⅰ 重要且紧急','重要不紧急':'Ⅱ 重要不紧急','不重要紧急':'Ⅲ 不重要紧急','不重要不紧急':'Ⅳ 不重要不紧急'};
    priority=PM[pri[1]];
    text=text.replace(pri[0],' ');
  }

  // 标签：去重且保持首次出现顺序
  text=text.replace(/#([^\s#!，。；,;]+)/g,function(all,tag){
    if(tags.indexOf(tag)<0)tags.push(tag);
    return ' ';
  });
  if(tags.length)confidence=0.8;

  // 相对日期：今天 / 明天 / 后天 / 大后天
  var dm=text.match(/(大后天|后天|明天|今天)/);
  if(dm){
    var n={'今天':0,'明天':1,'后天':2,'大后天':3}[dm[1]];
    due=addDays(base,n);
    text=text.replace(dm[0],' ');
    confidence=Math.max(confidence,0.85);
  }

  // 绝对日期：只接受常见的 YYYY-MM-DD / YYYY/MM/DD
  if(!due){
    var im=text.match(/\b(20\d{2})[-/](\d{1,2})[-/](\d{1,2})\b/);
    if(im){
      var mm=Number(im[2]),dd=Number(im[3]);
      if(mm>=1&&mm<=12&&dd>=1&&dd<=31){
        due=im[1]+'-'+pad(mm)+'-'+pad(dd);
        text=text.replace(im[0],' ');
        confidence=Math.max(confidence,0.85);
      }
    }
  }

  // 去掉时间提示：v132 没有时间字段，只保留日期；raw 仍保留原文
  text=text.replace(/(凌晨|早上|上午|中午|下午|晚上)\s*\d{1,2}(?:\s*[:：]\s*\d{2})?\s*(?:点|时)?/g,' ');
  text=text.replace(/(^|\s)\d{1,2}\s*(?:点|时)(?=\s|$)/g,' ');

  // 行动词
  var am=text.match(/^(现在|马上|立刻|立即)\s*/);
  if(am){
    if(!kind)kind='action';
    text=text.slice(am[0].length);
    due=due||base;
    confidence=Math.max(confidence,0.8);
  }

  // 记录词（没有显式前缀时）
  if(!kind){
    var nm=text.match(/^(记一下|记录|备忘)\s*[:：]?\s*/);
    if(nm){
      kind='note';
      text=text.slice(nm[0].length);
      confidence=Math.max(confidence,0.8);
    }
  }

  // 默认是行动；任务必须显式写「任务：」——任务属于计划，不该由随口一句话猜出来。
  // 低置信度不再把普通输入丢进收集箱；收集箱用「收集箱：」显式表达。
  if(!kind)kind='action';
  if(kind==='action'&&!inbox)due=due||base;

  var title=text.replace(/\s+/g,' ').replace(/^[\s:：,，。.;；]+|[\s:：,，。.;；]+$/g,'').trim();
  if(!title){
    title=raw.replace(/^\s+|\s+$/g,'');
    inbox=true;
    confidence=Math.min(confidence,0.5);
  }
  if(explicit&&!inbox)confidence=Math.max(confidence,0.9);
  if(inbox)confidence=Math.min(confidence,0.59);
  else if(confidence<0.6)confidence=0.6;

  return {
    kind:kind,
    inbox:inbox,
    title:title,
    body:(kind==='note'?title:''),
    due:due,
    priority:priority,
    tags:tags,
    confidence:confidence,
    raw:raw
  };
}
