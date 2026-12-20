// flight-model.js — pure simulation: no canvas, no DOM, so logic-test.mjs can fly it headless.
// Units: position in metres (x east, z north), altitude in feet, speed in knots, angles in radians.

import { ISLANDS, WORLD } from './world-data.js';

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export const headingDeg = (rad) => ((rad * 180 / Math.PI) % 360 + 360) % 360;
export const compassPoint = (deg) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(deg / 45) % 8];

/** Deterministic seeded random so screenshot staging and tests replay identically. */
export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

/** Ground height in feet at a world point: island domes over sea level, runway flattened. */
export function groundHeightFt(x, z) {
  let h = 0;
  for (const isle of ISLANDS) {
    const dx = (x - isle.x) / isle.rx, dz = (z - isle.z) / isle.rz;
    const d2 = dx * dx + dz * dz;
    if (d2 < 1) h = Math.max(h, isle.peak * Math.pow(1 - d2, 0.72));
  }
  const r = WORLD.runway;
  if (Math.abs(x - r.x) < r.width * 1.6 && Math.abs(z - r.z) < r.length * 0.62) h = Math.min(h, 12);
  return h;
}

export function freshAircraft(refits = {}) {
  const stat = (k) => refits[k] || 0;
  return {
    x: 0, z: -620, altFt: 420, heading: 0, pitch: 0.02, roll: 0,
    speedKt: 78, throttle: 0.62, vsiFpm: 0, turnRate: 0,
    fuel: 100 + stat('fuel'), fuelMax: 100 + stat('fuel'),
    hull: 100 + stat('hull'), hullMax: 100 + stat('hull'),
    engine: 100, flapsHealth: 100, gearDown: true, flaps: 0, brake: false,
    stalled: false, onGround: false, propAngle: 0, damageTaken: 0,
  };
}

/**
 * One simulation step. input: {pitch, roll, rudder, throttleDelta, brake} each -1..1-ish.
 * env: {windKt, gustKt, storm, refits, rng, time}. Returns event strings for the caller to announce.
 */
export function stepFlight(plane, input, env, dt) {
  const events = [];
  const refits = env.refits || {};
  const power = 1 + (refits.power || 0);
  const liftBonus = 1 + (refits.lift || 0);
  const gustCalm = refits.gyro ? 0.55 : 1;

  plane.throttle = clamp(plane.throttle + (input.throttleDelta || 0) * dt * 0.55, 0, 1);
  const engineFactor = plane.engine / 100;
  const targetSpeed = (38 + plane.throttle * 118 * power) * (0.35 + 0.65 * engineFactor)
    - plane.flaps * 16 * (1 + (refits.flap || 0)) - (plane.gearDown ? 6 : 0)
    - Math.max(0, plane.pitch) * 55 + Math.max(0, -plane.pitch) * 70;
  plane.speedKt += clamp(targetSpeed - plane.speedKt, -26 * dt, 15 * dt);

  const stallSpeed = (52 - plane.flaps * 13 * (1 + (refits.flap || 0))) / liftBonus;
  plane.stalled = plane.speedKt < stallSpeed && !plane.onGround;
  if (plane.stalled) events.push('stall');

  const authority = clamp(plane.speedKt / 85, 0.25, 1.25);
  plane.roll = clamp(plane.roll + ((input.roll || 0) * 1.9 * authority - plane.roll * 1.15) * dt, -1.15, 1.15);
  const pitchTarget = clamp((input.pitch || 0) * 0.42 + (plane.stalled ? -0.34 : 0), -0.55, 0.5);
  plane.pitch += (pitchTarget - plane.pitch) * Math.min(1, dt * 2.6);

  // Gusts shove the airframe around; the gyro refit and storm intensity scale the shove.
  const gust = (env.gustKt || 0) * gustCalm;
  if (gust > 0 && env.rng) {
    plane.roll += (env.rng() - 0.5) * gust * 0.0016;
    plane.pitch += (env.rng() - 0.5) * gust * 0.0009;
  }

  plane.turnRate = Math.tan(plane.roll) * 0.42 * authority + (input.rudder || 0) * 0.16;
  plane.heading = wrapAngle(plane.heading + plane.turnRate * dt);

  const climbFpm = Math.sin(plane.pitch) * plane.speedKt * 88 * (plane.stalled ? 0.25 : 1)
    - (plane.stalled ? 1150 : 0) - Math.abs(plane.roll) * 260;
  plane.vsiFpm = lerp(plane.vsiFpm, climbFpm, Math.min(1, dt * 3));
  plane.altFt += plane.vsiFpm / 60 * dt;

  const metresPerSec = plane.speedKt * 0.5144;
  const windRad = (env.windFromDeg ?? 300) * Math.PI / 180;
  const windMs = (env.windKt || 0) * 0.5144;
  plane.x += (Math.sin(plane.heading) * metresPerSec - Math.sin(windRad) * windMs * 0.55) * dt;
  plane.z += (Math.cos(plane.heading) * metresPerSec - Math.cos(windRad) * windMs * 0.55) * dt;
  plane.x = clamp(plane.x, -WORLD.bounds, WORLD.bounds);
  plane.z = clamp(plane.z, -WORLD.bounds, WORLD.bounds);
  plane.altFt = Math.min(plane.altFt, 6500);

  plane.fuel = Math.max(0, plane.fuel - dt * (0.16 + plane.throttle * 0.5));
  if (plane.fuel <= 0) { plane.engine = Math.max(0, plane.engine - dt * 4); events.push('fuel-empty'); }
  plane.propAngle += dt * (6 + plane.throttle * 46) * engineFactor;
  plane.brake = !!input.brake;
  if (plane.onGround && plane.brake) plane.speedKt = Math.max(0, plane.speedKt - 30 * dt);
  return events;
}

/** Has the plane just threaded a ring? Rings are gates of radius 95 m centred on [x, z, altFt]. */
export function ringThreaded(plane, ring, prev) {
  const [rx, rz, rAlt] = ring;
  const distNow = Math.hypot(plane.x - rx, plane.z - rz);
  const distPrev = Math.hypot(prev.x - rx, prev.z - rz);
  const altOk = Math.abs(plane.altFt - rAlt) < 330;
  return altOk && distNow < 130 && distPrev >= distNow - 1 && Math.min(distNow, distPrev) < 130
    && (distPrev > 130 || distNow < 62);
}

/** Where a dropped crate lands: forward throw, wind drift (parachute refit cuts it), fall time. */
export function cargoLandingSpot(plane, env) {
  const fallSec = Math.sqrt(Math.max(20, plane.altFt) / 16);
  const drift = 1 - ((env.refits || {}).chute || 0);
  const windRad = (env.windFromDeg ?? 300) * Math.PI / 180;
  const throwM = plane.speedKt * 0.5144 * fallSec * 0.62;
  return {
    x: plane.x + Math.sin(plane.heading) * throwM - Math.sin(windRad) * (env.windKt || 0) * fallSec * drift,
    z: plane.z + Math.cos(plane.heading) * throwM - Math.cos(windRad) * (env.windKt || 0) * fallSec * drift,
    fallSec,
  };
}

/**
 * Grade a touchdown. sinkFpm is positive when descending. Returns {grade, score, verdict, damage}.
 * S needs a gentle sink, sane speed, near the centreline and the gear down.
 */
export function gradeLanding({ sinkFpm, speedKt, centrelineM, gearDown, headingErrDeg, refits = {} }) {
  const skidForgive = 1 + (refits.gear || 0);
  let score = 100;
  score -= Math.max(0, sinkFpm - 140) / 9;
  score -= Math.max(0, speedKt - 82) * 0.9;
  score -= Math.max(0, Math.abs(centrelineM) - 8) * 0.85;
  score -= Math.max(0, Math.abs(headingErrDeg) - 6) * 1.1;
  if (!gearDown) score -= 46;
  score = clamp(Math.round(score), 0, 100);
  const grade = score >= 90 ? 'S' : score >= 76 ? 'A' : score >= 58 ? 'B' : score >= 38 ? 'C' : 'D';
  const damage = Math.round(clamp((sinkFpm - 420) / 26 + (gearDown ? 0 : 34) + Math.max(0, speedKt - 105), 0, 80) / skidForgive);
  const verdict = { S: 'Greased it — the harbourmaster applauds.', A: 'A tidy arrival, barely a bounce.',
    B: 'Down safely, if not prettily.', C: 'A firm arrival; the crates felt that.', D: 'Any landing you walk from…' }[grade];
  return { grade, score, verdict, damage };
}

/** Touchdown / crash resolution against terrain and the runway strip. */
export function resolveGroundContact(plane, refits = {}) {
  const ground = groundHeightFt(plane.x, plane.z);
  if (plane.altFt > ground + 6) return null;
  const r = WORLD.runway;
  const onRunway = Math.abs(plane.x - r.x) < r.width * 0.85 && Math.abs(plane.z - r.z) < r.length * 0.56;
  const sinkFpm = Math.max(0, -plane.vsiFpm);
  if (onRunway && plane.speedKt < 128 && sinkFpm < 1500) {
    const headingErr = Math.abs(((headingDeg(plane.heading) + 180) % 360) - 180);
    const result = gradeLanding({ sinkFpm, speedKt: plane.speedKt, centrelineM: plane.x - r.x,
      gearDown: plane.gearDown, headingErrDeg: Math.min(headingErr, 360 - headingErr), refits });
    plane.altFt = ground + 6; plane.onGround = true;
    return { kind: 'landed', ...result, sinkFpm: Math.round(sinkFpm) };
  }
  if (plane.speedKt < 46 && sinkFpm < 500 && !onRunway) {
    plane.altFt = ground + 6; plane.onGround = true;
    return { kind: 'ditched', grade: 'D', score: 12, damage: 26, sinkFpm: Math.round(sinkFpm),
      verdict: ground > 24 ? 'Bellied into a field, mail and all.' : 'Ditched in the shallows — soggy post.' };
  }
  return { kind: 'crashed', grade: '—', score: 0, damage: 999, sinkFpm: Math.round(sinkFpm),
    verdict: ground > 24 ? 'Flew into the hillside.' : 'Hit the water at speed.' };
}
