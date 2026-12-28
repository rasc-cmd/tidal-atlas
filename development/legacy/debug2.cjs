const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { pathToFileURL } = require("node:url");
const assert = require("node:assert/strict");
const preview = process.argv.includes("--preview");
const out = preview ? "preview" : "release";
const file=path.join(__dirname,process.argv.includes("--final")?"../../outputs/潮汐群岛.html":"expansion/preview.html");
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


  await new Promise(r=>setTimeout(r,800));console.log("runtime",errors);console.log(await evaluate("({state:document.readyState,title:document.title,eng:typeof T,exc:typeof T!=='undefined'&&typeof T.attachExpansion,hd:document.getElementById('districtName')?.textContent})"));await snap("debug");
}
run().catch(console.error).finally(async()=>{await send("Browser.close").catch(()=>{});proc.kill()});