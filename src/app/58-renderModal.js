function renderModal(){

  var root=$('#modalRoot');if(!root)return;
  var m=ui.modal;
  if(!m){if(root.innerHTML!=='')root.innerHTML='';root.style.display='none';return}
  var h='';
  if(m.type==='record')h=recordModalHTML(m);
  else if(m.type==='search')h=searchModalHTML();
  else if(m.type==='quick')h=quickModalHTML();

  // 【S2·云同步】冲突三选一 / 首次同步定基
  else if(m.type==='syncconflict')h=syncConflictHTML();
  else if(m.type==='syncfirst')h=syncFirstHTML();
  // 【2026-10-31】数据中转面板：body 每次重渲染都重建——out 模式要跟着最新 data 走，
  // in 模式要保住用户已粘贴的文本（先把屏上的值抓进 m.draft，再拼进新 body）。
  else if(m.type==='jsonio'){
    if(m.mode==='in'){
      var jd=jsonDraftValue('in');
      if(jd!==null)m.draft=jd;
    }
    m.body=jsonPanelBodyHTML(m.mode,m.draft);
    h=modalFrame(m);
  }
  // 【P0-B】导入预览：body/footer 在 stageImport 里一次拼好（没有输入控件，重渲染无需重建）
  else if(m.type==='imp')h=modalFrame(m);
  if(!h){ui.modal=null;root.innerHTML='';root.style.display='none';return}
  root.innerHTML=h;root.style.display='block';
  var auto=$('[data-autofocus]',root)||$('input,textarea,select',root)||$('.modal-body button',root);
  if(auto&&auto.focus){try{auto.focus()}catch(e){note('modal.autofocus')}}
}
function openModal(m){ui.modal=m;renderModal()}
// 关闭编辑器（弹窗 + 面板一起收）：模态关闭路径统一走这里，保证不留"隐身的开面板"。
function closeModal(){ui.modal=null;ui.detail=null;ui.msel=null;renderModal();renderDetail()}

