"use strict";
T.attachExpansion=function({$,el,round,state,commands,setPanel,options,choose,launch,integrate,replace,migratedReplay}){
  const fields=[
    {name:"航运交通",ids:["01","07","09","13","20"],color:"#287684"},
    {name:"能源与水",ids:["02","03","04","05","11"],color:"#2d7860"},
    {name:"物资生产",ids:["06","15","16","19"],color:"#9a662d"},
    {name:"公共治理",ids:["08","10","12","17"],color:"#85648b"},
    {name:"观测通讯",ids:["14","18"],color:"#406d93"}
  ];
  const index=Object.keys(T.missions).sort();
  const library=JSON.parse($("policies").textContent);
  const pairLibrary=JSON.parse($("pairLibrary").textContent);
  const guides=JSON.parse($("authorGuides").textContent);
  const scenarioName=id=>T.scenarios.find(x=>x.id===id)?.name||id;
  const field=id=>fields.find(g=>g.ids.includes(id));
  const recordsKey="tidal-atlas-contracts-v2";
  let records={};try{records=JSON.parse(localStorage.getItem(recordsKey))||{};}catch{}
  if(typeof records!=="object"||Array.isArray(records))records={};
  let focusId=index.includes(state().missionId)?state().missionId:index[0],filter="全部领域",policyNo=0,policyMemo=null,previewRef=null;
  let lastWonState=null,lastLabState=null;
  const jointPicker=el("div",undefined,"joint-picker"),jointTitle=el("label","联签第二份合约"),jointSelect=el("select"),jointStart=el("button","建立联合委托");
  jointSelect.id="jointPartner";jointTitle.htmlFor=jointSelect.id;jointStart.id="jointStart";
  const jointRow=el("div",undefined,"pair");jointRow.append(jointSelect,jointStart);
  const pairInfo=el("p");pairInfo.id="pairInfo";
  jointPicker.append(jointTitle,jointRow,el("p","两项任务共用预算、道路与公共设施，分别计分，可组成 190 种搭配。"),pairInfo);
  $("customMission").parentElement.after(jointPicker);
  let joining=null;
  const jointLab=el("section",undefined,"paper plan-card"),jointRun=el("button","计算联合排班","primary"),jointInfo=el("p"),jointOut=el("div"),jointUse=el("button","执行下一班"),jointFinish=el("button","执行余下全部班次");
  jointLab.id="jointLab";jointRun.id="jointRun";jointUse.id="jointUse";jointFinish.id="jointFinish";jointInfo.id="jointInfo";jointInfo.setAttribute("role","status");
  const preflight=el("button","重演预存班表");preflight.id="preflight";
  const jointActions=el("div",undefined,"btn-row");jointActions.append(jointRun,preflight);
  jointLab.append(el("div","JOINT SCHEDULING","overline"),el("h2","共用一张排班表"),el("p","在一笔预算内安排双方的专项行动。可以重演预存班表，也可以从当前现场重新搜索到第 72 小时。"),jointActions,jointInfo,jointOut);
  const jBtns=el("div",undefined,"btn-row");jBtns.append(jointUse,jointFinish);jointLab.append(jBtns);$("policyLab").after(jointLab);
  const finishDialog=el("dialog"),finishDesc=el("p"),finishYes=el("button","确认执行到交班","primary"),finishNo=el("button","返回推演"),finishButtons=el("div",undefined,"btn-row");
  finishButtons.append(finishYes,finishNo);finishDialog.append(el("h2","执行余下排班？"),finishDesc,finishButtons);document.body.append(finishDialog);
  let jointCache=null,jointWorker=null,jointURL=null,jointState=null;
  function stopJoint(){
    if(jointWorker)jointWorker.terminate();jointWorker=null;
    if(jointURL)URL.revokeObjectURL(jointURL);jointURL=null;
  }
  function jointReset(){
    stopJoint();jointCache=null;jointState=state();jointOut.replaceChildren();jointInfo.textContent="";jBtns.hidden=true;jointRun.disabled=state().hour>=72;
  }
  preflight.onclick=()=>{
    const s=state(),m=T.missionOf(s),entry=pairLibrary[m?.id];if(!entry||s.hour>=72)return;
    jointReset();const result=T.rollPolicy(s,entry.genes),idle=T.rollPolicy(s,Array(12).fill(0)),v=m.values(result.state),b=m.values(idle.state);
    jointCache={genes:entry.genes,final:{a:v[0],b:v[1]}};
    jointInfo.textContent="从当前 H"+s.hour+" 实际重演；预计支出 "+round(result.spent)+" 点。"+(Math.min(...v)>=70?"两份均可验收。":"此时点使用预存班表未能双双达标，可重新搜索。");
    jointOut.replaceChildren(makeTable(["同场方案","甲约","乙约","韧性","余款"],[["预存班表",round(v[0]),round(v[1]),round(result.state.score),round(result.state.budget)],["全程等待",round(b[0]),round(b[1]),round(idle.state.score),round(idle.state.budget)]]));jBtns.hidden=false;
  };
  function pairSummary(){
    const m=T.lookupMission(T.jointId(focusId,jointSelect.value)),r=pairLibrary[m?.id];
    if(!r){pairInfo.textContent="";return;}
    pairInfo.textContent="参考种子 "+r.seed+" 的预排结果　·　"+m.parts[0].name+" "+round(r.verified.a)+" 分，"+m.parts[1].name+" "+round(r.verified.b)+" 分。";
  }
  jointSelect.onchange=pairSummary;
  jointRun.onclick=()=>{
    jointReset();const s=state(),m=T.missionOf(s);if(!m?.parts)return;
    const groups=m.parts.map(p=>library[p.id].policies.map(x=>x.genes));jointRun.disabled=true;
    jointInfo.textContent="正在比较两项任务的用款顺序……";
    function accept(r){stopJoint();jointRun.disabled=false;if(jointState!==state())return;
      jointCache=r;const f=r.final;
      jointInfo.textContent="试算 "+r.tested+" 个候选班次。甲约 "+round(f.a)+" 分，乙约 "+round(f.b)+" 分，"+(Math.min(f.a,f.b)>=70?"两份均可验收。":"此次搜索尚未找到两份同时达标的路线。");
      jointOut.replaceChildren(makeTable(["同场方案","甲约","乙约","韧性","余款"],r.rows.map(x=>[x.label,round(x.a),round(x.b),round(x.city),round(x.budget)])));
      jBtns.hidden=false;
    }
    try{
      const code=$("engine").textContent+"\nself.onmessage=e=>{try{postMessage({r:T.scheduleJoint(e.data.s,e.data.g,(h,c)=>postMessage({h,c}))})}catch(x){postMessage({error:String(x)})}}";
      jointURL=URL.createObjectURL(new Blob([code],{type:"text/javascript"}));jointWorker=new Worker(jointURL);
      jointWorker.onmessage=e=>{if(e.data.r)accept(e.data.r);else if(e.data.error){stopJoint();jointRun.disabled=false;jointInfo.textContent="排班中断："+e.data.error;}else jointInfo.textContent="已计算至第 "+e.data.h+" 小时，比较 "+e.data.c+" 个候选班次。";};
      jointWorker.onerror=()=>{stopJoint();jointRun.disabled=false;jointInfo.textContent="浏览器未能完成后台搜索，可重新运行。";};
      jointWorker.postMessage({s,g:groups});
    }catch{stopJoint();accept(T.scheduleJoint(s,groups));}
  };
  function useJoint(all){
    const s=state();if(!jointCache||jointState!==s)return;
    const end=all?72:Math.min(72,s.hour+6-s.hour%6),r=T.rollPolicy(s,jointCache.genes,end);
    integrate(r.state,r.trail);
  }
  jointUse.onclick=()=>useJoint(false);
  jointFinish.onclick=()=>{if(!jointCache||jointState!==state())return;finishDesc.textContent="将按已预览的联合方案，从第 "+state().hour+" 小时推进到第 72 小时。所有实际指令都会写入值班记录。";finishDialog.showModal();};
  finishNo.onclick=()=>finishDialog.close();finishYes.onclick=()=>{finishDialog.close();useJoint(true);};
  const guideBox=el("details",undefined,"author-guide"),guideSummary=el("summary","查看作者的现场笔记"),guideBody=el("div");
  guideBox.append(guideSummary,guideBody);$("policyShelf").after(guideBox);
  function inline(text){return text.replace(/\*\*([^*]+)\*\*/g,"$1").replace(/`([^`]+)`/g,"$1");}
  function guide(id){
    guideBody.replaceChildren();guideBox.open=false;const lines=(guides[id]||"").split(/\r?\n/);let grid=[];
    function flush(){if(grid.length>=2)guideBody.append(makeTable(grid[0],grid.slice(1)));grid=[];}
    for(let raw of lines){
      const line=raw.trim();if(!line)continue;
      if(line.startsWith("|")){
        const cells=line.replace(/^\||\|$/g,"").split("|").map(x=>inline(x.trim()));
        if(!cells.every(x=>/^:?-{2,}:?$/.test(x)))grid.push(cells);continue;
      }
      flush();if(/^#\s/.test(line))continue;
      if(/^#{2,4}\s/.test(line))guideBody.append(el("h4",inline(line.replace(/^#+\s*/,""))));
      else guideBody.append(el("p",inline(line.replace(/^[-*]\s+/,"• "))));
    }
    flush();guideBox.hidden=!guideBody.children.length;
  }
  function remember(s){
    if(s.hour!==72||!s.missionId||lastWonState===s)return;
    lastWonState=s;
    const prev=records[s.missionId],value=T.progress(s);
    if(!prev||value>prev.score||(value===prev.score&&s.score>prev.city)){
      records[s.missionId]={score:value,city:s.score,seed:s.seed};
      try{localStorage.setItem(recordsKey,JSON.stringify(records));}catch{}
    }
  }
  function makeTable(heads,rows){
    const table=el("table");const h=el("thead"),r=el("tr");for(const val of heads)r.append(el("th",val));h.append(r);table.append(h);
    const body=el("tbody");for(const row of rows){const tr=el("tr");for(const value of row)tr.append(el("td",String(value)));body.append(tr);}table.append(body);return table;
  }
  function showShelf(id){
    const entry=library[id],s=T.createMission(id,entry?.seed??2048+Number(id)*101);
    $("shelfInfo").textContent=entry?"参考种子 "+s.seed+"。表内完成度与支出来自完整的 72 小时重演；过关数另取七个种子检验。":"本机可手动接班。参考策略尚在合并。";
    $("shelfTable").replaceChildren();$("shelfSchedule").replaceChildren();
    if(!entry)return;
    const rows=[["全程等待",round(entry.baseline.progress),round(entry.baseline.city),"0","—"]];
    for(const p of entry.policies)rows.push([p.name,round(p.standard.progress),round(p.standard.city),round(p.standard.spent),p.holdout?p.holdout.passes+" / 7":"待验"]);
    $("shelfTable").append(makeTable(["取向","完成度","韧性","支出","过关"],rows));
    const label=el("label","选择要查看的调度方案");label.htmlFor="scheduleChoice";
    const select=el("select");select.id="scheduleChoice";
    options(select,entry.policies.map((p,i)=>[i,p.name]),0);
    const schedule=el("div",undefined,"shift-grid");
    function replay(){
      const p=entry.policies[Number(select.value)];
      const result=T.rollPolicy(s,p.genes);
      schedule.replaceChildren(...result.shifts.map(x=>{
        const cell=el("div"),tag=el("small","H"+String(x.h).padStart(2,"0"));cell.append(tag,el("b",x.id==="wait"?"留存资金":x.label),el("span",x.id==="wait"?"本班待命":x.place));return cell;
      }));
    }
    select.onchange=replay;
    // Avoid executing twelve simulations on every tab switch. The sequence is needed only when opened.
    const details=$("shelfSchedule").parentElement;
    details.ontoggle=()=>{if(details.open&&!schedule.children.length)replay();};
    if(details.open)replay();
    $("shelfSchedule").append(label,select,schedule);
  }
  function dossier(){
    const m=T.missions[focusId],f=field(focusId);if(!m)return;
    const s=T.createMission(m.id,library[m.id]?.seed??2048+Number(m.id)*101);
    const best=records[m.id];
    $("dossierGroup").textContent=f.name+"　／　"+scenarioName(m.scenario);
    $("dossierName").textContent=m.name;$("dossierCode").textContent=m.id;
    $("dossierLead").textContent=m.blurb;$("dossierGoal").textContent=m.instructions;
    $("dossierAction").textContent=m.award.label+"　·　"+m.award.cost+" 点。"+m.award.hint;
    $("dossierInitial").textContent=m.reading(s)+(best?"　个人最佳 "+round(best.score)+" 分。":"");
    $("dossierGroup").closest(".dossier").style.setProperty("--tint",f.color);
    const partners=index.filter(id=>id!==m.id),old=jointSelect.value;
    options(jointSelect,partners.map(id=>[id,T.missions[id].name]),partners.includes(old)?old:partners[0]);
    pairSummary();
    showShelf(m.id);guide(m.id);
  }
  function indexView(){
    const available=index.filter(id=>filter==="全部领域"||field(id).name===filter);
    if(!available.includes(focusId))focusId=available[0];
    $("contractIndex").replaceChildren(...available.map(id=>{
      const m=T.missions[id],f=field(id),btn=el("button",undefined,"contract-row");
      btn.type="button";btn.style.setProperty("--tint",f.color);btn.setAttribute("aria-pressed",String(id===focusId));
      btn.append(el("span",id,"index-number"),el("b",m.name),el("small",records[id]?.score>=70?"已验收":f.name));
      btn.onclick=()=>{focusId=id;indexView();};return btn;
    }));
    $("achievementCount").textContent="已验收　"+index.filter(id=>records[id]?.score>=70).length+" / "+index.length;
    dossier();
  }
  options($("groupFilter"),["全部领域",...fields.map(f=>f.name)].map(x=>[x,x]),"全部领域");
  $("groupFilter").onchange=e=>{filter=e.target.value;indexView();};
  $("exploreContracts").onclick=()=>setPanel("contracts");
  function join(custom){
    const m=T.missions[focusId],s=state(),seed=library[focusId]?.seed??2048+Number(focusId)*101;
    joining=m.id;
    if(!custom&&s.hour===0){launch(m.id,seed);return;}
    $("joinName").textContent=m.name;
    $("joinText").textContent=m.instructions+(s.hour?" 接班后将替换当前第 "+s.hour+" 小时的记录。":"");
    $("joinSeed").value=seed;$("joinSeed").readOnly=!custom;
    $("missionSetup").showModal();
  }
  $("launchMission").onclick=()=>join(false);$("customMission").onclick=()=>join(true);
  jointStart.onclick=()=>{
    joining=T.jointId(focusId,jointSelect.value);const m=T.lookupMission(joining);
    $("joinName").textContent=m.name;
    $("joinText").textContent=m.instructions+" 天气采用「"+scenarioName(m.scenario)+"」，每小时按合约编号顺序结算。"+(state().hour?"接班将替换当前进度。":"");
    $("joinSeed").value=2048+Number(m.parts[0].id)*101+Number(m.parts[1].id)*13;$("joinSeed").readOnly=false;$("missionSetup").showModal();
  };
  $("cancelMission").onclick=()=>$("missionSetup").close();
  $("missionForm").onsubmit=e=>{e.preventDefault();const seed=Number($("joinSeed").value);$("missionSetup").close();launch(joining||focusId,seed);};
  $("policyPick").onchange=e=>{policyNo=Number(e.target.value);policyMemo=null;$("policyPreview").textContent="";$("adoptPolicy").hidden=true;};
  $("simulatePolicy").onclick=()=>{
    const s=state(),entry=library[s.missionId],policy=entry?.policies[Number($("policyPick").value)];
    if(!policy||s.hour>=72)return;
    const projection=T.rollPolicy(s,policy.genes),idle=T.rollPolicy(s,Array(12).fill(0));
    const until=Math.min(72,s.hour+(6-s.hour%6));
    const first=T.rollPolicy(s,policy.genes,until);
    const starting=s.hour%6===0;const nextOrder=first.shifts[0];
    const order=starting&&nextOrder&&nextOrder.id!=="wait"?nextOrder.place+" · "+nextOrder.label:"等待至第 "+until+" 小时";
    $("policyPreview").textContent="第 72 小时完成度 "+round(T.progress(projection.state))+"，同期等待 "+round(T.progress(idle.state))+"；预计花费 "+round(projection.spent)+" 点，韧性 "+round(projection.state.score)+"。下一班执行："+order+"。";
    policyMemo=first;previewRef=s;$("adoptPolicy").hidden=false;
  };
  $("adoptPolicy").onclick=()=>{if(!policyMemo||previewRef!==state())return;const first=policyMemo;policyMemo=null;integrate(first.state,first.trail);};
  function paint(panel){
    const s=state(),m=T.missionOf(s);remember(s);
    $("metrics").hidden=panel==="contracts";document.querySelector(".intro").hidden=panel==="contracts";document.body.classList.toggle("catalog-mode",panel==="contracts");
    $("seasonIntro").hidden=panel!=="ops"||!!m;
    $("missionStatus").hidden=!m;$("policyLab").hidden=!m||!library[s.missionId];
    jointLab.hidden=!m?.parts||!m.parts.every(p=>library[p.id]);
    preflight.hidden=!m||!pairLibrary[m.id];preflight.disabled=s.hour>=72;
    if(jointState!==s)jointReset();
    if(panel==="ops"&&m){
      const value=T.progress(s);$("activeMission").textContent=m.name;$("activeReading").textContent=m.reading(s);
      $("activeScore").textContent=m.parts?"甲 "+round(m.values(s)[0])+"　／　乙 "+round(m.values(s)[1]):"合约完成度　"+round(value)+" / 100";
      $("missionFill").style.width=value+"%";
    }
    if(panel==="contracts")indexView();
    if(panel==="lab"){
      $("plannerGoal").textContent=m?"每六小时可干预一次。按合约完成度 66%、城市韧性 34% 评分，每班保留五个候选；再用七条天气轨迹与等待比较。":"每六小时可作一次干预。搜索会保留每班评分最高的五个候选计划，再用七条天气轨迹与全程等待做配对检验。";
      if(lastLabState!==s){lastLabState=s;policyMemo=null;$("policyPreview").textContent="";$("adoptPolicy").hidden=true;
        if(m&&library[s.missionId])options($("policyPick"),library[s.missionId].policies.map((p,i)=>[i,p.name]),policyNo);
      }
      $("simulatePolicy").disabled=s.hour>=72;
    }
  }
  const archive=T.attachReplay({$,el,state,commands,replace,migratedReplay});
  const draft=T.attachShiftEditor({$,el,round,options,state,integrate,library,pairs:pairLibrary});
  const review=T.attachReview({$,el,round,state,commands});
  const ledger=T.attachLedger({$,el,round,state,choose});
  T.attachPairMap({$,el,round,pairs:pairLibrary,openPair(a,b){filter="全部领域";$("groupFilter").value=filter;focusId=a;indexView();jointSelect.value=b;pairSummary();jointStart.click();}});
  return {paint(panel){paint(panel);archive.paint(panel);ledger.paint(panel);review.paint(panel);draft.paint(panel);}};
};
