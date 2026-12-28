const fs=require("node:fs"),path=require("node:path");
const live=path.join(__dirname,"live"),marker=path.join(live,"start.json");
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function main(){
  for(;;){
    if(fs.existsSync(marker))return;
    const ready=fs.readdirSync(live).filter(x=>/^\d\d\.ready\.json$/.test(x)).map(x=>JSON.parse(fs.readFileSync(path.join(live,x),"utf8")));
    if(ready.length===20 && new Set(ready.map(r=>r.pid)).size===20 && ready.every(r=>{try{process.kill(r.pid,0);return true}catch{return false}})){
      const start=Date.now()+7000,until=start+1210000;
      const tmp=marker+".tmp";fs.writeFileSync(tmp,JSON.stringify({start,until,authors:ready.map(r=>({id:r.id,pid:r.pid}))}));fs.renameSync(tmp,marker);
      console.log("Twenty live author processes; shared development window",new Date(start).toISOString(),new Date(until).toISOString());return;
    }
    await sleep(650);
  }
}
main().catch(e=>{console.error(e);process.exitCode=1});
