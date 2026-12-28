const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm"),os=require("node:os");
try{os.setPriority(0,os.constants.priority.PRIORITY_NORMAL)}catch{}
const root=__dirname,packaged=fs.existsSync(path.join(root,"../library.json"));
const html=fs.readFileSync(path.join(root,packaged?"../潮汐群岛.html":"preview.html"),"utf8");
vm.runInThisContext(html.match(/<script id="engine">([\s\S]*?)<\/script>/)[1]);
const lib=JSON.parse(html.match(/<script type="application\/json" id="policies">([\s\S]*?)<\/script>/)[1]);
const ids=Object.keys(T.missions).sort(),outfile=path.join(root,"reports","pair-candidates.json");
fs.mkdirSync(path.dirname(outfile),{recursive:true});
const reference=fs.existsSync(outfile)?outfile:packaged?path.join(root,"../pair-library.json"):null;
const matrix=reference?JSON.parse(fs.readFileSync(reference)):{};let count=0,wins=0;
function write(){fs.writeFileSync(outfile+".tmp",JSON.stringify(matrix));fs.renameSync(outfile+".tmp",outfile);}
for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++){
  const a=ids[i],b=ids[j],id=T.jointId(a,b),seed=2048+101*Number(a)+13*Number(b);
  const s=T.createMission(id,seed),m=T.missionOf(s),families=[a,b].map(k=>lib[k].policies.map(p=>p.genes));
  const result=T.scheduleJoint(s,families);const goals=(genes)=>{const r=T.rollPolicy(s,genes),v=m.values(r.state);return {a:v[0],b:v[1],city:r.state.score,budget:r.state.budget,spent:r.spent};};
  const newGenes=result.genes.slice(),oldGenes=matrix[id]?.genes;
  const utility=v=>Math.min(v.a,v.b)+.04*(v.a+v.b)+.015*v.city;
  const pa=goals(newGenes),pb=oldGenes?goals(oldGenes):null;
  const pass=v=>Math.min(v.a,v.b)>=70?1:0;
  const useOld=pb&&(pass(pb)>pass(pa)||(pass(pb)===pass(pa)&&utility(pb)>utility(pa)));
  const best=useOld?pb:pa;
  matrix[id]={seed,genes:useOld?oldGenes:newGenes,verified:best,baseline:goals(Array(12).fill(0)),engine:T.releaseKey,examined:(matrix[id]?.examined||0)+result.tested};
  count++;if(pass(best))wins++;if(count%10===0)write();
}
write();console.log(JSON.stringify({pairs:count,dualPass:wins,engine:T.releaseKey}));
