// logic-test.mjs — headless checks of the pure flight model: node logic-test.mjs
import { freshAircraft, stepFlight, ringThreaded, cargoLandingSpot, gradeLanding,
         resolveGroundContact, groundHeightFt, makeRng } from './game/src/flight-model.js';
import { SORTIES, REFITS, HONOURS } from './game/src/world-data.js';

let failures = 0;
function check(name, condition) {
  console.log(`${condition ? 'PASS' : 'FAIL'}  ${name}`);
  if (!condition) failures++;
}

// Campaign data is complete and self-consistent.
check('8 sorties', SORTIES.length === 8);
check('12 refits', REFITS.length === 12);
check('12 honours', HONOURS.length === 12);
check('every sortie has rings and pay', SORTIES.every((s) => s.rings.length >= 5 && s.pay > 0));

// A trimmed plane flies forward, burns fuel and holds altitude roughly.
{
  const plane = freshAircraft();
  const env = { windKt: 6, gustKt: 0, refits: {}, rng: makeRng(3) };
  const z0 = plane.z, fuel0 = plane.fuel;
  for (let i = 0; i < 600; i++) stepFlight(plane, { pitch: 0.12, roll: 0, throttleDelta: 0 }, env, 1 / 60);
  check('plane advances north', plane.z > z0 + 300);
  check('fuel burns', plane.fuel < fuel0);
  check('speed stays sane', plane.speedKt > 55 && plane.speedKt < 175);
  check('no NaNs', [plane.x, plane.z, plane.altFt, plane.heading].every(Number.isFinite));
}

// Banking turns the plane; full flaps lower the stall speed.
{
  const plane = freshAircraft();
  const env = { windKt: 0, gustKt: 0, refits: {}, rng: makeRng(5) };
  for (let i = 0; i < 150; i++) stepFlight(plane, { pitch: 0.1, roll: 1, throttleDelta: 0 }, env, 1 / 60);
  check('banking right turns right', plane.heading > 0.4);
  const slow = freshAircraft(); slow.speedKt = 46; slow.flaps = 1;
  stepFlight(slow, { pitch: 0, roll: 0, throttleDelta: -1 }, env, 1 / 60);
  check('flaps keep 46 kt unstalled', !slow.stalled);
  const clean = freshAircraft(); clean.speedKt = 46; clean.flaps = 0;
  stepFlight(clean, { pitch: 0, roll: 0, throttleDelta: -1 }, env, 1 / 60);
  check('clean wing stalls at 46 kt', clean.stalled);
}

// Ring threading, cargo drop and landing grades.
{
  const ring = [0, 900, 650];
  const before = { x: 0, z: 700, altFt: 650 };
  const inside = { x: 10, z: 880, altFt: 660 };
  check('ring threaded on approach', ringThreaded(inside, ring, before));
  check('ring missed when far above', !ringThreaded({ x: 0, z: 900, altFt: 1500 }, ring, before));

  const plane = freshAircraft();
  Object.assign(plane, { x: 0, z: 0, altFt: 900, heading: 0, speedKt: 80 });
  const spot = cargoLandingSpot(plane, { windKt: 10, refits: {} });
  check('cargo lands ahead of the plane', spot.z > 80);
  const guided = cargoLandingSpot(plane, { windKt: 10, refits: { chute: 0.45 } });
  check('guided chute drifts less sideways', Math.abs(guided.x) < Math.abs(spot.x));

  const greased = gradeLanding({ sinkFpm: 110, speedKt: 72, centrelineM: 3, gearDown: true, headingErrDeg: 2 });
  check('gentle arrival grades S', greased.grade === 'S' && greased.damage === 0);
  const firm = gradeLanding({ sinkFpm: 700, speedKt: 110, centrelineM: 26, gearDown: true, headingErrDeg: 14 });
  check('firm arrival grades low and damages', ['C', 'D'].includes(firm.grade) && firm.damage > 0);
  const belly = gradeLanding({ sinkFpm: 200, speedKt: 78, centrelineM: 2, gearDown: false, headingErrDeg: 1 });
  check('gear-up arrival is punished', belly.score < greased.score - 30);
}

// Ground contact: runway landing, field ditching, hillside crash.
{
  const landing = freshAircraft();
  Object.assign(landing, { x: 4, z: -200, altFt: 14, speedKt: 74, vsiFpm: -180, heading: 0, gearDown: true });
  const contact = resolveGroundContact(landing, {});
  check('runway contact lands', contact && contact.kind === 'landed');

  const ditch = freshAircraft();
  Object.assign(ditch, { x: -2400, z: -2400, altFt: 4, speedKt: 40, vsiFpm: -220, heading: 0 });
  check('slow water contact ditches', resolveGroundContact(ditch, {})?.kind === 'ditched');

  const crash = freshAircraft();
  Object.assign(crash, { x: -420, z: 3600, altFt: 300, speedKt: 120, vsiFpm: -900, heading: 0 });
  check('fast hillside contact crashes', resolveGroundContact(crash, {})?.kind === 'crashed');
  check('Widow’s Tooth is tall', groundHeightFt(-420, 3600) > 500);
  check('runway is flat', groundHeightFt(0, 0) <= 12);
}

console.log(failures ? `\n${failures} FAILURE(S)` : '\nALL CHECKS PASSED');
process.exit(failures ? 1 : 0);
