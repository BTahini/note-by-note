/* "This is wrong": you point at a box, the app reads the line's picture again in several ways
   and takes the most common answer that you haven't already rejected. */
"use strict";

/* one entry per note or rest of a staff, keeping bar lines */
function splitStaff(st){
  const toks=st.text.match(/\[[^\]]*\]|\||[^\s\[\]|]+/g)||[],out=[];let n=0;
  for(const t of toks)out.push(t==="|"?{t}:{t,x:st.x?.[n],tag:st.tags?.[n++]||{}});
  return out}
function joinStaff(st,list){
  const notes=list.filter(e=>e.t!=="|");
  st.text=list.map(e=>e.t).join(" ");st.x=notes.map(e=>e.x);st.tags=notes.map(e=>e.tag||{})}
const nearest=(list,x,tol)=>list.filter(e=>e.t!=="|"&&Math.abs(e.x-x)<=tol).sort((a,b)=>Math.abs(a.x-x)-Math.abs(b.x-x))[0];
const sigOf=t=>t?parseLine(t).flat().map(p=>p.name+p.oct).join(" "):"";

async function readVariants(r,key){
  const bmp=await createImageBitmap(await rowBlob(r)),out=[];
  for(const[width,filter]of[[1600,"none"],[2200,"none"],[1200,"none"],[1900,"contrast(1.8)"],[1600,"brightness(.85)"],[1900,"none"],[2400,"none"]]){
    const k=width/bmp.width,c=canvas(width,Math.round(bmp.height*k)),g=c.getContext("2d",{willReadFrequently:true});
    g.fillStyle="#fff";g.fillRect(0,0,c.width,c.height);if("filter" in g)g.filter=filter;g.drawImage(bmp,0,0,c.width,c.height);
    try{const o=OMR.readLine(g.getImageData(0,0,c.width,c.height),{key});if(o.staves.length===r.staves.length)out.push(o)}catch(e){console.warn(e)}
    await new Promise(done=>setTimeout(done))}
  return out}

/* returns true when the box was changed */
async function rereadBox(s,i,x){
  const r=s.rows[i],tol=Math.max(r.tol||0,.012);
  if(!r.staves.every(st=>st.x))return false;
  const before=r.staves.map(st=>({clef:st.clef,text:st.text,x:st.x?.slice(),tags:st.tags?.slice()}));
  r.flags=r.flags||[];
  let flag=r.flags.find(f=>Math.abs(f.x-x)<=tol);if(!flag)r.flags.push(flag={x,rejected:[]});
  const lists=r.staves.map(splitStaff),now=lists.map(l=>sigOf(nearest(l,x,tol)?.t));
  flag.rejected.push(now.join("/"));
  const reads=await readVariants(r,s.key??r.key??null);
  /* each staff on its own: a reading that sees nothing there is not a reason to delete a note */
  const next=now.map((cur,k)=>{const votes={};
    reads.forEach(o=>{const e=nearest(splitStaff(o.staves[k]),x,tol*1.3),v=sigOf(e?.t);if(v&&v!==cur)(votes[v]=votes[v]||{n:0,t:e.t,x:e.x}).n++});
    const best=Object.entries(votes).filter(([v])=>!flag.rejected.some(z=>z.split("/")[k]===v)).sort((a,b)=>b[1].n-a[1].n)[0];
    /* first time, two readings must agree; once you have rejected an answer, one is enough to try */
    return best&&best[1].n>=(flag.rejected.length>1?1:2)?best[1]:null});
  if(!next.some(Boolean)){flag.unsure=true;await saveRow(s,i);return false}
  next.forEach((c,k)=>{if(!c)return;const list=lists[k],e=nearest(list,x,tol);
    if(e){e.t=c.t;e.tag={}}
    else{let at=list.findIndex(z=>z.t!=="|"&&z.x>x);if(at<0)at=list.length;list.splice(at,0,{t:c.t,x,tag:{}})}
    joinStaff(r.staves[k],list)});
  flag.unsure=false;flag.before=before;await saveRow(s,i);return true}

async function undoFlag(s,i,x){
  const r=s.rows[i],flag=(r.flags||[]).find(f=>Math.abs(f.x-x)<=Math.max(r.tol||0,.012));
  if(!flag?.before)return false;r.staves=flag.before;delete flag.before;flag.unsure=true;await saveRow(s,i);return true}

function flagBar(s,i,body,refill){
  const r=s.rows[i],msg=h("p",{className:"mute",role:"status"});
  (r.flags||[]).filter(f=>f.unsure).forEach(f=>body.querySelectorAll(".col").forEach(b=>{if(Math.abs(b._pos-f.x)<=Math.max(r.tol||0,.012))b.classList.add("unsure")}));
  const picked=()=>{const b=body.querySelector(".col.sel");if(!b||b._pos==null){msg.textContent="Tap the wrong box first, then this button.";return null}return b._pos};
  const after=(x,text)=>{refill();const b=[...body.querySelectorAll(".col")].find(b=>Math.abs(b._pos-x)<=.012);b?.classList.add("sel");const p=body.querySelector(".flagmsg");if(p)p.textContent=text};
  msg.classList.add("flagmsg");
  return h("div",{},h("div",{className:"bar"},
    h("button",{textContent:"⚑ This box is wrong",onclick:async e=>{const x=picked();if(x==null)return;e.target.disabled=true;msg.textContent="Reading that spot again…";
      try{const changed=await rereadBox(s,i,x);after(x,changed?"Changed. Check it against the sheet; tap the button again if it's still wrong.":"I couldn't find a better reading. The box is marked as unsure.")}
      catch(err){msg.textContent="Couldn't read it again: "+(err.message||err);e.target.disabled=false}}}),
    (r.flags||[]).some(f=>f.before)?h("button",{textContent:"Undo change",onclick:async()=>{const x=picked();if(x==null)return;if(await undoFlag(s,i,x))after(x,"Put back.");else msg.textContent="That box wasn't changed."}}):null),msg)}
