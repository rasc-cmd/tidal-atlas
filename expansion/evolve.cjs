// An author's design search. The output is a playable policy library, not a benchmark.
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm"),crypto=require("node:crypto");
const here=__dirname,base=path.dirname(here),live=path.join(here,"live"),n=String(Number(process.argv[2])).padStart(2,"0");
if(!/^(0[1-9]|1\d|20)$/.test(n))throw Error("Expected author 01..20");
const file=path.join(here,"authors",n+".js"), signal=path.join(live,"start.json");
const load=f=>fs.readFileSync(f,"utf8").replace(/^\uFEFF/,"");
const exec=(f,code=load(f))=>vm.runInThisContext(code,{filename:f});
const nap=ms=>new Promise(r=>setTimeout(r,ms));
const fingerprint=s=>crypto.createHash("sha256").update(s).digest("hex");
function save(type,obj){
  const dst=path.join(live,n+"."+type+".json"),tmp=dst+"."+process.pid+".tmp";
  fs.writeFileSync(tmp,JSON.stringify(obj));
  for(let i=0;;i++){try{fs.renameSync(tmp,dst);break;}catch(e){if(!["EPERM","EBUSY","EACCES"].includes(e.code)||i>=200)throw e;Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,30);}}
}
const now=()=>Date.now();
exec(path.join(base,"core.js"));
for(let i=1;i<=20;i++)exec(path.join(base,"modules",String(i).padStart(2,"0")+".js"));
exec(path.join(here,"contracts.js"));
const std=2048+Number(n)*101,train=[std,std+313,std+1669],hold=[std+577,std+1289,std+2251,std+3661,std+4973,std+6397,std+7771];
let randomState=(std*2654435761)>>>0;
function random(){randomState^=randomState<<13;randomState^=randomState>>>17;randomState^=randomState<<5;return (randomState>>>0)/4294967296;}
const rand=n=>Math.floor(random()*n),choose=a=>a[rand(a.length)],sum=a=>a.reduce((t,x)=>t+x,0),avg=a=>sum(a)/a.length;
const copy=a=>a.slice();
let cases=0,projected=0,tried=0,hash="",mtime=0,starts=new Map(),baseRuns=[],elites=[[],[],[]],seen=new Set(),revisions=[],changes=0,poolSize=7;
const names=["均衡","合约优先","节支"];
function trial(genes,seed){
  if(!starts.has(seed))starts.set(seed,T.createMission(n,seed));
  let s=starts.get(seed),spent=0;
  for(let i=0;i<72;i++){
    const {state:next,cmd}=T.policyStep(s,genes);
    if(next.hour!==s.hour+1)throw Error("时钟没有前进");
    if(cmd[0]!=="wait")spent+=T.available(s).find(a=>a.id===cmd[0]).cost;
    s=next;
  }
  const progress=T.progress(s);
  if(![progress,s.score,s.budget].every(Number.isFinite))throw Error("模型返回非有限值");
  cases++;projected+=72;
  return {progress,city:s.score,budget:s.budget,spent,pop:T.sum(s.districts.map(d=>d.pop))};
}
function evaluate(genes){
  const samples=train.map(seed=>trial(genes,seed));
  const scores=[0,1,2].map(k=>{
    const vals=samples.map(r=> k===0 ? .65*r.progress+.35*r.city : k===1 ? .9*r.progress+.1*r.city : .53*r.progress+.25*r.city+.22*(100-r.spent/1.7));
    return avg(vals)*.7 + Math.min(...vals)*.3;
  });
  return {genes,scores,standard:samples[0],training:samples.map(x=>x.progress)};
}
function insert(genes){
  const sig=genes.join(",");
  if(seen.has(sig))return;
  if(seen.size>150000)seen=new Set(elites.flat().map(x=>x.genes.join(",")));
  seen.add(sig);tried++;
  const ev=evaluate(genes);
  for(let k=0;k<3;k++){
    const pool=elites[k];if(pool.length===poolSize&&ev.scores[k]<=pool.at(-1).scores[k])continue;
    pool.push(ev);pool.sort((a,b)=>b.scores[k]-a.scores[k]);if(pool.length>poolSize)pool.pop();
  }
}
function refresh(force=false){
  const stat=fs.statSync(file).mtimeMs;if(!force&&stat===mtime)return;
  const source=load(file),next=fingerprint(source);mtime=stat;if(next===hash)return;
  const old=T.missions[n];delete T.missions[n];
  try{exec(file,source);if(!T.missions[n])throw Error("合约注册失败");const probe=T.createMission(n,std);if(!Number.isFinite(T.progress(probe)))throw Error("progress 非有限值");}
  catch(e){if(old)T.missions[n]=old;throw e}
  const prior=elites.flat().map(x=>x.genes);hash=next;starts.clear();seen.clear();elites=[[],[],[]];changes++;
  const wait=Array(12).fill(0);baseRuns=[...train,...hold].map(seed=>trial(wait,seed));
  insert(wait);
  for(const g of prior.filter((_,i)=>i%3===0))insert(g);
  // Prime each district with three different project cadences. Later generations combine them with infrastructure.
  for(let t=0;t<6;t++)for(const cadence of [1,2,3])insert(wait.map((_,i)=>i%cadence===0?84+t:0));
  revisions.push({at:now(),hash}); 
}
function gene(){
  const roll=random(),a=roll<.4?7:roll<.52?0:1+rand(6);
  return a===0?0:a*12+rand(12);
}
function search(){
  const k=rand(3),a=choose(elites[k]),b=choose(choose(elites)),rate=random();
  if(rate<.055){insert(Array.from({length:12},gene));return;}
  const genes=copy(a.genes);
  if(rate<.38){const left=rand(11),right=left+1+rand(12-left);for(let i=left;i<right;i++)genes[i]=b.genes[i];}
  const edits=1+Math.floor(random()*random()*6);
  for(let j=0;j<edits;j++){
    const i=rand(12),op=rand(6);
    if(op===0){const other=rand(12);[genes[i],genes[other]]=[genes[other],genes[i]];}
    else if(op===1)genes[i]=Math.floor(genes[i]/12)*12+rand(12);
    else genes[i]=gene();
  }
  insert(genes);
}
function report(final=false){
  const policies=elites.map((pool,k)=>{
    const e=pool[0],v={name:names[k],genes:e.genes,standard:e.standard,objective:e.scores[k],training:e.training};
    if(final){
      const samples=hold.map(seed=>trial(e.genes,seed));
      v.holdout={seeds:hold,progress:samples.map(x=>x.progress),city:samples.map(x=>x.city),passes:samples.filter(x=>x.progress>=70).length};
    }
    return v;
  });
  return {id:n,seed:std,name:T.missions[n].name,hash,sourceVersions:changes,candidates:tried,cases,steps:projected,baseline:baseRuns[0],policies};
}
async function run(){
  if(fs.existsSync(path.join(live,n+".done.json")))throw Error("该作者已完成，不能重复生成记录");
  refresh(true);
  const earlier=path.join(here,"round-one","live",n+".progress.json");
  if(fs.existsSync(earlier))for(const policy of JSON.parse(load(earlier)).policies)insert(policy.genes);
  randomState=(randomState^0x7a33ef19)>>>0;
  save("ready",{id:n,pid:process.pid,ready:now(),hash});
  while(!fs.existsSync(signal)){
    // Useful design warm-up while other authors finish their first playable drafts.
    for(let i=0;i<3;i++)search();
    if(!fs.existsSync(signal)){save("warmup",report());await nap(100);}
  }
  const launch=JSON.parse(load(signal));while(now()<launch.start)await nap(Math.min(80,launch.start-now()));
  const started=now(),end=Math.max(started+1200000,launch.until),usage=process.cpuUsage(),initialCases=cases,initialTried=tried;
  const beats=[];let lastBeat=0,lastRefresh=0,lastIssue="",lastCases=cases;
  do{
    if(now()-lastRefresh>4500){
      try{refresh();lastIssue="";}catch(e){lastIssue=String(e.message);mtime=0;}
      lastRefresh=now();
    }
    search();
    if(now()-lastBeat>=7500 || !lastBeat){
      const at=now(),cpu=process.cpuUsage(usage),r=report();
      beats.push({at,cases:cases-lastCases,total:cases,candidates:tried,cpuMs:(cpu.user+cpu.system)/1000,best:r.policies[0].objective,hash});
      fs.appendFileSync(path.join(live,n+".beats.jsonl"),JSON.stringify(beats.at(-1))+"\n");
      save("progress",{...r,started,at,end,pid:process.pid,issue:lastIssue,beats:beats.length,remaining:Math.max(0,(end-at)/1000)});
      lastBeat=at;lastCases=cases;
    }
  }while(now()<end);
  refresh();const r=report(true),ended=now(),cpu=process.cpuUsage(usage);
  save("done",{...r,pid:process.pid,started,ended,activeCases:cases-initialCases,activeCandidates:tried-initialTried,cpuMs:(cpu.user+cpu.system)/1000,beats,revisions,issue:lastIssue});
  console.log(JSON.stringify({id:n,elapsed:(ended-started)/1000,candidates:tried,simulations:cases,progress:r.policies[0].standard.progress}));
}
run().catch(e=>{console.error(e);process.exitCode=1});
