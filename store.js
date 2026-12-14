/* Songs and pictures are kept in this browser (IndexedDB). Nothing is uploaded. */
"use strict";
async function openStore(){
  const idb=await new Promise((ok,no)=>{const q=indexedDB.open("note-by-note",1);
    q.onupgradeneeded=()=>{q.result.createObjectStore("docs");q.result.createObjectStore("files")};
    q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error)});
  const run=(name,mode,fn)=>new Promise((ok,no)=>{const t=idb.transaction(name,mode),q=fn(t.objectStore(name));
    t.oncomplete=()=>ok(q.result);t.onerror=t.onabort=()=>no(t.error)});
  const collection=path=>({
    async get(){const range=IDBKeyRange.bound(path+"/",path+"/￿");
      const keys=await run("docs","readonly",s=>s.getAllKeys(range)),values=await run("docs","readonly",s=>s.getAll(range));
      return{docs:keys.map((k,i)=>({id:k.slice(path.length+1),data:()=>values[i]}))}},
    doc:id=>({set:v=>run("docs","readwrite",s=>s.put(v,path+"/"+id)),delete:()=>run("docs","readwrite",s=>s.delete(path+"/"+id))})});
  /* pictures are stored as raw bytes: older Safari versions can't always store Blobs */
  const assets={
    async upload(blob){const id="f"+Date.now().toString(36)+Math.random().toString(36).slice(2,8),bytes=await blob.arrayBuffer();
      await run("files","readwrite",s=>s.put({bytes,type:blob.type},id));return{id}},
    async get(id){const f=await run("files","readonly",s=>s.get(id));return f?new Blob([f.bytes],{type:f.type}):null},
    delete:id=>run("files","readwrite",s=>s.delete(id))};
  return{db:{collection},assets}}
