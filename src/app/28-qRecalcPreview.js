// ===== 【素质 v2 · 一次性口径迁移】旧结局门槛按「任务20 / 关卡100 / 打卡15」设置，
//   新口径是「任务10 / 关卡100 / 打卡0 / 无底分」。这里**按每个属性自己的历史产出构成**换算门槛，
//   而不是全局乘一个系数 —— 因为不同属性的产出里任务/关卡/打卡的占比不同。
//   ⚠️ 只写 ending.qualityReqs[idx].threshold 与 settings.qualityMigratedAt；成就阈值是「次数」，不参与换算。
var qRecalcPreview=null;   // 预览态（内存，不落盘）：null = 未预览
// 重建「旧口径」的产出构成（与 v57 之前的 qualRaw 同口径：含打卡、含任务 20 分）。
function qualOldComposition(qid){
  var task=0,level=0,habit=0;
  childrenOf('level','qualityId',qid).forEach(function(l){
    if(isGone(l))return;   // 墓碑关卡：本身及其下任务/习惯/打卡全部不计入旧构成
    childrenOf('task','levelId',l.id).forEach(function(t){if(!isGone(t)&&t.status==='已完成'&&!qualTagOf(t))task+=20});
    childrenOf('habit','levelId',l.id).forEach(function(hb){
      if(isGone(hb))return;
      habit+=childrenOf('habitlog','habitId',hb.id).filter(function(x){return !isGone(x)}).length*15;
    });
    if(!isGone(l)&&l.status==='done')level+=100;
  });
  data.dev.tasks.forEach(function(t){if(!isGone(t)&&t.status==='已完成'&&qualTagOf(t)===qid)task+=20});
  var total=task+level+habit,newEq=task/2+level;
  return {task:task,level:level,habit:habit,total:total,newEq:newEq,
    factor: total>0 ? (newEq>0?newEq/total:1) : 0.5,
    note: total===0?'无历史产出，按任务权重 0.5 估算':(newEq===0?'新口径下无产出，门槛保持原值（仍不可达）':'')};
}
// 「确认写入」后预计能解锁的成就数：只算不写（evalAchieve 由 apply 负责真正落库）
function previewAchieveUnlock(){
  var n=0;
  data.achieve.items.forEach(function(a){
    if(!a||a.unlocked)return;
    var v=achieveValue(a.condType);
    if(v==null)return;
    var th=Number(a.threshold||0);
    if(th>0&&v>=th)n++;
  });
  return n;
}
// 预览：只读，不改任何数据。rows 逐条列出「哪个结局的哪个属性门槛从多少变成多少」。
// noReqs = 被跳过的门槛条数（threshold 非正 / 属性已不存在）。
// 已重算（qualityMigratedAt 非空）→ rows 恒为空：此时门槛已是新口径，再乘一次系数是错的。
function previewQualityRecalc(){
  var at=String(data.settings.qualityMigratedAt||'');
  var rows=[],noReqs=0;
  if(at)return {at:at,rows:rows,achieveUnlock:0,noReqs:noReqs};
  data.ending.items.forEach(function(e){
    if(!e)return;
    var reqs=e.qualityReqs;
    if(!isArr(reqs)||!reqs.length)return;
    reqs.forEach(function(r,idx){
      var th=Number((r&&r.threshold)||0);
      var q=findById(data.quality.items,r&&r.qualityId);
      if(!(th>0)||!q){noReqs++;return}
      var c=qualOldComposition(q.id);
      rows.push({endingId:e.id,endingName:e.name||'未命名',qualityName:q.name||'属性',idx:idx,
        old:th,new:Math.max(0,Math.round(th*c.factor)),factor:c.factor,note:c.note});
    });
  });
  return {at:at,rows:rows,achieveUnlock:previewAchieveUnlock(),noReqs:noReqs};
}
// 应用：幂等 —— settings.qualityMigratedAt 非空时直接返回 0，重复点击不会二次换算。
// 成就阈值不动（次数口径与分值无关），只调 evalAchieve() 重新评估解锁。
function applyQualityRecalc(){
  if(data.settings.qualityMigratedAt)return 0;
  var p=previewQualityRecalc(),n=0;
  p.rows.forEach(function(row){
    var e=findById(data.ending.items,row.endingId);
    if(!e||!isArr(e.qualityReqs))return;
    var r=e.qualityReqs[row.idx];
    if(!r)return;
    r.threshold=row.new;
    touch(e);
    n++;
  });
  data.settings.qualityMigratedAt=todayStr();
  evalAchieve();
  scheduleSave();
  toast('已按新分值重算 '+n+' 条属性门槛');
  return n;
}
// 系数展示：两位小数（0.5 / 1 / 0.55 …），不出现 NaN/undefined。
function qFactorText(f){
  var n=Number(f);
  if(!isFinite(n))n=0;
  return (Math.round(n*100)/100).toFixed(2);
}
// 设置页「数值口径重算」一节：复用现有 .sec-card/.sec-head/.sec-body/.hint/.nt-* —— 不新增 CSS。
function qRecalcHTML(){
  var at=String(data.settings.qualityMigratedAt||'');
  var h='<section class="sec-card" style="margin-top:16px">'
    +'<div class="sec-head"><div class="sec-tx"><h3>数值口径重算</h3>'
    +'<p>旧结局门槛按任务 20 / 关卡 100 / 打卡 15 设置；新口径任务 '+QUAL_WEIGHT.task+' / 关卡 '+QUAL_WEIGHT.level
    +'、打卡 0、无底分。重算按每个属性的历史产出构成换算，只执行一次。</p></div></div>'
    +'<div class="sec-body">';
  if(at){
    h+='<p class="hint">已于 '+esc(at)+' 重算，不再重复执行。</p>';
  }else if(!qRecalcPreview){
    h+='<div class="row"><button class="nt-new" data-act="qrecalcpreview">预览重算</button></div>';
  }
  // 预览表：仅在「未重算 + 已点预览」时出现
  if(!at&&qRecalcPreview){
    var rows=qRecalcPreview.rows||[];
    if(!rows.length){
      h+='<p class="hint">没有需要重算的结局属性门槛。</p>';
    }else{
      h+='<div class="nt-tblwrap"><table class="nt-tbl"><thead><tr>'
        +'<th>结局</th><th>属性</th><th>旧门槛</th><th>系数</th><th>新门槛</th><th>备注</th>'
        +'</tr></thead><tbody>';
      rows.forEach(function(r){
        h+='<tr><td class="nm">'+esc(r.endingName)+'</td><td>'+esc(r.qualityName)+'</td>'
          +'<td>'+esc(String(r.old))+'</td><td>'+esc(qFactorText(r.factor))+'</td>'
          +'<td>'+esc(String(r.new))+'</td>'
          +'<td>'+(r.note?esc(r.note):'<span class="muted">—</span>')+'</td></tr>';
      });
      h+='</tbody></table></div>';
    }
    h+='<p class="hint" style="margin-top:10px">成就阈值是次数，不受分值影响；确认时将重新评估解锁（预计解锁 '
      +Number(qRecalcPreview.achieveUnlock||0)+' 个）</p>'
      +'<div class="row" style="margin-top:12px">'
      +'<button class="nt-new" data-act="qrecalcapply">确认写入</button>'
      +'<button class="nt-tb" data-act="qrecalccancel" style="border:1px solid var(--bd2);padding:5px 12px">取消</button>'
      +'</div>';
  }
  h+='</div></section>';
  return h;
}

