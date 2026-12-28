(() => {
  "use strict";
  // Replay the player's exact recorded commands. When a later command becomes
  // unavailable in the alternate history, that hour becomes a recorded wait.
  T.reviewDecisions=function(current,commands,requestedPair=null){
    const start=current.missionId?T.createMission(current.missionId,current.seed):T.create(current.seed,current.scenarioId);
    const prefix=[start];
    for(const [id,target] of commands){
      const prev=prefix.at(-1),next=T.step(prev,id,target);
      if(next.hour!==prev.hour+1)throw Error("不能重演原始指令");
      prefix.push(next);
    }
    if(prefix.at(-1).hour!==current.hour)throw Error("记录时长不一致");
    function metrics(s){
      return {city:s.score,mission:s.missionId?T.progress(s):null,budget:s.budget,pop:T.sum(s.districts.map(d=>d.pop))};
    }
    function remove(turns){
      let first=Math.min(...turns),s=prefix[first],fallback=0;
      for(let i=first;i<commands.length;i++){
        const [id,target]=turns.includes(i)?["wait",0]:commands[i];
        let n=T.step(s,id,target);
        if(n.hour!==s.hour+1){n=T.step(s,"wait",0);fallback++;}
        s=n;
      }
      return {value:metrics(s),fallback};
    }
    const actual=metrics(current),rows=[];
    for(const [i,[id,target]] of commands.entries()){
      if(id==="wait")continue;
      const omitted=remove([i]),name=T.available(prefix[i]).find(a=>a.id===id).label;
      rows.push({index:i,place:current.districts[target].name,label:name,...omitted});
    }
    const criterion=current.missionId?"mission":"city";
    rows.sort((a,b)=>Math.abs(actual[criterion]-b.value[criterion])-Math.abs(actual[criterion]-a.value[criterion])||a.index-b.index);
    const ready=new Set(rows.map(r=>r.index));
    const pair=requestedPair||rows.slice(0,2).map(r=>r.index);
    let joint=null;
    if(pair.length===2&&pair[0]!==pair[1]&&pair.every(i=>ready.has(i))){
      const a=rows.find(r=>r.index===pair[0]),b=rows.find(r=>r.index===pair[1]),both=remove(pair);
      joint={pair,value:both.value,fallback:both.fallback,
        interaction:actual[criterion]-a.value[criterion]-b.value[criterion]+both.value[criterion]};
    }
    return {actual,rows,joint,criterion};
  };
})();
