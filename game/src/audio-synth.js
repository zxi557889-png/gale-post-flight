// audio-synth.js — WebAudio engine, wind and chimes, synthesised live: no audio assets at all.

export class GaleAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.windGain = null;
  }

  /** Browsers only allow audio after a gesture; call this from the first key/click. */
  ensureStarted() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(ctx.destination);
    // Engine: two detuned saws through a lowpass, pitch follows the throttle.
    this.engineGain = ctx.createGain(); this.engineGain.gain.value = 0;
    const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 520;
    this.engineOsc = ctx.createOscillator(); this.engineOsc.type = 'sawtooth'; this.engineOsc.frequency.value = 62;
    const sub = ctx.createOscillator(); sub.type = 'square'; sub.frequency.value = 31;
    const subGain = ctx.createGain(); subGain.gain.value = 0.55;
    this.engineOsc.connect(filter); sub.connect(subGain); subGain.connect(filter);
    filter.connect(this.engineGain); this.engineGain.connect(this.master);
    this.engineOsc.start(); sub.start();
    this.subOsc = sub; this.engineFilter = filter;
    // Wind: looping filtered noise, gain follows airspeed and storm.
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { const white = Math.random() * 2 - 1; last = (last + 0.03 * white) / 1.03; data[i] = last * 3.2; }
    const noise = ctx.createBufferSource(); noise.buffer = buffer; noise.loop = true;
    const windFilter = ctx.createBiquadFilter(); windFilter.type = 'bandpass'; windFilter.frequency.value = 640; windFilter.Q.value = 0.55;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
    noise.connect(windFilter); windFilter.connect(this.windGain); this.windGain.connect(this.master);
    noise.start();
  }

  /** Per-frame: engine note from throttle, wind rush from speed, rain hiss from the sortie. */
  update(plane, sortie, flying) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = flying ? 0.25 + plane.throttle * 0.75 : 0;
    this.engineOsc.frequency.setTargetAtTime(48 + rpm * 96 * (plane.engine / 100), t, 0.09);
    this.subOsc.frequency.setTargetAtTime(24 + rpm * 48, t, 0.09);
    this.engineFilter.frequency.setTargetAtTime(320 + rpm * 720, t, 0.12);
    this.engineGain.gain.setTargetAtTime(flying ? 0.028 + plane.throttle * 0.05 : 0, t, 0.15);
    this.windGain.gain.setTargetAtTime(flying ? Math.min(0.16, plane.speedKt / 900 + sortie.rain * 0.05 + sortie.storm * 0.03) : 0, t, 0.25);
  }

  blip(freq, dur = 0.16, type = 'sine', gain = 0.16, when = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator(); osc.type = type; osc.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g); g.connect(this.master);
    osc.start(t); osc.stop(t + dur + 0.02);
  }

  ringChime() { this.blip(880, 0.22); this.blip(1318, 0.3, 'sine', 0.14, 0.09); }
  dropWhistle() { if (this.ctx) { const o = this.ctx.createOscillator(); const g = this.ctx.createGain();
    const t = this.ctx.currentTime; o.type = 'sine';
    o.frequency.setValueAtTime(1500, t); o.frequency.exponentialRampToValueAtTime(420, t + 0.8);
    g.gain.setValueAtTime(0.07, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.85);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.9); } }
  thud() { this.blip(68, 0.32, 'triangle', 0.3); this.blip(44, 0.42, 'sine', 0.26, 0.02); }
  fanfare() { [523, 659, 784, 1046].forEach((f, i) => this.blip(f, 0.34, 'triangle', 0.16, i * 0.13)); }
  warning() { this.blip(1180, 0.12, 'square', 0.05); }
  thunder() { this.blip(52, 1.1, 'triangle', 0.34); this.blip(38, 1.5, 'sine', 0.3, 0.08); }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.9;
    return this.muted;
  }
}
