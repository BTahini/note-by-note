/* Reads digitally drawn sheet music: the shapes are taken straight from the PDF, so nothing is guessed from pixels. */
(function (g) {
"use strict";
const mul = (a,b) => [a[0]*b[0]+a[2]*b[1], a[1]*b[0]+a[3]*b[1], a[0]*b[2]+a[2]*b[3], a[1]*b[2]+a[3]*b[3], a[0]*b[4]+a[2]*b[5]+a[4], a[1]*b[4]+a[3]*b[5]+a[5]];
async function shapes(page, lib) {
  const OPS = lib.OPS, list = await page.getOperatorList(), out = [];
  let m = page.getViewport({ scale: 1 }).transform, stack = [], path = null;
  const paint = new Set([OPS.fill, OPS.eoFill, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke]);
  const stroke = new Set([OPS.stroke, OPS.closeStroke]);
  for (let i = 0; i < list.fnArray.length; i++) {
    const f = list.fnArray[i], a = list.argsArray[i];
    if (f === OPS.save) stack.push(m); else if (f === OPS.restore) m = stack.pop() || m;
    else if (f === OPS.transform) m = mul(m, a);
    else if (f === OPS.paintFormXObjectBegin) { stack.push(m); if (a[0]) m = mul(m, a[0]); } else if (f === OPS.paintFormXObjectEnd) m = stack.pop() || m;
    else if (f === OPS.constructPath) {
      const [ops, c] = a; let k = 0, x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, n = { m: 0, l: 0, c: 0, r: 0 };
      const pt = (x, y) => { const X = m[0]*x+m[2]*y+m[4], Y = m[1]*x+m[3]*y+m[5]; if (X<x0) x0=X; if (X>x1) x1=X; if (Y<y0) y0=Y; if (Y>y1) y1=Y; };
      const rects = [];
      for (const op of ops) {
        if (op === OPS.moveTo) { pt(c[k], c[k+1]); k += 2; n.m++; }
        else if (op === OPS.lineTo) { pt(c[k], c[k+1]); k += 2; n.l++; }
        else if (op === OPS.curveTo) { pt(c[k], c[k+1]); pt(c[k+2], c[k+3]); pt(c[k+4], c[k+5]); k += 6; n.c++; }
        else if (op === OPS.curveTo2 || op === OPS.curveTo3) { pt(c[k], c[k+1]); pt(c[k+2], c[k+3]); k += 4; n.c++; }
        else if (op === OPS.rectangle) { const [x,y,w,h] = c.slice(k, k+4); pt(x,y); pt(x+w,y+h); k += 4; n.r++; }
      }
      path = { x0, y0, x1, y1, w: x1-x0, h: y1-y0, ...n };
      // some files draw all five staff lines as one path: give each line its own box
      if (n.m > 1 && n.m === n.l && !n.c && !n.r) {
        const at = j => [m[0]*c[j]+m[2]*c[j+1]+m[4], m[1]*c[j]+m[3]*c[j+1]+m[5]], lines = [];
        for (let j = 0, q = 0; q+1 < ops.length && ops[q] === OPS.moveTo && ops[q+1] === OPS.lineTo; q += 2, j += 4) {
          const p = at(j), e = at(j+2), w = Math.abs(e[0]-p[0]), h = Math.abs(e[1]-p[1]);
          lines.push({ x0: Math.min(p[0],e[0]), y0: Math.min(p[1],e[1]), x1: Math.max(p[0],e[0]), y1: Math.max(p[1],e[1]), w, h, m: 1, l: 1, c: 0, r: 0 });
        }
        if (lines.length === n.m) path.lines = lines;
      }
    } else if (paint.has(f) && path) { out.push({ ...path, fill: true }); path = null; }
    else if (stroke.has(f) && path) { if (path.lines) out.push(...path.lines.map(o => ({ ...o, fill: false }))); else out.push({ ...path, fill: false }); path = null; }
    else if (f === OPS.endPath) path = null;
  }
  return out;
}
/* five evenly spaced long horizontal lines make a staff */
function findStaves(sh, width) {
  const rows = [];
  for (const o of sh.filter(o => o.h < 1.2 && o.w > width*0.05).sort((a,b) => a.y0-b.y0)) {
    const y = (o.y0+o.y1)/2, r = rows[rows.length-1];
    if (r && y - r.y < 0.5) r.parts.push(o); else rows.push({ y, parts: [o] });
  }
  const long = rows.map(r => { r.len = r.parts.reduce((t,o) => t+o.w, 0); r.x0 = Math.min(...r.parts.map(o=>o.x0)); r.x1 = Math.max(...r.parts.map(o=>o.x1)); return r; }).filter(r => r.len > width*0.35);
  const staves = [];
  for (let i = 0; i+4 < long.length;) {
    const s = (long[i+4].y - long[i].y)/4;
    if (s > 2 && s < width/40 && [0,1,2,3].every(k => Math.abs(long[i+k+1].y - long[i+k].y - s) < s*0.12)) {
      staves.push({ top: long[i].y, bot: long[i+4].y, s, x0: long[i].x0, x1: long[i].x1 }); i += 5; } else i++;
  }
  return staves;
}

const LETTERS = "CDEFGAB";
function read(sh, width) {
  const staves = findStaves(sh, width); if (!staves.length) return [];
  const s = staves[0].s, cy = o => (o.y0+o.y1)/2, cx = o => (o.x0+o.x1)/2, is = (v,a,b) => v >= a*s && v <= b*s;
  const thin = sh.filter(o => o.fill && !o.c && o.w < s*0.35 && o.h > s);
  const bars = thin.filter(o => staves.some(t => Math.abs(o.y0-t.top) < s*0.2) && staves.some(t => Math.abs(o.y1-t.bot) < s*0.2));
  // staves joined by a barline (or closer than usual for two hands) form one system
  const systems = [];
  for (const t of staves) { const last = systems[systems.length-1], prev = last && last[last.length-1];
    if (prev && sh.some(o => o.w < s*0.6 && o.y0 < prev.bot + s*0.3 && o.y1 > t.top - s*0.3 && o.x0 < prev.x0 + s*2)) last.push(t); else systems.push([t]); }
  const filled = sh.filter(o => o.fill && o.c >= 8 && o.m <= 1 && !o.l && is(o.w,1.05,1.6) && is(o.h,0.85,1.2));
  const grace = sh.filter(o => o.fill && o.c >= 8 && o.m <= 1 && !o.l && is(o.w,0.6,1.0) && is(o.h,0.5,0.82));
  // half and whole notes: an outline with one hole. Some fonts draw a whole note with only 8 curves.
  const hollow = sh.filter(o => o.fill && o.m === 2 && o.l <= 2 && is(o.h,0.85,1.3) && ((o.c >= 10 && is(o.w,1.05,2.0)) || (o.c >= 8 && is(o.w,1.4,2.3))));
  const heads = [...filled.map(o => ({o})), ...hollow.map(o => ({o})), ...grace.map(o => ({o, grace: true}))];
  const clefs = sh.filter(o => o.fill && o.c >= 20 && o.w > s*1.5 && ((is(o.h,4.5,8) && o.m >= 2) || (is(o.h,2.4,3.6) && is(o.w,1.9,3.3) && o.m === 3)))
    .map(o => ({ o, clef: o.h > s*4 ? "treble" : "bass" }));
  const accs = sh.filter(o => o.fill && o.m <= 2 && is(o.w,0.4,1.2) && is(o.h,1.6,3.4) && ((o.m === 2 && o.l >= 8) || (o.m === 2 && o.c >= 6 && o.h > s*2.1)))
    // sharps and naturals are mostly straight lines (some fonts round their corners); flats are curves
    .map(o => ({ o, t: o.c === 0 || o.l >= 8 ? (o.w < s*0.78 ? "n" : "#") : "b" }));
  const ledgers = sh.filter(o => o.h < s*0.3 && is(o.w,1.4,3));
  const ties = sh.filter(o => o.c >= 1 && o.c <= 4 && o.m === 1 && !o.l && o.w > s*0.9 && o.h < s*2.2);
  const dist = (t,y) => Math.max(t.top-y, y-t.bot, 0);
  const staffOf = o => {
    const y = cy(o), near = staves.filter(t => dist(t,y) < t.s*7);
    const on = near.find(t => dist(t,y) <= s*0.75); if (on) return on;
    const hung = near.filter(t => dist(t,y) > s*0.75 && ledgers.some(l => Math.abs(cy(l) - (y < t.top ? t.top - s : t.bot + s)) < s*0.2 && l.x0 < cx(o) && l.x1 > cx(o)));
    return (hung.length ? hung : near).sort((a,b) => dist(a,y)-dist(b,y))[0];
  };
  heads.forEach(h => { h.st = staffOf(h.o); h.x = cx(h.o); h.y = cy(h.o); if (h.st) h.step = Math.round((h.st.bot - h.y)/(s/2)); });

  return systems.map(system => {
    const out = system.map(t => {
      const mine = heads.filter(h => h.st === t).sort((a,b) => a.x-b.x || b.y-a.y);
      const onStaff = o => cy(o) > t.top - s*2 && cy(o) < t.bot + s*2;
      const cl = clefs.filter(c => onStaff(c.o)).sort((a,b) => a.o.x0-b.o.x0);
      const ac = accs.filter(a => cy(a.o) > t.top - s*2.5 && cy(a.o) < t.bot + s*2.5).sort((a,b) => a.o.x0-b.o.x0);
      // accidentals packed right after the clef are the key signature
      const sig = []; let end = cl.length ? cl[0].o.x1 : t.x0 + s*3;
      for (const a of ac) { if (a.o.x0 < end - s*0.5) continue; if (a.o.x0 - end > s*(sig.length ? 0.9 : 1.8)) break; sig.push(a); end = a.o.x1; }
      const key = sig.reduce((n,a) => n + (a.t === "#" ? 1 : a.t === "b" ? -1 : 0), 0);
      const inline = ac.filter(a => !sig.includes(a));
      const order = "FCGDAEB", alter = {}; for (let i = 0; i < Math.abs(key); i++) alter[key > 0 ? order[i] : order[6-i]] = key > 0 ? "#" : "b";
      const clefAt = x => { let c = cl.length ? cl[0].clef : (system.indexOf(t) ? "bass" : "treble"); for (const k of cl) if (k.o.x0 < x) c = k.clef; return c; };
      const barsX = bars.filter(o => o.y0 < t.top + s*0.3 && o.y1 > t.bot - s*0.3 && o.x0 > t.x0 + s).map(o => o.x0).sort((a,b) => a-b);
      let carry = {}, bar = 0;
      for (const h of mine) {
        while (bar < barsX.length && barsX[bar] < h.x) { bar++; carry = {}; }
        const d = (clefAt(h.x) === "bass" ? 18 : 30) + h.step, l = LETTERS[((d%7)+7)%7], oct = Math.floor(d/7), k = l+oct;
        const a = inline.find(a => a.o.x1 <= h.o.x0 + s*0.3 && h.o.x0 - a.o.x1 < s*2 && Math.abs((a.t === "b" ? a.o.y1 - s*0.6 : cy(a.o)) - h.y) < s*0.4);
        if (a) carry[k] = a.t === "n" ? "" : a.t;
        h.name = l + (k in carry ? carry[k] : alter[l] || "") + oct; h.bar = bar; h.k = k;
      }
      // a tie joins two of the same note: the second one is held, not played again
      for (const tie of ties) {
        const to = mine.find(h => Math.abs(h.o.x0 + h.o.w*0.4 - tie.x1) < s*1.2 && Math.abs(h.y - cy(tie)) < s*1.7 && h.x > tie.x0 + s);
        if (!to) continue;
        const from = mine.find(h => h !== to && h.step === to.step && Math.abs(h.o.x1 - h.o.w*0.4 - tie.x0) < s*1.6);
        const carried = !from && to === mine.find(h => h.step === to.step) && to.x - mine[0].x < s*2;
        if (from || carried) { to.held = true; to.name = from ? from.name : to.name; }
      }
      const groups = [];
      for (const h of mine) { const gr = groups[groups.length-1];
        if (gr && !h.grace === !gr[0].grace && h.bar === gr[0].bar && h.x - gr[0].x < s*(h.grace ? 0.5 : 1.45)) gr.push(h); else groups.push([h]); }
      const toks = [], xs = [], tags = []; let at = 0;
      for (const gr of groups) {
        while (at < gr[0].bar) { toks.push("|"); at++; }
        gr.sort((a,b) => b.y-a.y);
        toks.push(gr.length > 1 ? "[" + gr.map(h=>h.name).join(" ") + "]" : gr[0].name);
        xs.push(+((gr.reduce((n,h) => n+h.x, 0)/gr.length)/width).toFixed(4));
        const held = gr.filter(h => h.held).map(h => h.name), tag = {};
        if (held.length) tag.h = held; if (gr[0].grace) tag.g = 1; tags.push(tag);
      }
      return { clef: clefAt(t.x0 + s*4), key, x: xs, tags, text: toks.join(" ") };
    });
    const first = system[0], last = system[system.length-1];
    // where the symbols are, for the "explain" circles
    const marks = [], add = (t, o) => marks.push({ t, x: +(cx(o)/width).toFixed(4), y: cy(o) });
    const inSys = o => cy(o) > first.top - s*3 && cy(o) < last.bot + s*3 && cx(o) > first.x0 - s && cx(o) < first.x1 + s;
    clefs.filter(c => inSys(c.o)).forEach(c => add(c.clef, c.o));
    system.forEach((t, i) => {
      const near = accs.filter(a => inSys(a.o) && staffOf(a.o) === t).sort((a,b) => a.o.x0-b.o.x0), k = out[i].key;
      const sig = near.slice(0, Math.abs(k));
      if (sig.length) add(k > 0 ? "keysharp" : "keyflat", sig[sig.length >> 1].o);
      near.slice(sig.length).forEach(a => add(a.t === "#" ? "sharp" : a.t === "b" ? "flat" : "natural", a.o));
    });
    ties.filter(inSys).forEach(o => add("tie", o));
    bars.filter(o => Math.abs(o.y0 - first.top) < s*0.3 && o.x0 > first.x0 + s).forEach(o => add("barline", o));
    const dots = sh.filter(o => o.fill && o.c >= 4 && !o.l && is(o.w,0.25,0.6) && is(o.h,0.25,0.6) && inSys(o));
    const arcs = sh.filter(o => o.fill && o.c >= 4 && is(o.w,1.8,3.2) && is(o.h,0.8,1.8) && inSys(o));
    dots.forEach(d => add(arcs.some(a => Math.abs(cx(a)-cx(d)) < s*0.4 && cy(d) > a.y0 - s*0.3 && cy(d) < a.y1 + s*0.3) ? "fermata" : "dot", d));
    return { marks, top: first.top, bot: last.bot, s, key: out[0].key, tol: s*1.0/width, staves: out.map(({clef,text,x,tags}) => ({clef,text,x,tags})) };
  });
}
g.VEC = { shapes, read };
})(typeof self !== "undefined" ? self : globalThis);
