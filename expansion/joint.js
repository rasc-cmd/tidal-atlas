(() => {
  "use strict";
  const pairs=new Map();
  T.jointId=(a,b)=>a===b?null:[a,b].sort().join("+");
  function scope(s,sub,method,arg){
    const holder=s.m,parent=s.missionId;s.m=holder.parts[sub.id];s.missionId=sub.id;
    try{return sub[method](s,arg);}
    finally{holder.parts[sub.id]=s.m;s.m=holder;s.missionId=parent;}
  }
  T.lookupMission=function(id){
    if(T.missions[id])return T.missions[id];
    if(typeof id!=="string"||!/^\d{2}\+\d{2}$/.test(id))return null;
    if(pairs.has(id))return pairs.get(id);
    const [x,y]=id.split("+");
    if(x>=y||!T.missions[x]||!T.missions[y])return null;
    const a=T.missions[x],b=T.missions[y],severity=["spring","gale","surge"];
    const mission={id,parts:[a,b],name:a.name+" × "+b.name,scenario:severity[Math.max(severity.indexOf(a.scenario),severity.indexOf(b.scenario))],
      instructions:"两份合约共用六区基础设施与一笔预算。两项完成度都达到 70 分才验收。",
      award:{...a.award,label:a.award.label+"（甲）"},partnerAward:{...b.award,id:"partner",label:b.award.label+"（乙）"},
      init(s){s.m={parts:{[a.id]:{},[b.id]:{}}};scope(s,a,"init");scope(s,b,"init");},
      hourly(s){scope(s,a,"hourly");scope(s,b,"hourly");},
      act(s,t){return scope(s,a,"act",t);},actPartner(s,t){return scope(s,b,"act",t);},
      values(s){return [T.clamp(scope(s,a,"progress")),T.clamp(scope(s,b,"progress"))];},
      progress(s){return Math.min(...mission.values(s));},
      reading(s){return a.name+"："+scope(s,a,"reading")+"　"+b.name+"："+scope(s,b,"reading");}
    };
    pairs.set(id,mission);return mission;
  };
  T.missionOf=s=>T.lookupMission(s.missionId);
  T.available=s=>{
    const m=T.missionOf(s);
    if(!m)return T.actions;
    return m.partnerAward?[...T.actions,m.award,m.partnerAward]:[...T.actions,m.award];
  };
})();
