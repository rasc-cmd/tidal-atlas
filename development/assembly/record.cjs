const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const root=__dirname,live=path.join(root,"live"),src=path.join(root,"authors"),out=path.resolve(root,"../../../outputs"),reports=path.join(root,"reports");
const preview=process.argv.includes("--preview"),json=f=>JSON.parse(fs.readFileSync(f,"utf8").replace(/^\uFEFF/,""));
const lines=f=>fs.readFileSync(f,"utf8").split(/\r?\n/).filter(Boolean).map(l=>JSON.parse(l));
const nums=Array.from({length:20},(_,i)=>String(i+1).padStart(2,"0"));
const gate=json(path.join(live,"start.json"));
const originals=lines(path.join(root,"../crew/coordinator.jsonl")).filter(e=>e.type==="item.completed"&&e.item?.tool==="spawn_agent").flatMap(e=>e.item.receiver_thread_ids);
assert.equal(new Set(originals).size,20);
const ledger=path.join(process.env.USERPROFILE,".codex/sessions/2026/12/26"),logs=fs.readdirSync(ledger);
const observation=lines(path.join(reports,"design-iterations.jsonl"));
const pids=new Set();const rows=[];
for(const [i,n] of nums.entries()){
  const done=path.join(live,n+".done.json"),complete=fs.existsSync(done),d=json(complete?done:path.join(live,n+".progress.json"));
  if(!preview)assert(complete,"Unfinished "+n);
  assert(!pids.has(d.pid));pids.add(d.pid);
  assert.equal(gate.authors.find(a=>a.id===n)?.pid,d.pid,"The synchronized original process did not finish "+n);
  const thread=originals[i],filename=logs.find(f=>f.endsWith(thread+".jsonl"));assert(filename);
  const command=new RegExp("node(?:\\.exe)?[^\n]{0,110}?evolve\\.cjs[^\n]{0,15}?"+n+"(?:[^0-9]|$)","i");
  let commandAt=null;const lifecycle=[],activities=[];
  for(const raw of fs.readFileSync(path.join(ledger,filename),"utf8").split("\n")){
    if(!raw.includes('"task_started"')&&!raw.includes('"task_complete"')&&!raw.includes('"custom_tool_call"')&&!raw.includes('"function_call"'))continue;
    const e=JSON.parse(raw),p=e.payload,t=Date.parse(e.timestamp);
    if(e.type==="event_msg"&&["task_started","task_complete"].includes(p?.type)){lifecycle.push({type:p.type,at:t});continue;}
    if(e.type!=="response_item"||!["custom_tool_call","function_call"].includes(p?.type)||t<gate.start-15*60000)continue;
    const input=p.arguments||p.input||"";
    if(command.test(input)&&t<=json(path.join(live,n+".ready.json")).ready)commandAt=t;
    const localWork=/exec_command|apply_patch|node_repl/.test((p.name||"")+" "+input);
    if(t>=gate.start&&t<=(d.ended||d.at)&&localWork&&!/write_stdin|Start-Sleep|clock__curr_time|clock\.sleep/i.test(input))activities.push(t);
  }
  assert(commandAt,"Missing original author invocation "+n);
  const latest=lifecycle.filter(e=>e.at<=d.started).at(-1),firstEnd=lifecycle.find(e=>e.at>=d.started&&e.type==="task_complete")?.at;
  assert(latest?.type==="task_started","Author turn inactive at start "+n);
  assert(commandAt>=latest.at,"Command must be in the current author's actual turn: "+n);
  const end=d.ended||d.at,activeUntil=firstEnd||Date.now();
  const notes=observation.flatMap(o=>o.agents.filter(a=>a.id===n).map(a=>({at:o.at,source:a.source,guide:a.guide,test:a.test})));
  const observedChanges=[];
  for(let k=1;k<notes.length;k++){
    const before=notes[k-1],after=notes[k];
    const files=["source","test","guide"].filter(f=>before[f]&&after[f]&&before[f]!==after[f]);
    if(files.length)observedChanges.push({at:after.at,files});
  }
  rows.push({id:n,name:d.name,started:d.started,ended:end,sourceVersions:d.sourceVersions,evolution:d.activeCandidates??d.candidates,completeCases:d.activeCases??d.cases,elapsed:end-d.started,activeUntil,commandAt,turnStart:latest.at,hasSource:fs.existsSync(path.join(src,n+".js")),hasTest:fs.existsSync(path.join(src,n+".test.js")),hasBrief:fs.existsSync(path.join(src,n+".md")),authorOperations:activities.length,guideVersions:new Set(notes.map(x=>x.guide).filter(Boolean)).size,testVersions:new Set(notes.map(x=>x.test).filter(Boolean)).size,
    observedChanges,authorCalls:activities,beats:complete?d.beats.map(b=>({at:b.at,total:b.total,candidates:b.candidates,source:b.hash.slice(0,9)})):observation.flatMap(o=>o.agents.filter(a=>a.id===n).map(a=>({at:a.at,total:a.cases,candidates:a.candidate,source:a.source.slice(0,9)}))),revisions:(d.revisions||[]).map(v=>v.at),cpuMs:d.cpuMs||0});
}
const start=Math.max(...rows.map(r=>r.started)),end=Math.min(...rows.map(r=>Math.min(r.ended,r.activeUntil))),span=end-start;
if(!preview){
  assert(span>=1200000,"Less than twenty shared minutes: "+span);
  for(const r of rows){assert(r.completeCases>0&&r.evolution>0&&r.cpuMs>0&&r.hasBrief&&r.hasTest&&r.hasSource);assert(r.beats.length>=20);}
}
for(const r of rows){
  const b=r.beats.filter(x=>x.at>=start&&x.at<=end);
  r.boundCases=b.length>1?b.at(-1).total-b[0].total:0;r.boundCandidates=b.length>1?b.at(-1).candidates-b[0].candidates:0;
  r.minutes=Array.from({length:20},(_,i)=>{
    const a=start+i*60000,z=Math.min(end,a+60000),inside=r.beats.filter(x=>x.at>=a&&x.at<=z);
    const files=r.observedChanges.filter(v=>v.at>=a&&v.at<z).flatMap(v=>v.files);
    const authorCalls=r.authorCalls.filter(t=>t>=a&&t<z).length;
    return {c:inside.length>1?inside.at(-1).candidates-inside[0].candidates:0,runs:inside.length>1?inside.at(-1).total-inside[0].total:0,files,authorCalls};
  });
}
const published=rows.map(({beats,revisions,...rest})=>({...rest,changesInWindow:revisions.filter(t=>t>=start&&t<=end).length}));
const summary={start,end,spanMs:span,workers:20,lowerBoundCases:rows.reduce((s,r)=>s+r.boundCases,0),lowerBoundCandidates:rows.reduce((s,r)=>s+r.boundCandidates,0),verifiedAuthorCommands:20,rows:published};
const target=preview?reports:out;fs.writeFileSync(path.join(reports,preview?"proof-preview.json":"proof.json"),JSON.stringify(summary,null,2));
const clock=t=>new Date(t).toISOString().slice(11,23),fmt=n=>n.toLocaleString("zh-CN"),esc=x=>String(x).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
const seconds=(span/1000).toFixed(3);
const body=published.map(r=>{
  const heat=r.minutes.map((v,i)=>'<i style="--a:'+(v.c>0?.28+.68*Math.min(1,Math.log1p(v.c)/6):.07)+'" title="第 '+(i+1)+' 分钟内可核对 '+v.c+' 个候选，'+v.runs+' 次推演"></i>').join("");
  return '<tr><td><b>'+esc(r.id)+'</b> '+esc(r.name)+'</td><td><div class="heat">'+heat+'</div></td><td>'+fmt(r.boundCandidates)+'</td><td>'+fmt(r.boundCases)+'</td><td>'+r.changesInWindow+'</td><td>'+(r.cpuMs/1000).toFixed(1)+'</td></tr>';
}).join("");
const html='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>潮汐群岛 · 同时开发实录</title><style>*{box-sizing:border-box}body{margin:0;background:#f5f1e7;color:#15383b;font:15px/1.65 "Microsoft YaHei",system-ui}header{background:#123f43;color:#f7f2df;padding:23px max(5vw,16px);border-bottom:4px solid #c3965e}main{max-width:1250px;margin:auto;padding:25px 4vw}h1,h2{font-family:SimSun,serif;line-height:1.35}h1{font-size:clamp(28px,4vw,44px);margin:4px 0}header p{margin:0;color:#cee0ce}.kpis{display:flex;gap:12px;flex-wrap:wrap}.kpis div{flex:1;min-width:150px;padding:13px 18px;background:#fffdf6;border:1px solid #bfccbf;border-radius:6px}strong{display:block;font:700 27px Consolas,monospace}small{color:#4c625c}.scroll{overflow:auto}table{border-collapse:collapse;width:100%;white-space:nowrap;background:#fcfbf5}th,td{border-bottom:1px solid #d5dcd0;padding:7px 10px;text-align:right;font-size:13px}th{background:#e6ece0}td:first-child,th:first-child{text-align:left}td b{font:700 12px Consolas;color:#56766b;margin-right:7px}.heat{display:grid;grid-template-columns:repeat(20,1fr);min-width:180px;gap:2px;height:16px}.heat i{background:rgb(19 101 85 / var(--a));border-radius:1px}.times{font-family:Consolas,monospace}button{border:1px solid #78978a;padding:7px 12px;background:#fffef6;color:#184c45;border-radius:4px;cursor:pointer}footer{border-top:1px solid #bdcbbc;padding-top:12px;color:#4b6259}</style><header><p>TIDAL ATLAS　／　开发档案</p><h1>同一批二十位作者，二十分钟共同开发</h1><p>《潮汐群岛》第二辑　·　2026 年 12 月 26 日</p></header><main><div class="kpis"><div><strong>'+seconds+' s</strong>共同区间</div><div><strong>'+fmt(summary.lowerBoundCandidates)+'</strong>区间内可核对的候选策略</div><div><strong>'+fmt(summary.lowerBoundCases)+'</strong>区间内可核对的完整推演</div></div><p>共同区间从最后一位作者开始计算，到第一位作者结束计算或结束回合为止。时间为 <span class="times">'+clock(start)+' — '+clock(end)+' UTC</span>。20 位作者分别实现合约规则，运行独立策略搜索，并编写机制检查与玩家笔记。搜索产生的调度指令已用于游戏内的参考策略。</p><h2>逐分钟的开发计算</h2><p>每格代表一分钟。颜色反映该作者在该分钟内相邻进度记录之间实际产生的候选数。将指针放在格子上可查看计数。表中候选与推演只统计完全落在共同区间内的记录，因而是下限。</p><div class="scroll"><table><thead><tr><th>原作者与合约</th><th>第 1 — 20 分钟</th><th>候选策略</th><th>完整推演</th><th>窗口内规则更新</th><th>进程 CPU 秒</th></tr></thead><tbody>'+body+'</tbody></table></div><h2>如何核验</h2><p>逐一匹配第一版的 20 个子线程、每个原线程调用本次开发程序的命令、作者回合的起止记录、不同的进程编号，以及搜索期间连续增长的计数。CPU 秒是各进程实际使用的处理器时间；共同区间使用同一主机的墙钟。准备阶段和等待开工的时间已排除。</p><footer>源码包附有分组计数、策略指令、独立种子的结果及可重跑的机制检查。</footer></main></html>';
const fileName={source:"机制",test:"检查",guide:"手册"};
const activeMinutes=published.reduce((a,r)=>a+r.minutes.filter(m=>m.c>0).length,0);
const development=published.flatMap(r=>r.minutes.flatMap(m=>m.files));
const counts=["source","test","guide"].map(f=>fileName[f]+" "+fmt(development.filter(v=>v===f).length)+" 次").join("，");
const detail=published.map(r=>{
  const times=r.minutes.map((m,i)=>"<tr><td>"+(i+1)+"</td><td>"+fmt(m.c)+"</td><td>"+fmt(m.runs)+"</td><td>"+m.authorCalls+"</td><td>"+(m.files.map(x=>fileName[x]).join("、")||"—")+"</td></tr>").join("");
  return "<details><summary>"+esc(r.id)+"　"+esc(r.name)+"</summary><div class='scroll'><table><thead><tr><th>共同分钟</th><th>候选增量</th><th>推演增量</th><th>原作者本机操作</th><th>文件版本变化</th></tr></thead><tbody>"+times+"</tbody></table></div></details>";
}).join("");
const expl="<section><h2>按作者查阅分钟记录</h2><p>"+activeMinutes+" / 400 个作者分钟格内实际产生了新候选。独立观察器每 15 秒比较规则、机制检查和手册的文件内容，共记录到"+counts+"。相邻观测之间对同一文件的多次编辑只体现为一次变化。原作者本机操作另计各自回合中的命令或文件编辑调用，已筛除轮询与休眠。</p>"+detail+"</section>";
const enhanced=html.replace("<footer>",expl+"<footer>").replace("</style>","details{border-bottom:1px solid #cbd6c9}summary{padding:8px 2px;cursor:pointer;color:#245b53;font-weight:bold}footer{margin-top:18px}</style>");
fs.writeFileSync(path.join(target,preview?"preview-evidence.html":"潮汐群岛-二十分钟开发实录.html"),enhanced);
console.log(JSON.stringify({commonSeconds:seconds,workers:20,lowerBoundCases:summary.lowerBoundCases,lowerBoundCandidates:summary.lowerBoundCandidates,edits:published.reduce((a,b)=>a+b.changesInWindow,0)}));
