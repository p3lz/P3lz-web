/* P3LZ SYNC for the web: stands in for the Android app's Native bridge.
   Projects, audio and mouth images are kept in this browser (IndexedDB). Nothing is uploaded anywhere.
   Speech recognition uses vosk-browser with a model file hosted next to the site (see README). */
(function(){
"use strict";
window.P3LZ_WEB=true;
const MODEL_URL="model/model.tar.gz";          // put the speech model here (see README.txt)
const DICT_URL="cmu.dict";                     // pronunciation dictionary, shipped with the site
const origFetch=window.fetch.bind(window);

const cache={projects:{},mouths:{},mouthUrl:{},stamp:{},custom:"{}",prefs:{}};
let db=null;
function open(){return new Promise((res,rej)=>{const r=indexedDB.open("p3lz-sync",1);
 r.onupgradeneeded=()=>{const d=r.result;["projects","audio","mouths","kv"].forEach(n=>d.createObjectStore(n))};
 r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})}
const tx=(store,mode,fn)=>new Promise((res,rej)=>{const t=db.transaction(store,mode),s=t.objectStore(store),r=fn(s);t.oncomplete=()=>res(r&&r.result);t.onerror=()=>rej(t.error);t.onabort=()=>rej(t.error)});
const put=(store,key,val)=>tx(store,"readwrite",s=>s.put(val,key)).catch(()=>{});
const del=(store,key)=>tx(store,"readwrite",s=>s.delete(key)).catch(()=>{});
const getAll=store=>new Promise((res,rej)=>{const out={},t=db.transaction(store,"readonly"),c=t.objectStore(store).openCursor();c.onsuccess=()=>{const k=c.result;if(k){out[k.key]=k.value;k.continue()}else res(out)};c.onerror=()=>rej(c.error)});
const getOne=(store,key)=>new Promise((res,rej)=>{const t=db.transaction(store,"readonly"),r=t.objectStore(store).get(key);r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});

function setMouth(n,blob){
 if(cache.mouthUrl[n])URL.revokeObjectURL(cache.mouthUrl[n]);
 cache.mouths[n]=blob;cache.mouthUrl[n]=URL.createObjectURL(blob);cache.stamp[n]=Date.now();
}
const safeId=id=>/^[A-Za-z0-9_-]{1,40}$/.test(id||"");

// a file chooser that works like the phone's picker
function choose(accept,many,fn){
 const i=document.createElement("input");i.type="file";i.accept=accept;i.multiple=!!many;i.style.display="none";
 i.onchange=()=>{const files=[...i.files];i.remove();if(files.length)fn(files)};
 document.body.append(i);i.click();
}
const fail=text=>window.onError&&window.onError(text);

/* ---- speech ---- */
let modelPromise=null,voskLoaded=null;
function loadVosk(){
 if(window.Vosk)return Promise.resolve();
 return voskLoaded||(voskLoaded=new Promise((res,rej)=>{const s=document.createElement("script");s.src="vendor/vosk.js";s.onload=res;s.onerror=()=>rej(new Error("The speech engine file (vendor/vosk.js) is missing from the site."));document.head.append(s)}));
}
async function haveModel(){try{const r=await origFetch(MODEL_URL,{method:"HEAD"});return r.ok}catch(e){return false}}
function getModel(){
 if(!modelPromise)modelPromise=(async()=>{await loadVosk();return await Vosk.createModel(MODEL_URL)})().catch(e=>{modelPromise=null;throw e});
 return modelPromise;
}
function pcmFromBase64(b64){
 const bin=atob(b64),n=bin.length>>1,out=new Float32Array(n);
 for(let i=0;i<n;i++){let v=bin.charCodeAt(i*2)|bin.charCodeAt(i*2+1)<<8;if(v>=32768)v-=65536;out[i]=v/32768}
 return out;
}
async function transcribe(samples,grammar){
 const model=await getModel();
 let rec;try{rec=grammar?new model.KaldiRecognizer(16000,grammar):new model.KaldiRecognizer(16000)}catch(e){rec=new model.KaldiRecognizer(16000)}
 rec.setWords(true);
 const words=[];let last=Date.now();
 rec.on("result",m=>{last=Date.now();const list=m.result&&m.result.result;if(list)list.forEach(w=>{if(w.word!=="[unk]")words.push({word:w.word,start:w.start,end:w.end,conf:w.conf})})});
 rec.on("error",m=>{last=Date.now()});
 const step=16000*4;
 for(let at=0;at<samples.length;at+=step){rec.acceptWaveformFloat(samples.subarray(at,Math.min(samples.length,at+step)),16000);await new Promise(r=>setTimeout(r,0))}
 rec.retrieveFinalResult();
 // results arrive from a worker with no "finished" signal, so wait until they stop coming
 const started=Date.now(),cap=30000+samples.length/16000*2000;
 await new Promise(res=>{(function check(){if(Date.now()-last>3500||Date.now()-started>cap)res();else setTimeout(check,250)})()});
 try{rec.remove()}catch(e){}
 words.sort((a,b)=>a.start-b.start);
 return words;
}

const Native={
 noSpeech:false,
 listProjects:()=>JSON.stringify(Object.values(cache.projects).map(p=>({id:p.id,name:p.name,updated:p.updated}))),
 readProject:id=>cache.projects[id]?JSON.stringify(cache.projects[id]):"",
 writeProject(id,json){if(!safeId(id))return false;try{const p=JSON.parse(json);cache.projects[id]=p;put("projects",id,p);return true}catch(e){return false}},
 deleteProject(id){delete cache.projects[id];del("projects",id);del("audio",id)},
 customDict:()=>cache.custom,
 saveCustomDict(j){cache.custom=j;put("kv","custom",j)},
 scrubSound:()=>cache.prefs.scrub!=="off",
 setScrubSound(on){cache.prefs.scrub=on?"on":"off";put("kv","prefs",cache.prefs)},
 getPref:k=>cache.prefs["p_"+k]||"",
 setPref(k,v){cache.prefs["p_"+k]=v;put("kv","prefs",cache.prefs)},
 mouthSlots:()=>JSON.stringify(cache.stamp),
 mouthURL:n=>cache.mouthUrl[n]||null,
 removeMouth(n){if(cache.mouthUrl[n])URL.revokeObjectURL(cache.mouthUrl[n]);delete cache.mouths[n];delete cache.mouthUrl[n];delete cache.stamp[n];del("mouths",n)},
 pickAudio(id){choose("audio/*,.wav,.mp3,.m4a,.ogg,.aac,.flac",false,async([f])=>{
  if(f.size>200e6)return fail("That file is too large.");
  try{await put("audio",id,await f.arrayBuffer());window.onAudio&&window.onAudio(id,f.name)}catch(e){fail("The audio could not be saved. Your browser may be out of storage.")}})},
 pickScript(){choose("text/*,.txt,.srt,.md",false,async([f])=>{if(f.size>200000)return fail("That file is too large.");window.onScript&&window.onScript(await f.text())})},
 pickMouth(n){choose("image/*",false,async([f])=>{
  if(f.size>15e6)return fail("That file is too large.");
  try{await createImageBitmap(f)}catch(e){return fail("That file is not an image.")}
  setMouth(n,f);await put("mouths",n,f);window.onMouths&&window.onMouths("")})},
 pickMouthSet(){choose("image/*",true,async files=>{
  let added=0;
  for(const f of files){const m=/^(\d{1,2})(?!\d)/.exec(f.name);if(!m)continue;const n=+m[1];if(n<1||n>12)continue;
   try{await createImageBitmap(f)}catch(e){continue}setMouth(n,f);await put("mouths",n,f);added++}
  window.onMouths&&window.onMouths(`Added ${added} of ${files.length} files. File names must start with a number from 1 to 12.`)})},
 saveText(name,text){
  const blob=new Blob([text],{type:"text/plain;charset=utf-8"}),a=document.createElement("a");
  a.href=URL.createObjectURL(blob);a.download=name.replace(/[\\/:*?"<>|]+/g,"_");document.body.append(a);a.click();
  setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1000);
 },
 recognize(job,b64,grammar){
  (async()=>{
   if(!(await haveModel())){Native.noSpeech=true;window.onRecognized(job,"[]");return}
   Native.noSpeech=false;
   try{window.onRecognized(job,JSON.stringify(await transcribe(pcmFromBase64(b64),grammar)))}
   catch(e){window.onRecognizeError(job,String(e&&e.message||e))}
  })();
 }
};
window.Native=Native;

// the page asks for audio and the dictionary by URL; answer from the browser's own storage
window.fetch=function(input,init){
 const url=typeof input==="string"?input:input.url;
 if(/^audio\//.test(url)){
  const id=url.slice(6).split("?")[0];
  return getOne("audio",id).then(buf=>buf?new Response(buf.slice(0),{status:200,headers:{"Content-Type":"application/octet-stream"}}):new Response("",{status:404}));
 }
 if(/^dict(\?|$)/.test(url))return origFetch(DICT_URL,init);
 return origFetch(input,init);
};

// the page starts once everything is loaded from storage, because the app reads it synchronously
window.nativeReady=(async()=>{
 try{
  db=await open();
  Object.assign(cache.projects,await getAll("projects"));
  const kv=await getAll("kv");if(kv.custom)cache.custom=kv.custom;if(kv.prefs)cache.prefs=kv.prefs;
  const m=await getAll("mouths");Object.keys(m).forEach(n=>setMouth(+n,m[n]));
  if(navigator.storage&&navigator.storage.persist)navigator.storage.persist().catch(()=>{});
 }catch(e){
  // private windows can refuse storage; the tool still works for this visit
  console.warn("Storage unavailable, projects will not be kept:",e);
  db={transaction(){throw new Error("no storage")}};
 }
})();
})();
