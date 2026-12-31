/* P3LZ SYNC core: script, sounds, matching and timeline editing. No screen code here. */
(function(root){
"use strict";
const SLOTS=[null,
["Closed","Silence"],["M","M, B, P"],["Teeth","S, Z, SH, CH, T, D, K, G, Y, J"],["F","F, V"],
["Ah small","AH, long I"],["Ah wide","AH, long I"],["Ee tall","EE, UH, EN, N"],["Ee flat","EE, UH, EN, N"],
["Oh","OH"],["Woo large","OO, U, W, R"],["Woo small","OO, U, W, R"],["L","L, TH"]];
// groups with two sizes list [louder, quieter]
const GROUP={M:[2,2],TEETH:[3,3],F:[4,4],AH:[6,5],EE:[7,8],OH:[9,9],WOO:[10,11],L:[12,12]};
const PHONE={AA:["AH"],AE:["AH"],AY:["AH"],AW:["AH","WOO"],AH:["EE"],EH:["EE"],EY:["EE"],IH:["EE"],IY:["EE"],
AO:["OH"],OW:["OH"],OY:["OH","EE"],UH:["WOO"],UW:["WOO"],ER:["WOO"],W:["WOO"],R:["WOO"],
M:["M"],B:["M"],P:["M"],F:["F"],V:["F"],L:["L"],TH:["L"],DH:["L"],N:["EE"],NG:["EE"],
S:["TEETH"],Z:["TEETH"],SH:["TEETH"],ZH:["TEETH"],CH:["TEETH"],JH:["TEETH"],T:["TEETH"],D:["TEETH"],K:["TEETH"],G:["TEETH"],Y:["TEETH"]};
const VOWEL=new Set("AA AE AY AW AH EH EY IH IY AO OW OY UH UW ER".split(" "));
const MIN=0.04;

function parseDict(text){
 const map=new Map();
 for(let line of text.split("\n")){
  const hash=line.indexOf("#");if(hash>=0)line=line.slice(0,hash);
  const p=line.trim().split(/\s+/);if(p.length<2||p[0].endsWith(")"))continue;
  map.set(p[0],p.slice(1).map(x=>x.replace(/[0-9]/g,"")));
 }
 return map;
}
const ONES="zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const TENS=["","","twenty","thirty","forty","fifty","sixty","seventy","eighty","ninety"];
function numberWords(n){
 if(n<20)return[ONES[n]];
 if(n<100)return[TENS[n/10|0]].concat(n%10?[ONES[n%10]]:[]);
 if(n<1000)return[ONES[n/100|0],"hundred"].concat(n%100?numberWords(n%100):[]);
 return numberWords(n/1000|0).concat("thousand",n%1000?numberWords(n%1000):[]);
}
const normal=s=>s.toLowerCase().replace(/[‘’]/g,"'").replace(/[^a-z']/g,"").replace(/^'+|'+$/g,"");
function tokenize(script){
 const out=[];
 for(const raw of script.replace(/[—–-]/g," ").split(/\s+/)){
  const digits=raw.replace(/^[^0-9a-z]+|[^0-9a-z]+$/gi,"");
  if(/^\d{1,6}$/.test(digits)){numberWords(+digits).forEach(w=>out.push({text:w,norm:w}));continue}
  const n=normal(raw);if(n)out.push({text:raw,norm:n});
 }
 return out;
}
// spelling-based fallback for words the dictionary does not know
function guessPhones(word){
 let w=word.replace(/'/g,"");
 const pairs={tch:"CH",igh:"AY",sh:"SH",ch:"CH",th:"TH",ph:"F",wh:"W",ck:"K",ng:"NG",qu:"K W",oo:"UW",ee:"IY",ea:"IY",ai:"EY",ay:"EY",oa:"OW",ow:"OW",ou:"AW",oi:"OY",oy:"OY",er:"ER",ir:"ER",ur:"ER",ar:"AA R",or:"AO R"};
 const single={a:"AE",b:"B",c:"K",d:"D",e:"EH",f:"F",g:"G",h:"HH",i:"IH",j:"JH",k:"K",l:"L",m:"M",n:"N",o:"AA",p:"P",q:"K",r:"R",s:"S",t:"T",u:"AH",v:"V",w:"W",x:"K S",y:"IY",z:"Z"};
 if(w.length>3&&w.endsWith("e")&&!w.endsWith("ee"))w=w.slice(0,-1);
 const out=[];
 for(let i=0;i<w.length;){
  const three=w.slice(i,i+3),two=w.slice(i,i+2);let hit,len;
  if(pairs[three]){hit=pairs[three];len=3}else if(pairs[two]){hit=pairs[two];len=2}
  else{const c=w[i];hit=c==="c"&&/[eiy]/.test(w[i+1]||"")?"S":c==="y"&&i===0?"Y":single[c];len=1;if(w[i+1]===c&&!/[aeiou]/.test(c))len=2}
  if(hit)out.push(...hit.split(" "));i+=len;
 }
 return out;
}
function pronounce(norm,dict,custom){
 if(custom&&custom[norm])return{poses:custom[norm].slice(),phones:[],guessed:false};
 let p=dict.get(norm);
 if(!p&&norm.endsWith("'s")&&dict.get(norm.slice(0,-2)))p=dict.get(norm.slice(0,-2)).concat("Z");
 if(!p&&norm.endsWith("in'")===false&&dict.get(norm.replace(/'/g,"")))p=dict.get(norm.replace(/'/g,""));
 if(p)return{phones:p,guessed:false};
 return{phones:guessPhones(norm),guessed:true};
}
const groupOfSlot=n=>Object.keys(GROUP).find(g=>GROUP[g].includes(n));
function units(pr){
 if(pr.poses)return pr.poses.map(n=>({slot:n,w:[5,6,7,8,9,10,11].includes(n)?2:1,rank:3}));
 const out=[];
 pr.phones.forEach(ph=>{
  const groups=PHONE[ph];if(!groups)return; // H takes the shape of the vowel that follows
  groups.forEach((g,k)=>{
   const w=VOWEL.has(ph)?(groups.length>1?(k?0.8:1.4):2):ph==="N"||ph==="NG"?0.8:1;
   // higher rank survives when a short word has more sounds than frames
   const rank=g==="M"||g==="F"?5:VOWEL.has(ph)&&!k?4:g==="WOO"||g==="L"?3:ph==="N"||ph==="NG"?1:2;
   const last=out[out.length-1];
   if(last&&last.g===g){last.w+=w*0.6;last.rank=Math.max(last.rank,rank)}else out.push({g,w,rank});
  });
 });
 return out;
}
const weightOf=pr=>Math.max(1,units(pr).reduce((a,u)=>a+u.w,0));
// whole-frame mouths: every mouth gets at least one frame, and the boundaries land exactly on frames
function mouthsFor(s,e,pr,fps,loud){
 let u=units(pr);if(!u.length)u=[{g:"EE",w:1,rank:1}];
 const frames=Math.max(1,Math.round((e-s)*fps));
 while(u.length>frames){let drop=0;u.forEach((x,i)=>{if(x.rank<u[drop].rank||(x.rank===u[drop].rank&&x.w<u[drop].w))drop=i});u.splice(drop,1)}
 const total=u.reduce((a,x)=>a+x.w,0),edge=[0];let run=0;
 u.forEach((x,i)=>{run+=x.w;edge.push(i===u.length-1?frames:Math.round(run/total*frames))});
 for(let i=1;i<edge.length;i++)edge[i]=Math.max(edge[i],edge[i-1]+1);
 for(let i=edge.length-1;i>=1;i--)edge[i]=Math.min(edge[i],frames-(edge.length-1-i));
 return u.map((x,i)=>{
  const a=edge[i],b=edge[i+1],slot=x.slot||GROUP[x.g][loud&&!loud(s+a/fps,s+b/fps)?1:0];
  return{p:slot,a:a/frames,b:b/frames};
 });
}
// put the mouths of one word on whole frames (positions inside a word are fractions of it)
function snapMouths(w,fps){
 if(!w.mouths||!w.mouths.length)return;
 const n=Math.max(1,Math.round((w.e-w.s)*fps)),out=[];let at=0;
 for(const m of w.mouths){const a=Math.max(at,Math.round(m.a*n)),b=Math.min(n,Math.round(m.b*n));if(b>a){out.push({p:m.p,a,b});at=b}}
 if(!out.length)out.push({p:w.mouths[0].p,a:0,b:n});
 w.mouths=out.map(m=>({p:m.p,a:m.a/n,b:m.b/n}));
}
// words onto whole frames, in order, never overlapping, at least one frame long, inside the recording
function frameLock(words,fps,duration){
 const total=Math.max(1,Math.ceil(duration*fps-1e-6));let prev=0;
 const fr=words.map(w=>{let s=Math.round(w.s*fps),e=Math.round(w.e*fps);s=Math.max(s,prev);e=Math.max(e,s+1);prev=e;return[s,e]});
 let limit=total;
 for(let i=fr.length-1;i>=0;i--){let[s,e]=fr[i];e=Math.min(e,limit);s=Math.max(0,Math.min(s,e-1));fr[i]=[s,e];limit=s}
 words.forEach((w,i)=>{w.s=fr[i][0]/fps;w.e=fr[i][1]/fps;snapMouths(w,fps)});
 return words;
}
/* audio analysis */
function loudness(samples,rate){
 const size=Math.round(rate/100),out=new Float32Array(Math.ceil(samples.length/size));
 for(let i=0;i<out.length;i++){let sum=0,n=0;for(let j=i*size;j<Math.min(samples.length,(i+1)*size);j++){sum+=samples[j]*samples[j];n++}out[i]=Math.sqrt(sum/(n||1))}
 return out;
}
function voiced(levels){
 const sorted=Array.from(levels).sort((a,b)=>a-b),at=q=>sorted[Math.min(sorted.length-1,Math.floor(q*sorted.length))]||0;
 const peak=at(0.97),floor=at(0.1),limit=Math.max(peak*0.08,Math.min(floor*3,peak*0.35),0.002);
 const segs=[];
 levels.forEach((v,i)=>{if(v<limit)return;const s=i/100,e=(i+1)/100,last=segs[segs.length-1];if(last&&s-last[1]<0.15)last[1]=e;else segs.push([s,e])});
 return segs.filter(x=>x[1]-x[0]>=0.05);
}
function loudTest(levels){
 const spoken=Array.from(levels).filter(v=>v>0.01).sort((a,b)=>a-b),mid=spoken[spoken.length>>1]||0.01;
 return(s,e)=>{let sum=0,n=0;for(let i=Math.floor(s*100);i<Math.max(Math.floor(s*100)+1,Math.ceil(e*100));i++){sum+=levels[i]||0;n++}return sum/n>=mid};
}
/* line up the script with what the recogniser heard */
function align(tokens,heard){
 const n=tokens.length,m=heard.length,score=[],step=[];
 for(let i=0;i<=n;i++){score.push(new Float64Array(m+1));step.push(new Uint8Array(m+1));if(i){score[i][0]=-i;step[i][0]=1}}
 for(let j=1;j<=m;j++){score[0][j]=-j;step[0][j]=2}
 for(let i=1;i<=n;i++)for(let j=1;j<=m;j++){
  const same=tokens[i-1].norm===normal(heard[j-1].word);
  let best=score[i-1][j-1]+(same?3:-2),how=0;
  if(score[i-1][j]-1>best){best=score[i-1][j]-1;how=1}
  if(score[i][j-1]-1>best){best=score[i][j-1]-1;how=2}
  score[i][j]=best;step[i][j]=how;
 }
 const out=new Array(n).fill(null);
 for(let i=n,j=m;i>0||j>0;){const h=step[i][j];if(h===0){if(tokens[i-1].norm===normal(heard[j-1].word))out[i-1]=heard[j-1];i--;j--}else if(h===1)i--;else j--}
 return out;
}
// spread words with no heard time across the speech found in a gap
function spread(weights,from,to,speech){
 let parts=speech.map(([s,e])=>[Math.max(s,from),Math.min(e,to)]).filter(p=>p[1]-p[0]>0.03);
 if(parts.reduce((a,p)=>a+p[1]-p[0],0)<weights.length*0.1)parts=[[from,to]];
 const length=parts.reduce((a,p)=>a+p[1]-p[0],0),total=weights.reduce((a,b)=>a+b,0);
 const real=(x,end)=>{for(const p of parts){const d=p[1]-p[0];if(x<d-1e-9||(end&&x<=d+1e-9))return p[0]+x;x-=d}return parts[parts.length-1][1]};
 let done=0;
 return weights.map(w=>{
  const a=done/total*length;done+=w;const b=done/total*length;let s=real(a,false),e=real(b,true);
  // a word cannot straddle a pause: keep the side holding most of it
  for(let k=0;k<parts.length-1;k++){const end=parts[k][1],next=parts[k+1][0];if(s<end&&e>next){if(end-s>=e-next)e=end;else s=next}}
  return[s,Math.max(s,e)];
 });
}
function place(list,speech,duration){
 // list items: {fixed:[s,e]|null, weight}
 const times=list.map(x=>x.fixed?x.fixed.slice():null);
 for(let i=0;i<list.length;){
  if(times[i]){i++;continue}
  let j=i;while(j<list.length&&!times[j])j++;
  let from=i?times[i-1][1]:0,to=j<list.length?times[j][0]:duration;
  const need=(j-i)*0.08;
  if(to-from<need){ // borrow room from neighbours that were not locked
   if(i&&!list[i-1].locked){const take=Math.min(need-(to-from),(times[i-1][1]-times[i-1][0])/2);from-=take;times[i-1][1]=from}
   if(to-from<need&&j<list.length&&!list[j].locked){const take=Math.min(need-(to-from),(times[j][1]-times[j][0])/2);to+=take;times[j][0]=to}
  }
  spread(list.slice(i,j).map(x=>x.weight),from,Math.max(from,to),speech).forEach((t,k)=>times[i+k]=t);
  i=j;
 }
 return times;
}
function lcs(tokens,kept){
 const n=tokens.length,m=kept.length,d=Array.from({length:n+1},()=>new Int32Array(m+1));
 for(let i=n-1;i>=0;i--)for(let j=m-1;j>=0;j--)d[i][j]=tokens[i].norm===kept[j].norm?1+d[i+1][j+1]:Math.max(d[i+1][j],d[i][j+1]);
 const pairs=new Map(),used=new Set();
 for(let i=0,j=0;i<n&&j<m;){if(tokens[i].norm===kept[j].norm&&d[i][j]===1+d[i+1][j+1]){pairs.set(i,kept[j]);used.add(kept[j]);i++;j++}else if(d[i+1][j]>=d[i][j+1])i++;else j++}
 return{pairs,used};
}
let serial=0;
const newId=()=>"w"+Date.now().toString(36)+(serial++).toString(36);
function match(o){
 const tokens=tokenize(o.script),locked=(o.words||[]).filter(w=>w.locked).sort((a,b)=>a.s-b.s);
 const{pairs,used}=lcs(tokens,locked),heard=align(tokens,o.heard||[]),speech=voiced(o.levels),loud=loudTest(o.levels);
 const prons=tokens.map(t=>pronounce(t.norm,o.dict,o.custom));
 let floor=0;
 const list=tokens.map((t,i)=>{
  const keep=pairs.get(i);
  if(keep){floor=keep.e;return{fixed:[keep.s,keep.e],locked:true,keep,weight:weightOf(prons[i])}}
  let ceiling=o.duration;for(let k=i+1;k<tokens.length;k++)if(pairs.get(k)){ceiling=pairs.get(k).s;break}
  const h=heard[i];
  if(h){const s=Math.max(floor,h.start),e=Math.min(ceiling,h.end,o.duration);if(e-s>=MIN){floor=e;return{fixed:[s,e],conf:h.conf,weight:weightOf(prons[i])}}}
  return{fixed:null,weight:weightOf(prons[i])};
 });
 const times=place(list,speech,o.duration);
 const fresh=new Map();
 let words=tokens.map((t,i)=>{
  if(list[i].keep)return list[i].keep;
  let[s,e]=times[i];e=Math.max(e,s+MIN);
  const unsure=!list[i].fixed||list[i].conf<0.6;
  const w={id:newId(),text:t.text,norm:t.norm,s,e,locked:false,unsure,guessed:prons[i].guessed,mouths:[]};fresh.set(w,prons[i]);return w;
 });
 // locked words that are no longer in the script are still kept
 const orphans=locked.filter(w=>!used.has(w));
 orphans.forEach(w=>{words=words.filter(x=>x.locked||x.e<=w.s||x.s>=w.e);words.push(w)});
 words.sort((a,b)=>a.s-b.s);
 settle(words,o.duration);
 if(o.fps){frameLock(words,o.fps,o.duration);words.forEach(w=>{const pr=fresh.get(w);if(pr)w.mouths=mouthsFor(w.s,w.e,pr,o.fps,loud)})}
 return words;
}
// locked words never move; everything else is fitted into the room between them
function settle(words,duration){
 let from=0;
 while(from<words.length){
  if(words[from].locked){from++;continue}
  let to=from;while(to<words.length&&!words[to].locked)to++;
  const lo=from?words[from-1].e:0,hi=Math.max(lo,to<words.length?words[to].s:duration),n=to-from,min=Math.min(MIN,(hi-lo)/n);
  let cursor=lo;
  for(let k=0;k<n;k++){const w=words[from+k];w.s=clamp(w.s,cursor,Math.max(cursor,hi-min*(n-k)));w.e=clamp(w.e,w.s+min,Math.max(w.s+min,hi-min*(n-k-1)));if(w.e-w.s<MIN-1e-6)w.unsure=true;cursor=w.e}
  from=to;
 }
 return words;
}
/* reading and editing the timeline */
function poseAt(words,t){
 for(const w of words)if(t>=w.s&&t<w.e){const f=(t-w.s)/(w.e-w.s);for(const m of w.mouths)if(f>=m.a&&f<m.b)return m.p;return 1}
 return 1;
}
const poseForFrame=(words,frame,fps)=>poseAt(words,(frame+0.5)/fps);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function bounds(words,i,duration){return[i?words[i-1].e:0,i<words.length-1?words[i+1].s:duration]}
function moveWord(words,i,start,duration){const w=words[i],[lo,hi]=bounds(words,i,duration),len=w.e-w.s;w.s=clamp(start,lo,Math.max(lo,hi-len));w.e=w.s+len}
function resizeWord(words,i,edge,t,duration,min){const w=words[i],[lo,hi]=bounds(words,i,duration),m=min||MIN;if(edge<0)w.s=clamp(t,lo,w.e-m);else w.e=clamp(t,w.s+m,hi)}
const near=(a,b)=>Math.abs(a-b)<1e-6;
// mouth positions are fractions of their word, so they follow it when it moves or stretches
function resizeMouth(w,j,edge,f,min){
 const ms=w.mouths,m=ms[j],other=ms[j+edge];
 if(edge<0){const joined=other&&near(other.b,m.a);const lo=joined?other.a+min:other?other.b:0;m.a=clamp(f,lo,m.b-min);if(joined)other.b=m.a}
 else{const joined=other&&near(other.a,m.b);const hi=joined?other.b-min:other?other.a:1;m.b=clamp(f,m.a+min,hi);if(joined)other.a=m.b}
}
function moveMouth(w,j,a,min){
 const ms=w.mouths,m=ms[j],prev=ms[j-1],next=ms[j+1],len=m.b-m.a;
 const pj=prev&&near(prev.b,m.a),nj=next&&near(next.a,m.b);
 const lo=prev?(pj?prev.a+min:prev.b):0,hi=next?(nj?next.b-min:next.a):1;
 m.a=clamp(a,lo,Math.max(lo,hi-len));m.b=m.a+len;if(pj)prev.b=m.a;if(nj)next.a=m.b;
}
function splitMouth(w,j,f){const m=w.mouths[j],cut=f>m.a&&f<m.b?f:(m.a+m.b)/2;w.mouths.splice(j+1,0,{p:m.p,a:cut,b:m.b});m.b=cut}
function removeMouth(w,j){const m=w.mouths[j],p=w.mouths[j-1],n=w.mouths[j+1];if(p&&near(p.b,m.a))p.b=m.b;else if(n&&near(n.a,m.b))n.a=m.a;w.mouths.splice(j,1)}
// after a word's edges move, mouths keep their own frames: the first one stretches with the start, the last with the end
function reframeMouths(w,os,oe,fps){
 if(!w.mouths.length)return;
 const osf=Math.round(os*fps),oef=Math.round(oe*fps),on=Math.max(1,oef-osf),sf=Math.round(w.s*fps),ef=Math.round(w.e*fps),out=[];
 const last=w.mouths.length-1;
 w.mouths.forEach((m,i)=>{
  let a=osf+Math.round(m.a*on),b=osf+Math.round(m.b*on);
  if(i===0&&a<=osf)a=sf;if(i===last&&b>=oef)b=ef;
  a=Math.max(a,sf);b=Math.min(b,ef);
  if(out.length)a=Math.max(a,out[out.length-1].b);
  if(b>a)out.push({p:m.p,a,b});
 });
 const n=Math.max(1,ef-sf);
 if(!out.length)out.push({p:w.mouths[0].p,a:sf,b:ef});
 w.mouths=out.map(m=>({p:m.p,a:(m.a-sf)/n,b:(m.b-sf)/n}));
}
// a list of poses spread evenly over n whole frames (extra poses are dropped when there are not enough frames)
function evenMouths(seq,n){
 n=Math.max(1,n);const list=seq.slice(0,n),edge=list.map((_,i)=>Math.round(i*n/list.length));edge.push(n);
 return list.map((p,i)=>({p,a:edge[i]/n,b:edge[i+1]/n}));
}
function gapAt(words,t,duration){let lo=0;for(let i=0;i<words.length;i++){const w=words[i];if(t<w.s)return{i,lo,hi:w.s};if(t<w.e)return null;lo=w.e}return{i:words.length,lo,hi:duration}}

const api={reframeMouths,evenMouths,snapMouths,frameLock,SLOTS,parseDict,tokenize,guessPhones,pronounce,mouthsFor,loudness,voiced,loudTest,align,match,poseAt,poseForFrame,moveWord,resizeWord,resizeMouth,moveMouth,splitMouth,removeMouth,gapAt,normal,newId,groupOfSlot,MIN};
if(typeof module!=="undefined")module.exports=api;else root.Core=api;
})(this);
