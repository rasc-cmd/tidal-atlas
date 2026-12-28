const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm"),assert=require("node:assert/strict");
const project=path.dirname(__dirname),read=p=>fs.readFileSync(path.join(project,p),"utf8");
const local=fs.existsSync(path.join(project,"library.json"));
const data=p=>JSON.parse(read((local?"":"expansion/reports/")+p));
const ids=Array.from({length:20},(_,i)=>String(i+1).padStart(2,"0"));
for(const f of ["core.js",...ids.map(id=>"modules/"+id+".js"),"expansion/contracts.js",...ids.map(id=>"expansion/authors/"+id+".js"),"expansion/joint.js","expansion/decisions.js"])vm.runInThisContext(read(f),{filename:f});
const lib=data("library.json"),pairs=data("pair-library.json"),close=(a,b)=>assert(Math.abs(a-b)<1e-7,a+" differs from "+b);
let singleRuns=0,pairRuns=0,doublePass=0,allObjectives=0;
for(const id of ids){
  const e=lib[id],s=T.createMission(id,e.seed);let passed=false;
  for(const p of e.policies){
    const q=T.rollPolicy(s,p.genes);close(T.progress(q.state),p.standard.progress);close(q.state.score,p.standard.city);close(q.spent,p.standard.spent);singleRuns++;passed||=T.progress(q.state)>=70;
    let pass=0;
    for(const [i,seed] of p.holdout.seeds.entries()){
      const x=T.rollPolicy(T.createMission(id,seed),p.genes).state;
      close(T.progress(x),p.holdout.progress[i]);close(x.score,p.holdout.city[i]);pass+=Number(T.progress(x)>=70);singleRuns++;
    }
    assert.equal(pass,p.holdout.passes);
  }
  if(passed)allObjectives++;
}
for(const [id,p] of Object.entries(pairs)){
  const s=T.createMission(id,p.seed),m=T.missionOf(s);
  for(const [plan,expected] of [[p.genes,p.verified],[Array(12).fill(0),p.baseline]]){
    const r=T.rollPolicy(s,plan),v=m.values(r.state);close(v[0],expected.a);close(v[1],expected.b);close(r.state.score,expected.city);close(r.spent,expected.spent);pairRuns++;
  }
  if(Math.min(p.verified.a,p.verified.b)>=70)doublePass++;
}
assert.equal(singleRuns,480);assert.equal(pairRuns,380);
console.log(JSON.stringify({verifiedSinglePolicyRuns:singleRuns,verifiedJointRuns:pairRuns,singleMissionsWithPassingPlan:allObjectives,pairsWithPassingPlan:doublePass}));
