"use strict";
T.attachReplay=function({$,el,state,commands,replace,migratedReplay}){
  const section=el("div",undefined,"replay-block");
  section.append(el("h3","交接存档"),el("p","保存种子与逐时指令，交接后可在相同时刻继续值班。"));
  const buttons=el("div",undefined,"btn-row"),backup=el("button","保存可重演存档"),importer=el("button","读取存档");
  backup.id="backupReplay";importer.id="importReplay";buttons.append(backup,importer);
  const input=el("input");input.id="replayFile";input.type="file";input.accept=".json,application/json";input.hidden=true;
  const message=el("p");message.id="replayStatus";message.setAttribute("role","status");
  const prompt=el("dialog");prompt.id="replayDialog";const desc=el("p"),confirm=el("button","接收并继续","primary"),cancel=el("button","取消"),row=el("div",undefined,"btn-row");
  confirm.id="confirmReplay";row.append(confirm,cancel);prompt.append(el("div","交接存档","overline"),el("h2","接收这份值班记录？"),desc,row);
  section.append(buttons,input,message);$("export").after(section);document.body.append(prompt);
  let pending=null;
  function snapshot(){
    const s=state();
    return {format:"tidal-atlas-replay",version:2,engine:T.releaseKey,seed:s.seed,scenario:s.scenarioId,
      mission:s.missionId||null,commands:commands().map(c=>c.slice()),end:{hour:s.hour,score:s.score,mission:s.missionId?T.progress(s):null}};
  }
  function download(r,label){
    const url=URL.createObjectURL(new Blob([JSON.stringify(r,null,2)],{type:"application/json"}));
    const a=el("a");a.href=url;a.download="潮汐群岛-"+(label?label+"-":"")+(r.mission||r.scenario)+"-"+r.seed+"-H"+r.commands.length+".json";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),15000);
    message.textContent="存档已生成，已向浏览器发起下载。";
  }
  let earlier=migratedReplay;
  if(!earlier)try{earlier=JSON.parse(localStorage.getItem("tidal-atlas-previous-replay-v1"));}catch{}
  if(earlier?.format==="tidal-atlas-replay"&&Array.isArray(earlier.commands)){
    const button=el("button","下载规则更新前的原始指令");button.id="downloadEarlierReplay";
    button.onclick=()=>download(earlier,"旧版原始记录");buttons.append(button);
  }
  function replay(text){
    const r=JSON.parse(text.replace(/^\uFEFF/,""));
    if(!r||r.format!=="tidal-atlas-replay"||r.version!==2||!Number.isInteger(r.seed)||r.seed<0||r.seed>4294967295||
      !T.scenarios.some(x=>x.id===r.scenario)||!Array.isArray(r.commands)||r.commands.length>72)throw Error("格式或种子无效");
    if(r.mission!==null&&(!T.lookupMission(r.mission)||T.lookupMission(r.mission).scenario!==r.scenario))throw Error("合约与情景不匹配");
    let s=r.mission?T.createMission(r.mission,r.seed):T.create(r.seed,r.scenario);
    for(const [i,c] of r.commands.entries()){
      if(!Array.isArray(c)||c.length!==2||typeof c[0]!=="string"||!Number.isInteger(c[1])||c[1]<0||c[1]>5||!T.available(s).some(a=>a.id===c[0]))throw Error("第 "+(i+1)+" 小时的指令无效");
      const after=T.step(s,...c);if(after.hour!==s.hour+1)throw Error("第 "+(i+1)+" 小时的指令无法重演");s=after;
    }
    if(r.engine===T.releaseKey&&(!r.end||r.end.hour!==s.hour||!Number.isFinite(r.end.score)||Math.abs(r.end.score-s.score)>1e-6||
      (r.mission&&(!Number.isFinite(r.end.mission)||Math.abs(r.end.mission-T.progress(s))>1e-6))))throw Error("复算结果与导出值不符");
    return {s,trail:r.commands,same:r.engine===T.releaseKey};
  }
  backup.onclick=()=>download(snapshot());importer.onclick=()=>input.click();
  input.onchange=async()=>{
    const file=input.files[0];if(!file)return;
    try{
      if(file.size>150000)throw Error("文件超过 150 KB");
      pending=replay(await file.text());
      const {s,same}=pending;
      desc.textContent=(T.missionOf(s)?.name||T.scenarios.find(x=>x.id===s.scenarioId).name)+"，种子 "+s.seed+"，第 "+s.hour+" 小时，韧性 "+s.score.toFixed(1)+"。"+
        (same?"逐时指令已复算。":"此文件来自其他版本，已使用本版规则复算。")+"确认后将替换当前进度。";
      prompt.showModal();
    }catch(e){pending=null;message.textContent="无法读取："+e.message+"。当前记录已保留。";}
    finally{input.value="";}
  };
  confirm.onclick=()=>{if(pending){const p=pending;pending=null;prompt.close();replace(p.s,p.trail);}};
  cancel.onclick=()=>{pending=null;prompt.close();};
  const desk=el("div",undefined,"replay-block"),chart=el("canvas");chart.id="forkChart";chart.width=800;chart.height=240;chart.setAttribute("aria-label","韧性与合约完成度的实际轨迹，使用下方滑杆查看逐时读数");
  const slider=el("input");slider.id="forkHour";slider.type="range";slider.min=0;slider.step=1;slider.value=0;
  const lab=el("label","选择回溯小时");lab.htmlFor=slider.id;const reading=el("p");reading.id="forkReading";
  const fork=el("button","从这个小时另开分支"),recover=el("select"),restore=el("button","切回所选分支"),status=el("p");fork.id="forkRun";restore.id="restoreBranch";
  const slotsLabel=el("label","保留的分支（最近五条）");slotsLabel.htmlFor="savedBranches";recover.id="savedBranches";status.setAttribute("role","status");
  desk.append(el("h3","时间线分支"),el("p","拖动时标查看已发生的变化。另开分支时，原有路线会保留在下方的分支列表。"),chart,lab,slider,reading,fork,slotsLabel,recover,restore,status);
  section.after(desk);
  const slotKey="tidal-atlas-branches-v2";let slots=[],shown=null;
  try{const raw=JSON.parse(localStorage.getItem(slotKey));if(Array.isArray(raw))slots=raw.filter(r=>r&&r.format==="tidal-atlas-replay"&&Array.isArray(r.commands)&&r.commands.length<=72).slice(0,5);}catch{}
  function remember(r){
    const sig=json=>JSON.stringify([json.seed,json.scenario,json.mission,json.commands]);
    slots=[r,...slots.filter(x=>sig(x)!==sig(r))].slice(0,5);
    try{localStorage.setItem(slotKey,JSON.stringify(slots));status.textContent="原路线已保存在本机分支列表。";}catch{status.textContent="原路线保留于本次打开的页面中。";}
  }
  function displaySlots(){
    recover.replaceChildren();
    for(const [i,r] of slots.entries()){
      const o=el("option","H"+String(r.commands.length).padStart(2,"0")+"　"+(T.lookupMission(r.mission)?.name||T.scenarios.find(x=>x.id===r.scenario)?.name||"沙盒")+"　#"+r.seed+"　·　"+(r.end&&Number.isFinite(r.end.score)?r.end.score.toFixed(1):"—")+" 分");o.value=i;recover.append(o);
    }
    if(!slots.length)recover.append(el("option","还没有保留的分支"));
    recover.disabled=restore.disabled=!slots.length;
  }
  function atCursor(){
    const s=state(),h=Number(slider.value),r=s.history[h];if(!r)return;
    reading.textContent="H"+String(h).padStart(2,"0")+"　韧性 "+r.score.toFixed(1)+(r.parts?"　甲 "+r.parts[0].toFixed(1)+"　乙 "+r.parts[1].toFixed(1):r.mission!=null?"　合约 "+r.mission.toFixed(1):"")+"　资金 "+r.budget+"　留岛 "+r.pop+" 人。";
    fork.disabled=h>=s.hour;
    const c=chart.getContext("2d"),W=chart.width,H=chart.height,L=48,R=W-20,U=34,B=H-35;
    const x=i=>L+(R-L)*i/72,y=v=>B-(B-U)*v/100;
    c.fillStyle="#f6f4e9";c.fillRect(0,0,W,H);c.font="20px system-ui";c.textBaseline="middle";
    for(const v of [0,50,100]){c.fillStyle="#53695c";c.textAlign="right";c.fillText(String(v),L-8,y(v));c.strokeStyle="#cbd5c6";c.beginPath();c.moveTo(L,y(v));c.lineTo(R,y(v));c.stroke();}
    function line(k,color,dash){const get=p=>typeof k==="number"?p.parts[k]:p[k];c.strokeStyle=color;c.lineWidth=4;c.setLineDash(dash);c.beginPath();s.history.forEach((p,i)=>{if(i)c.lineTo(x(i),y(get(p)));else c.moveTo(x(i),y(get(p)));});c.stroke();c.setLineDash([]);c.fillStyle=color;c.beginPath();c.arc(x(h),y(get(r)),5,0,Math.PI*2);c.fill();}
    c.fillStyle="#176457";c.textAlign="left";c.fillText("韧性",L,U-16);line("score","#176457",[]);
    if(r.parts){
      c.fillStyle="#ac5d2e";c.fillText("甲约",L+75,U-16);line(0,"#ac5d2e",[8,5]);
      c.fillStyle="#76567c";c.fillText("乙约",L+150,U-16);line(1,"#76567c",[3,6]);
    }else if(s.missionId){c.fillStyle="#ac5d2e";c.fillText("合约",L+75,U-16);line("mission","#ac5d2e",[8,5]);}
    c.strokeStyle="#79866b";c.lineWidth=1;c.beginPath();c.moveTo(x(h),U);c.lineTo(x(h),B);c.stroke();
    c.fillStyle="#53695c";for(const v of [0,24,48,72]){c.textAlign=v===0?"left":v===72?"right":"center";c.fillText(v+"h",x(v),B+17);}
  }
  slider.oninput=atCursor;
  fork.onclick=()=>{const r=snapshot(),h=Number(slider.value);if(h>=r.commands.length)return;
    const branch={...r,commands:r.commands.slice(0,h),engine:"fork"};
    try{const p=replay(JSON.stringify(branch));remember(r);replace(p.s,p.trail);}catch(e){status.textContent="无法建立分支："+e.message;}
  };
  restore.onclick=()=>{const previous=slots[Number(recover.value)];if(!previous)return;
    try{const p=replay(JSON.stringify(previous));remember(snapshot());replace(p.s,p.trail);}catch(e){status.textContent="无法恢复："+e.message;}
  };
  return {paint(panel){if(panel!=="archive")return;const s=state();if(shown!==s){shown=s;slider.max=s.hour;slider.value=s.hour;displaySlots();}atCursor();}};
};
