const fs=require("node:fs"),path=require("node:path");
const live=path.join(__dirname,"live"),read=f=>JSON.parse(fs.readFileSync(path.join(live,f),"utf8"));
const start=read("start.json"),issues=[],ages=[],cases=[],policies=[],revisions=[];
let finished=0,writing=0;
for(const a of start.authors){
  const done=fs.existsSync(path.join(live,a.id+".done.json"));
  const d=read(a.id+(done?".done.json":".progress.json"));
  if(done)finished++;else{try{process.kill(a.pid,0);}catch(e){issues.push("worker "+a.id+": "+e.code);}}
  if(d.pid!==a.pid)issues.push("changed process "+a.id);
  if(d.issue)issues.push(a.id+": "+d.issue);
  const age=(Date.now()-(d.at||d.ended))/1000;
  ages.push(age);
  if(!done&&age<30)writing++;
  cases.push(d.cases);policies.push(d.candidates);revisions.push(d.sourceVersions);
}
const sum=a=>a.reduce((x,y)=>x+y,0);
console.log(JSON.stringify({utc:new Date().toISOString(),elapsedSec:Math.round((Date.now()-start.start)/1000),remainingSec:Math.max(0,Math.ceil((start.until-Date.now())/1000)),finished,writing,revisions:sum(revisions),cases:sum(cases),policies:sum(policies),oldestUpdateSec:Math.ceil(Math.max(...ages)),issues}));
