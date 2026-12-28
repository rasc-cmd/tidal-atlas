const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { pathToFileURL } = require("node:url");
const assert = require("node:assert/strict");
const preview = process.argv.includes("--preview");
const out = preview ? "preview" : "release";
const file = path.resolve(__dirname, "../潮汐群岛.html");
const os = require("node:os");
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "tidal-atlas-qa-"));
const chrome = process.env.CHROME_PATH || (process.platform === "win32" ? "C:/Program Files/Google/Chrome/Application/chrome.exe" : process.platform === "darwin" ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : "google-chrome");
const proc = spawn(chrome,["--headless=new","--disable-gpu","--no-first-run","--disable-extensions","--disable-background-networking","--disable-component-update","--no-default-browser-check","--disable-sync","--mute-audio","--remote-debugging-pipe","--user-data-dir=" + path.join(scratch, "qa-" + out + "-" + Date.now()),"about:blank"],{stdio:["ignore","ignore","ignore","pipe","pipe"],windowsHide:true});
const requests = new Map();
const errors = [];
const network = [];
let sequence = 0, buffer = Buffer.alloc(0);
proc.stdio[4].on("data",chunk => {
  buffer = Buffer.concat([buffer,chunk]);
  for (let i; (i = buffer.indexOf(0)) !== -1;) {
    const message = JSON.parse(buffer.subarray(0,i).toString());
    buffer = buffer.subarray(i+1);
    const pending = requests.get(message.id);
    if (pending) { requests.delete(message.id); message.error ? pending.reject(Error(message.error.message)) : pending.resolve(message.result); }
    if (message.method === "Runtime.exceptionThrown") errors.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text);
    if (message.method === "Network.requestWillBeSent" && /^https?:/.test(message.params.request.url)) network.push(message.params.request.url);
  }
});
function send(method,params={},sessionId) {
  const id = ++sequence;
  return new Promise((resolve,reject) => {
    requests.set(id,{resolve,reject});
    proc.stdio[3].write(JSON.stringify({id,method,params,sessionId}) + "\0");
  });
}
async function run() {
  const downloads = path.join(scratch, "qa-downloads-" + Date.now());
  fs.mkdirSync(downloads, {recursive:true});
  await send("Browser.setDownloadBehavior",{behavior:"allow",downloadPath:downloads});
  const {targetId} = await send("Target.createTarget",{url:"about:blank"});
  const {sessionId} = await send("Target.attachToTarget",{targetId,flatten:true});
  const cmd = (method,params) => send(method,params,sessionId);
  const evaluate = async (expression) => {
    const r = await cmd("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true,userGesture:true});
    if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const resize = (width,height) => cmd("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:false});
  const snap = async (tag) => fs.writeFileSync(path.join(scratch,out+"-"+tag+".png"),Buffer.from((await cmd("Page.captureScreenshot",{format:"png"})).data,"base64"));
  await cmd("Runtime.enable"); await cmd("Network.enable"); await resize(1440,900);
  await cmd("Page.navigate",{url:pathToFileURL(file).href});


  const evalJS=evaluate;
  const waitFor=async fn=>{for(let i=0;i<200;i++){if(await evalJS(fn))return;await new Promise(r=>setTimeout(r,60))}throw Error("Timeout "+fn+" "+JSON.stringify(errors))};
  const click=id=>evalJS("document.getElementById("+JSON.stringify(id)+").click()");
  const tab=id=>evalJS('document.querySelector("[data-panel='+id+']").click()');
  const val=(id,value)=>evalJS("(()=>{const x=document.getElementById("+JSON.stringify(id)+");x.value="+JSON.stringify(value)+";x.dispatchEvent(new Event('change'));})()");
  const visible=id=>evalJS("!document.getElementById("+JSON.stringify(id)+").hidden");
  const text=id=>evalJS("document.getElementById("+JSON.stringify(id)+").textContent");
  await waitFor("document.getElementById('districtName').textContent.length>0");
  await click('exploreContracts');
  assert.equal(await evalJS("document.querySelectorAll('#contractIndex button').length"),20);
  await snap('contracts');
  await evalJS("document.getElementById('pairAtlas').open=true");await waitFor("document.getElementById('matrixChoice').options.length===190");
  await val('matrixChoice','02+05');await click('matrixPick');assert((await text('joinName')).includes('×'));await click('cancelMission');await evalJS("document.getElementById('pairAtlas').open=false");
  for(const w of [320,375,768,1024,1440]){
    await resize(w,850);
    for(const p of ['ops','lab','archive','contracts']){await tab(p);assert(await evalJS("document.documentElement.scrollWidth<=innerWidth"),"overflow "+w+p);}
    if(w===375)await snap('small-contracts');
  }
  await val('groupFilter','公共治理');assert.equal(await evalJS("document.querySelectorAll('#contractIndex button').length"),4);
  await val('groupFilter','全部领域');
  await evalJS('document.querySelector("#contractIndex button").click()');
  assert.equal(await text('dossierCode'),'01');
  await evalJS("document.querySelector('#shelfSchedule').parentElement.open=true");await waitFor("document.querySelectorAll('.shift-grid>div').length===12");
  const titles=new Set();for(let i=0;i<20;i++){await evalJS("document.querySelectorAll('#contractIndex button')["+i+"].click()");titles.add(await text('dossierName'));}
  assert.equal(titles.size,20);
  await evalJS('document.querySelector("#contractIndex button").click()');await click('launchMission');
  assert(await visible('missionStatus'));
  await evalJS("document.getElementById('islandLedger').open=true");await waitFor("document.querySelectorAll('.ledger-row').length===6");
  await evalJS("document.querySelectorAll('.ledger-row')[3].click()");assert.equal(await text('districtName'),'炉沙洲');assert.equal(await evalJS("document.querySelectorAll('#action option').length"),8);
  const start=await evalJS("JSON.parse(localStorage.getItem('tidal-atlas-v1'))");assert.equal(start.missionId,'01');
  await tab('lab');await evalJS("document.getElementById('shiftEditor').open=true");
  await waitFor("document.querySelectorAll('.shift-editor-grid>div').length===12");
  await val('shiftTemplate','1');await click('loadShiftTemplate');
  const draftSample=await evalJS("JSON.parse(localStorage.getItem('tidal-atlas-draft-v1')).genes");assert(draftSample.length===12);
  await val('shiftTemplate','0');await click('loadShiftTemplate');await click('draftWeather');
  await waitFor("document.querySelectorAll('#draftRisk tr').length===10");assert((await text('draftRisk')).includes('9 平'));
  await val('shiftTemplate','1');await click('loadShiftTemplate');assert.equal(await text('draftRisk'),'');
  await evalJS("(()=>{const [a,d]=document.querySelectorAll('.shift-editor-grid select');a.value=1;a.dispatchEvent(new Event('change'));d.value=7;d.dispatchEvent(new Event('change'))})()");
  const draftGenes=await evalJS("JSON.parse(localStorage.getItem('tidal-atlas-draft-v1')).genes");assert.equal(draftGenes[0],19);
  assert((await text('shiftForecast')).includes('预计第 72 小时'));await resize(320,800);assert(await evalJS("document.documentElement.scrollWidth<=innerWidth"));await resize(1440,850);
  await click('adoptShiftDraft');assert.equal(await text('clock'),'06 / 72 h');
  const firstCommand=await evalJS("JSON.parse(localStorage.getItem('tidal-atlas-v1')).commands[0]");
  const predicted=await evalJS("T.policyStep(T.createMission('01',"+start.seed+"),"+JSON.stringify(draftGenes)+").cmd");assert.deepEqual(firstCommand,predicted);
  await cmd("Page.reload");await waitFor("document.getElementById('clock').textContent==='06 / 72 h'");
  await tab('lab');await evalJS("document.getElementById('shiftEditor').open=true");await waitFor("document.querySelectorAll('.shift-editor-grid>div').length===11");
  assert.equal(await evalJS("JSON.parse(localStorage.getItem('tidal-atlas-draft-v1')).genes[0]"),19);
  await tab('archive');await evaluate("const startAgain=document.getElementById('forkHour');startAgain.value=0;startAgain.dispatchEvent(new Event('input'));");await click('forkRun');assert.equal(await text('clock'),'00 / 72 h');
  await tab('lab');await click('compare');assert((await text('comparison')).includes('合约完成度'));await click('forecast');
  await click('simulatePolicy');assert(await visible('adoptPolicy'));await click('adoptPolicy');
  assert.equal(await text('clock'),'06 / 72 h');
  await tab('lab');await click('plan');await waitFor("!document.getElementById('adopt').hidden");
  assert((await text('planStatus')).includes('合约完成度'));await click('adopt');assert.equal(await text('clock'),'24 / 72 h');
  const metrics=await text('metrics');await cmd("Page.reload");await waitFor("document.getElementById('clock').textContent==='24 / 72 h'");assert.equal(await text('metrics'),metrics);
  await tab('archive');
  await evaluate("const fork=document.getElementById('forkHour');fork.value=11;fork.dispatchEvent(new Event('input'));");await click('forkRun');assert.equal(await text('clock'),'11 / 72 h');
  await tab('archive');await click('restoreBranch');assert.equal(await text('clock'),'24 / 72 h');assert.equal(await text('metrics'),metrics);
  await tab('archive');await click('reviewActions');await waitFor("document.getElementById('reviewStatus').textContent.includes('差值为')");assert(await evalJS("document.querySelectorAll('.decision-review table tr').length>=2"));await click('backupReplay');
  let jsonFile;for(let i=0;i<40&&!jsonFile;i++){await new Promise(r=>setTimeout(r,100));jsonFile=fs.readdirSync(downloads).find(f=>f.endsWith('.json'))}
  assert(jsonFile);const saved=JSON.parse(fs.readFileSync(path.join(downloads,jsonFile),'utf8'));assert.equal(saved.commands.length,24);
  await tab('contracts');await val('jointPartner','06');await click('jointStart');assert(await evalJS("document.getElementById('missionSetup').open"));
  await evalJS("document.getElementById('missionForm').requestSubmit()");
  assert((await text('activeMission')).includes('×'));assert.equal(await evalJS("document.querySelectorAll('#action option').length"),9);
  await tab('lab');await click('jointRun');await waitFor("document.getElementById('jointInfo').textContent.includes('候选班次') && !document.getElementById('jointUse').parentElement.hidden");assert(await evaluate("document.querySelectorAll('#jointLab tr').length===5"));await click('jointUse');assert.equal(await text('clock'),'06 / 72 h');
  await val('action','partner');await click('advance');await click('wait6');
  await tab('lab');await val('cmdB','partner');await click('compare');await click('plan');await waitFor("!document.getElementById('adopt').hidden");await click('adopt');
  const pair=await text('activeScore');assert(pair.includes('甲')&&pair.includes('乙'));await snap('joint');
  await tab('lab');
  if(await visible('preflight')){await click('preflight');await click('jointFinish');await evaluate("Array.from(document.querySelectorAll('dialog[open] button')).find(b=>b.textContent==='确认执行到交班').click()");assert.equal(await text('clock'),'72 / 72 h');}
  await tab('archive');
  async function upload(f){const {root}=await cmd('DOM.getDocument');const {nodeId}=await cmd('DOM.querySelector',{nodeId:root.nodeId,selector:'#replayFile'});await cmd('DOM.setFileInputFiles',{nodeId,files:[f]});}
  const bad=path.join(downloads,'invalid.json');fs.writeFileSync(bad,JSON.stringify({...saved,commands:[['unknown',0]]}));await upload(bad);await waitFor("document.getElementById('replayStatus').textContent.includes('无法读取')");
  await upload(path.join(downloads,jsonFile));await waitFor("document.getElementById('replayDialog').open");await click('confirmReplay');
  assert.equal(await text('metrics'),metrics);
  for(let i=0;i<8;i++)await click('wait6');assert.equal(await text('clock'),'72 / 72 h');assert(await visible('ending'));
  await tab('contracts');await tab('archive');await click('export');
  await evaluate("(()=>{const s=T.createMission('03',2351),d=s.districts.find(x=>T.step(s,'project',x.id).hour===0);if(!d)throw Error('Expected unavailable wetland district');localStorage.setItem('tidal-atlas-v1',JSON.stringify({engine:'earlier-build',seed:s.seed,scenario:s.scenarioId,missionId:'03',commands:[['project',d.id],['wait',0]],selected:d.id}))})()");
  await cmd("Page.reload");await waitFor("document.getElementById('clock').textContent==='02 / 72 h'");
  assert((await text('notice')).includes('H0'));await tab('archive');
  assert(await visible('downloadEarlierReplay'));
  assert.equal(await evaluate("JSON.parse(localStorage.getItem('tidal-atlas-previous-replay-v1')).commands[0][0]"),'project');
  assert.equal(await evaluate("JSON.parse(localStorage.getItem('tidal-atlas-v1')).commands[0][0]"),'wait');
  assert.deepEqual(errors,[]);assert.deepEqual(network,[]);
  console.log(JSON.stringify({missions:20,viewports:5,catalog:true,pairMatrix:190,ledger:true,schedules:true,singleAndJoint:true,jointSearch:true,branchRollback:true,planner:true,replayImportExport:true,replayRejection:true,localPersistence:true,terminal:true,network,errors}));
}
const timeout=setTimeout(()=>{proc.kill();process.exit(2)},120000);
run().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{
  clearTimeout(timeout);
  await Promise.race([send("Browser.close").catch(()=>{}),new Promise(resolve=>setTimeout(resolve,1500))]);
  proc.kill();
  for(const stream of proc.stdio)stream?.destroy();
});
