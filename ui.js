(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const el = (tag, text, cls) => {
    const e=document.createElement(tag);
    if(text!==undefined)e.textContent=text;
    if(cls)e.className=cls;
    return e;
  };
  const round = x => Number(x.toFixed(1)).toLocaleString("zh-CN");
  const two = n => String(n).padStart(2,"0");
  const key="tidal-atlas-v1", defaultSeed=2048;
  let state,commands=[],selected=0,panel="ops",prediction=null,recommendation=null;
  let plannerWorker=null,plannerURL=null,planned=null;
  let saved, migratedReplay=null;const migratedHours=[];
  try{saved=JSON.parse(localStorage.getItem(key));}catch{}
  function start(seed,id,missionId){state=missionId?T.createMission(missionId,seed):T.create(seed,id);commands=[];selected=0;prediction=null;recommendation=null;}
  function load(){
    if(!saved||!Number.isInteger(saved.seed)||!T.scenarios.some(x=>x.id===saved.scenario)||!Array.isArray(saved.commands)||saved.commands.length>72)return false;
    start(saved.seed,saved.scenario,saved.missionId);
    for(const c of saved.commands){
      if(!Array.isArray(c)||c.length!==2||!Number.isInteger(c[1])||!state.districts[c[1]]||!T.available(state).some(a=>a.id===c[0]))return false;
      const next=T.step(state,c[0],c[1]);
      if(next.hour===state.hour+1){state=next;commands.push(c);continue;}
      if(!saved.missionId||saved.engine===T.releaseKey)return false;
      migratedHours.push(state.hour);state=T.step(state);commands.push(["wait",0]);
    }
    selected=state.districts[saved.selected]?.id??0;
    if(migratedHours.length){
      migratedReplay={format:"tidal-atlas-replay",version:2,engine:saved.engine||"previous",seed:saved.seed,scenario:saved.scenario,
        mission:saved.missionId,commands:saved.commands.map(c=>c.slice())};
      try{localStorage.setItem("tidal-atlas-previous-replay-v1",JSON.stringify(migratedReplay));}catch{}
    }
    return true;
  }
  try{if(!load())start(defaultSeed,"surge");}catch{start(defaultSeed,"surge");}
  function persist(){try{localStorage.setItem(key,JSON.stringify({engine:T.releaseKey,seed:state.seed,scenario:state.scenarioId,missionId:state.missionId,commands,selected}));}catch{$("saveStatus").textContent="本次进度仅存于页面";}}
  function invalidate(){
    clearPlan();
    prediction=null;recommendation=null;$("advice").textContent="";$("useAdvice").hidden=true;
    $("forecastResult").textContent="";$("cmpNotice").textContent="";$("notice").textContent="";
  }
  const labels={flood:"积水",power:"供电",water:"供水",food:"食物",road:"道路",health:"健康"};
  function options(select,items,selectedValue){
    select.replaceChildren(...items.map(([value,name])=>{const o=el("option",name);o.value=value;return o}));
    select.value=String(selectedValue);
  }
  function actionOptions(){return T.available(state).map(a=>[a.id,a.label+(a.cost?"　· "+a.cost+" 点":"")]);}
  function choose(i){selected=i;persist();render();}
  function setPanel(name){
    panel=name;
    for(const b of document.querySelectorAll("[data-panel]"))b.setAttribute("aria-pressed",b.dataset.panel===name);
    for(const e of document.querySelectorAll(".panel"))e.hidden=e.id!==name;
    render();
  }
  for(const b of document.querySelectorAll("[data-panel]"))b.onclick=()=>setPanel(b.dataset.panel);
  function status(){
    const snap=state.history.at(-1),scenario=T.scenarios.find(x=>x.id===state.scenarioId);
    $("scenarioName").textContent=scenario.name;$("scenarioDesc").textContent=scenario.desc;
    $("clock").textContent=two(state.hour)+" / 72 h";$("clockFill").style.width=state.hour/72*100+"%";
    const startPop=T.sum(state.districts.map(d=>d.initialPop));
    const list=[["城市韧性",round(state.score),"/ 100","综合六区服务与人口留存"],["留岛居民",round(snap.pop),"人","较开局减少 "+round(startPop-snap.pop)+" 人"],["调度资金",round(state.budget),"点",state.hour<72?"第 "+(state.hour+6-state.hour%6)+" 小时补给 8 点":"本轮已结束"],["全岛平均积水",round(snap.flood),"/ 100","数值越高，积水越深"]];
    $("metrics").replaceChildren(...list.map(([name,v,unit,sub])=>{const box=el("div",undefined,"metric");const value=el("b",v);value.append(el("em",unit));box.append(el("span",name),value,el("small",sub));return box;}));
  }
  function updateAction(){
    const a=T.available(state).find(x=>x.id===$("action").value)||T.actions[0];
    const enough=state.budget>=a.cost;
    $("actionHint").textContent=a.hint+(enough?"":" 当前资金不足。");
    $("advance").disabled=state.hour>=72||!enough;
    if(enough&&state.hour<72&&(a.id==="project"||a.id==="partner")){
      const permitted=state.districts.filter(d=>T.step(state,a.id,d.id).hour===state.hour+1);
      if(!permitted.some(d=>d.id===selected)){
        $("advance").disabled=true;
        $("actionHint").textContent=a.hint+(permitted.length?" 本小时可执行的地区："+permitted.map(d=>d.name).join("、")+"。":" 本小时没有符合条件的地区。");
      }
    }
  }
  function ops(){
    const d=state.districts[selected],w=state.weather;
    $("districtName").textContent=d.name;
    $("weatherNow").textContent="潮位 "+round(w.tide)+"　风力 "+round(w.wind)+"　降雨 "+round(w.rain);
    const mapCanvas=$("map");
    const mapWidth=Math.max(280,Math.round(mapCanvas.clientWidth || 700));
    const ratio=mapWidth<430?.66:.44;
    mapCanvas.width=mapWidth*2;mapCanvas.height=Math.round(mapWidth*ratio*2);
    T.drawMap(mapCanvas,state,selected);
    const alerts=T.alerts(state);
    $("alerts").replaceChildren(el("div","本班通报","overline"),el("p",alerts.length?alerts.join(" "):"六区当前均未触及告警线。"));
    $("districtTabs").replaceChildren(...state.districts.map(x=>{const btn=el("button",x.name);btn.setAttribute("aria-pressed",String(x.id===selected));btn.onclick=()=>choose(x.id);return btn;}));
    $("districtBars").replaceChildren(...Object.entries(labels).map(([k,label])=>{const row=el("div",undefined,"bar "+k),track=el("i"),fill=el("span");fill.style.width=d[k]+"%";track.append(fill);row.append(el("span",label),track,el("b",String(Math.round(d[k]))));return row;}));
    updateAction();$("wait6").disabled=state.hour>=72;$("advise").disabled=state.hour>=72;
    const diag=T.explain(state,selected);$("riskTitle").textContent=diag.headline;
    $("districtInfo").replaceChildren(...diag.lines.map(line=>el("li",line)));
    const port=state.districts.find(x=>x.kind==="port");
    const route=T.route(state,port.id,selected);
    $("routeInfo").textContent=selected===port.id?"港口是群岛物资的入口。":route.length?"港口补给路线　"+route.map(i=>state.districts[i].name).join(" → "):"港口至本区的道路已中断。";
    T.drawWeather($("weather"),state);
    const future=Array.from({length:12},(_,i)=>T.weatherAt(state.seed,state.hour+i+1,state.scenarioId));
    $("weatherText").textContent="未来十二小时最高风力 "+round(Math.max(...future.map(w=>w.wind)))+" 点，最高潮位 "+round(Math.max(...future.map(w=>w.tide)))+" 点。";
    $("ending").hidden=state.hour!==72;
    if(state.hour===72){const end=T.debrief(state),m=T.missionOf(state);$("ending").replaceChildren(el("div","72 H　／　交班","overline"),el("h2",m?(T.progress(state)>=70?"合约已验收":"本次合约未达标"):end.title),el("p",(m?m.name+" · 完成度 "+round(T.progress(state))+" 分。 ":"")+end.text));}
  }
  function makeBranches(){
    $("branches").replaceChildren();
    ["A","B"].forEach((letter,i)=>{
      const block=el("div",undefined,"branch"),pair=el("div",undefined,"pair");
      block.append(el("h3","方案 "+letter));
      for(const [id,title,values,def] of [["cmd","首小时指令",actionOptions(),i?"pump":"wait"],["loc","执行地区",state.districts.map(d=>[d.id,d.name]),selected]]){
        const wrap=el("div"),lab=el("label",title),sel=el("select");
        sel.id=id+letter;lab.htmlFor=sel.id;options(sel,values,def);
        sel.onchange=clearCompare;wrap.append(lab,sel);pair.append(wrap);
      }
      block.append(pair);$("branches").append(block);
    });
  }
  function clearCompare(){prediction=null;$("cmpNotice").textContent="";if(panel==="lab")lab();}
  function project(action,target,hours){
    const first=T.step(state,action,target);
    if(first.hour!==state.hour+1)throw Error("指令无法执行，请检查资金或选择仍可改善的地区。");
    let next=first;
    while(next.hour<Math.min(72,state.hour+hours))next=T.step(next);
    return next;
  }
  function lab(){
    $("compare").disabled=state.hour>=72;$("forecast").disabled=state.hour>=72;
    $("plan").disabled=state.hour>=72||!!plannerWorker;
    const box=$("comparison");
    if(!prediction){
      T.drawTrend($("trend"),state.history);
      box.replaceChildren(el("p",state.hour===72?"已到第 72 小时，可在航行日志查看终局复盘。":"当前实线记录已走过的时段。选择 A、B 两项指令并推演，即可比较后续轨迹。"));return;
    }
    const {a,b}=prediction,diff=T.compare(a,b);
    if(a.missionId){
      const m=T.missionOf(a);
      if(m.parts){const x=m.values(a),y=m.values(b);diff.rows.unshift(...m.parts.map((p,i)=>({label:p.name,a:x[i],b:y[i],unit:"分"})));}
      else diff.rows.unshift({label:"合约完成度",a:T.progress(a),b:T.progress(b),unit:"分"});
    }
    T.drawTrend($("trend"),a.history,b.history);
    const table=el("table");const head=el("tr");for(const text of ["指标","方案 A","方案 B","差值 B−A"])head.append(el("th",text));table.append(head);
    for(const row of diff.rows){const tr=el("tr");const delta=row.b-row.a;tr.append(el("td",row.label),el("td",round(row.a)),el("td",round(row.b)),el("td",(delta>.049?"+":"")+round(delta)));table.append(tr);}
    box.replaceChildren(el("p","实线为 A，虚线为 B。"+T.compareText(a,b)),table);
  }
  function archive(){
    const end=T.debrief(state);$("seedText").textContent="种子 "+state.seed+"　·　第 "+state.hour+" 小时　·　"+end.title;
    const list=state.log.slice().reverse().map(item=>{const li=el("li");li.append(el("b","H"+two(item.h)),document.createTextNode(item.text));return li;});
    $("events").replaceChildren(...(list.length?list:[el("li","已接班。第一项干预和群岛事件将记在这里。")]));
  }
  function render(){status();if(panel==="ops")ops();else if(panel==="lab")lab();else if(panel==="archive")archive();extension.paint(panel);}
  function step(id,target,count){
    invalidate();
    let advanced=0;
    for(let i=0;i<count&&state.hour<72;i++){
      const next=T.step(state,id,target);
      if(next.hour!==state.hour+1)break;
      state=next;commands.push([id,target]);advanced++;
    }
    persist();render();$("notice").textContent=advanced?"已记录至第 "+state.hour+" 小时。":"指令未生效，资金和时钟均已保留。";
  }
  $("advance").onclick=()=>step($("action").value,selected,1);
  $("wait6").onclick=()=>step("wait",selected,6);
  $("map").onclick=e=>{const i=T.hitMap($("map"),e,state);if(Number.isInteger(i)&&i>=0&&i<6)choose(i);};
  $("action").onchange=updateAction;
  $("advise").onclick=()=>{recommendation=state.missionId?T.missionAdvice(state):T.advise(state);$("advice").textContent=recommendation.reason;$("useAdvice").hidden=false;};
  $("useAdvice").onclick=()=>{if(recommendation){$("action").value=recommendation.id;choose(recommendation.target);$("notice").textContent="已填入建议，可执行或改选。";}};
  $("compare").onclick=()=>{
    const h=Number($("horizon").value);
    try{prediction={a:project($("cmdA").value,Number($("locA").value),h),b:project($("cmdB").value,Number($("locB").value),h)};$("cmpNotice").textContent="已完成第 "+(state.hour+1)+" 至 "+prediction.a.hour+" 小时的对照。";}
    catch(e){prediction=null;$("cmpNotice").textContent=e.message;}
    lab();
  };
  $("horizon").onchange=clearCompare;
  $("forecast").onclick=()=>{const f=T.forecast(state,12);$("forecastResult").textContent=f.runs+" 条天气轨迹　·　韧性中位数 "+round(f.mid)+"，四分位区间 "+round(f.low)+" 至 "+round(f.high)+" 分。"+(f.mission?" 合约完成度中位数 "+round(f.mission.mid)+"，四分位区间 "+round(f.mission.low)+" 至 "+round(f.mission.high)+" 分。":"");};
  function clearPlan(){
    if(plannerWorker){plannerWorker.terminate();plannerWorker=null;}
    if(plannerURL){URL.revokeObjectURL(plannerURL);plannerURL=null;}
    planned=null;$("planList").replaceChildren();$("planStatus").textContent="";$("adopt").hidden=true;$("plan").disabled=state.hour>=72;
  }
  function showPlan(result){
    planned=result;
    $("planStatus").textContent="已试算 "+result.tested+" 个候选班次。第 "+result.horizon+" 小时韧性 "+round(result.score)+"，同期等待 "+round(result.baseline)+"，资金余 "+round(result.budget)+" 点。"+(result.mission!=null?"合约完成度 "+round(result.mission)+"，同期等待 "+round(result.missionBaseline)+"。":"")+"七次天气配对中有 "+result.won+" 次优于等待，"+result.tied+" 次持平。";
    $("planList").replaceChildren(...result.schedule.map(a=>{
      const action=T.available(state).find(x=>x.id===a.id);
      return el("li","H"+two(a.h)+"　"+(a.id==="wait"?"本班保留资金":state.districts[a.target].name+" · "+action.label+"（"+action.cost+" 点）"));
    }));
    $("adopt").hidden=false;$("adopt").textContent="采用此计划，推进至第 "+result.horizon+" 小时";
  }
  $("reserve").onchange=clearPlan;
  $("plan").onclick=()=>{
    clearPlan();const reserve=Number($("reserve").value);
    $("plan").disabled=true;$("planStatus").textContent="正在检验各地区可行的干预组合……";
    const code=$("engine").textContent+"\nself.onmessage=e=>{try{postMessage({result:T.planShifts(e.data.state,e.data.reserve,(stage,tested)=>postMessage({stage,tested}))})}catch(err){postMessage({error:String(err)})}};";
    function cleanup(){if(plannerWorker){plannerWorker.terminate();plannerWorker=null;}if(plannerURL){URL.revokeObjectURL(plannerURL);plannerURL=null;}$("plan").disabled=state.hour>=72;}
    try{
      plannerURL=URL.createObjectURL(new Blob([code],{type:"text/javascript"}));plannerWorker=new Worker(plannerURL);
      plannerWorker.onmessage=e=>{
        if(e.data.stage){$("planStatus").textContent="已完成第 "+e.data.stage+" 班搜索，试算 "+e.data.tested+" 个候选班次。";return;}
        cleanup();if(e.data.error)$("planStatus").textContent="搜索中断，请重试。";else showPlan(e.data.result);
      };
      plannerWorker.onerror=()=>{cleanup();$("planStatus").textContent="当前浏览器未启动后台计算。";};
      plannerWorker.postMessage({state,reserve});
    }catch{cleanup();showPlan(T.planShifts(state,reserve));}
  };
  $("adopt").onclick=()=>{
    if(!planned)return;
    const plan=planned, trail=[];let next=state;
    for(const task of plan.schedule){
      const stop=Math.min(task.h+6,plan.horizon);
      while(next.hour<stop){const cmd=next.hour===task.h?[task.id,task.target]:["wait",0];const after=T.step(next,...cmd);if(after.hour!==next.hour+1){$("planStatus").textContent="当前状态已变，请重新搜索。";return;}next=after;trail.push(cmd);}
    }
    commands.push(...trail);state=next;invalidate();persist();setPanel("ops");$("notice").textContent="联合调度已记入航行日志。";
  };
  $("newRun").onclick=()=>{$("seed").value=state.seed;$("scenario").value=state.scenarioId;$("setup").showModal();};
  $("cancelSetup").onclick=()=>$("setup").close();
  $("setupForm").onsubmit=e=>{e.preventDefault();start(Number($("seed").value),$("scenario").value);invalidate();makeBranches();options($("action"),actionOptions(),"wait");$("setup").close();persist();setPanel("ops");};
  $("export").onclick=()=>{
    const trail=commands.map(([id,i],h)=>"H"+two(h+1)+"　"+state.districts[i].name+"　"+T.available(state).find(a=>a.id===id).label);
    const m=T.missionOf(state);
    const blob=new Blob(["\uFEFF"+T.report(state)+(m?"\n\n合约："+m.name+"，完成度 "+round(T.progress(state))+" 分。\n"+m.reading(state):"")+"\n\n逐时指令\n"+trail.join("\n")],{type:"text/plain;charset=utf-8"});
    const link=el("a");link.download="潮汐群岛-"+state.scenarioId+"-"+state.seed+"-H"+two(state.hour)+".txt";link.href=URL.createObjectURL(blob);document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),15000);
  };
  options($("action"),actionOptions(),"wait");options($("scenario"),T.scenarios.map(x=>[x.id,x.name]),state.scenarioId);
  $("guide").replaceChildren(...T.guide.map(item=>{const g=el("div");g.append(el("h3",item.title),el("p",item.text));return g;}));
  const extension=T.attachExpansion({$,el,round,state:()=>state,commands:()=>commands,setPanel,options,choose,migratedReplay,
    launch(id,seed){start(seed,T.lookupMission(id).scenario,id);invalidate();options($("action"),actionOptions(),"project");makeBranches();persist();setPanel("ops");},
    integrate(next,trail){if(!trail.length)return;state=next;commands.push(...trail);invalidate();persist();setPanel("ops");},
    replace(next,trail){state=next;commands=trail;selected=0;invalidate();options($("action"),actionOptions(),"wait");makeBranches();persist();setPanel("ops");}
  });
  makeBranches();render();
  if(migratedReplay){
    persist();
    $("notice").textContent="按本版规则恢复到第 "+state.hour+" 小时。H"+migratedHours.join("、H")+" 的干预已改为等待。原始指令可在航行日志中下载。";
  }
  let resizeFrame=0;
  window.addEventListener("resize",()=>{cancelAnimationFrame(resizeFrame);resizeFrame=requestAnimationFrame(()=>{if(panel==="ops")ops();else if(panel==="lab")lab();});});
})();
