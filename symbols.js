/* Tap a circle on the sheet to learn what the symbol means. */
"use strict";
const SYMBOLS={
  treble:["Treble clef","Shows the higher notes, usually played by the right hand. The curl circles the G line."],
  bass:["Bass clef","Shows the lower notes, usually played by the left hand. The two dots sit around the F line."],
  keysharp:["Key signature (sharps)","These sharps apply to every matching note in the whole line, in every octave."],
  keyflat:["Key signature (flats)","These flats apply to every matching note in the whole line, in every octave."],
  sharp:["Sharp ♯","Play the next key to the right. It lasts until the end of the bar."],
  flat:["Flat ♭","Play the next key to the left. It lasts until the end of the bar."],
  natural:["Natural ♮","Cancels a sharp or flat: play the plain note."],
  tie:["Curved line: tie or slur","Joining two of the same note, it is a tie: hold, don't press again. Over different notes, it is a slur: play them smoothly."],
  barline:["Bar line","Divides the music into bars with the same number of beats. A double line ends a section."],
  fermata:["Fermata 𝄐","Pause: hold the note longer than written, as long as feels right."],
  dot:["Dot","After a note, it makes it half as long again. Above or below a note, it means short (staccato)."],
  hold:["Held note","This note is tied from the one before. Keep the key down."],
  grace:["Grace note","A small note played very quickly, just before the main one."]};
const GUIDE=Object.keys(SYMBOLS).concat("notes","rests","pedal","repeat","dynamics");
Object.assign(SYMBOLS,{
  notes:["Note lengths","Hollow with no stem: 4 beats. Hollow with a stem: 2. Filled with a stem: 1. Each flag or beam halves it."],
  rests:["Rests","Silence for a length of time. Each note length has its own rest sign."],
  pedal:["Pedal (Ped. and ✱)","Press the right pedal at Ped. and lift it at the star."],
  repeat:["Repeat sign","A double bar with two dots: go back and play that part again."],
  dynamics:["p, mf, f","How loud: p is soft, mf medium, f loud."]});
function symbolBox(key){
  document.querySelector(".sym")?.remove();const[title,text]=SYMBOLS[key];
  const box=h("div",{className:"sym",role:"dialog"},h("b",{},title),h("p",{},text),h("button",{textContent:"Close",onclick:()=>box.remove()}));
  document.body.append(box)}
/* marks: [{t,x,y}] as fractions of the line picture. Older and photo songs only know a few places. */
function symbolMarks(r){
  if(r.marks?.length)return r.marks;
  const out=[];(r.staves||[]).forEach((st,i)=>{const y=(i+.5)/r.staves.length;if(!st.x?.length)return;
    out.push({t:st.clef==="bass"?"bass":"treble",x:Math.max(.02,st.x[0]-.09),y});
    st.tags?.forEach((tag,n)=>{if(tag.h)out.push({t:"hold",x:st.x[n],y});if(tag.g)out.push({t:"grace",x:st.x[n],y})})});
  return out}
function symbolsButton(r,wide){
  const btn=h("button",{textContent:"◯ Explain symbols",onclick:()=>{
    const old=wide.querySelectorAll(".circle");if(old.length){old.forEach(e=>e.remove());btn.classList.remove("primary");return}
    btn.classList.add("primary");
    symbolMarks(r).forEach(m=>wide.append(h("button",{className:"circle","aria-label":SYMBOLS[m.t][0],style:`left:${m.x*100}%;top:${m.y*100}%`,onclick:()=>symbolBox(m.t)})))}});
  return btn}
const symbolGuide=()=>h("details",{},h("summary",{},"Symbol guide"),h("div",{className:"bar"},...GUIDE.map(k=>h("button",{textContent:SYMBOLS[k][0],onclick:()=>symbolBox(k)}))));
