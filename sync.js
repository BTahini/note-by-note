/* Keeps songs in a PRIVATE GitHub repository so every device sees them. Newest change wins. */
"use strict";
const Sync=(()=>{
  const get=()=>{try{return JSON.parse(localStorage.getItem("sync"))||null}catch{return null}};
  const set=v=>{try{v?localStorage.setItem("sync",JSON.stringify(v)):localStorage.removeItem("sync")}catch{}};
  let running=null,again=false,timer=null,last="";
  const b64=text=>new Promise((ok,no)=>{const f=new FileReader();f.onload=()=>ok(f.result.slice(f.result.indexOf(",")+1));f.onerror=()=>no(f.error);f.readAsDataURL(new Blob([text]))});
  async function api(cfg,path,opts={},raw){
    const res=await fetch("https://api.github.com/repos/"+cfg.repo+path,{...opts,cache:"no-store",headers:{Authorization:"Bearer "+cfg.token,Accept:raw?"application/vnd.github.raw+json":"application/vnd.github+json"}});
    if(res.status===404&&!opts.method)return null;
    if(!res.ok)throw new Error(res.status===401?"GitHub refused the token":res.status===403?"the token isn't allowed to do that":"GitHub error "+res.status);
    return res.json()}
  async function check(cfg){
    const repo=await api(cfg,"");if(!repo)throw new Error("repository not found, or the token can't see it");
    if(!repo.private)throw new Error("that repository is public. Use a private one")}
  async function put(cfg,id,data,sha){
    const r=await api(cfg,"/contents/songs/"+id+".json",{method:"PUT",body:JSON.stringify({message:(data.deleted?"Delete ":"Save ")+(data.title||id),content:await b64(JSON.stringify(data)),sha})});
    return r.content.sha}
  async function pass(){
    const cfg=get();if(!cfg)return false;
    await check(cfg);
    const files=await api(cfg,"/contents/songs")||[],remote=new Map(files.filter(f=>/^s[a-z0-9]+\.json$/.test(f.name)).map(f=>[f.name.slice(0,-5),f.sha]));
    const local=new Map((await listSongs()).filter(s=>!s.demo).map(s=>[s.id,s]));
    cfg.seen=cfg.seen||{};cfg.gone=cfg.gone||{};let changed=false;
    const note=(id,sha,updated)=>{cfg.seen[id]={sha,updated};const c=get();if(c)set({...c,seen:cfg.seen})};
    for(const[id,sha]of remote){
      const mine=local.get(id),seen=cfg.seen[id];if(seen?.sha===sha)continue;
      const d=await api(cfg,"/contents/songs/"+id+".json",{},true);if(!d||d.id!==id)continue;
      const mineAt=mine?mine.updated||mine.created:cfg.gone[id]||0;
      if((d.updated||0)>mineAt){if(d.deleted){if(mine){await removeSong(mine,true);changed=true}}else{await unpackSong(d);changed=true}note(id,sha,d.updated)}
      else if((d.updated||0)===mineAt)note(id,sha,mineAt);
      else cfg.seen[id]={sha,updated:d.updated||0}}
    for(const s of(await listSongs()).filter(s=>!s.demo)){
      const at=s.updated||s.created;if(remote.has(s.id)&&cfg.seen[s.id]?.updated>=at)continue;
      note(s.id,await put(cfg,s.id,await packSong(s),remote.get(s.id)),at)}
    for(const[id,at]of Object.entries((get()||cfg).gone||{})){
      if(remote.has(id)&&!(cfg.seen[id]?.updated>=at))note(id,await put(cfg,id,{id,deleted:true,updated:at},remote.get(id)),at)}
    return changed}
  function now(){
    if(!get())return Promise.resolve(false);
    if(running){again=true;return running}
    last="Syncing…";draw();
    running=(async()=>{try{await ready;if(!db)throw new Error("this browser isn't letting the app save");const c=await pass();last="Synced "+new Date().toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"});return c}
      catch(e){last="Sync failed: "+(e.message||e);return false}
      finally{running=null;draw();if(again){again=false;later()}}})();
    return running}
  function later(){if(!get())return;clearTimeout(timer);timer=setTimeout(now,4000)}
  function removed(id){const c=get();if(!c)return;c.gone={...c.gone,[id]:Date.now()};set(c);later()}
  const draw=()=>{const e=$("syncstate");if(e)e.textContent=last};
  function panel(){
    const cfg=get();
    if(cfg)return h("div",{},h("p",{className:"mute"},"Songs sync with "+cfg.repo+"."),h("p",{className:"mute",id:"syncstate"},last),
      h("div",{className:"bar"},h("button",{textContent:"Sync now",onclick:async()=>{if(await now())home()}}),h("button",{textContent:"Turn off sync",onclick:()=>{set(null);last="";home()}})));
    const repo=h("input",{type:"text",placeholder:"yourname/note-by-note-library",autocapitalize:"off",spellcheck:false,"aria-label":"Private repository"});
    const token=h("input",{type:"password",placeholder:"GitHub token",autocomplete:"off","aria-label":"GitHub token",style:"width:100%;padding:10px;border-radius:10px;border:1px solid var(--line);background:var(--card)"});
    const msg=h("p",{className:"mute",role:"status"});
    return h("details",{},h("summary",{},"Set up sync across devices"),
      h("p",{className:"mute"},"1. On GitHub, create a new private repository, for example note-by-note-library, with “Add a README” ticked."),
      h("p",{className:"mute"},"2. In GitHub Settings → Developer settings → Fine-grained tokens, make a token for only that repository, with Contents: Read and write."),
      h("p",{className:"mute"},"3. Enter both here on each device. The token stays in this browser."),repo,h("p"),token,msg,
      h("div",{className:"bar"},h("button",{className:"primary",textContent:"Turn on sync",onclick:async()=>{
        const c={repo:repo.value.trim().replace(/^https:\/\/github\.com\//,"").replace(/\/+$/,""),token:token.value.trim()};
        if(!/^[\w.-]+\/[\w.-]+$/.test(c.repo)||!c.token){msg.textContent="Enter the repository as name/repository, and the token.";return}
        msg.textContent="Checking…";try{await check(c);set(c);await now();home()}catch(e){msg.textContent="Couldn't connect: "+e.message}}})))}
  return{now,later,removed,panel}
})();
