function roFieldHTML(ds,f,v){

  var txt='';
  if(f.type==='tags'){
    var arr=isArr(v)?v:[];
    txt=arr.map(function(id){
      var hit=fieldOpts(f).filter(function(o){return String(o.value)===String(id)})[0];
      return hit?hit.label:String(id);
    }).join('、');
  } else if(f.type==='select'){
    txt=optLabel(fieldOpts(f))(v);
  } else if(f.type==='reqs'){
    txt=(isArr(v)?v:[]).map(function(x){
      return (qualityName(x.qualityId)||'属性')+' ≥ '+(x.threshold==null?'':x.threshold);
    }).join('；');
  } else if(f.type==='url'){
    // 【2026-10-28】手机端只读：链接仍要能点开，所以单独走锚点分支（不能塞进 esc(txt) 里）
    return '<div class="npcalc ro">'+linkHTML(v,true)+'</div>';
  } else {
    txt=String(v==null?'':v);
  }
  return '<div class="npcalc ro" title="手机端只读">'+esc(txt||'—')+'</div>';
}

