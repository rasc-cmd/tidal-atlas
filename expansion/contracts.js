(() => {
  "use strict";
  T.missions=Object.create(null);
  T.registerMission=function(m){
    if(!/^\d{2}$/.test(m.id)||T.missions[m.id])throw Error("合约编号无效或重复："+m.id);
    for(const k of ["init","hourly","act","progress","reading"])if(typeof m[k]!=="function")throw Error(m.id+" 缺少 "+k);
    for(const k of ["name","scenario","blurb","instructions","metric","unit"])if(typeof m[k]!=="string")throw Error(m.id+" 缺少 "+k);
    if(!m.award||m.award.id!=="project"||!Number.isInteger(m.award.cost)||m.award.cost<1)throw Error(m.id+" 专项行动无效");
    T.missions[m.id]=m;
  };
  T.missionOf=s=>T.missions[s.missionId];
  T.available=s=>T.missionOf(s)?[...T.actions,T.missionOf(s).award]:T.actions;
  T.createMission=function(id,seed){
    const m=T.lookupMission?T.lookupMission(id):T.missions[id];
    if(!m)throw Error("未知合约："+id);
    const s=T.create(seed,m.scenario);s.missionId=id;s.m={};m.init(s);
    s.score=T.assess(s);s.history[0]=T.snapshot(s);
    s.history[0].mission=T.progress(s);
    if(m.parts)s.history[0].parts=m.values(s);return s;
  };
  T.progress=s=>T.missionOf(s)?T.clamp(T.missionOf(s).progress(s)):0;
  T.utility=s=>T.missionOf(s)?T.progress(s)*.66+s.score*.34:s.score;
  T.resolvePolicyTarget=function(s,value){
    if(value<6)return value;
    const keys=["power","flood","water","food","road","health"];
    const k=keys[value-6]||"health";
    return s.districts.reduce((a,b)=>(k==="flood"?b[k]>a[k]:b[k]<a[k])?b:a).id;
  };
  T.policyAction=function(s,gene){
    const actions=T.available(s);
    const a=actions[Math.floor(gene/12)]||actions[0];
    return {id:a.id,target:T.resolvePolicyTarget(s,gene%12)};
  };
  T.policyStep=function(s,genes){
    const {id,target}=s.hour%6===0?T.policyAction(s,genes[Math.floor(s.hour/6)]||0):{id:"wait",target:0};
    if(id==="wait"||!T.available(s).some(a=>a.id===id&&a.cost<=s.budget))return {state:T.step(s),cmd:["wait",0]};
    const next=T.step(s,id,target);
    return next.hour===s.hour+1?{state:next,cmd:[id,target]}:{state:T.step(s),cmd:["wait",0]};
  };
})();
