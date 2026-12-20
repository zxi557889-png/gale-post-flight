// world-data.js — the Kestrel Isles, the eight storm-season sorties, refits and honours.
// Everything here is plain data: the flight model and renderers read it, nothing mutates it.

export const WORLD = {
  seaLevel: 0,
  runway: { x: 0, z: 0, length: 980, width: 64, heading: 0, name: 'KESTREL HARBOUR RWY 36' },
  bounds: 7200,
};

// Islands are ellipses with a peak height; render-scene.js raises coast, fields and peaks from them,
// flight-model.js uses the same shapes for ground height, so what you see is what you can hit.
export const ISLANDS = [
  { name: 'Kestrel Harbour', x: 120, z: 260, rx: 980, rz: 1250, peak: 150, tone: 0 },
  { name: 'Gull Holm', x: -1500, z: 1900, rx: 760, rz: 620, peak: 260, tone: 1 },
  { name: 'Ternwick', x: 1350, z: 2500, rx: 900, rz: 780, peak: 330, tone: 2 },
  { name: 'Widow’s Tooth', x: -420, z: 3600, rx: 620, rz: 900, peak: 620, tone: 1 },
  { name: 'Saltmarsh Cay', x: 1750, z: 4300, rx: 1050, rz: 560, peak: 120, tone: 0 },
  { name: 'Lantern Rock', x: -1650, z: 5000, rx: 540, rz: 540, peak: 430, tone: 2 },
  { name: 'North Rookery', x: 260, z: 5900, rx: 1150, rz: 820, peak: 480, tone: 1 },
  { name: 'Puffin Skerry', x: 2300, z: 6100, rx: 480, rz: 420, peak: 210, tone: 0 },
  { name: 'West Shoal', x: -2600, z: 800, rx: 700, rz: 500, peak: 140, tone: 2 },
  { name: 'East Breaker', x: 2700, z: 1200, rx: 640, rz: 760, peak: 300, tone: 1 },
];

export const LANDMARKS = [
  { kind: 'lighthouse', name: 'Harbour Light', x: -620, z: 1180, h: 190 },
  { kind: 'lighthouse', name: 'Lantern Rock Light', x: -1650, z: 5000, h: 240 },
  { kind: 'town', name: 'Kestrel Town', x: 470, z: 620, h: 60 },
  { kind: 'town', name: 'Ternwick Village', x: 1250, z: 2350, h: 55 },
  { kind: 'town', name: 'Rookery Hamlet', x: 300, z: 5750, h: 50 },
  { kind: 'harbour', name: 'Mail Pier', x: -260, z: 240, h: 26 },
  { kind: 'mast', name: 'Storm Mast', x: -420, z: 3600, h: 300 },
  { kind: 'windmill', name: 'Saltmarsh Mill', x: 1750, z: 4300, h: 120 },
];

// Eight sorties, one storm season. rings: [x, z, altitudeFt] gates flown in order.
// drop: cargo target or null. windKt / gustKt feed the flight model; light picks the palette.
export const SORTIES = [
  { id: 1, title: 'First Post of the Season', cargo: 'Mail sacks for Ternwick', light: 'day',
    brief: 'Thread the harbour gates, climb over Gull Holm and bring her home before the kettle boils.',
    windKt: 6, gustKt: 3, rain: 0, storm: 0, pay: 220, drop: null,
    rings: [[0, 900, 650], [-700, 1750, 950], [250, 2600, 1150], [1250, 2500, 900], [500, 1300, 700]] },
  { id: 2, title: 'Medicine for the Light', cargo: 'Fever medicine, Lantern Rock', light: 'day',
    brief: 'The keeper’s boy is burning up. Drop the medicine crate on the painted cross, then land.',
    windKt: 10, gustKt: 6, rain: 0.15, storm: 0, pay: 340, drop: { x: -1500, z: 4780, label: 'MEDICINE DROP' },
    rings: [[-500, 1100, 800], [-1400, 2200, 1100], [-700, 3400, 1400], [-1500, 4550, 1000], [-600, 3000, 900]] },
  { id: 3, title: 'Dusk Letters to Saltmarsh', cargo: 'Wedding letters, handle gently', light: 'dusk',
    brief: 'Golden hour over the marsh. The miller lights the strip with lanterns — mind the crosswind.',
    windKt: 14, gustKt: 9, rain: 0, storm: 0.2, pay: 420, drop: { x: 1750, z: 4150, label: 'LETTER DROP' },
    rings: [[600, 1200, 750], [1400, 2400, 1000], [900, 3500, 1250], [1750, 4000, 850], [800, 2200, 800]] },
  { id: 4, title: 'Survey the Squall Line', cargo: 'Barograph and camera plates', light: 'day',
    brief: 'Fly the weather gates along Widow’s Tooth and read the front before it reads you.',
    windKt: 18, gustKt: 13, rain: 0.45, storm: 0.55, pay: 560, drop: null,
    rings: [[-300, 1300, 900], [-420, 2500, 1500], [-420, 3600, 1750], [300, 4600, 1500], [-200, 2800, 1000]] },
  { id: 5, title: 'Night Ferry of Serum', cargo: 'Serum vials for North Rookery', light: 'night',
    brief: 'Dark water, lit gauges, one string of harbour lamps to steer by. Drop true, land soft.',
    windKt: 12, gustKt: 8, rain: 0.1, storm: 0.25, pay: 680, drop: { x: 300, z: 5560, label: 'SERUM DROP' },
    rings: [[200, 1400, 900], [900, 2800, 1200], [200, 4200, 1400], [300, 5400, 1050], [0, 3400, 950]] },
  { id: 6, title: 'The Keeper’s Relief', cargo: 'Lamp oil and a relief keeper', light: 'dusk',
    brief: 'Lantern Rock again, in a rising gale. The light must not go out tonight.',
    windKt: 22, gustKt: 16, rain: 0.6, storm: 0.7, pay: 820, drop: { x: -1650, z: 4780, label: 'OIL DROP' },
    rings: [[-700, 1200, 850], [-1600, 2600, 1250], [-1000, 3900, 1500], [-1650, 4600, 1100], [-700, 2600, 900]] },
  { id: 7, title: 'Typhoon’s Shoulder', cargo: 'Evacuation orders, every isle', light: 'day',
    brief: 'The front is a wall of rain. Punch the gates, drop the orders, get home ahead of it.',
    windKt: 27, gustKt: 21, rain: 0.9, storm: 1, pay: 1050, drop: { x: 1250, z: 2180, label: 'ORDERS DROP' },
    rings: [[500, 1100, 800], [1350, 2300, 1100], [0, 3600, 1600], [-1200, 4800, 1400], [200, 3000, 1000]] },
  { id: 8, title: 'Last Post Before the Gale', cargo: 'The whole season’s mail', light: 'dusk',
    brief: 'One final circuit of every light in the isles. Then tea, a warm hangar, and winter.',
    windKt: 20, gustKt: 15, rain: 0.35, storm: 0.6, pay: 1400, drop: { x: 470, z: 820, label: 'FINAL DROP' },
    rings: [[-620, 1180, 950], [-1500, 2100, 1200], [-420, 3600, 1700], [260, 5750, 1300], [1750, 4300, 1000], [470, 950, 700]] },
];

// Twelve refits bought with sortie pay between flights. stat keys are read by the flight model.
export const REFITS = [
  { id: 'engine2', name: 'Harbour-tuned engine', cost: 300, stat: 'power', add: 0.14, blurb: '+14% climb & top speed' },
  { id: 'prop', name: 'Carved spruce propeller', cost: 240, stat: 'power', add: 0.09, blurb: '+9% thrust, sweeter note' },
  { id: 'wings', name: 'Long-span gull wings', cost: 360, stat: 'lift', add: 0.16, blurb: 'stalls 16% slower' },
  { id: 'flaps', name: 'Slotted storm flaps', cost: 280, stat: 'flap', add: 0.5, blurb: 'half again the flap bite' },
  { id: 'hull', name: 'Copper-sheathed hull', cost: 320, stat: 'hull', add: 45, blurb: '+45 hull strength' },
  { id: 'frame', name: 'Ash longeron bracing', cost: 260, stat: 'hull', add: 30, blurb: '+30 hull, firmer landings' },
  { id: 'tanks', name: 'Wing-tip ferry tanks', cost: 300, stat: 'fuel', add: 55, blurb: '+55 fuel capacity' },
  { id: 'radar', name: 'Gate-finder wireless', cost: 340, stat: 'radar', add: 1, blurb: 'rings glow through rain' },
  { id: 'gyro', name: 'Gyro compass & horizon', cost: 220, stat: 'gyro', add: 1, blurb: 'steadier in gusts' },
  { id: 'skids', name: 'Sprung landing skids', cost: 200, stat: 'gear', add: 0.4, blurb: 'forgives hard arrivals' },
  { id: 'lamp', name: 'Harbour searchlamp', cost: 180, stat: 'lamp', add: 1, blurb: 'runway lit at night' },
  { id: 'chute', name: 'Guided cargo parachute', cost: 260, stat: 'chute', add: 0.45, blurb: 'drops drift 45% less' },
];

export const HONOURS = [
  { id: 'first-post', name: 'First Post', how: 'Finish sortie 1' },
  { id: 'ring-master', name: 'Gate Threader', how: 'Thread 20 rings in a career' },
  { id: 'bullseye', name: 'Bullseye', how: 'Drop cargo within 60 m of the cross' },
  { id: 'greased', name: 'Greased It', how: 'Earn an S-grade landing' },
  { id: 'storm-rider', name: 'Storm Rider', how: 'Finish a sortie in a full storm' },
  { id: 'night-owl', name: 'Night Owl', how: 'Finish the night sortie' },
  { id: 'untouched', name: 'Untouched', how: 'Land with zero damage taken' },
  { id: 'full-house', name: 'Full Hangar', how: 'Own 6 refits' },
  { id: 'season', name: 'Season’s Postmaster', how: 'Finish all 8 sorties' },
  { id: 'low-pass', name: 'Lighthouse Kiss', how: 'Pass a light below 250 ft' },
  { id: 'feather', name: 'Feather Touch', how: 'Touch down under 120 ft/min sink' },
  { id: 'rich', name: 'Well Paid', how: 'Hold 1,500 credits at once' },
];

export const PALETTES = {
  day:   { skyTop: '#2e6fb7', skyMid: '#7db8dd', skyLow: '#cfe8f2', sea: '#1d5f7a', seaHi: '#3d8aa8',
           land: ['#4d8a4a', '#5d9a52', '#6fa85a'], rock: '#7a7f7d', sand: '#e3d29a', sun: '#fff3c4', fog: 'rgba(190,220,238,' },
  dusk:  { skyTop: '#33406e', skyMid: '#b85c5e', skyLow: '#f2a65e', sea: '#274b66', seaHi: '#c97a4e',
           land: ['#3d6b45', '#4a7a4c', '#5a8a55'], rock: '#6b6560', sand: '#d9b47e', sun: '#ffd9a0', fog: 'rgba(232,170,130,' },
  night: { skyTop: '#060d24', skyMid: '#12264a', skyLow: '#274b66', sea: '#0d2a40', seaHi: '#2c5a78',
           land: ['#1e4034', '#274d3a', '#315c42'], rock: '#454b52', sand: '#8a7f5e', sun: '#e8eef7', fog: 'rgba(30,55,85,' },
};
