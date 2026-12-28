const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm"),assert=require("node:assert/strict");
const dir=path.dirname(__dirname),read=f=>fs.readFileSync(path.join(dir,f),"utf8");
const ids=Array.from({length:20},(_,i)=>String(i+1).padStart(2,"0"));
for(const f of ["core.js",...ids.map(id=>"modules/"+id+".js"),"expansion/contracts.js",...ids.map(id=>"expansion/authors/"+id+".js"),"expansion/joint.js","expansion/decisions.js","planner.js"])vm.runInThisContext(read(f),{filename:f});
let hours=0,accepted=0,returnCodes=0,errors=[];
for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++){
  try{
    const id=T.jointId(ids[i],ids[j]),seed=2048+101*(i+1)+13*(j+1),m=T.lookupMission(id);
    const make=()=>T.createMission(id,seed);let s=make();assert.deepEqual(s,make());assert.equal(T.available(s).length,9);
    let played=0;for(let h=0;h<72;h++){
      const d=(h+3*j+i)%6,act=h%4===0?(h%8===0?"project":"partner"):"wait";
      const original=JSON.stringify(s),after=T.step(s,act,d);assert.equal(JSON.stringify(s),original);
      if(after.hour===h+1){s=after;if(act!=="wait")played++;}
      else {assert.deepEqual(after,s);s=T.step(s);returnCodes++;}
      hours++;assert.equal(s.hour,h+1);assert(s.budget>=0&&s.budget<=120);
      const v=m.values(s);assert(v.length===2&&v.every(x=>Number.isFinite(x)&&x>=0&&x<=100));
      assert.equal(T.progress(s),Math.min(...v));assert.equal(s.missionId,id);
      assert.equal(typeof m.reading(s),"string");assert.deepEqual(Object.keys(s.m.parts).sort(),[ids[i],ids[j]]);
      for(const d of s.districts){assert(Number.isInteger(d.pop)&&d.pop>=0&&d.pop<=d.initialPop);for(const k of ["flood","power","road","food","water","health"])assert(Number.isFinite(d[k])&&d[k]>=0&&d[k]<=100,"out of range "+k);}
    }
    assert.deepEqual(T.step(s),s);accepted+=played;
  }catch(e){errors.push([ids[i],ids[j],e.message]);}
}
console.log(JSON.stringify({pairs:190,hours,accepted,declined:returnCodes,errors}));if(errors.length)process.exitCode=1;
