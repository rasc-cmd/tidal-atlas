T.attachReview=function({$,el,round,state,commands}){
  const box=el("section",undefined,"paper plan-card decision-review"),title=el("h2","重算每项指令的影响"),run=el("button","分析已执行的指令");
  const msg=el("p"),controls=el("div",undefined,"pair"),a=el("select"),b=el("select"),tablebox=el("div"),pairbox=el("div"),explain=el("p");
  run.id="reviewActions";msg.id="reviewStatus";msg.setAttribute("role","status");
  a.id="reviewA";b.id="reviewB";
  for(const [select,name] of [[a,"第一项指令"],[b,"第二项指令"]]){
    const wrapper=el("div"),lab=el("label",name);lab.htmlFor=select.id;wrapper.append(lab,select);controls.append(wrapper);
  }
  pairbox.append(el("h3","两项指令一起撤回"),controls,explain);pairbox.hidden=true;
  box.append(el("div","COUNTERFACTUAL REVIEW","overline"),title,el("p","保持种子与后续指令相同，逐项改成等待，比较本小时的结果。若某条后续指令因此无法执行，就按等待处理。"),run,msg,tablebox,pairbox);
  $("archive").append(box);
  let worker=null,url=null,last=null;
  function stop(){if(worker)worker.terminate();worker=null;if(url)URL.revokeObjectURL(url);url=null;}
  function signed(v){return (v>.049?"+":"")+round(v);}
  function show(r,initial){
    const fld=r.criterion,name=fld==="mission"?"合约完成度":"城市韧性";const t=el("table"),head=el("tr");
    for(const key of ["被撤回的指令",name+"差值",fld==="city"?"留岛人口差值":"韧性差值","资金差值","后续改为等待"])head.append(el("th",key));t.append(head);
    for(const item of r.rows){
      const row=el("tr");for(const val of ["H"+item.index+"　"+item.place+" · "+item.label,signed(r.actual[fld]-item.value[fld]),signed(fld==="city"?r.actual.pop-item.value.pop:r.actual.city-item.value.city),signed(r.actual.budget-item.value.budget),item.fallback+" 次"])row.append(el("td",val));
      t.append(row);
    }
    tablebox.replaceChildren(t);msg.textContent="第 "+state().hour+" 小时。差值为实际路线减去撤回该指令后的路线。";
    pairbox.hidden=r.rows.length<2;
    if(initial&&r.rows.length>=2){
      for(const sel of [a,b]){sel.replaceChildren(...r.rows.map(x=>{const o=el("option","H"+x.index+"　"+x.place+" · "+x.label);o.value=x.index;return o;}));}
      a.value=r.joint.pair[0];b.value=r.joint.pair[1];
    }
    if(r.joint)explain.textContent="两项同时撤回后，"+name+"为 "+round(r.joint.value[fld])+"，相对实际路线相差 "+signed(r.joint.value[fld]-r.actual[fld])+" 分。交互项为 "+signed(r.joint.interaction)+" 分（实际 − 只撤甲 − 只撤乙 + 两项都撤）。";
    else explain.textContent="请选择两项不同的指令。";
  }
  function analyze(initial){
    stop();run.disabled=true;msg.textContent="正在用同一场风暴重演……";const s=state(),trail=commands().map(x=>x.slice()),pair=initial?null:[Number(a.value),Number(b.value)];
    const finish=result=>{stop();run.disabled=false;if(state()===s)show(result,initial);};
    try{const code=$("engine").textContent+"\nonmessage=e=>{try{postMessage({r:T.reviewDecisions(e.data.s,e.data.c,e.data.p)})}catch(x){postMessage({error:String(x)})}}";
      url=URL.createObjectURL(new Blob([code],{type:"text/javascript"}));worker=new Worker(url);
      worker.onmessage=e=>{if(e.data.r)finish(e.data.r);else{stop();run.disabled=false;msg.textContent="重演未完成："+e.data.error;}};
      worker.onerror=()=>{stop();run.disabled=false;msg.textContent="后台重演中断，请重试。";};
      worker.postMessage({s,c:trail,p:pair});
    }catch{finish(T.reviewDecisions(s,trail,pair));}
  }
  run.onclick=()=>analyze(true);a.onchange=b.onchange=()=>analyze(false);
  return {paint(panel){if(panel!=="archive")return;const s=state();if(last!==s){
    last=s;stop();pairbox.hidden=true;tablebox.replaceChildren();const count=commands().filter(c=>c[0]!=="wait").length;run.disabled=!count;
    msg.textContent=count?"已有 "+count+" 条干预可供分析。":"先在指挥台执行一次干预，再回来比较。";
  }}};
};
