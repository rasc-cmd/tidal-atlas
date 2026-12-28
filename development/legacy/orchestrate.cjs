const fs=require("node:fs"),path=require("node:path"),{spawn}=require("node:child_process");
const crew=path.join(__dirname,"crew"), logs=path.join(process.env.USERPROFILE,".codex/sessions/2026/12/26");
const codex=process.argv[2],delay=ms=>new Promise(r=>setTimeout(r,ms));
const pad=n=>String(n).padStart(2,"0");
const file=(n,type)=>path.join(crew,pad(n)+"."+type+".json");
const doneThreads=new Set();
const rows=()=>fs.readFileSync(path.join(crew,"coordinator.jsonl"),"utf8").split("\n").flatMap(l=>{try{return [JSON.parse(l)]}catch{return []}});
async function run(){
  const end=Date.now()+8*60000;
  while(Date.now()<end){
    const spawned=rows().filter(x=>x.type==="item.completed"&&x.item?.tool==="spawn_agent").map(x=>x.item.receiver_thread_ids[0]);
    const ready=Array.from({length:20},(_,i)=>i+1).filter(n=>fs.existsSync(file(n,"ready")));
    if(ready.length===20 && fs.readdirSync(path.join(__dirname,"modules")).filter(f=>/^\d\d\.js$/.test(f)).length===20){
      const at=Date.now()+4000;
      fs.writeFileSync(path.join(crew,"benchmark-start.json"),JSON.stringify({at}));
      console.log("All 20 ready; validation starts",new Date(at).toISOString());return;
    }
    for(let i=0;i<spawned.length;i++){
      const n=i+1,id=spawned[i];if(ready.includes(n)||doneThreads.has(id))continue;
      const name=fs.readdirSync(logs).find(f=>f.endsWith(id+".jsonl"));if(!name)continue;
      // Inspect lifecycle markers only. Resume the original author if their first turn has ended.
      const events=fs.readFileSync(path.join(logs,name),"utf8").split("\n").filter(l=>l.includes('"type":"task_complete"')||l.includes('"type":"task_started"'));
      if(!events.at(-1)?.includes('"type":"task_complete"'))continue;
      doneThreads.add(id);
      const logfd=fs.openSync(path.join(crew,"resume-"+pad(n)+".log"),"a");
      const instruction="继续你自己的原模块工作，用户要求20位同时进行实质任务。立刻运行 node work/tide/stress.cjs "+pad(n)+"。此为每人不同种子和策略的真实城市仿真验证，保持此工具调用直到结束，随后只报告实际结果。不另派智能体。";
      const p=spawn(codex,["exec","resume","--skip-git-repo-check","--json",id,instruction],{stdio:["ignore",logfd,logfd],windowsHide:true});
      console.log("Resumed original author",n,id,p.pid);p.on("error",e=>console.error(e.message));
    }
    await delay(900);
  }
  throw Error("Timed out waiting for original authors");
}
run().catch(e=>{console.error(e);process.exitCode=1});
