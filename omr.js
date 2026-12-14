/* Built-in sheet music reader. Input: {data: RGBA, width, height} of ONE line of music.
   Output: {staves:[{clef,text}], key}. Printed music only; finds pitches, not rhythm. */
(function (g) {
"use strict";

function binarize(img) {
  const { width: W, height: H, data } = img, gray = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) gray[i] = (data[i*4]*3 + data[i*4+1]*6 + data[i*4+2]) / 10;
  // adaptive threshold (local mean) so shadows in photos don't turn into ink
  const I = new Float64Array((W+1)*(H+1));
  for (let y = 0; y < H; y++) { let row = 0; for (let x = 0; x < W; x++) { row += gray[y*W+x]; I[(y+1)*(W+1)+x+1] = I[y*(W+1)+x+1] + row; } }
  const r = Math.max(15, W >> 6), bin = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const x0 = Math.max(0,x-r), x1 = Math.min(W,x+r), y0 = Math.max(0,y-r), y1 = Math.min(H,y+r);
    const mean = (I[y1*(W+1)+x1] - I[y0*(W+1)+x1] - I[y1*(W+1)+x0] + I[y0*(W+1)+x0]) / ((x1-x0)*(y1-y0));
    bin[y*W+x] = gray[y*W+x] < Math.min(mean * 0.82, 200) ? 1 : 0;
  }
  return { b: bin, W, H };
}

/* straighten a slightly rotated photo by shearing columns */
function deskew(im) {
  const { b, W, H } = im; let best = 0, bs = -1;
  const score = k => { const h = new Float64Array(H); for (let x = 0; x < W; x += 3) { const d = Math.round((x - W/2) * k); for (let y = 0; y < H; y++) if (b[y*W+x]) { const t = y - d; if (t >= 0 && t < H) h[t]++; } } let s = 0; for (const v of h) s += v*v; return s; };
  for (let k = -0.05; k <= 0.0501; k += 0.0025) { const s = score(k); if (s > bs * 1.002 || (Math.abs(k) < 1e-9 && s >= bs)) { bs = s; best = k; } }
  if (Math.abs(best) < 0.002) return im;
  const o = new Uint8Array(W*H);
  for (let x = 0; x < W; x++) { const d = Math.round((x - W/2) * best); for (let y = 0; y < H; y++) { const s = y + d; if (s >= 0 && s < H) o[y*W+x] = b[s*W+x]; } }
  return { b: o, W, H };
}

/* look for five evenly spaced lines inside a narrow strip, where tilt and bends hardly matter */
function stripStaves(im, x0, x1, frac) {
  const { b, W, H } = im, lines = [];
  for (let y = 0; y < H; y++) { let n = 0; for (let x = x0; x < x1; x++) n += b[y*W+x];
    if (n > (x1-x0) * frac) { const l = lines[lines.length-1]; if (l && y - l[1] <= 1) { l[1] = y; l[2] = Math.max(l[2], n); } else lines.push([y,y,n]); } }
  const ys = lines.map(l => (l[0]+l[1])/2), staves = [];
  const fits = i => { if (i+4 >= ys.length) return 0; const a = (ys[i+4]-ys[i]) / 4;
    if (!(a > 4 && a < W/25 && [0,1,2,3].every(k => Math.abs(ys[i+k+1]-ys[i+k]-a) < Math.max(1.6, a*0.22)))) return 0;
    return lines.slice(i,i+5).reduce((t,l) => t + l[2], 0); };
  for (let i = 0; i + 4 < ys.length;) {
    let sc = fits(i); if (!sc) { i++; continue; }
    while (fits(i+1) > sc) sc = fits(++i);          // six in a row means one is a ledger line or a beam
    const a = (ys[i+4]-ys[i]) / 4, th = lines.slice(i,i+5).reduce((t,l) => t + l[1]-l[0]+1, 0) / 5;
    staves.push({ ys: ys.slice(i,i+5), top: ys[i], bot: ys[i+4], s: a, th, x: (x0+x1)/2, sc: sc / (5*(x1-x0)) }); i += 5;
  }
  return staves;
}
function findStaves(im) {
  const { W } = im;
  for (const frac of [0.75, 0.55, 0.35]) {
    let best = [], bs = 0;
    for (const at of [0.2, 0.3, 0.4, 0.5, 0.6, 0.7]) {
      const found = stripStaves(im, Math.round(W*at), Math.round(W*(at+0.1)), frac), sc = found.reduce((t,a) => t + 1 + a.sc, 0);
      if (sc > bs) { bs = sc; best = found; }
    }
    if (best.length) return best;
  }
  return [];
}

/* scans are tilted or bent: follow each staff across the page and pull its lines level */
function dewarp(im, staves) {
  const { b, W, H } = im, offs = staves.map(st => {
    const bw = Math.round(st.s*3), n = Math.ceil(W/bw), reach = Math.round(st.s*0.45), th = Math.max(1, Math.round(st.th/2));
    // score of the five lines shifted by d within one block: only long thin ink counts
    const score = (i, d) => { let t = 0; const x1 = Math.min(W, (i+1)*bw);
      for (const ly of st.ys) { const y = Math.round(ly) + d; if (y < 1 || y >= H-1) continue; for (let x = i*bw; x < x1; x++) if (b[y*W+x] || b[(y-1)*W+x] || b[(y+1)*W+x]) t += 1; if (y-th-4 >= 0 && y+th+4 < H) for (let x = i*bw; x < x1; x++) t -= (b[(y-th-4)*W+x] + b[(y+th+4)*W+x]) * 0.35; }
      return t / (x1 - i*bw); };
    const best = (i, from, r) => { let bd = from, bs = -1e9; for (let d = from-r; d <= from+r; d++) { const v = score(i,d) - Math.abs(d-from)*0.02; if (v > bs) { bs = v; bd = d; } } return { d: bd, v: bs }; };
    const mid = Math.max(0, Math.min(n-1, Math.floor(st.x / bw))), first = best(mid, 0, 2);
    const dy = new Array(n).fill(0); dy[mid] = first.d;
    for (const dir of [1,-1]) for (let i = mid+dir, prev = first.d; i >= 0 && i < n; i += dir) { const c = best(i, prev, 3); if (c.v > 2.2) prev = c.d; dy[i] = prev; }
    return Float32Array.from({ length: W }, (_, x) => { const f = Math.max(0, Math.min(n-1.001, x/bw - 0.5)), i = f|0, t = f-i; return dy[i]*(1-t) + dy[Math.min(n-1,i+1)]*t; });
  });
  const o = new Uint8Array(W*H), centre = staves.map(st => (st.top + st.bot)/2), half = staves.map(st => (st.bot - st.top)/2 + st.s);
  for (let y = 0; y < H; y++) {
    let k = 0; while (k < staves.length-1 && y > centre[k+1] - half[k+1]) k++;
    let j = k, t = 0;
    if (k > 0 && y < centre[k] - half[k]) { j = k-1; t = Math.max(0, Math.min(1, (y - centre[j] - half[j]) / Math.max(1, centre[k] - half[k] - centre[j] - half[j]))); }
    for (let x = 0; x < W; x++) { const d = j === k ? offs[k][x] : offs[j][x]*(1-t) + offs[k][x]*t, sy = y + Math.round(d); if (sy >= 0 && sy < H) o[y*W+x] = b[sy*W+x]; }
  }
  return { b: o, W, H };
}

function removeLines(im, staves) {
  const { b, W, H } = im, o = b.slice();
  for (const st of staves) {
    const max = Math.ceil(st.th + Math.max(1, st.s * 0.12));
    for (const ly of st.ys) for (let x = 0; x < W; x++) {
      let y = Math.round(ly);
      if (!b[y*W+x]) { if (b[(y-1)*W+x]) y--; else if (b[(y+1)*W+x]) y++; else continue; }
      let a = y, z = y; while (a > 0 && b[(a-1)*W+x]) a--; while (z < H-1 && b[(z+1)*W+x]) z++;
      if (z - a + 1 <= max) for (let t = a; t <= z; t++) o[t*W+x] = 0;
    }
  }
  return { b: o, W, H };
}

const vrun = (im, x, y0, y1) => { let best = 0, n = 0, at = 0, top = 0; for (let y = Math.max(0,y0|0); y <= Math.min(im.H-1,y1|0); y++) { if (im.b[y*im.W+x]) { if (!n) top = y; n++; if (n > best) { best = n; at = top; } } else n = 0; } return [best, at]; };

/* long vertical strokes inside a box: [{x, top, bot}] */
function strokes(im, x0, x1, y0, y1, min) {
  const out = [];
  for (let x = Math.max(0,x0|0); x <= Math.min(im.W-1,x1|0); x++) {
    const [n, at] = vrun(im, x, y0, y1); if (n < min) continue;
    const l = out[out.length-1];
    if (l && x - l.x1 <= 1) { l.x1 = x; l.top = Math.min(l.top, at); l.bot = Math.max(l.bot, at+n); } else out.push({ x0: x, x1: x, top: at, bot: at+n });
  }
  return out;
}

function bbox(im, x0, x1, y0, y1) {
  let X0 = 1e9, X1 = -1, Y0 = 1e9, Y1 = -1;
  for (let y = Math.max(0,y0|0); y <= Math.min(im.H-1,y1|0); y++) for (let x = x0; x <= x1; x++) if (im.b[y*im.W+x]) { if (x<X0) X0=x; if (x>X1) X1=x; if (y<Y0) Y0=y; if (y>Y1) Y1=y; }
  return { x0: X0, x1: X1, y0: Y0, y1: Y1, w: X1-X0+1, h: Y1-Y0+1 };
}

/* runs of non-empty columns around a staff */
function segments(im, st, from) {
  const s = st.s, y0 = Math.max(0, Math.round(st.top - 2.2*s)), y1 = Math.min(im.H-1, Math.round(st.bot + 2.2*s)), out = [];
  let start = -1;
  for (let x = from; x < im.W; x++) {
    let n = 0; for (let y = y0; y <= y1; y++) n += im.b[y*im.W+x];
    if (n > s*0.22) { if (start < 0) start = x; }
    else if (start >= 0) { if (x - start > 1) out.push([start, x-1]); start = -1; if (out.length > 16) break; }
  }
  return out.map(([a,c]) => ({ a, c, ...bbox(im, a, c, y0, y1) }));
}

function accidentalType(im, box, s) {
  const st = strokes(im, box.x0, box.x1, box.y0 - 1, box.y1 + 1, Math.min(box.h*0.6, s*1.5));
  if (!st.length) return null;
  if (st.length === 1 || box.w < s*0.55) return "b";
  const l = st[0], r = st[st.length-1];
  if (r.top - l.top > s*0.35 && r.bot - l.bot > s*0.35) return "n";
  // a flat's bowl can look like a second stroke: it starts far below the stem top
  if (r.top - l.top > s*0.9) return "b";
  return "#";
}

/* clef, key signature and time signature at the start of a staff */
function header(raw, im, st) {
  const { b, W } = raw, s = st.s, mid = Math.round(st.ys[0]);
  let left = 0; while (left < W-8 && !(b[mid*W+left] && b[mid*W+left+4] && b[mid*W+left+7])) left++;
  const segs = segments(im, st, left);
  let i = 0; while (i < segs.length && !(segs[i].w > s*1.2)) i++;   // skip the opening barline
  const clefSeg = segs[i];
  if (!clefSeg) return { clef: "treble", key: 0, end: left + 3*s };
  const clef = clefSeg.y1 - clefSeg.y0 > s*5 || clefSeg.y1 > st.bot + s*0.8 ? "treble" : "bass";
  // scan noise can glue the clef to what follows: fall back to the usual clef width
  const clean = clefSeg.a - left < s*2.2 && clefSeg.w > s*1.6 && clefSeg.w < s*3.6;
  let end = clean ? clefSeg.c : Math.round(left + s*3.6), key = 0;
  if (clef === "bass") while (segs[i+1] && segs[i+1].w < s*0.7 && segs[i+1].h < s*1.8 && segs[i+1].x0 - end < s) end = segs[++i].c;  // the two dots
  // a time signature is a full-height block; the key signature sits between it and the clef
  const isTime = g => g.w > s*0.9 && g.w < s*2.6 && g.h > s*3.5 && g.h < s*4.6 && g.y0 < st.top + s*0.4 && g.y1 > st.bot - s*0.4 && strokes(im, g.x0, g.x1, g.y0, g.y1, s*3.2).length === 0;
  const time = segs.slice(i+1).find(g => g.a - end < s*11 && isTime(g));
  const limit = time ? time.a - 1 : end + s*10;
  const found = strokes(im, end+1, limit, st.top - 2.2*s, st.bot + 2.2*s, s*1.7);
  const list = []; let prev = end;
  for (const k of found) {
    if (k.x0 - prev > s*(list.length ? 1.6 : clean ? 2.2 : 3) || k.bot - k.top > s*3.3 || k.x1 - k.x0 > s*0.45) break;
    list.push(k); prev = k.x1;
  }
  if (list.length) {
    const sharp = list.length > 1 && (list[1].x0 - list[0].x0) < s*0.78;
    key = sharp ? Math.floor(list.length / 2) : -list.length;
    const used = sharp ? list.slice(0, key*2) : list;
    if (used.length) end = used[used.length-1].x1 + s*(sharp ? 0.45 : 0.8);
  }
  if (time) end = time.c;
  return { clef, key: Math.max(-7, Math.min(7, key)), end: end + s*0.3 };
}

function integral(im) {
  const { b, W, H } = im, I = new Int32Array((W+1)*(H+1));
  for (let y = 0; y < H; y++) { let r = 0; for (let x = 0; x < W; x++) { r += b[y*W+x]; I[(y+1)*(W+1)+x+1] = I[y*(W+1)+x+1] + r; } }
  return I;
}

/* solid (filled) noteheads: places where a head-sized ellipse is almost all ink */
function filledHeads(im, st, x0, y0, y1) {
  const { b, W } = im, s = st.s, rx = s*0.50, ry = s*0.36, pts = [];
  for (let dy = -Math.round(ry); dy <= Math.round(ry); dy++) for (let dx = -Math.round(rx); dx <= Math.round(rx); dx++) {
    const u = dx*0.94 - dy*0.34, v = dx*0.34 + dy*0.94;   // heads are tilted
    if ((u/rx)**2 + (v/ry)**2 <= 1) pts.push(dy*W + dx);
  }
  const need = Math.floor(pts.length * 0.93), miss = pts.length - need, cand = [];
  for (let y = Math.round(y0 + ry); y < y1 - ry; y++) for (let x = Math.round(x0 + rx); x < W - rx - 1; x++) {
    const c = y*W+x; if (!b[c]) continue;
    let m = 0; for (let k = 0; k < pts.length && m <= miss; k++) if (!b[c+pts[k]]) m++;
    if (m <= miss) cand.push({ x, y });
  }
  // group neighbouring hits into blobs
  const set = new Map(cand.map(p => [p.y*W+p.x, p])), blobs = [];
  for (const p of cand) {
    if (p.seen) continue; const q = [p], blob = []; p.seen = true;
    while (q.length) { const c = q.pop(); blob.push(c); for (const d of [-1,1,-W,W,-W-1,-W+1,W-1,W+1]) { const n = set.get(c.y*W+c.x+d); if (n && !n.seen) { n.seen = true; q.push(n); } } }
    blobs.push(blob);
  }
  const heads = [];
  for (const bl of blobs) {
    const xs = bl.map(p=>p.x), ys = bl.map(p=>p.y), ax = Math.min(...xs), bx = Math.max(...xs), ay = Math.min(...ys), by = Math.max(...ys);
    const n = Math.max(1, Math.round((by - ay) / s) + 1);
    if (bx - ax > s*1.1) continue;                      // beams are long and flat
    for (let k = 0; k < (n > 1 ? n : 1); k++) {
      const lo = ay + (by-ay)*k/n, hi = ay + (by-ay)*(k+1)/n, part = bl.filter(p => p.y >= lo && p.y <= hi);
      if (!part.length) continue;
      heads.push({ x: part.reduce((t,p)=>t+p.x,0)/part.length, y: part.reduce((t,p)=>t+p.y,0)/part.length, filled: true });
    }
  }
  // a real head is about one space tall (beam pieces are thinner, clef blobs bigger)
  return heads.filter(h => {
    const x = Math.round(h.x), y = Math.round(h.y);
    let l = x, r = x; while (l > 0 && b[y*W+l-1] && x-l < 2*s) l--; while (r < W-1 && b[y*W+r+1] && r-x < 2*s) r++;
    if (r - l > s*2.9) return false;                     // inside a beam
    // a beam carries on sideways with the same thickness; a notehead does not
    const thick = (px, py) => { const [n, at] = vrun(im, Math.round(px), py - s*0.9, py + s*0.9); return n >= s*0.3 && n <= s*1.3 ? at + n/2 : null; };
    for (const dir of [-1, 1]) { const a = thick(h.x + dir*s*1.05, h.y); if (a == null) continue; const c = thick(h.x + dir*s*1.75, a + (a - h.y)*0.65); if (c != null && thick(h.x + dir*s*1.4, (a+c)/2) != null) return false; }
    return hasStem(im, st, h);
  });
}

function hasStem(im, st, h) {
  const s = st.s;
  for (let x = Math.round(h.x - s*0.85); x <= h.x + s*0.85; x++) {
    if (Math.abs(x - h.x) < s*0.35) continue;
    const up = vrun(im, x, h.y - s*3.4, h.y + s*0.2)[0], down = vrun(im, x, h.y - s*0.2, h.y + s*3.4)[0];
    if (up > s*2.2 || down > s*2.2) return true;
  }
  return false;
}

/* hollow noteheads (half and whole notes): small white holes wider than tall */
function hollowHeads(raw, clean, st, x0, y0, y1) {
  const { b, W, H } = raw, s = st.s, seen = new Uint8Array(W*H), holes = [];
  const Y0 = Math.max(0, y0|0), Y1 = Math.min(H-1, y1|0);
  for (let y = Y0; y <= Y1; y++) for (let x = x0|0; x < W; x++) {
    const i = y*W+x; if (b[i] || seen[i]) continue;
    const q = [i]; seen[i] = 1; let ax = x, bx = x, ay = y, by = y, n = 0, open = false, sx = 0, sy = 0;
    while (q.length) {
      const c = q.pop(), cx = c % W, cy = (c - cx) / W; n++; sx += cx; sy += cy;
      if (cx < ax) ax = cx; if (cx > bx) bx = cx; if (cy < ay) ay = cy; if (cy > by) by = cy;
      if (bx-ax > 2*s || by-ay > 1.3*s) open = true;
      for (const d of [-1,1,-W,W]) { const m = c+d, mx = m % W, my = (m-mx)/W; if (my < Y0 || my > Y1 || mx < (x0|0) || mx >= W) { open = true; continue; } if (!b[m] && !seen[m]) { seen[m] = 1; if (!open) q.push(m); } }
    }
    if (!open && n > s*s*0.04) holes.push({ x: sx/n, y: sy/n, ax, bx, ay, by, n });
  }
  // a staff line or ledger line cuts a hole in two: join the halves
  for (let i = 0; i < holes.length; i++) for (let j = holes.length-1; j > i; j--) {
    const a = holes[i], c = holes[j];
    if (Math.abs(a.x-c.x) < s*0.55 && Math.max(a.ay,c.ay) - Math.min(a.by,c.by) <= st.th + 3 && Math.max(a.by,c.by) - Math.min(a.ay,c.ay) < s*1.0) {
      const n = a.n + c.n; Object.assign(a, { x: (a.x*a.n+c.x*c.n)/n, y: (a.y*a.n+c.y*c.n)/n, ax: Math.min(a.ax,c.ax), bx: Math.max(a.bx,c.bx), ay: Math.min(a.ay,c.ay), by: Math.max(a.by,c.by), n }); holes.splice(j,1);
    }
  }
  return holes.filter(o => {
    const w = o.bx-o.ax+1, h = o.by-o.ay+1;
    if (w < s*0.4 || w > s*1.3 || h < s*0.3 || h > s*1.0 || w < h*0.95 || o.n < s*s*0.13) return false;
    let closed = 0;
    for (let k = 0; k < 16; k++) {
      const dx = Math.cos(k*Math.PI/8), dy = Math.sin(k*Math.PI/8);
      for (let r = 1; r <= s*0.85; r++) if (clean.b[Math.round(o.y + dy*r)*W + Math.round(o.x + dx*r)]) { closed++; break; }
    }
    if (closed < 14) return false;
    return hasStem(raw, st, o) || (w > s*0.55 && isWhole(raw, st, o));
  }).map(o => ({ x: o.x, y: o.y, filled: false }));
}
function isWhole(im, st, o) {
  const s = st.s, box = bbox(im, Math.round(o.x - s), Math.round(o.x + s), o.y - s*0.42, o.y + s*0.42);
  return box.w > s*1.25 && strokes(im, o.x - s*1.1, o.x + s*1.1, o.y - s*1.6, o.y + s*1.6, s*1.7).length === 0;
}

function barlines(im, st, heads, from) {
  const s = st.s;
  return strokes(im, from, im.W-1, st.top - 2, st.bot + 2, (st.bot - st.top) * 0.97)
    .filter(l => l.x1 - l.x0 < s*0.8 && !heads.some(h => h.y > st.top - s*5 && h.y < st.bot + s*5 && Math.abs(h.x - (l.x0+l.x1)/2) < s*0.95))
    .map(l => (l.x0 + l.x1)/2);
}

function accidentalBefore(clean, st, head, heads) {
  const s = st.s, x1 = Math.round(head.x - s*0.75), x0 = Math.max(0, Math.round(head.x - s*3));
  // columns with ink near this height, walking left from the head
  const col = x => { let n = 0; for (let y = Math.round(head.y - s*0.55); y <= head.y + s*0.55; y++) n += clean.b[y*clean.W+x]; return n > 0; };
  let x = x1; while (x > x0 && col(x)) x--;            // leave the notehead itself
  while (x > x0 && !col(x)) x--;
  if (x <= x0) return "";
  const right = x; let gap = 0; while (x > x0 && gap < 2) { gap = col(x) ? 0 : gap+1; x--; }
  const left = x + gap + 1;
  if (head.x - right > s*1.7) return "";
  const box = bbox(clean, left, right, head.y - s*1.9, head.y + s*1.9);
  if (box.w < s*0.35 || box.w > s*1.4 || box.h < s*1.7 || box.h > s*3.5) return "";
  if (heads.some(h => h !== head && h.x >= box.x0 - s*0.3 && h.x <= box.x1 + s*0.3 && Math.abs(h.y-head.y) < s*2)) return "";
  if (strokes(clean, box.x0, box.x1, box.y0, box.y1, s*3.1).length) return "";
  const t = accidentalType(clean, box, s); if (!t) return "";
  const centre = t === "b" ? box.y1 - s*0.55 : (box.y0 + box.y1)/2;
  return Math.abs(centre - head.y) < s*0.6 ? t : "";
}

const LETTERS = "CDEFGAB";
const stepName = (clef, step) => { const d = (clef === "bass" ? 2*7+4 : 4*7+2) + step; return { l: LETTERS[((d%7)+7)%7], o: Math.floor(d/7) }; };

/* small print is enlarged so a staff space is about 22px, which the shape tests expect */
function resize(img, k) {
  const W = Math.round(img.width*k), H = Math.round(img.height*k), d = new Uint8ClampedArray(W*H*4), s = img.data, w = img.width;
  for (let y = 0; y < H; y++) { const fy = Math.min(img.height-1.001, y/k), y0 = fy|0, ty = fy-y0;
    for (let x = 0; x < W; x++) { const fx = Math.min(w-1.001, x/k), x0 = fx|0, tx = fx-x0, i = (y0*w+x0)*4, o = (y*W+x)*4;
      for (let c = 0; c < 3; c++) d[o+c] = (s[i+c]*(1-tx) + s[i+4+c]*tx)*(1-ty) + (s[i+w*4+c]*(1-tx) + s[i+w*4+4+c]*tx)*ty; } }
  return { width: W, height: H, data: d };
}

function readLine(img, opts = {}) {
  const probe = binarize(img); let found = findStaves(probe);
  if (!found.length) found = findStaves(deskew(probe));
  if (found.length) { const k = 22 / (found.reduce((t,a) => t + a.s, 0) / found.length); if (k > 1.15 || k < 0.8) img = resize(img, Math.min(3, k)); }
  let im = binarize(img);
  let st = findStaves(im);
  const flat = deskew(im), st2 = findStaves(flat);
  if (st2.length >= st.length && st2.length) { im = flat; st = st2; }
  if (!st.length) return { staves: [], key: 0 };
  im = dewarp(im, st);
  const clean = removeLines(im, st);
  const heads0 = st.map(header.bind(null, im, clean));
  if (st.length === 2 && st[1].top - st[0].bot < st[0].s * 14) { heads0[0].clef = opts.upper || "treble"; heads0[1].clef = opts.lower || "bass"; }
  // key signatures line up vertically, so no staff's notes start before another's header ends
  const headerEnd = Math.max(...heads0.map(h => h.end));
  heads0.forEach((h,n) => { if (headerEnd - h.end < st[0].s * 7) h.end = headerEnd; });
  // "C" (common time) is a small symbol on the middle line, sometimes scanned in two pieces
  st.forEach((t,n) => {
    const s = t.s, from = Math.round(heads0[n].end), box = bbox(clean, from, Math.min(clean.W-1, Math.round(from + s*3.4)), t.top - s, t.bot + s);
    if (box.x1 > 0 && box.w > s && box.h > s*1.5 && box.h < s*2.9 && Math.abs((box.y0+box.y1)/2 - (t.top+t.bot)/2) < s*0.5) heads0[n].end = box.x1 + s*0.3;
  });
  // the key signature is shared by all staves: use the count most of them agree on
  const counts = heads0.map(h => h.key);
  const detected = counts.slice().sort((a,b) => counts.filter(k=>k===b).length - counts.filter(k=>k===a).length || Math.abs(b)-Math.abs(a))[0];
  const key = opts.key == null ? detected : opts.key;
  const order = "FCGDAEB", sig = {};
  for (let i = 0; i < Math.abs(key); i++) sig[key > 0 ? order[i] : order[6-i]] = key > 0 ? "#" : "b";
  const staves = st.map((staff, n) => {
    const s = staff.s, hd = heads0[n];
    const y0 = n ? Math.max(st[n-1].bot + s*0.6, staff.top - s*6) : 0, y1 = n < st.length-1 ? Math.min(st[n+1].top - s*0.6, staff.bot + s*6) : im.H-1;
    const solid = filledHeads(clean, staff, hd.end, y0, y1);
    // the space inside a flag looks like a hollow head: it sits on a solid note's stem
    let heads = [...solid, ...hollowHeads(im, clean, staff, hd.end, y0, y1).filter(o => !solid.some(h => Math.abs(h.x-o.x) < s*1.6 && Math.abs(h.y-o.y) < s*4))];
    // drop double detections
    heads = heads.filter((h,i) => !heads.slice(0,i).some(o => Math.abs(o.x-h.x) < s*0.8 && Math.abs(o.y-h.y) < s*0.6));
    // a head between two staves belongs to the nearer one
    // notes between two staves: the ledger lines show which staff they hang from
    const dist = (t, h) => Math.max(t.top - h.y, h.y - t.bot, 0);
    const ledger = (t, h) => {
      if (dist(t, h) <= t.s*0.75) return true;
      const ly = Math.round(h.y < t.top ? t.top - t.s : t.bot + t.s), tol = Math.ceil(t.th/2) + 2, thick = Math.ceil(t.th*2 + 2);
      return [-0.82, 0.82].some(k => { const x = Math.round(h.x + k*t.s); for (let y = ly-tol; y <= ly+tol; y++) if (im.b[y*im.W+x]) { const [n] = vrun(im, x, y - t.s, y + t.s); return n <= thick; } return false; });
    };
    heads = heads.filter(h => st.every((other, k) => {
      if (k === n || dist(other, h) - dist(staff, h) > s*1.5) return true;
      const mine = ledger(staff, h), theirs = ledger(other, h);
      if (mine !== theirs) return mine;
      const a = dist(staff, h), c = dist(other, h); return a < c || (a === c && n < k);
    }));
    const bars = barlines(clean, staff, heads, Math.round(hd.end));
    for (const h of heads) {
      h.step = Math.round((staff.bot - h.y) / (s/2));
      h.acc = accidentalBefore(clean, staff, h, heads);
    }
    heads.sort((a,b) => a.x - b.x);
    const groups = [];
    for (const h of heads) { const gr = groups[groups.length-1]; if (gr && h.x - gr[0].x < s*1.45 && !bars.some(x => x > gr[0].x && x < h.x)) gr.push(h); else groups.push([h]); }
    const out = [], xs = []; let carry = {}, bi = 0;
    for (const gr of groups) {
      while (bi < bars.length && bars[bi] < gr[0].x) { if (out.length && out[out.length-1] !== "|") out.push("|"); carry = {}; bi++; }
      const notes = gr.sort((a,b) => b.y - a.y).map(h => {
        const { l, o } = stepName(hd.clef, h.step), k = l+o;
        if (h.acc) carry[k] = h.acc === "n" ? "" : h.acc;
        return l + (k in carry ? carry[k] : sig[l] || "") + o;
      });
      out.push(notes.length > 1 ? "[" + notes.join(" ") + "]" : notes[0]);
      xs.push(+(gr.reduce((t,h) => t + h.x, 0) / gr.length / im.W).toFixed(4));
    }
    return { clef: hd.clef, text: out.join(" "), x: xs };
  });
  return { staves, key, detected, tol: 1.15 * st[0].s / im.W };
}

g.OMR = { readLine };
if (typeof module !== "undefined") module.exports = g.OMR;
})(typeof self !== "undefined" ? self : globalThis);
