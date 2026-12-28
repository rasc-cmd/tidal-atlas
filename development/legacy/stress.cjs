// Each author runs this in their own thread. Only measured computation counts as work.
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const dir=__dirname, crew=path.join(dir,"crew"), id=Number(process.argv[2]);
if(!Number.isInteger(id)||id<1||id>20) throw Error("Expected a worker number from 01 to 20");
const marker=(n,suffix)=>path.join(crew,String(n).padStart(2,"0")+"."+suffix+".json");
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const write=(file,data)=>{const tmp=file+"."+process.pid+".tmp";fs.writeFileSync(tmp,JSON.stringify(data));fs.renameSync(tmp,file)};
async function main(){
  if(fs.existsSync(marker(id,"done"))) {console.log("Already tested",id);return}
  write(marker(id,"ready"),{id,pid:process.pid,at:Date.now()});
  const deadline=Date.now()+9*60000;
  while(!fs.existsSync(path.join(crew,"benchmark-start.json"))){
    if(Date.now()>deadline)throw Error("Timed out before synchronized validation");
    await sleep(150);
  }
  const signal=JSON.parse(fs.readFileSync(path.join(crew,"benchmark-start.json")));
  vm.runInThisContext(fs.readFileSync(path.join(dir,"core.js"),"utf8"));
  for(let n=1;n<=20;n++)vm.runInThisContext(fs.readFileSync(path.join(dir,"modules",String(n).padStart(2,"0")+".js"),"utf8"));
  while(Date.now()<signal.at)await sleep(Math.min(80,signal.at-Date.now()));
  const started=Date.now(),beginCPU=process.cpuUsage();let cases=0,steps=0,minimum=100,maximum=0;
  const errors=[],names=["spring","gale","surge"];
  // Disjoint seed streams. Rotate policies so budget, extreme weather, and every action are exercised.
  do{
    try{
      const seed=137+(cases*20+id)*1009;
      const scenario=names[(id+cases)%3];
      let s=T.create(seed,scenario), initial=T.sum(s.districts.map(d=>d.pop));
      if(JSON.stringify(s)!==JSON.stringify(T.create(seed,scenario)))throw Error("Nondeterministic creation");
      for(let h=1;h<=72;h++){
        const a=T.actions[(h%5===0)?(h+id+cases)%T.actions.length:0];
        const before=s;const copyHour=before.hour;const copyBudget=before.budget;
        s=T.step(s, s.budget>=a.cost?a.id:"wait",(h+id)%6);
        if(s.hour===before.hour && a.id!=="wait")s=T.step(before,"wait",0);
        if(s.hour!==h||before.hour!==copyHour||before.budget!==copyBudget||!Number.isFinite(s.score)||s.score<0||s.score>100||s.budget<0)throw Error("Clock / score / budget at "+h);
        for(const d of s.districts)for(const k of ["flood","road","water","health","food","power"])if(!Number.isFinite(d[k])||d[k]<0||d[k]>100)throw Error(k+" outside bounds");
        if(T.sum(s.districts.map(d=>d.pop))>initial)throw Error("Population above initial");
        steps++;
      }
      minimum=Math.min(minimum,s.score);maximum=Math.max(maximum,s.score);
    }catch(e){if(errors.length<3)errors.push(String(e.message))}
    cases++;
  }while(Date.now()<started+12000);
  const ended=Date.now(),cpu=process.cpuUsage(beginCPU);
  const result={id,pid:process.pid,started,ended,cases,steps,cpuMs:(cpu.user+cpu.system)/1000,minimum,maximum,errors};
  write(marker(id,"done"),result); console.log(JSON.stringify(result));if(errors.length)process.exitCode=1;
}
main().catch(e=>{console.error(e);process.exitCode=1});
