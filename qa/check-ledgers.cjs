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
  let metrics=0;
  for(let i=0;i<20;i++){
    await tab('contracts');await evalJS("document.querySelectorAll('#contractIndex button')["+i+"].click()");await click('launchMission');
    await evalJS("document.getElementById('islandLedger').open=true");
    await waitFor("document.querySelectorAll('.ledger-row').length===6");
    const n=await evalJS("document.getElementById('ledgerField').options.length");assert(n>=1,'missing ledger '+i);metrics+=n;
    for(let j=0;j<n;j++)await evalJS("document.getElementById('ledgerField').selectedIndex="+j+";document.getElementById('ledgerField').dispatchEvent(new Event('change'));if([...document.querySelectorAll('.ledger-row b')].some(b=>isNaN(Number(b.textContent.replaceAll(',','')))))throw Error('invalid district data')");
    await resize(320,750);assert(await evalJS("document.documentElement.scrollWidth<=innerWidth"),'mission view overflow '+i);await resize(1200,820);
  }
  await tab('contracts');await evalJS("document.getElementById('pairAtlas').open=true");await resize(320,750);assert(await evalJS("document.documentElement.scrollWidth<=innerWidth"));
  assert.deepEqual(errors,[]);assert.deepEqual(network,[]);
  console.log(JSON.stringify({missions:20,validatedDistrictBreakdowns:metrics,smallViewport:true}));
}
const timeout=setTimeout(()=>{proc.kill();process.exit(2)},100000);
run().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{
  clearTimeout(timeout);
  await Promise.race([send("Browser.close").catch(()=>{}),new Promise(resolve=>setTimeout(resolve,1500))]);
  proc.kill();
  for(const stream of proc.stdio)stream?.destroy();
});
