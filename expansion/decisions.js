(() => {
  "use strict";
  T.missionAdvice=function(s){
    const end=Math.min(72,s.hour+6);
    let best=null;
    for(const a of T.available(s)){
      if(a.cost>s.budget)continue;
      for(const d of a.id==="wait"?[s.districts[0]]:s.districts){
        let next=T.step(s,a.id,d.id);
        if(next.hour!==s.hour+1)continue;
        while(next.hour<end)next=T.step(next);
        const value=T.utility(next);
        if(!best||value>best.value||(value===best.value&&a.cost<best.cost))
          best={value,cost:a.cost,id:a.id,target:d.id,label:a.label,reason:"第 "+end+" 小时实测：合约 "+T.progress(next).toFixed(1)+" 分，城市韧性 "+next.score.toFixed(1)+" 分。建议"+(a.id==="wait"?"本班等待。":"在"+d.name+"实施「"+a.label+"」。")};
      }
    }
    return best||{id:"wait",target:0,reason:"本轮已结束。"};
  };
  T.rollPolicy=function(initial,genes,end=72){
    const goal=Math.min(72,Math.max(initial.hour,end));
    let s=initial,spent=0;const trail=[],shifts=[];
    while(s.hour<goal){
      const entry=T.policyStep(s,genes);
      const cmd=entry.cmd;
      if(entry.state.hour!==s.hour+1)throw Error("策略时间线异常");
      const action=T.available(s).find(a=>a.id===cmd[0]);
      spent+=action.cost;
      if(s.hour%6===0)shifts.push({h:s.hour,id:action.id,label:action.label,target:cmd[1],place:s.districts[cmd[1]].name,cost:action.cost});
      trail.push(cmd);s=entry.state;
    }
    return {state:s,trail,shifts,spent};
  };
})();
