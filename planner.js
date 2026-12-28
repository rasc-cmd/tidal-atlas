(function(T){
  "use strict";
  // Three service shifts. Retain a small set of promising partial schedules at every shift.
  T.planShifts=function(initial,reserve=15,onProgress=()=>{}){
    const horizon=Math.min(72,initial.hour+18),beamWidth=5;
    function shift(s,id,target){
      const end=Math.min(horizon,s.hour+6);
      let after=T.step(s,id,target);
      if(after.hour!==s.hour+1)return null;
      while(after.hour<end)after=T.step(after);
      return after;
    }
    function rank(node){
      // The floor is a feasibility constraint. Keep a small reserve preference only for ties.
      return (T.utility?T.utility(node.state):node.state.score)+Math.min(node.state.budget,90)*.00001;
    }
    let beam=[{state:initial,schedule:[]}],tested=0;
    let baseline=initial;
    while(baseline.hour<horizon)baseline=T.step(baseline);
    for(let stage=0;stage<3&&beam[0].state.hour<horizon;stage++){
      const candidates=[];
      for(const node of beam){
        for(const a of (T.available?T.available(node.state):T.actions)){
          if(a.cost>0&&node.state.budget-a.cost<reserve)continue;
          const targets=a.id==="wait"?[0]:node.state.districts.map(d=>d.id);
          for(const target of targets){
            const next=shift(node.state,a.id,target);if(!next)continue;tested++;
            candidates.push({state:next,schedule:[...node.schedule,{h:node.state.hour,id:a.id,target}]});
          }
        }
      }
      candidates.sort((a,b)=>rank(b)-rank(a));
      beam=candidates.slice(0,beamWidth);
      onProgress(stage+1,tested);
    }
    let best=beam[0];
    // Retain all-wait as an explicit complete baseline even if it was pruned from the beam.
    if(rank({state:baseline})>rank(best)){
      best={state:baseline,schedule:[]};
      for(let h=initial.hour;h<horizon;h+=6)best.schedule.push({h,id:"wait",target:0});
    }
    const effects=[];
    for(let k=0;k<7;k++){
      let s=T.clone(initial);
      if(k)s.weatherSeed=(initial.seed+Math.imul(k,2654435761))>>>0;
      let b=s;
      for(const task of best.schedule){
        const next=shift(s,task.id,task.target);
        s=next||shift(s,"wait",0);b=shift(b,"wait",0);
      }
      effects.push(T.utility?T.utility(s)-T.utility(b):s.score-b.score);
    }
    return {schedule:best.schedule,score:best.state.score,baseline:baseline.score,budget:best.state.budget,tested,horizon,mission:initial.missionId?T.progress(best.state):null,missionBaseline:initial.missionId?T.progress(baseline):null,
      won:effects.filter(d=>d>0.0001).length,tied:effects.filter(d=>Math.abs(d)<=0.0001).length,runs:effects.length,
      low:Math.min(...effects),high:Math.max(...effects),reserve};
  };
})(T);
