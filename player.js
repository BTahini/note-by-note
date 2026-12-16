/* Play along: steps through the boxes on the page, with tempo, loop and one-hand practice. */
"use strict";
const Player=(()=>{
  let timer=null,cur=null,a=null,z=null,loop=false,hands="both",speed=60,els={};
  const all=()=>[...document.querySelectorAll("#view .col")];
  function stop(){clearTimeout(timer);timer=null;if(els.play)els.play.textContent="▶ Play"}
  function paint(){const list=all(),i=list.indexOf(a),j=list.indexOf(z);
    list.forEach((b,n)=>b.classList.toggle("inloop",i>=0&&j>=0&&n>=Math.min(i,j)&&n<=Math.max(i,j)))}
  function range(){const list=all();let i=list.indexOf(a),j=list.indexOf(z);if(i<0)i=0;if(j<0)j=list.length-1;return{list,from:Math.min(i,j),to:Math.max(i,j)}}
  function step(){
    const{list,from,to}=range();let n=list.indexOf(cur);
    if(!list.length)return stop();
    if(n<from-1||n>=to){if(n>=to&&!loop){cur=null;return stop()}n=from-1}
    cur=list[n+1];if(!cur)return stop();
    cur._show();
    const notes=cur._hands.flatMap(x=>hands==="both"||x.hand===hands?x.midis:[]);
    if(notes.length)play(notes);
    cur.scrollIntoView({block:"nearest",inline:"center",behavior:"smooth"});
    timer=setTimeout(step,60000/speed*cur._len)}
  function toggle(){if(timer)return stop();
    const sel=document.querySelector("#view .col.sel"),{list,from,to}=range(),n=list.indexOf(sel);
    cur=n>from&&n<=to?list[n-1]:null;els.play.textContent="⏸ Pause";step()}
  function mark(which){const sel=cur&&timer?cur:document.querySelector("#view .col.sel");
    if(!sel)return status("Tap a box first, then A or B.");status("");
    if(which==="a")a=sel;else z=sel;loop=true;els.loop.classList.add("primary");paint()}
  function bar(){
    stop();a=z=cur=null;loop=false;
    const tempo=h("input",{type:"range",min:30,max:160,value:speed,"aria-label":"Speed",oninput:()=>{speed=+tempo.value;els.label.textContent=speed+" bpm"}});
    els={play:h("button",{className:"primary",textContent:"▶ Play",onclick:toggle}),
      loop:h("button",{textContent:"⟲ Loop",onclick:()=>{loop=!loop;els.loop.classList.toggle("primary",loop);if(!loop){a=z=null;paint()}}}),
      label:h("span",{className:"mute"},speed+" bpm")};
    const hand=h("select",{"aria-label":"Which hand plays",onchange:()=>{hands=hand.value}},h("option",{value:"both"},"Both hands"),h("option",{value:"RH"},"Right only"),h("option",{value:"LH"},"Left only"));hand.value=hands;
    return h("div",{className:"player"},h("div",{className:"bar"},els.play,els.loop,h("button",{textContent:"A",title:"Loop starts at the selected box",onclick:()=>mark("a")}),h("button",{textContent:"B",title:"Loop ends at the selected box",onclick:()=>mark("b")})),
      h("div",{className:"bar"},hand,tempo,els.label))}
  return{bar,stop}
})();
