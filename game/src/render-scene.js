// render-scene.js — pseudo-3D canvas renderer: sky, sea, islands, runway, rings, the aeroplane.
// World points are rotated into the plane's frame and perspective-divided; the horizon tilts
// with bank and slides with pitch, which sells the flight without a 3D engine.

import { ISLANDS, LANDMARKS, WORLD } from './world-data.js';
import { clamp, lerp, makeRng, groundHeightFt } from './flight-model.js';

const FT = 0.3048; // feet to metres, so altitude and ground distance share a scale

/** Build a projector for this frame. view: 'chase' | 'cockpit'. Returns fn(x, z, altFt). */
export function makeProjector(plane, W, H, view) {
  const focal = W * 0.92;
  const cx = W / 2;
  const horizonY = H * (view === 'cockpit' ? 0.44 : 0.42) + plane.pitch * H * 0.62;
  const sinH = Math.sin(plane.heading), cosH = Math.cos(plane.heading);
  const camBack = view === 'cockpit' ? 0 : 46;
  const camX = plane.x - sinH * camBack, camZ = plane.z - cosH * camBack;
  const camAlt = plane.altFt + (view === 'cockpit' ? 4 : 95);
  const cosR = Math.cos(-plane.roll * 0.92), sinR = Math.sin(-plane.roll * 0.92);
  return function project(x, z, altFt) {
    const dx = x - camX, dz = z - camZ;
    const fwd = dx * sinH + dz * cosH;
    const right = dx * cosH - dz * sinH;
    const depth = Math.max(fwd, 14);
    const scale = focal / depth;
    let sx = cx + right * scale;
    let sy = horizonY - (altFt - camAlt) * FT * scale;
    const ox = sx - cx, oy = sy - horizonY;
    sx = cx + ox * cosR - oy * sinR;
    sy = horizonY + ox * sinR + oy * cosR;
    return { x: sx, y: sy, depth, scale, behind: fwd < 14 };
  };
}

function poly(ctx, pts, fill) {
  if (pts.length < 3) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function drawSkyAndSea(ctx, W, H, plane, pal, time, storm) {
  const horizonY = H * 0.42 + plane.pitch * H * 0.62;
  const sky = ctx.createLinearGradient(0, 0, 0, Math.max(horizonY, 1));
  sky.addColorStop(0, pal.skyTop); sky.addColorStop(0.62, pal.skyMid); sky.addColorStop(1, pal.skyLow);
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
  // Sun (or moon at night) with a soft halo, fixed to the north-east sky.
  const sunX = W * 0.78 - Math.sin(plane.heading) * W * 0.35, sunY = H * 0.16 + plane.pitch * H * 0.4;
  const halo = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, W * 0.16);
  halo.addColorStop(0, pal.sun); halo.addColorStop(0.25, pal.sun + '88'); halo.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(sunX, sunY, W * 0.16, 0, 7); ctx.fill();
  ctx.fillStyle = pal.sun; ctx.beginPath(); ctx.arc(sunX, sunY, Math.max(14, W * 0.021), 0, 7); ctx.fill();
  if (pal.skyTop === '#060d24') { // stars
    const rng = makeRng(99);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (let i = 0; i < 130; i++) ctx.fillRect(rng() * W, rng() * H * 0.4, 2, 2);
  }
  const sea = ctx.createLinearGradient(0, horizonY, 0, H);
  sea.addColorStop(0, pal.seaHi); sea.addColorStop(0.35, pal.sea); sea.addColorStop(1, pal.sea);
  ctx.fillStyle = sea;
  ctx.save();
  ctx.translate(W / 2, horizonY); ctx.rotate(-plane.roll * 0.92);
  ctx.fillRect(-W, 0, W * 2, H * 1.6);
  // Sun glitter path on the water.
  ctx.fillStyle = 'rgba(255,240,200,0.20)';
  ctx.beginPath();
  ctx.moveTo(W * 0.16, 2); ctx.lineTo(W * 0.30, 2); ctx.lineTo(W * 0.52, H); ctx.lineTo(-W * 0.05, H);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  if (storm > 0.05) { // bruised storm light eats the sky from the north
    const g = ctx.createLinearGradient(0, 0, 0, H * 0.62);
    g.addColorStop(0, `rgba(24,30,44,${0.75 * storm})`); g.addColorStop(1, 'rgba(24,30,44,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H * 0.62);
  }
  void time;
}

function drawSeaGrid(ctx, project, plane, pal) {
  ctx.strokeStyle = 'rgba(255,255,255,0.13)';
  ctx.lineWidth = 1.4;
  const step = 520, range = 5200;
  const x0 = Math.round((plane.x - range) / step) * step, z0 = Math.round((plane.z - range) / step) * step;
  for (let gx = x0; gx < plane.x + range; gx += step) {
    ctx.beginPath(); let started = false;
    for (let gz = z0; gz < plane.z + range; gz += step) {
      const p = project(gx, gz, 0);
      if (p.behind) { started = false; continue; }
      if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
  }
  for (let gz = z0; gz < plane.z + range; gz += step) {
    ctx.beginPath(); let started = false;
    for (let gx = x0; gx < plane.x + range; gx += step) {
      const p = project(gx, gz, 0);
      if (p.behind) { started = false; continue; }
      if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
  }
  void pal;
}

const CLOUDS = (() => {
  const rng = makeRng(4242); const list = [];
  for (let i = 0; i < 80; i++) list.push({ x: (rng() - 0.5) * 13000, z: rng() * 13000 - 2500, alt: 1900 + rng() * 1700, s: 260 + rng() * 520, dark: rng() });
  return list;
})();

function drawClouds(ctx, project, W, storm, time) {
  for (const c of CLOUDS) {
    const drift = (time * 14) % 13000;
    const p = project(c.x + drift * 0.12, c.z, c.alt);
    if (p.behind || p.depth > 9000) continue;
    const w = c.s * p.scale * 0.55;
    if (w < 8 || p.x < -w || p.x > W + w) continue;
    const grey = Math.round(lerp(252, 74, storm * (0.45 + c.dark * 0.55)));
    ctx.fillStyle = `rgba(${grey},${grey},${Math.min(255, grey + 8)},${clamp(0.92 - p.depth / 14000, 0.25, 0.92)})`;
    for (const [ox, oy, r] of [[0, 0, 0.5], [-0.42, 0.10, 0.36], [0.42, 0.08, 0.38], [-0.15, -0.16, 0.34], [0.2, -0.13, 0.3]]) {
      ctx.beginPath(); ctx.ellipse(p.x + ox * w, p.y + oy * w * 0.5, r * w, r * w * 0.46, 0, 0, 7); ctx.fill();
    }
  }
}

function islandRingPoints(isle, frac, altFrac, project) {
  const pts = [];
  for (let i = 0; i < 30; i++) {
    const a = i / 30 * Math.PI * 2;
    const wobble = 1 + 0.13 * Math.sin(a * 3 + isle.x * 0.01) + 0.07 * Math.sin(a * 7 + isle.z * 0.01);
    pts.push(project(isle.x + Math.cos(a) * isle.rx * frac * wobble,
                     isle.z + Math.sin(a) * isle.rz * frac * wobble,
                     6 + isle.peak * altFrac));
  }
  return pts;
}

function drawIsland(ctx, isle, project, pal, W, H) {
  const centre = project(isle.x, isle.z, isle.peak * 0.4);
  if (centre.behind && centre.depth <= 15) return;
  if (centre.x < -W * 1.4 || centre.x > W * 2.4) return;
  poly(ctx, islandRingPoints(isle, 1.07, 0.0, project), pal.sand);            // beach rim
  poly(ctx, islandRingPoints(isle, 1.0, 0.05, project), pal.land[isle.tone]); // coastal fields
  poly(ctx, islandRingPoints(isle, 0.74, 0.34, project), pal.land[(isle.tone + 1) % 3]);
  poly(ctx, islandRingPoints(isle, 0.46, 0.68, project), pal.land[(isle.tone + 2) % 3]);
  poly(ctx, islandRingPoints(isle, 0.22, 0.97, project), isle.peak > 380 ? pal.rock : pal.land[isle.tone]);
  // Field stripes + tree speckle, deterministic per island.
  const rng = makeRng(Math.abs(Math.round(isle.x * 3 + isle.z)) + 7);
  ctx.strokeStyle = 'rgba(255,246,190,0.35)'; ctx.lineWidth = Math.max(1, centre.scale * 2.2);
  for (let i = 0; i < 5; i++) {
    const a = rng() * Math.PI * 2, r1 = 0.35 + rng() * 0.5;
    const p1 = project(isle.x + Math.cos(a) * isle.rx * r1, isle.z + Math.sin(a) * isle.rz * r1, 20 + isle.peak * 0.25);
    const p2 = project(isle.x + Math.cos(a + 0.8) * isle.rx * r1, isle.z + Math.sin(a + 0.8) * isle.rz * r1, 20 + isle.peak * 0.25);
    if (!p1.behind && !p2.behind) { ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke(); }
  }
  ctx.fillStyle = 'rgba(24,64,34,0.75)';
  for (let i = 0; i < 46; i++) {
    const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * 0.88;
    const tx = isle.x + Math.cos(a) * isle.rx * r, tz = isle.z + Math.sin(a) * isle.rz * r;
    const p = project(tx, tz, groundHeightFt(tx, tz) + 26);
    if (p.behind) continue;
    const s = clamp(p.scale * 15, 1, 13);
    ctx.beginPath(); ctx.moveTo(p.x, p.y - s); ctx.lineTo(p.x - s * 0.55, p.y); ctx.lineTo(p.x + s * 0.55, p.y); ctx.closePath(); ctx.fill();
  }
  if (centre.depth > 950 && centre.depth < 4200 && centre.scale > 0.14 && centre.y < H * 0.80) {
    ctx.font = `700 ${clamp(centre.scale * 30, 11, 21)}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(10,30,40,0.55)';
    ctx.fillText(isle.name.toUpperCase(), centre.x + 1, centre.y + 1);
    ctx.fillStyle = 'rgba(255,252,235,0.92)';
    ctx.fillText(isle.name.toUpperCase(), centre.x, centre.y);
  }
}

function drawRunway(ctx, project, pal, time, lampRefit) {
  const r = WORLD.runway, hw = r.width / 2, hl = r.length / 2;
  const corners = [[-hw, -hl], [hw, -hl], [hw, hl], [-hw, hl]].map(([x, z]) => project(r.x + x, r.z + z, 14));
  if (corners.every((p) => p.behind)) return;
  poly(ctx, [[-hw - 26, -hl - 30], [hw + 26, -hl - 30], [hw + 26, hl + 30], [-hw - 26, hl + 30]]
    .map(([x, z]) => project(r.x + x, r.z + z, 10)), '#8f9296');
  poly(ctx, corners, '#33383e');
  // Threshold piano keys, centreline dashes, touchdown blocks.
  ctx.fillStyle = '#f4f6f2';
  for (let i = -2; i <= 2; i++) {
    poly(ctx, [[i * 11 - 3.4, -hl + 16], [i * 11 + 3.4, -hl + 16], [i * 11 + 3.4, -hl + 78], [i * 11 - 3.4, -hl + 78]]
      .map(([x, z]) => project(r.x + x, r.z + z, 15)), '#f4f6f2');
  }
  for (let z = -hl + 130; z < hl - 60; z += 92) {
    poly(ctx, [[-2.2, z], [2.2, z], [2.2, z + 46], [-2.2, z + 46]].map(([x, zz]) => project(r.x + x, r.z + zz, 15)), '#f4f6f2');
  }
  const num = project(r.x, r.z - hl + 128, 16);
  if (!num.behind && num.scale > 0.1) {
    ctx.font = `900 ${clamp(num.scale * 44, 12, 54)}px Arial, sans-serif`;
    ctx.textAlign = 'center'; ctx.fillStyle = '#f4f6f2';
    ctx.fillText('36', num.x, num.y);
  }
  // Edge lights + PAPI: four lamps, two white two red on the glidepath.
  for (let z = -hl; z <= hl; z += 98) for (const side of [-1, 1]) {
    const p = project(r.x + side * (hw + 9), r.z + z, 20);
    if (p.behind) continue;
    const glow = lampRefit || pal.skyTop === '#060d24' ? 1 : 0.55;
    ctx.fillStyle = `rgba(255,214,120,${glow})`;
    ctx.beginPath(); ctx.arc(p.x, p.y, clamp(p.scale * 5, 1.4, 6), 0, 7); ctx.fill();
  }
  for (let i = 0; i < 4; i++) {
    const p = project(r.x - hw - 34 - i * 15, r.z - hl + 190, 22);
    if (p.behind) continue;
    ctx.fillStyle = i < 2 ? '#ffffff' : '#ff4a3d';
    ctx.beginPath(); ctx.arc(p.x, p.y, clamp(p.scale * 6, 2, 8), 0, 7); ctx.fill();
  }
  // Windsock by the threshold, streaming with the breeze.
  const sockBase = project(r.x + hw + 52, r.z - hl + 60, 14);
  const sockTop = project(r.x + hw + 52, r.z - hl + 60, 96);
  if (!sockBase.behind) {
    ctx.strokeStyle = '#e8e4d8'; ctx.lineWidth = Math.max(1.5, sockBase.scale * 3);
    ctx.beginPath(); ctx.moveTo(sockBase.x, sockBase.y); ctx.lineTo(sockTop.x, sockTop.y); ctx.stroke();
    const flap = Math.sin(time * 6) * sockTop.scale * 4;
    ctx.fillStyle = '#ff7a2f';
    ctx.beginPath(); ctx.moveTo(sockTop.x, sockTop.y);
    ctx.lineTo(sockTop.x + sockTop.scale * 34, sockTop.y + flap);
    ctx.lineTo(sockTop.x, sockTop.y + sockTop.scale * 9); ctx.closePath(); ctx.fill();
  }
}

function drawLandmark(ctx, lm, project, pal, time) {
  const baseAlt = groundHeightFt(lm.x, lm.z);
  const base = project(lm.x, lm.z, baseAlt);
  if (base.behind || base.depth > 8000) return;
  const s = base.scale;
  if (lm.kind === 'lighthouse') {
    const top = project(lm.x, lm.z, baseAlt + lm.h);
    const w = clamp(s * 26, 3, 60);
    for (let i = 0; i < 5; i++) { // red/white bands
      const y1 = lerp(base.y, top.y, i / 5), y2 = lerp(base.y, top.y, (i + 1) / 5);
      const w1 = w * (1 - i * 0.09), w2 = w * (1 - (i + 1) * 0.09);
      poly(ctx, [{ x: base.x - w1, y: y1 }, { x: base.x + w1, y: y1 }, { x: base.x + w2, y: y2 }, { x: base.x - w2, y: y2 }],
        i % 2 ? '#e8e2d4' : '#c93b32');
    }
    ctx.fillStyle = '#26303a';
    ctx.fillRect(top.x - w * 0.62, top.y - clamp(s * 22, 4, 30), w * 1.24, clamp(s * 22, 4, 30));
    const sweep = 0.5 + 0.5 * Math.sin(time * 1.4 + lm.x);
    const beam = ctx.createRadialGradient(top.x, top.y, 2, top.x, top.y, clamp(s * 260, 30, 340));
    beam.addColorStop(0, `rgba(255,236,170,${0.85 * sweep + 0.25})`); beam.addColorStop(1, 'rgba(255,236,170,0)');
    ctx.fillStyle = beam; ctx.beginPath(); ctx.arc(top.x, top.y, clamp(s * 260, 30, 340), 0, 7); ctx.fill();
    ctx.fillStyle = '#ffe9a8'; ctx.beginPath(); ctx.arc(top.x, top.y, clamp(s * 10, 2.5, 12), 0, 7); ctx.fill();
  } else if (lm.kind === 'town') {
    const rng = makeRng(Math.round(lm.x + lm.z));
    for (let i = 0; i < 42; i++) {
      const hx = lm.x + (rng() - 0.5) * 520, hz = lm.z + (rng() - 0.5) * 420;
      const p = project(hx, hz, groundHeightFt(hx, hz));
      if (p.behind) continue;
      const w = clamp(p.scale * (26 + rng() * 22), 2, 46), h = clamp(p.scale * (20 + rng() * 30), 2, 52);
      ctx.fillStyle = ['#e6dbc4', '#d9c8a8', '#b8c4cc', '#e2b8a0'][i % 4];
      ctx.fillRect(p.x - w / 2, p.y - h, w, h);
      ctx.fillStyle = ['#8a4a38', '#6e4a3a', '#54626e'][i % 3];
      ctx.beginPath(); ctx.moveTo(p.x - w * 0.62, p.y - h); ctx.lineTo(p.x, p.y - h - w * 0.42); ctx.lineTo(p.x + w * 0.62, p.y - h); ctx.closePath(); ctx.fill();
      if (pal.skyTop !== '#2e6fb7') { ctx.fillStyle = '#ffd98a'; ctx.fillRect(p.x - w * 0.18, p.y - h * 0.62, Math.max(2, w * 0.16), Math.max(2, h * 0.2)); }
    }
    // Church spire, the town's full stop.
    const spireBase = project(lm.x + 40, lm.z + 30, groundHeightFt(lm.x, lm.z));
    const spireTop = project(lm.x + 40, lm.z + 30, groundHeightFt(lm.x, lm.z) + 150);
    if (!spireBase.behind) {
      const w = clamp(spireBase.scale * 30, 3, 40);
      poly(ctx, [{ x: spireBase.x - w, y: spireBase.y }, { x: spireBase.x + w, y: spireBase.y }, { x: spireTop.x, y: spireTop.y }], '#4a5560');
    }
  } else if (lm.kind === 'harbour') {
    const rng = makeRng(77);
    for (let i = 0; i < 9; i++) { // moored mail boats bobbing at the pier
      const bx = lm.x - 60 - rng() * 260, bz = lm.z + (rng() - 0.5) * 520;
      const p = project(bx, bz, 6 + Math.sin(time * 1.3 + i * 2) * 2);
      if (p.behind) continue;
      const w = clamp(p.scale * 52, 3, 70);
      ctx.fillStyle = ['#31556e', '#7a3b30', '#e6dbc4'][i % 3];
      ctx.beginPath(); ctx.moveTo(p.x - w / 2, p.y); ctx.lineTo(p.x + w / 2, p.y); ctx.lineTo(p.x + w * 0.34, p.y + w * 0.2); ctx.lineTo(p.x - w * 0.34, p.y + w * 0.2); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(240,240,230,0.9)'; ctx.lineWidth = Math.max(1, p.scale * 2.4);
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - w * 0.85); ctx.stroke();
      ctx.fillStyle = 'rgba(248,246,238,0.92)';
      ctx.beginPath(); ctx.moveTo(p.x, p.y - w * 0.85); ctx.lineTo(p.x + w * 0.42, p.y - w * 0.08); ctx.lineTo(p.x, p.y - w * 0.08); ctx.closePath(); ctx.fill();
    }
  } else if (lm.kind === 'mast') {
    const top = project(lm.x, lm.z, baseAlt + lm.h);
    ctx.strokeStyle = '#3c4650'; ctx.lineWidth = Math.max(1.4, s * 3.4);
    ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(top.x, top.y); ctx.stroke();
    for (let i = 1; i <= 4; i++) {
      const y = lerp(base.y, top.y, i / 5), w = clamp(s * 34, 3, 44) * (1 - i * 0.14);
      ctx.beginPath(); ctx.moveTo(base.x - w, y); ctx.lineTo(base.x + w, y); ctx.stroke();
    }
    ctx.fillStyle = Math.sin(time * 3.2) > 0 ? '#ff5040' : '#7a2018';
    ctx.beginPath(); ctx.arc(top.x, top.y, clamp(s * 7, 2, 9), 0, 7); ctx.fill();
  } else if (lm.kind === 'windmill') {
    const top = project(lm.x, lm.z, baseAlt + lm.h);
    const w = clamp(s * 34, 3, 52);
    poly(ctx, [{ x: base.x - w, y: base.y }, { x: base.x + w, y: base.y }, { x: top.x + w * 0.4, y: top.y }, { x: top.x - w * 0.4, y: top.y }], '#e2d6ba');
    ctx.strokeStyle = '#5a4a38'; ctx.lineWidth = Math.max(1.6, s * 4);
    for (let i = 0; i < 4; i++) {
      const a = time * 0.9 + i * Math.PI / 2;
      ctx.beginPath(); ctx.moveTo(top.x, top.y);
      ctx.lineTo(top.x + Math.cos(a) * w * 1.7, top.y + Math.sin(a) * w * 1.7); ctx.stroke();
    }
  }
}

function drawRing(ctx, ring, index, isNext, done, project, time, radar) {
  const [rx, rz, rAlt] = ring;
  const centre = project(rx, rz, rAlt);
  if (centre.behind) return;
  const radiusM = 95;
  const pts = [];
  for (let i = 0; i <= 36; i++) {
    const a = i / 36 * Math.PI * 2;
    pts.push(project(rx + Math.cos(a) * radiusM, rz, rAlt + Math.sin(a) * radiusM / FT));
  }
  const pulse = isNext ? 0.75 + 0.25 * Math.sin(time * 5) : 1;
  const colour = done ? 'rgba(120,220,150,0.5)' : isNext ? `rgba(255,196,48,${pulse})` : 'rgba(255,230,160,0.32)';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = colour;
  ctx.lineWidth = clamp(centre.scale * (isNext ? 15 : 10), 2.5, 26);
  ctx.beginPath();
  pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
  ctx.stroke();
  ctx.strokeStyle = done ? 'rgba(220,255,230,0.5)' : 'rgba(255,252,230,0.95)';
  ctx.lineWidth = clamp(centre.scale * 4.5, 1.2, 8);
  ctx.beginPath();
  pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
  ctx.stroke();
  if (isNext) { // beacon pillar + chevrons so the next gate reads at thumbnail size
    const foot = project(rx, rz, groundHeightFt(rx, rz));
    const grad = ctx.createLinearGradient(0, centre.y, 0, foot.y);
    grad.addColorStop(0, 'rgba(255,210,80,0.5)'); grad.addColorStop(1, 'rgba(255,210,80,0)');
    ctx.fillStyle = grad;
    const bw = clamp(centre.scale * 26, 3, 40);
    ctx.fillRect(centre.x - bw / 2, centre.y, bw, Math.max(0, foot.y - centre.y));
    ctx.fillStyle = '#ffc430';
    for (let i = 0; i < 3; i++) {
      const cy = centre.y - clamp(centre.scale * 150, 14, 90) - i * clamp(centre.scale * 42, 8, 34) + Math.sin(time * 5 - i) * 3;
      const cw = clamp(centre.scale * 46, 7, 44);
      ctx.beginPath(); ctx.moveTo(centre.x - cw, cy); ctx.lineTo(centre.x, cy + cw * 0.55); ctx.lineTo(centre.x + cw, cy);
      ctx.lineTo(centre.x + cw, cy - cw * 0.34); ctx.lineTo(centre.x, cy + cw * 0.2); ctx.lineTo(centre.x - cw, cy - cw * 0.34);
      ctx.closePath(); ctx.fill();
    }
  }
  if (centre.scale > 0.09 || radar) {
    ctx.font = `900 ${clamp(centre.scale * 52, 13, 40)}px Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(20,30,20,0.65)';
    ctx.fillText(String(index + 1), centre.x + 2, centre.y + clamp(centre.scale * 20, 5, 16) + 2);
    ctx.fillStyle = isNext ? '#ffe27a' : '#fff8e0';
    ctx.fillText(String(index + 1), centre.x, centre.y + clamp(centre.scale * 20, 5, 16));
  }
}

function drawDropTarget(ctx, drop, project, time) {
  const ground = groundHeightFt(drop.x, drop.z);
  const c = project(drop.x, drop.z, ground + 4);
  if (c.behind) return;
  for (const [rad, col] of [[150, 'rgba(255,90,60,0.85)'], [100, 'rgba(255,252,240,0.9)'], [52, 'rgba(255,90,60,0.95)']]) {
    const pts = [];
    for (let i = 0; i <= 28; i++) {
      const a = i / 28 * Math.PI * 2;
      pts.push(project(drop.x + Math.cos(a) * rad, drop.z + Math.sin(a) * rad, ground + 4));
    }
    ctx.strokeStyle = col; ctx.lineWidth = clamp(c.scale * 11, 2, 16);
    ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.stroke();
  }
  const poleTop = project(drop.x, drop.z, ground + 190);
  ctx.strokeStyle = '#f2ead2'; ctx.lineWidth = Math.max(1.6, c.scale * 3.4);
  ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(poleTop.x, poleTop.y); ctx.stroke();
  ctx.fillStyle = '#ff5a3c';
  const fw = clamp(c.scale * 62, 8, 74);
  ctx.beginPath(); ctx.moveTo(poleTop.x, poleTop.y);
  ctx.lineTo(poleTop.x + fw, poleTop.y + fw * 0.22 + Math.sin(time * 7) * 2);
  ctx.lineTo(poleTop.x, poleTop.y + fw * 0.46); ctx.closePath(); ctx.fill();
  if (c.scale > 0.08) {
    ctx.font = `900 ${clamp(c.scale * 40, 12, 32)}px Arial, sans-serif`;
    ctx.textAlign = 'center'; ctx.fillStyle = '#fff2d8';
    ctx.fillText(drop.label, c.x, c.y + clamp(c.scale * 66, 16, 52));
  }
}

function drawStormFront(ctx, project, W, H, stormZ, storm, time, flash) {
  if (storm <= 0.03) return;
  const left = project(-5200, stormZ, 2600), right = project(5200, stormZ, 2600);
  const leftFoot = project(-5200, stormZ, 0), rightFoot = project(5200, stormZ, 0);
  if (left.behind && right.behind) return;
  const grad = ctx.createLinearGradient(0, Math.min(left.y, right.y), 0, Math.max(leftFoot.y, rightFoot.y));
  grad.addColorStop(0, `rgba(30,38,56,${0.66 * storm})`);
  grad.addColorStop(0.75, `rgba(52,64,84,${0.52 * storm})`);
  grad.addColorStop(1, `rgba(90,104,124,${0.28 * storm})`);
  poly(ctx, [left, right, rightFoot, leftFoot], grad);
  ctx.strokeStyle = `rgba(200,216,235,${0.4 * storm})`; ctx.lineWidth = 1.4;
  const rng = makeRng(Math.floor(time * 3) + 5);
  for (let i = 0; i < 60 * storm; i++) {
    const x = rng() * W, y = rng() * H * 0.55, len = 26 + rng() * 60;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - len * 0.24, y + len); ctx.stroke();
  }
  if (flash > 0.25) { // forked lightning inside the front
    const rng2 = makeRng(Math.floor(time * 2.2) + 31);
    let x = W * (0.2 + rng2() * 0.6), y = H * 0.05;
    ctx.strokeStyle = `rgba(255,250,210,${flash})`; ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.moveTo(x, y);
    while (y < H * 0.52) { x += (rng2() - 0.5) * 70; y += 34 + rng2() * 44; ctx.lineTo(x, y); }
    ctx.stroke();
    ctx.fillStyle = `rgba(240,246,255,${flash * 0.34})`; ctx.fillRect(0, 0, W, H);
  }
}

function drawRain(ctx, W, H, rain, time, speedKt) {
  if (rain <= 0.03) return;
  ctx.strokeStyle = `rgba(205,225,245,${0.24 + rain * 0.4})`;
  ctx.lineWidth = 1.5;
  const rng = makeRng(Math.floor(time * 14));
  const count = Math.floor(rain * 190);
  const slant = 8 + speedKt * 0.12;
  for (let i = 0; i < count; i++) {
    const x = rng() * (W + 120) - 60, y = rng() * H, len = 16 + rng() * 30;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - slant, y + len); ctx.stroke();
  }
}

/** The mail plane from behind: big in frame, banking with the controls, prop a blur. */
export function drawChaseAircraft(ctx, W, H, plane, time) {
  const cx = W / 2, cy = H * 0.725 - plane.pitch * H * 0.05;
  const span = W * 0.335, body = H * 0.275;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(plane.roll * 0.78);
  // Soft shadow blob far below sells height over the water.
  ctx.fillStyle = 'rgba(8,26,38,0.30)';
  ctx.beginPath(); ctx.ellipse(0, body * 0.86, span * 0.34, body * 0.10, 0, 0, 7); ctx.fill();
  // Tailplane + fin (nearest the camera, drawn first).
  ctx.fillStyle = '#b83a30';
  ctx.beginPath();
  ctx.moveTo(-span * 0.20, body * 0.30); ctx.lineTo(span * 0.20, body * 0.30);
  ctx.lineTo(span * 0.16, body * 0.42); ctx.lineTo(-span * 0.16, body * 0.42); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#d84a3c';
  ctx.beginPath();
  ctx.moveTo(-span * 0.028, body * 0.34); ctx.lineTo(0, -body * 0.10); ctx.lineTo(span * 0.045, body * 0.34);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f7e8c8';
  ctx.font = `900 ${Math.round(body * 0.13)}px Georgia, serif`; ctx.textAlign = 'center';
  ctx.fillText('GP·8', 0, body * 0.30);
  // Fuselage: cream teardrop with a red cheatline, tapering away from us.
  const fus = ctx.createLinearGradient(0, -body * 0.34, 0, body * 0.42);
  fus.addColorStop(0, '#fdf6e0'); fus.addColorStop(0.55, '#f2e3ba'); fus.addColorStop(1, '#d9bd85');
  ctx.fillStyle = fus;
  ctx.beginPath();
  ctx.moveTo(0, -body * 0.40);
  ctx.bezierCurveTo(span * 0.075, -body * 0.34, span * 0.085, body * 0.05, span * 0.052, body * 0.36);
  ctx.lineTo(-span * 0.052, body * 0.36);
  ctx.bezierCurveTo(-span * 0.085, body * 0.05, -span * 0.075, -body * 0.34, 0, -body * 0.40);
  ctx.fill();
  ctx.fillStyle = '#c93b32';
  ctx.fillRect(-span * 0.062, body * 0.10, span * 0.124, body * 0.055);
  // Cabin windows + pilot silhouette.
  ctx.fillStyle = '#274b5e';
  ctx.beginPath(); ctx.ellipse(0, -body * 0.13, span * 0.052, body * 0.115, 0, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(190,225,245,0.75)';
  ctx.beginPath(); ctx.ellipse(-span * 0.018, -body * 0.17, span * 0.020, body * 0.055, -0.4, 0, 7); ctx.fill();
  ctx.fillStyle = '#3a2c22';
  ctx.beginPath(); ctx.arc(0, -body * 0.10, body * 0.045, 0, 7); ctx.fill(); // pilot's head
  ctx.fillStyle = '#8a5a34'; ctx.fillRect(-body * 0.05, -body * 0.065, body * 0.10, body * 0.07); // leather jacket
  // Main wing with red tips, flap deflection, aileron hints.
  const wingY = -body * 0.16, flapDrop = plane.flaps * body * 0.045;
  for (const side of [-1, 1]) {
    const wing = ctx.createLinearGradient(side * span * 0.05, wingY, side * span * 0.5, wingY);
    wing.addColorStop(0, '#f7ecc9'); wing.addColorStop(0.78, '#ecd9a8'); wing.addColorStop(1, '#c93b32');
    ctx.fillStyle = wing;
    ctx.beginPath();
    ctx.moveTo(side * span * 0.045, wingY - body * 0.055);
    ctx.lineTo(side * span * 0.5, wingY - body * 0.015);
    ctx.lineTo(side * span * 0.5, wingY + body * 0.045 + flapDrop);
    ctx.lineTo(side * span * 0.045, wingY + body * 0.075 + flapDrop);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(120,90,50,0.55)'; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(side * span * 0.30, wingY - body * 0.032);
    ctx.lineTo(side * span * 0.30, wingY + body * 0.062 + flapDrop); ctx.stroke();
    // Struts down to the fuselage.
    ctx.strokeStyle = '#7a5c38'; ctx.lineWidth = Math.max(2.4, body * 0.016);
    ctx.beginPath(); ctx.moveTo(side * span * 0.30, wingY + body * 0.05);
    ctx.lineTo(side * span * 0.045, body * 0.22); ctx.stroke();
    // Navigation light: red port, green starboard, blinking.
    const blink = Math.sin(time * 4.4) > 0.2 ? 1 : 0.35;
    ctx.fillStyle = side < 0 ? `rgba(255,64,48,${blink})` : `rgba(64,255,140,${blink})`;
    ctx.beginPath(); ctx.arc(side * span * 0.495, wingY + body * 0.016, body * 0.028, 0, 7); ctx.fill();
  }
  // Landing gear + spats when down.
  if (plane.gearDown) {
    for (const side of [-1, 1]) {
      ctx.strokeStyle = '#4a4238'; ctx.lineWidth = Math.max(3, body * 0.022);
      ctx.beginPath(); ctx.moveTo(side * span * 0.05, body * 0.24);
      ctx.lineTo(side * span * 0.115, body * 0.47); ctx.stroke();
      ctx.fillStyle = '#c93b32';
      ctx.beginPath(); ctx.ellipse(side * span * 0.118, body * 0.50, span * 0.026, body * 0.085, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#22262b';
      ctx.beginPath(); ctx.ellipse(side * span * 0.118, body * 0.565, span * 0.024, body * 0.045, 0, 0, 7); ctx.fill();
    }
  }
  // Engine cowling + spinning propeller disc at the far end.
  ctx.fillStyle = '#a8322a';
  ctx.beginPath(); ctx.ellipse(0, -body * 0.395, span * 0.055, body * 0.075, 0, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(40,36,32,0.30)';
  ctx.beginPath(); ctx.ellipse(0, -body * 0.43, span * 0.155, body * 0.155, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(30,26,22,0.75)'; ctx.lineWidth = Math.max(3, body * 0.028); ctx.lineCap = 'round';
  for (let i = 0; i < 2; i++) {
    const a = plane.propAngle + i * Math.PI;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * span * 0.02, -body * 0.43 + Math.sin(a) * body * 0.02);
    ctx.lineTo(Math.cos(a) * span * 0.15, -body * 0.43 + Math.sin(a) * body * 0.15);
    ctx.stroke();
  }
  ctx.fillStyle = '#f2c14e';
  ctx.beginPath(); ctx.arc(0, -body * 0.43, body * 0.030, 0, 7); ctx.fill();
  // Exhaust puffs trailing when the engine works hard.
  if (plane.throttle > 0.55) {
    const rng = makeRng(Math.floor(time * 9));
    ctx.fillStyle = 'rgba(240,242,245,0.4)';
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.arc((rng() - 0.5) * span * 0.06, body * (0.30 + i * 0.11), body * (0.028 + i * 0.02), 0, 7);
      ctx.fill();
    }
  }
  ctx.restore();
}

/** Full scene draw. state carries plane, sortie, ringIndex, view, palette, weather and fx. */
export function drawScene(ctx, W, H, state) {
  const { plane, sortie, pal, time, view } = state;
  drawSkyAndSea(ctx, W, H, plane, pal, time, sortie.storm);
  const project = makeProjector(plane, W, H, view);
  drawSeaGrid(ctx, project, plane, pal);
  drawStormFront(ctx, project, W, H, state.stormZ, sortie.storm, time, state.flash);
  const islandsFarToNear = [...ISLANDS].sort((a, b) =>
    Math.hypot(b.x - plane.x, b.z - plane.z) - Math.hypot(a.x - plane.x, a.z - plane.z));
  for (const isle of islandsFarToNear) drawIsland(ctx, isle, project, pal, W, H);
  drawRunway(ctx, project, pal, time, state.refits && state.refits.lamp);
  const landmarksFarToNear = [...LANDMARKS].sort((a, b) =>
    Math.hypot(b.x - plane.x, b.z - plane.z) - Math.hypot(a.x - plane.x, a.z - plane.z));
  for (const lm of landmarksFarToNear) drawLandmark(ctx, lm, project, pal, time);
  if (sortie.drop && !state.cargoDropped) drawDropTarget(ctx, sortie.drop, project, time);
  // Only the next gate and the one after it: the whole course lives on the minimap.
  sortie.rings.forEach((ring, i) => {
    if (i === state.ringIndex || i === state.ringIndex + 1) {
      drawRing(ctx, ring, i, i === state.ringIndex, false, project, time, state.refits && state.refits.radar);
    }
  });
  if (state.cargoAnim) { // crate under its parachute, falling toward the cross
    const c = state.cargoAnim;
    const p = project(c.x, c.z, c.altFt);
    if (!p.behind) {
      const s = clamp(p.scale * 30, 5, 54);
      ctx.fillStyle = '#ff8a4a';
      ctx.beginPath(); ctx.arc(p.x, p.y - s * 0.9, s * 0.95, Math.PI, 0); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(60,44,28,0.8)'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(p.x - s * 0.9, p.y - s * 0.9); ctx.lineTo(p.x, p.y);
      ctx.moveTo(p.x + s * 0.9, p.y - s * 0.9); ctx.lineTo(p.x, p.y); ctx.stroke();
      ctx.fillStyle = '#8a5f34'; ctx.fillRect(p.x - s * 0.34, p.y, s * 0.68, s * 0.55);
      ctx.strokeStyle = '#5f3f20'; ctx.strokeRect(p.x - s * 0.34, p.y, s * 0.68, s * 0.55);
    }
  }
  drawClouds(ctx, project, W, sortie.storm, time);
  // Gulls wheeling near the harbour — small white ticks of life.
  ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
  for (let i = 0; i < 7; i++) {
    const a = time * 0.35 + i * 0.9;
    const gx = plane.x + Math.sin(a) * 420 + 160, gz = plane.z + 700 + Math.cos(a * 1.3) * 300;
    const p = project(gx, gz, plane.altFt + 60 + Math.sin(time * 2 + i) * 26);
    if (p.behind) continue;
    const s = clamp(p.scale * 22, 3, 20), flap = Math.sin(time * 9 + i * 2) * s * 0.5;
    ctx.beginPath();
    ctx.moveTo(p.x - s, p.y - flap); ctx.quadraticCurveTo(p.x - s * 0.3, p.y + s * 0.3, p.x, p.y);
    ctx.quadraticCurveTo(p.x + s * 0.3, p.y + s * 0.3, p.x + s, p.y - flap);
    ctx.stroke();
  }
  if (view === 'chase') drawChaseAircraft(ctx, W, H, plane, time);
  drawRain(ctx, W, H, sortie.rain, time, plane.speedKt);
  // Gentle vignette for the painted-postcard feel.
  const vig = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.98);
  vig.addColorStop(0, 'rgba(0,0,0,0)'); vig.addColorStop(1, 'rgba(6,14,24,0.34)');
  ctx.fillStyle = vig; ctx.fillRect(0, 0, W, H);
}
