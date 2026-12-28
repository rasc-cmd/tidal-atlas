const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm"),assert=require("node:assert/strict"),crypto=require("node:crypto");
const read=f=>fs.readFileSync(path.join(__dirname,f),"utf8").replace(/^\uFEFF/,"");
const exists=f=>fs.existsSync(path.join(__dirname,f));
const ids=Array.from({length:20},(_,i)=>String(i+1).padStart(2,"0"));
const hash=s=>crypto.createHash("sha256").update(s).digest("hex");
const preview=process.argv.includes("--preview"),test=process.argv.includes("--audit"),packaged=exists("library.json");
const sources=["core.js",...ids.map(id=>"modules/"+id+".js"),"expansion/contracts.js",...ids.map(id=>"expansion/authors/"+id+".js"),"expansion/joint.js","expansion/decisions.js","expansion/portfolio.js","expansion/counterfactual.js","planner.js"];
let engine=sources.map(read).join("\n");
engine+="\nT.releaseKey="+JSON.stringify(hash(engine).slice(0,20))+";";
vm.runInThisContext(engine);
assert.equal(Object.keys(T.missions).length,20);
const mainAudit=T.audit();assert.equal(mainAudit.failed,0,JSON.stringify(mainAudit.details));
const reviewedActions=test?vm.compileFunction(read("expansion/check-reviews.js"),["assert"])(assert):0;
const data=packaged?JSON.parse(read("library.json")):{};
const tests=[];
for(const id of ids){
  const interim=process.argv.includes("--interim");
  const report=interim?"expansion/round-one/live/"+id+".progress.json":"expansion/live/"+id+(preview?(exists("expansion/live/"+id+".done.json")?".done.json":".progress.json"):".done.json");
  if(!packaged){
    if(!preview||exists(report)){
      const r=JSON.parse(read(report));
      const library={seed:r.seed,hash:r.hash,baseline:r.baseline,policies:r.policies};
      // Recalculate on exactly the version being bundled, including seven distinct holdout seeds.
      if(!preview){
        const compact=({state:s,spent})=>({progress:T.progress(s),city:s.score,budget:s.budget,spent,pop:T.sum(s.districts.map(d=>d.pop))});
        library.baseline=compact(T.rollPolicy(T.createMission(id,r.seed),Array(12).fill(0)));
        library.verifiedHash=hash(read("expansion/authors/"+id+".js"));library.recalibrated=library.verifiedHash!==r.hash;
        for(const p of library.policies){
          assert(p.genes.length===12&&p.genes.every(g=>Number.isInteger(g)&&g>=0&&g<96));
          const original=p.standard;
          p.standard=compact(T.rollPolicy(T.createMission(id,r.seed),p.genes));
          const seeds=p.holdout?.seeds||[577,1289,2251,3661,4973,6397,7771].map(k=>r.seed+k);
          assert.equal(new Set(seeds).size,7);
          const all=seeds.map(seed=>compact(T.rollPolicy(T.createMission(id,seed),p.genes)));
          p.holdout={seeds,progress:all.map(x=>x.progress),city:all.map(x=>x.city),passes:all.filter(x=>x.progress>=70).length};
          if(!library.recalibrated)assert(Math.abs(original.progress-p.standard.progress)<1e-7&&Math.abs(original.city-p.standard.city)<1e-7,"Reproduction failed: "+id);
        }
      }
      data[id]=library;
    }
  }
  if(test&&exists("expansion/authors/"+id+".test.js")){
    try{vm.runInThisContext(read("expansion/authors/"+id+".test.js"),{filename:id+".test.js"});tests.push(id);}
    catch(e){console.error("AUTHOR TEST FAILED",id,e.message);if(!preview)throw e;}
  }
}
const style=[read("style.css"),read("expansion/catalog.css")].join("\n");
const ui=["expansion/replay.js","expansion/review-ui.js","expansion/district-ledger.js","expansion/pair-map.js","expansion/shift-editor.js","expansion/catalog-ui.js","ui.js"].map(read).join("\n");
new vm.Script(ui,{filename:"潮汐群岛界面.js"});
const safeJson=d=>JSON.stringify(d).replaceAll("<","\\u003c");
let html=read("app.html");
const guides=Object.fromEntries(ids.map(id=>[id,exists("expansion/authors/"+id+".md")?read("expansion/authors/"+id+".md"):""]));
const pairFile=packaged?"pair-library.json":"expansion/reports/pair-candidates.json";
const pairs=exists(pairFile)?JSON.parse(read(pairFile)):{};
if(!preview)assert.equal(Object.keys(pairs).length,190);
if(!preview&&!packaged){
  for(const [id,r] of Object.entries(pairs)){
    const s=T.createMission(id,r.seed),m=T.missionOf(s);
    function summary(genes){const result=T.rollPolicy(s,genes),v=m.values(result.state);return {a:v[0],b:v[1],city:result.state.score,budget:result.state.budget,spent:result.spent};}
    const best=summary(r.genes),idle=summary(Array(12).fill(0));
    r.verified=best;r.baseline=idle;r.verifiedEngine=T.releaseKey;
    assert([best.a,best.b,best.city,best.spent,idle.a,idle.b].every(Number.isFinite));
  }
  fs.writeFileSync(path.join(__dirname,"expansion/reports/pair-library.json"),JSON.stringify(pairs));
}
for(const [key,value] of Object.entries({STYLE:style,ENGINE:engine,GUIDES:safeJson(guides),PAIRS:safeJson(pairs),POLICIES:safeJson(data),UI:ui}))html=html.replace("/*"+key+"*/",()=>value);
const target=path.join(__dirname,packaged?"潮汐群岛.html":preview?"expansion/preview.html":process.argv.includes("--candidate")?"expansion/candidate.html":"../../outputs/潮汐群岛.html");
const tmp=target+".building";fs.writeFileSync(tmp,html);fs.renameSync(tmp,target);
if(!preview&&!packaged)fs.writeFileSync(path.join(__dirname,"expansion/reports/library.json"),JSON.stringify(data));
console.log(JSON.stringify({file:target,bytes:Buffer.byteLength(html),missions:Object.keys(T.missions).length,policies:Object.keys(data).length*3,baseAudits:mainAudit.passed,authorAudits:tests.length,reviewedActions,release:T.releaseKey}));
