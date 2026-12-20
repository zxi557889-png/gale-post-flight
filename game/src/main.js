// main.js — Gale Post game state, input, campaign flow and the frame loop.
// Screens: title → briefing (map + refit shop + recorder) → flying → debrief → … → season end.
// ?shot=cover|cockpit|campaign|landing&seed=7 stages deterministic scenes for screenshots.

import { SORTIES, REFITS, HONOURS, PALETTES, LANDMARKS } from './world-data.js';
import { clamp, makeRng, freshAircraft, stepFlight, ringThreaded, cargoLandingSpot,
         resolveGroundContact, groundHeightFt } from './flight-model.js';
import { drawScene } from './render-scene.js';
import { drawHud, drawCockpit, drawTitle, drawBriefing, drawDebrief, drawHelp, drawEndScreen, label, panel, GOLD, INK } from './render-hud.js';
import { GaleAudio } from './audio-synth.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const shotMode = params.get('shot');
const seed = Number(params.get('seed') || 7);
const audio = new GaleAudio();

let W = 1280, H = 720;
function resizeCanvas() {
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = W; canvas.height = H;
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

const G = {
  screen: 'title', help: false, paused: false, view: 'chase',
  sortieIndex: 0, credits: 260, score: 0, ringsTotal: 0,
  refitsOwned: new Set(), honours: new Set(), log: [],
  selectedRefit: 0, plane: freshAircraft(), ringIndex: 0,
  cargoDropped: false, cargoAnim: null, dropAccuracyM: null,
  messages: [], time: 0, sortieTime: 0, flash: 0, stormZ: 6600,
  groundFt: 0, lastResult: null, clickZones: [], rng: makeRng(seed),
  keys: new Set(), mouse: { down: false, x: 0, y: 0 }, stallWarnedAt: -9,
};
Object.defineProperty(G, 'sortie', { get() { return SORTIES[Math.min(G.sortieIndex, SORTIES.length - 1)]; } });
Object.defineProperty(G, 'pal', { get() { return PALETTES[G.sortie.light]; } });
Object.defineProperty(G, 'refits', {
  get() {
    const stats = {};
    for (const refit of REFITS) if (G.refitsOwned.has(refit.id)) stats[refit.stat] = (stats[refit.stat] || 0) + refit.add;
    return stats;
  },
});

function toast(text, seconds = 3.2) {
  G.messages.push({ text, until: G.time + seconds });
  if (G.messages.length > 3) G.messages.shift();
  statusEl.textContent = text;
}

function awardHonour(id, announce = true) {
  if (G.honours.has(id)) return false;
  G.honours.add(id);
  const honour = HONOURS.find((h) => h.id === id);
  if (announce && honour) toast(`★ Honour earned: ${honour.name}`);
  return true;
}

function saveCareer() {
  if (shotMode) return;
  try {
    localStorage.setItem('gale-post-career', JSON.stringify({
      sortieIndex: G.sortieIndex, credits: G.credits, score: G.score, ringsTotal: G.ringsTotal,
      refitsOwned: [...G.refitsOwned], honours: [...G.honours], log: G.log.slice(-8),
    }));
  } catch { /* private mode: the season simply starts fresh */ }
}

function loadCareer() {
  if (shotMode) return;
  try {
    const saved = JSON.parse(localStorage.getItem('gale-post-career') || 'null');
    if (!saved) return;
    G.sortieIndex = clamp(saved.sortieIndex || 0, 0, SORTIES.length - 1);
    G.credits = saved.credits ?? 260; G.score = saved.score || 0;
    G.ringsTotal = saved.ringsTotal || 0;
    G.refitsOwned = new Set(saved.refitsOwned || []);
    G.honours = new Set(saved.honours || []);
    G.log = saved.log || [];
  } catch { /* corrupted save: ignore */ }
}

/** Put the plane on the harbour approach, keeping career damage until repaired. */
function resetPlaneForSortie(keepDamage = true) {
  const old = G.plane;
  G.plane = freshAircraft(G.refits);
  if (keepDamage && old) {
    G.plane.hull = Math.min(old.hull, G.plane.hullMax);
    G.plane.engine = old.engine;
    G.plane.flapsHealth = old.flapsHealth;
  }
  G.ringIndex = 0;
  G.cargoDropped = false;
  G.cargoAnim = null;
  G.dropAccuracyM = null;
  G.sortieTime = 0;
  G.stormZ = 6600;
  G.flash = 0;
}

function beginSortie() {
  resetPlaneForSortie(true);
  G.screen = 'fly';
  G.paused = false;
  toast(`Sortie ${G.sortie.id}: ${G.sortie.cargo} — thread ring 1`, 4);
  audio.ensureStarted();
}

function buySelectedRefit() {
  const refit = REFITS[G.selectedRefit];
  if (!refit || G.refitsOwned.has(refit.id)) { toast('Already fitted, postie.'); return; }
  if (G.credits < refit.cost) { toast(`Need ¤${refit.cost - G.credits} more for ${refit.name}.`); audio.warning(); return; }
  G.credits -= refit.cost;
  G.refitsOwned.add(refit.id);
  G.log.push(`Fitted ${refit.name} for ¤${refit.cost}.`);
  toast(`✓ Fitted: ${refit.name}`);
  audio.ringChime();
  if (G.refitsOwned.size >= 6) awardHonour('full-house');
  saveCareer();
}

function repairAircraft() {
  if (G.credits < 40) { toast('Repairs cost ¤40 — fly a sortie first.'); return; }
  G.credits -= 40;
  const fresh = freshAircraft(G.refits);
  G.plane.hull = fresh.hullMax; G.plane.engine = 100; G.plane.flapsHealth = 100;
  G.plane.damageTaken = 0;
  G.log.push('Hangar crew patched hull, engine and flaps (¤40).');
  toast('✓ Repaired: hull, engine and flaps mended');
  audio.ringChime();
  saveCareer();
}

function dropCargo() {
  const s = G.sortie;
  if (!s.drop || G.cargoDropped || G.cargoAnim) return;
  const spot = cargoLandingSpot(G.plane, { windKt: s.windKt, refits: G.refits });
  G.cargoAnim = { x: G.plane.x, z: G.plane.z, altFt: G.plane.altFt,
                  targetX: spot.x, targetZ: spot.z, t: 0, fallSec: spot.fallSec };
  G.cargoDropped = true;
  toast('Cargo away — watch the parachute!');
  audio.dropWhistle();
}

function finishSortie(result) {
  const s = G.sortie;
  const ringsDone = G.ringIndex;
  const landed = result.kind === 'landed';
  const ditched = result.kind === 'ditched';
  const dropBonus = G.dropAccuracyM == null ? 0
    : G.dropAccuracyM < 60 ? 180 : G.dropAccuracyM < 160 ? 110 : G.dropAccuracyM < 320 ? 50 : 0;
  const gradeBonus = landed ? result.score * 2 : 0;
  const pay = landed ? s.pay : ditched ? Math.round(s.pay / 2) : 0;
  const bonus = landed || ditched ? dropBonus + gradeBonus : 0;
  G.credits += pay + bonus;
  G.score += ringsDone * 250 + (landed ? result.score * 6 : 0) + dropBonus;
  G.plane.hull = Math.max(landed || ditched ? 8 : 0, G.plane.hull - (result.damage || 0));
  const dropText = !s.drop ? 'no drop this sortie'
    : G.dropAccuracyM == null ? 'never dropped'
    : `${Math.round(G.dropAccuracyM)} m from the cross${G.dropAccuracyM < 60 ? ' — bullseye!' : ''}`;
  const newHonours = [];
  const earn = (id) => { if (awardHonour(id, false)) newHonours.push(HONOURS.find((h) => h.id === id).name); };
  if (landed && s.id === 1) earn('first-post');
  if (G.ringsTotal >= 20) earn('ring-master');
  if (G.dropAccuracyM != null && G.dropAccuracyM < 60) earn('bullseye');
  if (landed && result.grade === 'S') earn('greased');
  if (landed && s.storm >= 0.95) earn('storm-rider');
  if (landed && s.light === 'night') earn('night-owl');
  if (landed && G.plane.damageTaken === 0 && (result.damage || 0) === 0) earn('untouched');
  if (landed && result.sinkFpm < 120) earn('feather');
  if (G.credits >= 1500) earn('rich');
  if (landed && s.id === 8) earn('season');
  G.lastResult = { ...result, rings: ringsDone, dropText, pay, bonus, newHonours };
  G.log.push(`Sortie ${s.id} ${s.title}: ${result.kind}, grade ${result.grade}, ${ringsDone}/${s.rings.length} rings, +¤${pay + bonus}.`);
  if (result.kind === 'crashed') {
    G.screen = 'over';
    audio.thud();
  } else {
    G.screen = 'debrief';
    if (landed) audio.fanfare(); else audio.thud();
  }
  saveCareer();
}

function advanceAfterDebrief() {
  const landed = G.lastResult && G.lastResult.kind === 'landed';
  if (landed && G.sortieIndex >= SORTIES.length - 1) { G.screen = 'win'; saveCareer(); return; }
  if (landed) G.sortieIndex += 1;
  resetPlaneForSortie(true);
  G.screen = 'brief';
  saveCareer();
}

function restartSeason() {
  G.sortieIndex = 0; G.credits = 260; G.score = 0; G.ringsTotal = 0;
  G.refitsOwned = new Set(); G.honours = new Set(); G.log = [];
  G.plane = freshAircraft();
  resetPlaneForSortie(false);
  G.screen = 'brief';
  saveCareer();
}

function readFlightInput() {
  const k = G.keys;
  const input = { pitch: 0, roll: 0, rudder: 0, throttleDelta: 0, brake: false };
  if (k.has('ArrowUp')) input.pitch += 1;
  if (k.has('ArrowDown')) input.pitch -= 1;
  if (k.has('ArrowLeft') || k.has('KeyA')) input.roll -= 1;
  if (k.has('ArrowRight') || k.has('KeyD')) input.roll += 1;
  if (k.has('KeyQ')) input.rudder -= 1;
  if (k.has('KeyE')) input.rudder += 1;
  if (k.has('KeyW') || k.has('ShiftLeft') || k.has('ShiftRight')) input.throttleDelta += 1;
  if (k.has('KeyS') || k.has('ControlLeft') || k.has('ControlRight')) input.throttleDelta -= 1;
  if (k.has('KeyB')) input.brake = true;
  if (G.mouse.down) { // hold the mouse: steer toward the pointer like a yoke
    input.roll += clamp((G.mouse.x / W - 0.5) * 2.6, -1, 1);
    input.pitch += clamp((0.5 - G.mouse.y / H) * 2.6, -1, 1);
  }
  return input;
}

function updateFlight(dt) {
  const p = G.plane, s = G.sortie;
  G.sortieTime += dt;
  const prev = { x: p.x, z: p.z, altFt: p.altFt };
  const events = stepFlight(p, readFlightInput(),
    { windKt: s.windKt, gustKt: s.gustKt, storm: s.storm, refits: G.refits, rng: G.rng, time: G.time }, dt);
  if (events.includes('stall') && G.time - G.stallWarnedAt > 2.4) {
    G.stallWarnedAt = G.time; audio.warning();
  }
  G.groundFt = groundHeightFt(p.x, p.z);
  // The storm front marches south; lightning flickers inside it.
  G.stormZ = Math.max(1500, 6600 - G.sortieTime * 26 * s.storm);
  G.flash = Math.max(0, G.flash - dt * 2.6);
  if (s.storm > 0.4 && G.rng() < dt * 0.22) { G.flash = 0.65 + G.rng() * 0.35; audio.thunder(); }
  // Ring threading.
  if (G.ringIndex < s.rings.length && ringThreaded(p, s.rings[G.ringIndex], prev)) {
    G.ringIndex += 1;
    G.ringsTotal += 1;
    G.score += 250;
    audio.ringChime();
    toast(G.ringIndex >= s.rings.length
      ? (s.drop && !G.cargoDropped ? 'All rings threaded — now the drop!' : 'All rings threaded — bring her home!')
      : `✓ Ring ${G.ringIndex} threaded (+250)`);
  }
  // Cargo parachute descent.
  if (G.cargoAnim) {
    const c = G.cargoAnim;
    c.t += dt / Math.max(1.2, c.fallSec);
    c.x = c.x + (c.targetX - c.x) * Math.min(1, dt * 0.8);
    c.z = c.z + (c.targetZ - c.z) * Math.min(1, dt * 0.8);
    c.altFt = Math.max(groundHeightFt(c.x, c.z), c.altFt - dt * 300);
    if (c.t >= 1 || c.altFt <= groundHeightFt(c.x, c.z) + 2) {
      G.dropAccuracyM = Math.hypot(c.targetX - s.drop.x, c.targetZ - s.drop.z);
      G.score += G.dropAccuracyM < 60 ? 400 : G.dropAccuracyM < 160 ? 220 : 80;
      toast(G.dropAccuracyM < 60 ? '🎯 Bullseye drop!' : `Cargo down ${Math.round(G.dropAccuracyM)} m from the cross — now land`);
      audio.ringChime();
      G.cargoAnim = null;
    }
  }
  // Lighthouse kiss honour + terrain scrape damage.
  for (const lm of LANDMARKS) {
    if (lm.kind === 'lighthouse' && Math.hypot(p.x - lm.x, p.z - lm.z) < 190 && p.altFt < 250 + groundHeightFt(lm.x, lm.z)) {
      awardHonour('low-pass');
    }
  }
  if (p.altFt < G.groundFt + 26 && p.speedKt > 70 && !p.onGround) {
    p.hull -= dt * 9; p.damageTaken += dt * 9;
    if (G.rng() < dt * 2) toast('⚠ Scraping the terrain!');
  }
  if (p.hull <= 0) {
    finishSortie({ kind: 'crashed', grade: '—', score: 0, damage: 999, sinkFpm: 0, verdict: 'The airframe gave up over the strait.' });
    return;
  }
  const contact = resolveGroundContact(p, G.refits);
  if (contact && G.sortieTime > 2.5) finishSortie(contact);
}

function handleAction(action, index) {
  audio.ensureStarted();
  if (action === 'begin') G.screen = 'brief';
  else if (action === 'fly') beginSortie();
  else if (action === 'hangar') advanceAfterDebrief();
  else if (action === 'restart') restartSeason();
  else if (action === 'retry') { resetPlaneForSortie(false); G.plane.hull = G.plane.hullMax; G.screen = 'brief'; }
  else if (action === 'refit') { G.selectedRefit = index; buySelectedRefit(); }
}

window.addEventListener('keydown', (event) => {
  const code = event.code;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) event.preventDefault();
  if (event.repeat) { G.keys.add(code); return; }
  G.keys.add(code);
  audio.ensureStarted();
  if (code === 'KeyM') { toast(audio.toggleMute() ? 'Sound off' : 'Sound on'); return; }
  if (code === 'KeyH') { G.help = !G.help; return; }
  if (G.help && (code === 'Enter' || code === 'Escape')) { G.help = false; return; }
  if (G.screen === 'title' && (code === 'Enter' || code === 'Space')) G.screen = 'brief';
  else if (G.screen === 'brief') {
    if (code === 'Enter') beginSortie();
    else if (code === 'ArrowUp') G.selectedRefit = (G.selectedRefit + REFITS.length - 1) % REFITS.length;
    else if (code === 'ArrowDown') G.selectedRefit = (G.selectedRefit + 1) % REFITS.length;
    else if (code === 'KeyB') buySelectedRefit();
    else if (code === 'KeyR') repairAircraft();
  } else if (G.screen === 'fly') {
    if (code === 'KeyP' || code === 'Escape') G.paused = !G.paused;
    else if (code === 'KeyC') { G.view = G.view === 'chase' ? 'cockpit' : 'chase'; toast(G.view === 'cockpit' ? 'Cockpit view' : 'Chase view'); }
    else if (code === 'KeyF') {
      G.plane.flaps = G.plane.flaps >= 0.99 ? 0 : Math.min(1, G.plane.flaps + 0.5);
      toast(`Flaps ${Math.round(G.plane.flaps * 100)}%`);
    } else if (code === 'KeyG') {
      G.plane.gearDown = !G.plane.gearDown;
      toast(G.plane.gearDown ? 'Gear down — three greens' : 'Gear up');
    } else if (code === 'Space') dropCargo();
  } else if (G.screen === 'debrief' && code === 'Enter') advanceAfterDebrief();
  else if (G.screen === 'win' && code === 'Enter') restartSeason();
  else if (G.screen === 'over' && code === 'Enter') handleAction('retry');
});
window.addEventListener('keyup', (event) => G.keys.delete(event.code));
canvas.addEventListener('pointerdown', (event) => {
  audio.ensureStarted();
  G.mouse.down = true; G.mouse.x = event.clientX; G.mouse.y = event.clientY;
  for (const zone of G.clickZones) {
    if (event.clientX >= zone.x && event.clientX <= zone.x + zone.w
        && event.clientY >= zone.y && event.clientY <= zone.y + zone.h) {
      handleAction(zone.action, zone.index);
      break;
    }
  }
});
window.addEventListener('pointermove', (event) => { G.mouse.x = event.clientX; G.mouse.y = event.clientY; });
window.addEventListener('pointerup', () => { G.mouse.down = false; });

/** Deterministic staged scenes for the four screenshots; also the title backdrop. */
function stageScene(kind) {
  G.rng = makeRng(seed);
  G.time = 12.34;
  G.messages = [];
  if (kind === 'cover' || kind === 'title') {
    G.sortieIndex = 0; G.credits = 1240; G.score = 3750; G.ringsTotal = 14;
    G.refitsOwned = new Set(['engine2', 'wings', 'hull', 'radar']);
    G.honours = new Set(['first-post', 'bullseye', 'greased']);
    G.screen = kind === 'title' ? 'title' : 'fly';
    G.view = 'chase';
    resetPlaneForSortie(false);
    Object.assign(G.plane, { x: -90, z: -330, altFt: 585, heading: 0.055, pitch: 0.045, roll: -0.20,
      speedKt: 97, throttle: 0.80, vsiFpm: 420, gearDown: true, flaps: 0.5, fuel: 82, propAngle: 0.7 });
    G.ringIndex = 0;
    G.groundFt = groundHeightFt(G.plane.x, G.plane.z);
    if (kind === 'cover') toast('✉ Mail aboard — ring 1 ahead, harbour below', 99);
  } else if (kind === 'cockpit') {
    G.sortieIndex = 6; G.credits = 1980; G.score = 9200; G.ringsTotal = 31;
    G.refitsOwned = new Set(['engine2', 'prop', 'wings', 'flaps', 'hull', 'radar', 'gyro']);
    G.honours = new Set(['first-post', 'bullseye', 'greased', 'night-owl', 'ring-master']);
    G.screen = 'fly'; G.view = 'cockpit';
    resetPlaneForSortie(false);
    Object.assign(G.plane, { x: 780, z: 1560, altFt: 985, heading: 0.63, pitch: 0.02, roll: 0.18,
      speedKt: 104, throttle: 0.88, vsiFpm: 610, gearDown: false, flaps: 0.5, fuel: 19, hull: 118, propAngle: 0.7 });
    G.ringIndex = 1;
    G.flash = 0.7; G.stormZ = 6800;
    G.groundFt = groundHeightFt(G.plane.x, G.plane.z);
    toast('Storm front ahead — ring 2 through the rain', 99);
  } else if (kind === 'campaign') {
    G.sortieIndex = 3; G.credits = 860; G.score = 6400; G.ringsTotal = 19;
    G.refitsOwned = new Set(['engine2', 'wings', 'hull', 'tanks', 'lamp']);
    G.honours = new Set(['first-post', 'bullseye', 'greased', 'night-owl']);
    G.selectedRefit = 6;
    G.log = ['Sortie 3 Dusk Letters: landed, grade A, 5/5 rings, +¤612.',
             'Fitted Wing-tip ferry tanks for ¤300.',
             'Sortie 2 Medicine: bullseye drop, 38 m from the cross.'];
    G.screen = 'brief'; G.view = 'chase';
    resetPlaneForSortie(false);
    Object.assign(G.plane, { x: -240, z: 300, altFt: 760, heading: 0.3, roll: -0.3, speedKt: 92, throttle: 0.74 });
  } else if (kind === 'landing') {
    G.sortieIndex = 2; G.credits = 1512; G.score = 7850; G.ringsTotal = 23;
    G.refitsOwned = new Set(['engine2', 'wings', 'flaps', 'hull', 'skids', 'chute']);
    G.honours = new Set(['first-post', 'bullseye', 'greased', 'ring-master']);
    G.screen = 'debrief'; G.view = 'chase';
    resetPlaneForSortie(false);
    Object.assign(G.plane, { x: 26, z: -560, altFt: 310, heading: 0.02, pitch: -0.03, roll: 0.05,
      speedKt: 74, throttle: 0.34, vsiFpm: -260, gearDown: true, flaps: 1 });
    G.ringIndex = G.sortie.rings.length;
    G.cargoDropped = true;
    G.lastResult = { kind: 'landed', grade: 'S', score: 94, damage: 0, sinkFpm: 118, rings: 5,
      dropText: '42 m from the cross — bullseye!', pay: 420, bonus: 368,
      verdict: 'Greased it — the harbourmaster applauds.', newHonours: ['Feather Touch'] };
  }
}

function drawFrame() {
  drawScene(ctx, W, H, {
    plane: G.plane, sortie: G.sortie, pal: G.pal, time: G.time, view: G.view,
    ringIndex: G.ringIndex, cargoDropped: G.cargoDropped, cargoAnim: G.cargoAnim,
    stormZ: G.stormZ, flash: G.flash, refits: G.refits,
  });
  if (G.screen === 'fly') {
    if (G.view === 'cockpit') drawCockpit(ctx, W, H, G);
    drawHud(ctx, W, H, G);
    if (G.paused) {
      ctx.fillStyle = 'rgba(6,16,28,0.5)'; ctx.fillRect(0, 0, W, H);
      panel(ctx, W / 2 - 260, H / 2 - 90, 520, 180);
      label(ctx, '⏸ PAUSED', W / 2, H / 2 - 18, 40, GOLD, 'center', 900);
      label(ctx, 'P to resume · H for controls', W / 2, H / 2 + 34, 19, INK, 'center', 700);
    }
  } else if (G.screen === 'title') drawTitle(ctx, W, H, G);
  else if (G.screen === 'brief') drawBriefing(ctx, W, H, G);
  else if (G.screen === 'debrief') drawDebrief(ctx, W, H, G);
  else if (G.screen === 'win') drawEndScreen(ctx, W, H, G, true);
  else if (G.screen === 'over') drawEndScreen(ctx, W, H, G, false);
  if (G.help) drawHelp(ctx, W, H);
}

loadCareer();
if (shotMode) {
  stageScene(shotMode);
} else {
  // Stage the title backdrop without wiping a loaded career.
  const career = { sortieIndex: G.sortieIndex, credits: G.credits, score: G.score,
    ringsTotal: G.ringsTotal, refitsOwned: G.refitsOwned, honours: G.honours, log: G.log };
  stageScene('title');
  Object.assign(G, career);
  G.screen = 'title';
}

let lastStamp = performance.now();
function frame(now) {
  const dt = clamp((now - lastStamp) / 1000, 0, 0.05);
  lastStamp = now;
  if (!shotMode) {
    G.time += dt;
    if (G.screen === 'fly' && !G.paused && !G.help) updateFlight(dt);
    else if (G.screen === 'title') { // gentle idle drift behind the title
      G.plane.propAngle += dt * 30;
      G.plane.roll = Math.sin(G.time * 0.5) * 0.14;
    }
    audio.update(G.plane, G.sortie, G.screen === 'fly' && !G.paused);
  }
  drawFrame();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
