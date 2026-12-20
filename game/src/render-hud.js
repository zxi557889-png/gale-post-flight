// render-hud.js — instruments, cockpit panel, and every screen that is not the sky itself:
// title, campaign briefing with refit shop and career log, debrief, help, pause, win, game over.

import { ISLANDS, SORTIES, REFITS, HONOURS, WORLD } from './world-data.js';
import { clamp, headingDeg, compassPoint } from './flight-model.js';

export const INK = '#f7efda';
export const GOLD = '#ffc430';
export const PANEL = 'rgba(13,26,38,0.86)';
export const PANEL_EDGE = 'rgba(255,196,48,0.55)';

export function panel(ctx, x, y, w, h, radius = 14) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fillStyle = PANEL; ctx.fill();
  ctx.strokeStyle = PANEL_EDGE; ctx.lineWidth = 1.6; ctx.stroke();
}

export function label(ctx, text, x, y, size, colour = INK, align = 'left', weight = 700) {
  ctx.font = `${weight} ${size}px Arial, sans-serif`;
  ctx.textAlign = align; ctx.fillStyle = colour;
  ctx.fillText(text, x, y);
}

function bar(ctx, x, y, w, h, frac, colour, back = 'rgba(255,255,255,0.16)') {
  ctx.fillStyle = back;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, h / 2); ctx.fill();
  ctx.fillStyle = colour;
  const fw = clamp(frac, 0, 1) * w;
  if (fw > 2) { ctx.beginPath(); ctx.roundRect(x, y, fw, h, h / 2); ctx.fill(); }
}

function gaugeFace(ctx, cx, cy, r, title) {
  const face = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.1, cx, cy, r);
  face.addColorStop(0, '#2c3a46'); face.addColorStop(1, '#10181f');
  ctx.fillStyle = face;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fill();
  ctx.strokeStyle = '#c8a24e'; ctx.lineWidth = Math.max(2, r * 0.07); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,240,200,0.85)'; ctx.lineWidth = Math.max(1.4, r * 0.035);
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + i / 10 * Math.PI * 1.5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * 0.78, cy + Math.sin(a) * r * 0.78);
    ctx.lineTo(cx + Math.cos(a) * r * 0.92, cy + Math.sin(a) * r * 0.92);
    ctx.stroke();
  }
  label(ctx, title, cx, cy + r * 0.52, Math.max(10, r * 0.30), '#e8d9ae', 'center', 800);
}

function needle(ctx, cx, cy, r, frac, colour = '#ffb03a') {
  const a = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
  ctx.strokeStyle = colour; ctx.lineWidth = Math.max(2.4, r * 0.07); ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(a) * r * 0.80, cy + Math.sin(a) * r * 0.80); ctx.stroke();
  ctx.fillStyle = '#e8d9ae'; ctx.beginPath(); ctx.arc(cx, cy, r * 0.10, 0, 7); ctx.fill();
}

/** Cockpit view: window pillars, cowling, lit six-pack of gauges, yoke, warning lamps. */
export function drawCockpit(ctx, W, H, G) {
  const p = G.plane, time = G.time;
  // Rain beads crawling on the windscreen.
  if (G.sortie.rain > 0.03) {
    ctx.strokeStyle = 'rgba(210,230,250,0.5)'; ctx.lineWidth = 2;
    for (let i = 0; i < 46; i++) {
      const x = ((i * 197.3 + time * 60) % W), y = ((i * 131.7 + time * 260) % (H * 0.62));
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 5, y + 17); ctx.stroke();
    }
  }
  // Pillars + glareshield.
  ctx.fillStyle = '#1c262e';
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(W * 0.055, 0); ctx.lineTo(W * 0.115, H * 0.66); ctx.lineTo(0, H * 0.72); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(W, 0); ctx.lineTo(W * 0.945, 0); ctx.lineTo(W * 0.885, H * 0.66); ctx.lineTo(W, H * 0.72); ctx.closePath(); ctx.fill();
  ctx.fillRect(0, 0, W, H * 0.045);
  // Engine cowling nose with the prop disc beyond it.
  const nose = ctx.createLinearGradient(0, H * 0.55, 0, H * 0.78);
  nose.addColorStop(0, '#c93b32'); nose.addColorStop(1, '#8a2a22');
  ctx.fillStyle = nose;
  ctx.beginPath();
  ctx.moveTo(W * 0.375, H * 0.72); ctx.quadraticCurveTo(W * 0.5, H * 0.50, W * 0.625, H * 0.72);
  ctx.lineTo(W * 0.625, H * 0.80); ctx.lineTo(W * 0.375, H * 0.80); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(35,30,26,0.22)';
  ctx.beginPath(); ctx.ellipse(W / 2, H * 0.535, W * 0.078, H * 0.088, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(25,21,18,0.55)'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  for (let i = 0; i < 2; i++) {
    const a = p.propAngle + i * Math.PI;
    ctx.beginPath(); ctx.moveTo(W / 2, H * 0.535);
    ctx.lineTo(W / 2 + Math.cos(a) * W * 0.058, H * 0.535 + Math.sin(a) * H * 0.066); ctx.stroke();
  }
  ctx.fillStyle = '#f2c14e';
  ctx.beginPath(); ctx.arc(W / 2, H * 0.535, 9, 0, 7); ctx.fill();
  // Instrument panel.
  const panelY = H * 0.685;
  const panelGrad = ctx.createLinearGradient(0, panelY, 0, H);
  panelGrad.addColorStop(0, '#33414c'); panelGrad.addColorStop(0.12, '#232f38'); panelGrad.addColorStop(1, '#141d24');
  ctx.fillStyle = panelGrad; ctx.fillRect(0, panelY, W, H - panelY);
  ctx.fillStyle = '#c8a24e'; ctx.fillRect(0, panelY, W, 3);
  const r = H * 0.088, gy = panelY + H * 0.125;
  const gauges = [
    ['SPEED kt', p.speedKt / 180, Math.round(p.speedKt)],
    ['ALTITUDE', (p.altFt % 1000) / 1000, Math.round(p.altFt)],
    ['CLIMB', 0.5 + p.vsiFpm / 4000, Math.round(p.vsiFpm / 10) * 10],
    ['HEADING', headingDeg(p.heading) / 360, Math.round(headingDeg(p.heading)) + '°'],
    ['FUEL', p.fuel / p.fuelMax, Math.round(p.fuel)],
    ['RPM', p.throttle * (p.engine / 100), Math.round(p.throttle * 24)],
  ];
  gauges.forEach(([title, frac, value], i) => {
    const cx = W * (0.155 + i * 0.138);
    gaugeFace(ctx, cx, gy, r, title);
    if (title === 'ALTITUDE') needle(ctx, cx, gy, r, (p.altFt % 10000) / 10000, '#e8f2ff');
    needle(ctx, cx, gy, r, frac);
    label(ctx, String(value), cx, gy - r * 0.34, Math.max(13, r * 0.42), '#fff6dc', 'center', 900);
  });
  // Artificial horizon ball between the gauges' second row.
  const hx = W * 0.5, hy = panelY + H * 0.255, hr = H * 0.052;
  ctx.save();
  ctx.beginPath(); ctx.arc(hx, hy, hr, 0, 7); ctx.clip();
  ctx.translate(hx, hy); ctx.rotate(-p.roll);
  ctx.fillStyle = '#4a90c4'; ctx.fillRect(-hr, -hr + p.pitch * hr * 1.6, hr * 2, hr * 2);
  ctx.fillStyle = '#7a5a34'; ctx.fillRect(-hr, p.pitch * hr * 1.6, hr * 2, hr * 2);
  ctx.restore();
  ctx.strokeStyle = '#c8a24e'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(hx, hy, hr, 0, 7); ctx.stroke();
  ctx.strokeStyle = GOLD; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(hx - hr * 0.7, hy); ctx.lineTo(hx - hr * 0.18, hy);
  ctx.moveTo(hx + hr * 0.18, hy); ctx.lineTo(hx + hr * 0.7, hy); ctx.stroke();
  // Warning lamps: stall, gear, fuel, flaps.
  const lamps = [
    ['STALL', p.stalled, '#ff4030'], ['GEAR', p.gearDown, '#3ee07a'],
    ['FUEL', p.fuel < 22, '#ffb03a'], ['FLAP', p.flaps > 0, '#4ab8ff'],
  ];
  lamps.forEach(([name, lit, colour], i) => {
    const lx = W * 0.055 + i * W * 0.085, ly = panelY + H * 0.235;
    ctx.fillStyle = lit ? colour : 'rgba(255,255,255,0.13)';
    ctx.beginPath(); ctx.roundRect(lx, ly, W * 0.072, H * 0.042, 7); ctx.fill();
    label(ctx, name, lx + W * 0.036, ly + H * 0.030, Math.max(11, H * 0.021), lit ? '#14202a' : 'rgba(240,240,230,0.5)', 'center', 900);
  });
  // Placard + throttle quadrant + yoke that tilts with the roll input.
  label(ctx, 'GALE POST · GP·8', W * 0.945, panelY + H * 0.255, Math.max(12, H * 0.024), '#e8d9ae', 'right', 900);
  label(ctx, `THR ${Math.round(p.throttle * 100)}%`, W * 0.945, panelY + H * 0.292, Math.max(11, H * 0.020), INK, 'right');
  bar(ctx, W * 0.845, panelY + H * 0.300, W * 0.10, 9, p.throttle, GOLD);
  ctx.save();
  ctx.translate(W * 0.5, H * 1.07); ctx.rotate(p.roll * 0.55);
  ctx.strokeStyle = '#10161c'; ctx.lineWidth = H * 0.018; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -H * 0.10); ctx.stroke();
  ctx.beginPath(); ctx.arc(0, -H * 0.12, W * 0.037, Math.PI * 0.95, Math.PI * 2.05); ctx.stroke();
  ctx.restore();
}

function nextObjective(G) {
  const s = G.sortie;
  if (G.ringIndex < s.rings.length) return { kind: 'ring', ring: s.rings[G.ringIndex] };
  if (s.drop && !G.cargoDropped) return { kind: 'drop', x: s.drop.x, z: s.drop.z };
  return { kind: 'land', x: WORLD.runway.x, z: WORLD.runway.z - WORLD.runway.length / 2 };
}

/** In-flight HUD: objective banner, compass tape, instruments, damage, minimap, warnings. */
export function drawHud(ctx, W, H, G) {
  const p = G.plane, s = G.sortie;
  const u = H / 720; // unit scale, authored at 720p
  // Objective banner.
  panel(ctx, W * 0.5 - 330 * u, 14 * u, 660 * u, 62 * u, 12);
  label(ctx, `SORTIE ${s.id}/8 · ${s.title.toUpperCase()}`, W / 2, 40 * u, 19 * u, GOLD, 'center', 900);
  const obj = nextObjective(G);
  const objText = obj.kind === 'ring' ? `Thread ring ${G.ringIndex + 1} of ${s.rings.length} — ${s.cargo}`
    : obj.kind === 'drop' ? `SPACE to drop: ${s.cargo}` : 'Land on Kestrel Harbour runway 36 — gear down, gentle sink';
  label(ctx, objText, W / 2, 65 * u, 16.5 * u, INK, 'center', 700);
  // Compass tape under the banner.
  const hdg = headingDeg(p.heading);
  panel(ctx, W * 0.5 - 210 * u, 84 * u, 420 * u, 34 * u, 9);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(W * 0.5 - 210 * u, 84 * u, 420 * u, 34 * u, 9); ctx.clip();
  for (let d = -60; d <= 60; d += 15) {
    const deg = ((Math.round(hdg / 15) * 15 + d) % 360 + 360) % 360;
    const x = W / 2 + (d - (hdg % 15)) * 3.4 * u;
    const txt = deg % 90 === 0 ? compassPoint(deg) : String(Math.round(deg / 10)).padStart(2, '0');
    label(ctx, txt, x, 108 * u, (deg % 90 === 0 ? 19 : 14) * u, deg === 0 ? GOLD : INK, 'center', 900);
  }
  ctx.restore();
  ctx.fillStyle = GOLD;
  ctx.beginPath(); ctx.moveTo(W / 2 - 8 * u, 84 * u); ctx.lineTo(W / 2 + 8 * u, 84 * u); ctx.lineTo(W / 2, 96 * u); ctx.closePath(); ctx.fill();
  // Left instrument stack: altitude, speed, climb.
  panel(ctx, 16 * u, 96 * u, 196 * u, 196 * u);
  label(ctx, 'ALTITUDE', 34 * u, 128 * u, 14 * u, '#b9d4e4');
  label(ctx, `${Math.round(p.altFt).toLocaleString()} ft`, 34 * u, 166 * u, 34 * u, '#ffffff', 'left', 900);
  label(ctx, 'AIRSPEED', 34 * u, 196 * u, 14 * u, '#b9d4e4');
  label(ctx, `${Math.round(p.speedKt)} kt`, 34 * u, 232 * u, 34 * u, p.stalled ? '#ff6a55' : '#ffffff', 'left', 900);
  label(ctx, `CLIMB ${p.vsiFpm >= 0 ? '+' : ''}${Math.round(p.vsiFpm / 10) * 10} ft/min`, 34 * u, 262 * u, 16 * u, INK);
  bar(ctx, 34 * u, 272 * u, 160 * u, 8 * u, p.speedKt / 175, p.stalled ? '#ff5040' : '#4ab8ff');
  // Right stack: heading, wind, next objective range + bearing arrow.
  panel(ctx, W - 212 * u, 96 * u, 196 * u, 196 * u);
  label(ctx, 'HEADING', W - 194 * u, 128 * u, 14 * u, '#b9d4e4');
  label(ctx, `${String(Math.round(hdg)).padStart(3, '0')}° ${compassPoint(hdg)}`, W - 194 * u, 166 * u, 32 * u, '#ffffff', 'left', 900);
  label(ctx, `WIND ${s.windKt} kt G${s.windKt + s.gustKt}`, W - 194 * u, 196 * u, 17 * u, INK, 'left', 800);
  const tx = obj.kind === 'ring' ? obj.ring[0] : obj.x, tz = obj.kind === 'ring' ? obj.ring[1] : obj.z;
  const dist = Math.hypot(tx - p.x, tz - p.z);
  const bearing = headingDeg(Math.atan2(tx - p.x, tz - p.z));
  const rel = ((bearing - hdg + 540) % 360) - 180;
  label(ctx, obj.kind === 'ring' ? `RING ${G.ringIndex + 1}` : obj.kind === 'drop' ? 'DROP ZONE' : 'RUNWAY 36',
    W - 194 * u, 226 * u, 14 * u, '#b9d4e4');
  label(ctx, `${dist >= 1000 ? (dist / 1000).toFixed(1) + ' km' : Math.round(dist) + ' m'} · ${String(Math.round(bearing)).padStart(3, '0')}°`,
    W - 194 * u, 254 * u, 21 * u, GOLD, 'left', 900);
  ctx.save();
  ctx.translate(W - 52 * u, 240 * u); ctx.rotate(rel * Math.PI / 180);
  ctx.fillStyle = GOLD;
  ctx.beginPath(); ctx.moveTo(0, -20 * u); ctx.lineTo(11 * u, 14 * u); ctx.lineTo(0, 6 * u); ctx.lineTo(-11 * u, 14 * u); ctx.closePath(); ctx.fill();
  ctx.restore();
  const cockpit = G.view === 'cockpit';
  // Bottom-left: per-system damage + fuel (the cockpit panel carries these instead).
  if (!cockpit) {
  panel(ctx, 16 * u, H - 168 * u, 248 * u, 152 * u);
  label(ctx, 'AIRFRAME', 34 * u, H - 138 * u, 14 * u, '#b9d4e4', 'left', 900);
  const systems = [
    ['HULL', p.hull / p.hullMax, p.hull], ['ENGINE', p.engine / 100, p.engine],
    ['FLAPS', p.flapsHealth / 100, p.flapsHealth], ['FUEL', p.fuel / p.fuelMax, p.fuel],
  ];
  systems.forEach(([name, frac, val], i) => {
    const y = H - 124 * u + i * 27 * u;
    label(ctx, name, 34 * u, y + 12 * u, 14 * u, INK, 'left', 800);
    bar(ctx, 104 * u, y, 108 * u, 12 * u, frac, frac > 0.5 ? '#3ee07a' : frac > 0.25 ? '#ffb03a' : '#ff5040');
    label(ctx, String(Math.round(val)), 220 * u, y + 12 * u, 14 * u, INK, 'left', 800);
  });
  // Bottom-right: throttle, configuration, score.
  panel(ctx, W - 264 * u, H - 168 * u, 248 * u, 152 * u);
  label(ctx, `THROTTLE ${Math.round(p.throttle * 100)}%`, W - 246 * u, H - 138 * u, 16 * u, INK, 'left', 900);
  bar(ctx, W - 246 * u, H - 128 * u, 212 * u, 13 * u, p.throttle, GOLD);
  label(ctx, `GEAR ${p.gearDown ? 'DOWN ▾' : 'UP ▴'}`, W - 246 * u, H - 92 * u, 17 * u, p.gearDown ? '#3ee07a' : '#ffb03a', 'left', 900);
  label(ctx, `FLAPS ${Math.round(p.flaps * 3)}/3`,
    W - 246 * u, H - 66 * u, 17 * u, '#4ab8ff', 'left', 900);
  label(ctx, `SCORE ${G.score.toLocaleString()} · ¤${G.credits.toLocaleString()}`, W - 246 * u, H - 36 * u, 17 * u, GOLD, 'left', 900);
  }
  // Minimap: isles, rings, runway, the plane as an arrow.
  const mapR = 74 * u, mapX = W - 108 * u, mapY = 392 * u;
  ctx.beginPath(); ctx.arc(mapX, mapY, mapR, 0, 7);
  ctx.fillStyle = 'rgba(16,44,64,0.88)'; ctx.fill();
  ctx.strokeStyle = PANEL_EDGE; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.save();
  ctx.beginPath(); ctx.arc(mapX, mapY, mapR - 2, 0, 7); ctx.clip();
  const toMap = (x, z) => [mapX + x / 6800 * mapR, mapY - (z - 2900) / 6800 * mapR];
  ctx.fillStyle = '#5d9a52';
  for (const isle of ISLANDS) {
    const [ix, iy] = toMap(isle.x, isle.z);
    ctx.beginPath(); ctx.ellipse(ix, iy, isle.rx / 6800 * mapR, isle.rz / 6800 * mapR, 0, 0, 7); ctx.fill();
  }
  const [rwx, rwy] = toMap(WORLD.runway.x, WORLD.runway.z);
  ctx.fillStyle = '#f4f6f2'; ctx.fillRect(rwx - 2, rwy - 9 * u, 4, 18 * u);
  s.rings.forEach((ring, i) => {
    const [rx, ry] = toMap(ring[0], ring[1]);
    ctx.fillStyle = i < G.ringIndex ? '#3ee07a' : i === G.ringIndex ? GOLD : 'rgba(255,240,200,0.7)';
    ctx.beginPath(); ctx.arc(rx, ry, (i === G.ringIndex ? 6 : 4) * u, 0, 7); ctx.fill();
  });
  if (s.drop && !G.cargoDropped) {
    const [dx, dy] = toMap(s.drop.x, s.drop.z);
    ctx.strokeStyle = '#ff5a3c'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(dx - 6 * u, dy - 6 * u); ctx.lineTo(dx + 6 * u, dy + 6 * u);
    ctx.moveTo(dx + 6 * u, dy - 6 * u); ctx.lineTo(dx - 6 * u, dy + 6 * u); ctx.stroke();
  }
  const [px, py] = toMap(p.x, p.z);
  ctx.save(); ctx.translate(px, py); ctx.rotate(p.heading);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.moveTo(0, -10 * u); ctx.lineTo(6 * u, 8 * u); ctx.lineTo(0, 4 * u); ctx.lineTo(-6 * u, 8 * u); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.restore();
  label(ctx, 'KESTREL ISLES', mapX, mapY - mapR - 10 * u, 12.5 * u, '#eaf4ff', 'center', 800);
  // Warnings + toasts.
  if (p.stalled) {
    const blink = Math.sin(G.time * 9) > -0.2;
    if (blink) {
      panel(ctx, W / 2 - 150 * u, H * 0.30, 300 * u, 52 * u, 10);
      label(ctx, '⚠ STALL — NOSE DOWN', W / 2, H * 0.30 + 35 * u, 23 * u, '#ff6a55', 'center', 900);
    }
  } else if (p.altFt - G.groundFt < 190 && !p.onGround) {
    label(ctx, '⚠ TERRAIN', W / 2, H * 0.30 + 30 * u, 22 * u, '#ffb03a', 'center', 900);
  }
  const toastY = cockpit ? H * 0.585 : H * 0.795;
  G.messages.slice(-2).forEach((m, i) => {
    const alpha = clamp(m.until - G.time, 0, 1);
    ctx.globalAlpha = alpha;
    panel(ctx, W / 2 - 260 * u, toastY + i * 44 * u, 520 * u, 38 * u, 10);
    label(ctx, m.text, W / 2, toastY + i * 44 * u + 26 * u, 18 * u, GOLD, 'center', 900);
    ctx.globalAlpha = 1;
  });
  if (!cockpit) label(ctx, 'Arrows/A,D steer · W/S throttle · F flaps · G gear · SPACE drop · C cockpit · H help',
    W / 2, H - 14 * u, 14.5 * u, 'rgba(247,239,218,0.85)', 'center', 700);
}

function bigTitle(ctx, W, H, title, subtitle) {
  ctx.font = `900 ${Math.round(H * 0.082)}px Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(8,20,32,0.65)';
  ctx.fillText(title, W / 2 + 4, H * 0.155 + 4);
  const grad = ctx.createLinearGradient(0, H * 0.08, 0, H * 0.17);
  grad.addColorStop(0, '#fff3c4'); grad.addColorStop(1, GOLD);
  ctx.fillStyle = grad;
  ctx.fillText(title, W / 2, H * 0.155);
  label(ctx, subtitle, W / 2, H * 0.205, H * 0.027, INK, 'center', 800);
}

export function drawTitle(ctx, W, H, G) {
  ctx.fillStyle = 'rgba(6,16,28,0.34)'; ctx.fillRect(0, 0, W, H);
  bigTitle(ctx, W, H, 'GALE POST', 'Storm-Season Mail Runs over the Kestrel Isles');
  panel(ctx, W * 0.5 - 400, H * 0.245, 800, H * 0.335);
  const lines = [
    'Eight sorties. One little mail plane. A typhoon coming up the strait.',
    'Thread the golden gates, drop medicine and letters on the painted cross,',
    'and bring her home to Kestrel Harbour — gently, if the gale allows.',
    '',
    'Between sorties: spend your pay on 12 refits, patch the hull, read the',
    'flight recorder, and chase 12 honours across the season.',
  ];
  lines.forEach((line, i) => label(ctx, line, W / 2, H * 0.245 + 52 + i * 34, 21, INK, 'center', 600));
  const stats = `8 SORTIES   ·   12 REFITS   ·   12 HONOURS   ·   COCKPIT + CHASE VIEWS   ·   STORM FRONTS`;
  label(ctx, stats, W / 2, H * 0.245 + 52 + lines.length * 34 + 8, 16.5, GOLD, 'center', 900);
  const bx = W / 2 - 190, by = H * 0.645, bw = 380, bh = 64;
  ctx.fillStyle = '#c93b32';
  ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 14); ctx.fill();
  ctx.strokeStyle = '#ffe2a8'; ctx.lineWidth = 2.4; ctx.stroke();
  label(ctx, G.sortieIndex > 0 ? '▶  CONTINUE THE SEASON' : '▶  BEGIN SORTIE 1', W / 2, by + 42, 25, '#fff6dc', 'center', 900);
  G.clickZones = [{ x: bx, y: by, w: bw, h: bh, action: 'begin' }];
  label(ctx, 'ENTER / click to fly · H for controls · mouse steers if you hold it down', W / 2, by + bh + 36, 17, INK, 'center', 700);
}

function drawIslesMap(ctx, x, y, w, h, G) {
  panel(ctx, x, y, w, h);
  const toMap = (wx, wz) => [x + (wx + 3600) / 7200 * w, y + h - (wz + 1100) / 8300 * h];
  ctx.fillStyle = 'rgba(29,95,122,0.9)';
  ctx.beginPath(); ctx.roundRect(x + 6, y + 6, w - 12, h - 12, 10); ctx.fill();
  for (const isle of ISLANDS) {
    const [ix, iy] = toMap(isle.x, isle.z);
    ctx.fillStyle = '#5d9a52';
    ctx.beginPath(); ctx.ellipse(ix, iy, isle.rx / 7200 * w, isle.rz / 8300 * h, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#7a7f7d';
    ctx.beginPath(); ctx.moveTo(ix - 9, iy + 5); ctx.lineTo(ix, iy - 13); ctx.lineTo(ix + 9, iy + 5); ctx.closePath(); ctx.fill();
    label(ctx, isle.name, ix, iy + 24, 11.5, '#eaf4ff', 'center', 700);
  }
  const s = G.sortie;
  ctx.strokeStyle = GOLD; ctx.lineWidth = 2.6; ctx.setLineDash([7, 6]);
  ctx.beginPath();
  const [sx, sy] = toMap(0, -620); ctx.moveTo(sx, sy);
  for (const ring of s.rings) { const [rx, ry] = toMap(ring[0], ring[1]); ctx.lineTo(rx, ry); }
  if (s.drop) { const [dx, dy] = toMap(s.drop.x, s.drop.z); ctx.lineTo(dx, dy); }
  const [hx, hy] = toMap(0, 0); ctx.lineTo(hx, hy);
  ctx.stroke(); ctx.setLineDash([]);
  s.rings.forEach((ring, i) => {
    const [rx, ry] = toMap(ring[0], ring[1]);
    ctx.fillStyle = GOLD; ctx.beginPath(); ctx.arc(rx, ry, 11, 0, 7); ctx.fill();
    label(ctx, String(i + 1), rx, ry + 5, 14, '#3a2a08', 'center', 900);
  });
  if (s.drop) {
    const [dx, dy] = toMap(s.drop.x, s.drop.z);
    ctx.strokeStyle = '#ff5a3c'; ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.moveTo(dx - 10, dy - 10); ctx.lineTo(dx + 10, dy + 10);
    ctx.moveTo(dx + 10, dy - 10); ctx.lineTo(dx - 10, dy + 10); ctx.stroke();
  }
  ctx.fillStyle = '#f4f6f2'; ctx.fillRect(hx - 3, hy - 15, 6, 30);
  label(ctx, 'RWY 36', hx + 34, hy + 5, 12, '#ffffff', 'left', 900);
  label(ctx, 'ROUTE — dashed gold · ✕ drop · ▬ runway', x + w / 2, y + h - 14, 13, '#cfe6f2', 'center', 800);
}

/** Campaign screen: sortie list, route map, refit shop, career log, honours. */
export function drawBriefing(ctx, W, H, G) {
  ctx.fillStyle = 'rgba(6,16,28,0.55)'; ctx.fillRect(0, 0, W, H);
  const s = G.sortie;
  label(ctx, `✉ GALE POST — SORTIE ${s.id} OF 8`, 36, 52, 34, GOLD, 'left', 900);
  label(ctx, `${s.title} · ${s.cargo}`, 36, 88, 21, INK, 'left', 800);
  label(ctx, `¤ ${G.credits.toLocaleString()} credits · score ${G.score.toLocaleString()} · ${G.honours.size}/${HONOURS.length} honours`,
    W - 36, 52, 21, GOLD, 'right', 900);
  label(ctx, `Wind ${s.windKt} kt gusting ${s.windKt + s.gustKt} · ${s.light} · pay ¤${s.pay} + bonuses`,
    W - 36, 88, 18, INK, 'right', 700);
  // Left: the season's sorties.
  panel(ctx, 30, 112, 308, 462);
  label(ctx, 'THE SEASON', 52, 142, 17, '#b9d4e4', 'left', 900);
  SORTIES.forEach((sortie, i) => {
    const y = 170 + i * 46;
    const done = i < G.sortieIndex, current = i === G.sortieIndex;
    if (current) { ctx.fillStyle = 'rgba(255,196,48,0.20)'; ctx.beginPath(); ctx.roundRect(44, y - 26, 280, 44, 9); ctx.fill(); }
    label(ctx, done ? '✓' : current ? '▶' : '·', 58, y, 19, done ? '#3ee07a' : GOLD, 'left', 900);
    label(ctx, `${sortie.id}. ${sortie.title}`, 84, y - 3, 16.5, current ? '#ffffff' : done ? '#9fc4a8' : '#c8d6e2', 'left', 800);
    label(ctx, `${sortie.light} · wind ${sortie.windKt} kt · ¤${sortie.pay}`, 84, y + 15, 13, '#93a9ba', 'left', 600);
  });
  // Briefing text, wrapped into the foot of the season panel.
  ctx.font = '600 14.5px Arial, sans-serif';
  const words = s.brief.split(' '); const briefLines = []; let line = '';
  for (const word of words) {
    if ((line + ' ' + word).trim().length > 38) { briefLines.push(line.trim()); line = word; }
    else line += ' ' + word;
  }
  if (line.trim()) briefLines.push(line.trim());
  briefLines.slice(0, 3).forEach((text, i) => label(ctx, text, 52, 522 + i * 20, 14.5, INK, 'left', 600));
  // Centre: route map.
  drawIslesMap(ctx, 356, 112, 440, 462, G);
  // Right: refit shop (click or ↑↓ + B to buy).
  panel(ctx, 814, 112, 436, 462);
  label(ctx, 'HANGAR REFITS — click / ↑↓ + B', 836, 142, 17, '#b9d4e4', 'left', 900);
  G.clickZones = [];
  REFITS.forEach((refit, i) => {
    const y = 168 + i * 33;
    const owned = G.refitsOwned.has(refit.id);
    const selected = i === G.selectedRefit;
    if (selected) { ctx.fillStyle = 'rgba(255,196,48,0.18)'; ctx.beginPath(); ctx.roundRect(828, y - 21, 408, 31, 8); ctx.fill(); }
    label(ctx, owned ? '✓' : '¤' + refit.cost, 1228, y, 15.5, owned ? '#3ee07a' : G.credits >= refit.cost ? GOLD : '#8a97a3', 'right', 900);
    label(ctx, refit.name, 842, y, 16, owned ? '#9fc4a8' : '#ffffff', 'left', 800);
    G.clickZones.push({ x: 828, y: y - 21, w: 408, h: 31, action: 'refit', index: i });
  });
  const sel = REFITS[G.selectedRefit];
  label(ctx, sel ? `${sel.name}: ${sel.blurb}` : '', 836, 556, 15.5, GOLD, 'left', 800);
  // Bottom strip: flight recorder log (left), fly button (centre), honours (right).
  panel(ctx, 30, 586, 308, 116);
  label(ctx, 'FLIGHT RECORDER', 52, 614, 15, '#b9d4e4', 'left', 900);
  const logLines = G.log.slice(-3);
  if (!logLines.length) label(ctx, 'No flights yet this season.', 52, 644, 15.5, INK, 'left', 600);
  logLines.forEach((entry, i) => {
    const text = entry.length > 37 ? entry.slice(0, 36) + '…' : entry;
    label(ctx, '· ' + text, 52, 642 + i * 23, 13.5, INK, 'left', 600);
  });
  panel(ctx, 814, 586, 436, 116);
  label(ctx, 'HONOURS', 836, 614, 15, '#b9d4e4', 'left', 900);
  const earned = HONOURS.filter((h) => G.honours.has(h.id)).map((h) => h.name);
  label(ctx, earned.length ? earned.join(' · ') : 'None yet — fly well, postie.', 836, 644, 15.5, GOLD, 'left', 700);
  label(ctx, `Next: ${HONOURS.find((h) => !G.honours.has(h.id))?.how || 'the season is yours'}`, 836, 672, 14.5, INK, 'left', 600);
  const fx = 356, fy = 586, fw = 440, fh = 116;
  ctx.fillStyle = '#c93b32';
  ctx.beginPath(); ctx.roundRect(fx, fy, fw, fh, 14); ctx.fill();
  ctx.strokeStyle = '#ffe2a8'; ctx.lineWidth = 2.4; ctx.stroke();
  label(ctx, `▶  FLY SORTIE ${s.id}`, fx + fw / 2, fy + 48, 30, '#fff6dc', 'center', 900);
  label(ctx, 'ENTER to take off · repairs ¤40 (R) · H controls', fx + fw / 2, fy + 80, 15.5, '#ffe2c8', 'center', 700);
  G.clickZones.push({ x: fx, y: fy, w: fw, h: fh, action: 'fly' });
}

/** Debrief after a landing (or a ditching): grade, pay breakdown, recorder notes. */
export function drawDebrief(ctx, W, H, G) {
  ctx.fillStyle = 'rgba(6,16,28,0.52)'; ctx.fillRect(0, 0, W, H);
  const r = G.lastResult || {};
  label(ctx, `SORTIE ${G.sortie.id} — ${G.sortie.title.toUpperCase()}`, W / 2, 84, 30, GOLD, 'center', 900);
  panel(ctx, W / 2 - 430, 112, 860, 470);
  // Big grade medallion.
  const cx = W / 2 - 268, cy = 300;
  const medallion = ctx.createRadialGradient(cx - 30, cy - 30, 10, cx, cy, 108);
  medallion.addColorStop(0, '#ffe9a8'); medallion.addColorStop(1, '#c9932a');
  ctx.fillStyle = medallion; ctx.beginPath(); ctx.arc(cx, cy, 104, 0, 7); ctx.fill();
  ctx.strokeStyle = '#fff3c4'; ctx.lineWidth = 4; ctx.stroke();
  label(ctx, r.grade || '—', cx, cy + 52, 128, '#4a3208', 'center', 900);
  label(ctx, 'LANDING GRADE', cx, cy + 142, 16, '#b9d4e4', 'center', 900);
  label(ctx, r.verdict || '', W / 2 + 96, 196, 24, '#ffffff', 'center', 800);
  const rows = [
    ['Rings threaded', `${r.rings ?? 0} / ${G.sortie.rings.length}`],
    ['Cargo drop', r.dropText || '—'],
    ['Touchdown sink', `${r.sinkFpm ?? '—'} ft/min`],
    ['Airframe damage', `${r.damage ?? 0}%`],
    ['Sortie pay', `¤${r.pay ?? 0}`],
    ['Bonuses', `¤${r.bonus ?? 0}`],
    ['Credits held', `¤${G.credits.toLocaleString()}`],
    ['Season score', G.score.toLocaleString()],
  ];
  rows.forEach(([k, v], i) => {
    const y = 244 + i * 40;
    label(ctx, k, W / 2 - 96, y, 19, '#b9d4e4', 'left', 700);
    label(ctx, v, W / 2 + 356, y, 20, '#ffffff', 'right', 900);
  });
  if (r.newHonours && r.newHonours.length) {
    label(ctx, `★ New honour: ${r.newHonours.join(' · ')}`, W / 2, 552, 20, GOLD, 'center', 900);
  }
  const bx = W / 2 - 220, by = 612, bw = 440, bh = 62;
  ctx.fillStyle = '#c93b32';
  ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 14); ctx.fill();
  ctx.strokeStyle = '#ffe2a8'; ctx.lineWidth = 2.4; ctx.stroke();
  label(ctx, G.sortieIndex >= SORTIES.length - 1 && r.kind === 'landed' ? '▶  CLOSE THE SEASON' : '▶  BACK TO THE HANGAR',
    W / 2, by + 41, 23, '#fff6dc', 'center', 900);
  G.clickZones = [{ x: bx, y: by, w: bw, h: bh, action: 'hangar' }];
}

export function drawHelp(ctx, W, H) {
  ctx.fillStyle = 'rgba(6,16,28,0.62)'; ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 430, 70, 860, 580);
  label(ctx, 'FLYING THE GALE POST', W / 2, 126, 32, GOLD, 'center', 900);
  const rows = [
    ['↑ ↓ / mouse hold', 'pitch — climb and descend'],
    ['← → or A / D', 'bank and turn'],
    ['Q / E', 'rudder — skid the nose'],
    ['W / S (or Shift / Ctrl)', 'throttle up / down'],
    ['F', 'flaps — slower, steeper, safer'],
    ['G', 'landing gear up / down'],
    ['SPACE', 'drop the cargo crate'],
    ['B', 'wheel brakes on the ground'],
    ['C', 'cockpit ⇄ chase view'],
    ['P / H / M', 'pause / this help / mute'],
    ['ENTER', 'confirm — take off, continue'],
    ['', ''],
    ['The job', 'Thread every golden ring in order, drop on the ✕ if asked,'],
    ['', 'then land on runway 36: gear down, under 85 kt, sink under'],
    ['', '300 ft/min, on the centreline for an S. Watch fuel, hull and'],
    ['', 'the stall — below ~52 kt the wing lets go. Storms shove you;'],
    ['', 'the gyro refit calms them. Spend pay in the hangar between'],
    ['', 'sorties; repairs cost ¤40 and mend every system.'],
  ];
  rows.forEach(([k, v], i) => {
    const y = 172 + i * 27;
    label(ctx, k, W / 2 - 380, y, 18, GOLD, 'left', 900);
    label(ctx, v, W / 2 - 60, y, 18, INK, 'left', 600);
  });
  label(ctx, 'H or ENTER to close', W / 2, 626, 17, '#b9d4e4', 'center', 800);
}

export function drawEndScreen(ctx, W, H, G, won) {
  ctx.fillStyle = 'rgba(6,16,28,0.55)'; ctx.fillRect(0, 0, W, H);
  bigTitle(ctx, W, H, won ? 'SEASON DELIVERED' : 'DOWN IN THE STRAIT',
    won ? 'Every letter home before the gale. Tea is poured.' : 'The sea keeps the mail this time, postie.');
  panel(ctx, W / 2 - 400, H * 0.27, 800, H * 0.36);
  const rows = [
    ['Sorties flown', `${Math.min(G.sortieIndex + (won ? 1 : 0), 8)} / 8`],
    ['Rings threaded (career)', String(G.ringsTotal)],
    ['Honours earned', `${G.honours.size} / ${HONOURS.length}`],
    ['Refits fitted', `${G.refitsOwned.size} / ${REFITS.length}`],
    ['Credits held', `¤${G.credits.toLocaleString()}`],
    ['Final score', G.score.toLocaleString()],
  ];
  rows.forEach(([k, v], i) => {
    const y = H * 0.27 + 58 + i * 42;
    label(ctx, k, W / 2 - 330, y, 20, '#b9d4e4', 'left', 700);
    label(ctx, v, W / 2 + 330, y, 22, '#ffffff', 'right', 900);
  });
  const bx = W / 2 - 210, by = H * 0.70, bw = 420, bh = 62;
  ctx.fillStyle = '#c93b32';
  ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 14); ctx.fill();
  ctx.strokeStyle = '#ffe2a8'; ctx.lineWidth = 2.4; ctx.stroke();
  label(ctx, won ? '▶  FLY A NEW SEASON' : '▶  TRY THE SORTIE AGAIN', W / 2, by + 41, 23, '#fff6dc', 'center', 900);
  G.clickZones = [{ x: bx, y: by, w: bw, h: bh, action: won ? 'restart' : 'retry' }];
  label(ctx, 'ENTER to continue', W / 2, by + bh + 34, 16, INK, 'center', 700);
}
