// Run from any working directory inside the extracted project: node research/verify-proof.cjs.
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const here=__dirname,read=f=>JSON.parse(fs.readFileSync(path.join(here,f),"utf8"));
const proof=read("proof.json");assert.equal(proof.rows.length,20);assert.equal(new Set(proof.rows.map(r=>r.id)).size,20);
const jobs=proof.rows.map(r=>read("authors/"+r.id+".json"));
const observations=fs.readFileSync(path.join(here,"design-iterations.jsonl"),"utf8").trim().split(/\r?\n/).map(line=>JSON.parse(line));
const start=Math.max(...jobs.map(j=>j.started));
const end=Math.min(...jobs.map((j,i)=>Math.min(j.ended,proof.rows[i].activeUntil)));
assert.equal(start,proof.start);assert.equal(end,proof.end);assert(end-start>=1200000);
let total=0,candidates=0,positiveMinutes=0;
for(const [i,job] of jobs.entries()){
  const r=proof.rows[i];assert(r.commandAt<=job.started&&r.turnStart<=job.started&&r.activeUntil>=end);
  const snapshots=observations.flatMap(x=>x.agents.filter(a=>a.id===r.id).map(a=>({at:x.at,...Object.fromEntries(["source","test","guide"].map(k=>[k,a[k]]))})));
  const changes=snapshots.flatMap((v,k)=>{
    if(!k)return [];
    const files=["source","test","guide"].filter(f=>v[f]&&snapshots[k-1][f]&&v[f]!==snapshots[k-1][f]);
    return files.length?[{at:v.at,files}]:[];
  });
  assert(job.cpuMs>0&&job.policies.length===3);
  const b=job.beats.filter(x=>x.at>=start&&x.at<=end);assert(b.length>1);
  const c=b.at(-1).candidates-b[0].candidates,runs=b.at(-1).total-b[0].total;
  assert.equal(c,r.boundCandidates);assert.equal(runs,r.boundCases);
  for(let i=1;i<b.length;i++){assert(b[i].at>b[i-1].at&&b[i].total>=b[i-1].total&&b[i].cpuMs>=b[i-1].cpuMs);}
  for(let minute=0;minute<20;minute++){
    const left=start+minute*60000,bucket=b.filter(x=>x.at>=left&&x.at<=left+60000);
    const delta=bucket.length>1?bucket.at(-1).candidates-bucket[0].candidates:0;
    assert.equal(delta,r.minutes[minute].c);if(delta>0)positiveMinutes++;
    const changed=changes.filter(v=>v.at>=left&&v.at<left+60000).flatMap(v=>v.files);
    assert.deepEqual(changed,r.minutes[minute].files);
  }
  total+=runs;candidates+=c;
}
assert.equal(total,proof.lowerBoundCases);assert.equal(candidates,proof.lowerBoundCandidates);
console.log(JSON.stringify({workers:20,commonSeconds:(end-start)/1000,candidateLowerBound:candidates,completeSimulationLowerBound:total,workerMinutesWithNewCandidates:positiveMinutes}));
