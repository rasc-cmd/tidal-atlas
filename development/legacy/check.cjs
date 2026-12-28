const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { pathToFileURL } = require("node:url");
const assert = require("node:assert/strict");
const preview = process.argv.includes("--preview");
const out = preview ? "preview" : "release";
const file=path.join(__dirname,"../../outputs/潮汐群岛.html");
const chrome = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const proc = spawn(chrome,["--headless=new","--disable-gpu","--no-first-run","--disable-extensions","--disable-background-networking","--disable-component-update","--no-default-browser-check","--disable-sync","--mute-audio","--remote-debugging-pipe","--user-data-dir=" + path.join(__dirname, "qa-" + out + "-" + Date.now()),"about:blank"],{stdio:["ignore","ignore","ignore","pipe","pipe"],windowsHide:true});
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
  const downloads = path.join(__dirname, "qa-downloads-" + Date.now());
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
  const snap = async (tag) => fs.writeFileSync(path.join(__dirname,out+"-"+tag+".png"),Buffer.from((await cmd("Page.captureScreenshot",{format:"png"})).data,"base64"));
  await cmd("Runtime.enable"); await cmd("Network.enable"); await resize(1440,900);
  await cmd("Page.navigate",{url:pathToFileURL(file).href});

  const waitFor=async(condition)=>{for(let i=0;i<180;i++){if(await evaluate(condition))return;await new Promise(r=>setTimeout(r,80))}throw Error("Timed out: "+condition)};
  const val=id=>'document.getElementById('+JSON.stringify(id)+')';
  const click=async id=>evaluate(val(id)+'.click()');
  const tab=name=>evaluate('document.querySelector("[data-panel='+name+']").click()');
  await waitFor(val('districtName')+'.textContent.length>0');
  await snap('desktop');
  for(const width of [320,375,720,900,1200,1440]){
    await resize(width,850);
    for(const p of ['ops','lab','archive']){
      await tab(p);assert(await evaluate("document.documentElement.scrollWidth <= innerWidth"),"Overflow "+width+p);
    }
    await tab('ops');if(width===375)await snap('mobile');
  }
  const audit=await evaluate('T.audit()');assert.equal(audit.failed,0);
  assert.equal(await evaluate("document.querySelectorAll('#districtTabs button').length"),6);
  await evaluate("document.querySelectorAll('#districtTabs button')[4].click();document.getElementById('action').value='pump';document.getElementById('action').dispatchEvent(new Event('change'))");
  await click('advance');assert.equal(await evaluate(val('clock')+'.textContent'),'01 / 72 h');
  await click('wait6');assert.equal(await evaluate(val('clock')+'.textContent'),'07 / 72 h');
  await click('advise');assert(await evaluate(val('advice')+'.textContent.length>8'));await click('useAdvice');
  const before=await evaluate("localStorage.getItem('tidal-atlas-v1')");
  await tab('lab');await click('compare');
  assert(await evaluate("document.querySelectorAll('#comparison tr').length>=6"));
  await click('forecast');assert(await evaluate(val('forecastResult')+'.textContent.includes("9 条")'));
  await click('plan');await waitFor('!'+val('adopt')+'.hidden');assert.equal(await evaluate("document.querySelectorAll('#planList li').length"),3);
  assert.equal(await evaluate("localStorage.getItem('tidal-atlas-v1')"),before);
  await snap('lab');await click('adopt');assert.equal(await evaluate(val('clock')+'.textContent'),'25 / 72 h');
  const metrics=await evaluate(val('metrics')+'.textContent');await cmd('Page.reload');await waitFor(val('clock')+'.textContent==="25 / 72 h"');
  assert.equal(await evaluate(val('metrics')+'.textContent'),metrics);
  for(let i=0;i<8;i++)await click('wait6');
  assert.equal(await evaluate(val('clock')+'.textContent'),'72 / 72 h');assert(await evaluate(val('advance')+'.disabled && !'+val('ending')+'.hidden'));
  await tab('archive');await click('export');
  for(let i=0;i<25&&!fs.readdirSync(downloads).some(f=>f.endsWith('.txt'));i++) await new Promise(r=>setTimeout(r,100));
  const report=fs.readFileSync(path.join(downloads,fs.readdirSync(downloads).find(f=>f.endsWith('.txt'))),'utf8');
  assert(report.includes('72')&&report.includes('逐时指令'));
  await click('newRun');assert.equal(await evaluate(val('setup')+'.open'),true);
  await evaluate("document.getElementById('seed').value='123';document.getElementById('scenario').value='gale';document.getElementById('setupForm').requestSubmit()");
  assert.equal(await evaluate(val('clock')+'.textContent'),'00 / 72 h');assert.equal(await evaluate(val('scenarioName')+'.textContent'),'长风断电');
  assert.deepEqual(errors,[]);assert.deepEqual(network,[]);
  console.log(JSON.stringify({audit:audit.passed,viewports:6,tabs:3,comparison:true,forecast:true,workerPlan:true,adoption:true,replayPersistence:true,finish:true,export:true,restart:true,errors,network}));
}
const timeout=setTimeout(()=>{proc.kill();process.exit(2)},120000);
run().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{clearTimeout(timeout);await send("Browser.close").catch(()=>{});proc.kill()});
