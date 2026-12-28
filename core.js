"use strict";
globalThis.T = {
  clamp: (x,min=0,max=100) => Math.min(max, Math.max(min,x)),
  sum: xs => xs.reduce((a,b) => a+b,0),
  avg: xs => xs.length ? xs.reduce((a,b) => a+b,0)/xs.length : 0,
  clone: x => structuredClone(x),
  noise(seed,h,i,salt=0) {
    let n = (seed|0) ^ Math.imul(h+11,0x9e3779b1) ^ Math.imul(i+29,0x85ebca6b) ^ Math.imul(salt+47,0xc2b2ae35);
    n = Math.imul(n^(n>>>16),0x21f0aaad);
    n = Math.imul(n^(n>>>15),0x735a2d97);
    return ((n ^ (n>>>15))>>>0) / 4294967296;
  },
  note(s,text) { s.log.push({h:s.hour,text:String(text)}); },
  score(s) { return T.assess(s); },
  snapshot(s) {
    const row={h:s.hour,score:s.score,budget:s.budget,pop:T.sum(s.districts.map(d=>d.pop))};
    for(const key of ["power","water","food","road","flood","health"]) row[key] = T.avg(s.districts.map(d=>d[key]));
    return row;
  },
  create(seed=2048,scenarioId="spring") {
    const atlas=T.atlas(seed);
    const s={seed:seed>>>0,scenarioId,hour:0,budget:70,score:0,flags:{},districts:atlas.districts,edges:atlas.edges,log:[],history:[]};
    T.configure(s);
    s.weather=T.weatherAt(s.seed,0,s.scenarioId);
    s.score=T.score(s);
    s.history.push(T.snapshot(s));
    return s;
  },
  step(previous,id="wait",target=0) {
    if(previous.hour>=72) return T.clone(previous);
    const action=(T.available?T.available(previous):T.actions).find(a=>a.id===id);
    if(!action || !Number.isInteger(target) || !previous.districts[target] || previous.budget<action.cost) return T.clone(previous);
    const s=T.clone(previous);
    if(id==="project"||id==="partner"){
      const m=T.missionOf(s);
      const accepted=id==="project"?m?.act(s,target):m?.actPartner?.(s,target);
      if(!accepted)return T.clone(previous);
      s.budget-=action.cost;
    }else if(!T.apply(s,id,target)) return s;
    s.hour++;
    if(id!=="wait") T.note(s,s.districts[target].name+" · "+action.label+"（支出 "+action.cost+"）");
    s.weather=T.weatherAt(s.weatherSeed??s.seed,s.hour,s.scenarioId);
    T.events(s);
    T.hydrology(s); T.mobility(s); T.grid(s); T.aquifer(s); T.harvest(s); T.welfare(s);
    if(s.missionId)T.missionOf(s).hourly(s);
    if(s.hour%6===0) s.budget=T.clamp(s.budget+8,0,120);
    s.score=T.clamp(T.score(s));
    s.history.push(T.snapshot(s));
    if(s.missionId){
      const tail=s.history.at(-1),mission=T.missionOf(s);
      tail.mission=T.progress(s);
      if(mission.parts)tail.parts=mission.values(s);
    }
    return s;
  }
};
