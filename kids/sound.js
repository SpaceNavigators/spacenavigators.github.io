'use strict';

function createArcadeAudio(button) {
  const Audio = window.AudioContext || window.webkitAudioContext;
  const quiet = () => {};
  if (!Audio || !button) return { activate: quiet, play: quiet, thrust: quiet, silence: quiet };

  // Each note gives its frequency in Hz, duration, delay, and optional ending frequency.
  const cues = {
    start: ['sine', [[440, .11], [660, .15, .09]]],
    gate: ['sine', [[535, .11], [790, .14, .07]]],
    miss: ['triangle', [[290, .18, 0, 155]]],
    heat: ['triangle', [[420, .12], [315, .22, .14]]],
    beacon: ['sine', [[620, .10], [930, .16, .08]]],
    impact: ['sawtooth', [[130, .22, 0, 52]]],
    scan: ['sine', [[485, .22, 0, 810]]],
    sample: ['sine', [[550, .12], [735, .11, .08], [880, .18, .16]]],
    charge: ['sine', [[330, .11], [495, .16, .09]]],
    contact: ['triangle', [[430, .08], [610, .14, .10]]],
    contactEnd: ['sine', [[510, .14, 0, 300]]],
    transmit: ['sine', [[700, .07], [890, .07, .085], [1050, .11, .17]]],
    rotate: ['triangle', [[490, .06, 0, 360]]],
    pulse: ['triangle', [[390, .26, 0, 925]]],
    receiver: ['sine', [[660, .11], [880, .12, .09], [1100, .16, .18]]],
    success: ['sine', [[392, .17], [494, .16, .13], [587, .17, .25], [784, .26, .38]]],
    failure: ['triangle', [[294, .20], [220, .16, .15], [147, .26, .29]]],
  };
  const preference = 'space-navigators-arcade-sound';
  const status = button.querySelector('span');
  const voices = new Set();
  const lastCue = new Map();
  let enabled = true;
  let context;
  let master;
  let engine;
  let firing = false;

  try { enabled = localStorage.getItem(preference) !== 'off'; } catch {}

  function showPreference() {
    button.setAttribute('aria-pressed', String(enabled));
    status.textContent = enabled ? 'On' : 'Off';
  }

  function activate() {
    if (!enabled) return;
    if (!context) {
      try { context = new Audio(); } catch { return; }
      master = context.createGain();
      master.gain.value = .4;
      master.connect(context.destination);
    }
    if (context.state !== 'running') context.resume().catch(quiet);
  }

  function play(cue) {
    if (!enabled || !context || !cues[cue]) return;
    const now = context.currentTime;
    if (now - (lastCue.get(cue) ?? -Infinity) < .09) return;
    lastCue.set(cue, now);
    const [type, notes] = cues[cue];
    for (const [frequency, duration, delay = 0, end = frequency] of notes) {
      const voice = context.createOscillator();
      const volume = context.createGain();
      const start = now + delay;
      voice.type = type;
      voice.frequency.setValueAtTime(frequency, start);
      voice.frequency.exponentialRampToValueAtTime(end, start + duration);
      volume.gain.setValueAtTime(.001, start);
      volume.gain.exponentialRampToValueAtTime(.11, start + .018);
      volume.gain.exponentialRampToValueAtTime(.001, start + duration);
      voice.connect(volume);
      volume.connect(master);
      voice.onended = () => {
        voices.delete(voice);
        voice.disconnect();
        volume.disconnect();
      };
      voices.add(voice);
      voice.start(start);
      voice.stop(start + duration);
    }
  }

  function makeEngine() {
    const noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    const source = context.createBufferSource();
    const lowPass = context.createBiquadFilter();
    const volume = context.createGain();
    source.buffer = noise;
    source.loop = true;
    lowPass.type = 'lowpass';
    lowPass.frequency.value = 225;
    volume.gain.value = 0;
    source.connect(lowPass);
    lowPass.connect(volume);
    volume.connect(master);
    source.start();
    return volume;
  }

  function thrust(active) {
    active = Boolean(enabled && context && active);
    if (active === firing) return;
    firing = active;
    if (active && !engine) engine = makeEngine();
    engine.gain.setTargetAtTime(active ? .28 : 0, context.currentTime, .025);
  }

  function silence() {
    thrust(false);
    for (const voice of voices) voice.stop(context.currentTime);
    lastCue.clear();
  }

  button.addEventListener('click', () => {
    enabled = !enabled;
    try { localStorage.setItem(preference, enabled ? 'on' : 'off'); } catch {}
    showPreference();
    if (enabled) {
      activate();
      play('rotate');
    } else {
      silence();
    }
  });
  showPreference();
  button.hidden = false;
  return { activate, play, thrust, silence };
}
