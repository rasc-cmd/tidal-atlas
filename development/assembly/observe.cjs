const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
const root=__dirname,live=path.join(root,"live"),rows=path.join(root,"reports","design-iterations.jsonl");
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const pad=i=>String(i).padStart(2,"0");
const read=f=>{try{return JSON.parse(fs.readFileSync(f))}catch{return null}};
const digest=f=>{try{return crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex").slice(0,16)}catch{return null}};
async function observe(){
  for(;;){
    const agents=[];
    for(let i=1;i<=20;i++){
      const id=pad(i),r=read(path.join(live,id+".done.json"))||read(path.join(live,id+".progress.json"));
      if(!r)continue;
      const file=k=>path.join(root,"authors",id+k);
      agents.push({id,at:r.at||r.ended,source:r.hash?.slice(0,16),candidate:r.candidates,cases:r.cases,best:r.policies.map(x=>({score:x.standard.progress,city:x.standard.city,spent:x.standard.spent})),baseline:r.baseline.progress,guide:digest(file(".md")),test:digest(file(".test.js")),finished:!!r.ended});
    }
    if(agents.length)fs.appendFileSync(rows,JSON.stringify({at:Date.now(),agents})+"\n");
    if(agents.length===20&&agents.every(a=>a.finished))break;
    await sleep(15000);
  }
}
observe().catch(e=>{console.error(e);process.exitCode=1});
