'use strict';

const WIDTH = 840;
const HEIGHT = 470;
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const magnitude = (x, y) => Math.hypot(x, y);
const missions = createArcadeMissions({ width: WIDTH, height: HEIGHT, clamp, magnitude });
const gameCopy = {
  ascent: {
    title: 'Orbital Ascent',
    objective: 'Steer through the illuminated gates. Boost for speed and ease off to cool the engine.',
    up: 'Boost', down: 'Glide',
    ready: 'Cross at least five of the seven gates. Glide when you need more time to line up.',
  },
  landing: {
    title: 'Lunar Touchdown',
    objective: 'Balance thrust and drift to touch down on the lit pad with fuel left.',
    up: 'Thrust', down: null,
    ready: 'Steer toward the pad. At touchdown, aim for descent speed below 42 and sideways speed below 32.',
  },
  rescue: {
    title: 'Orbital Rescue',
    objective: 'Intercept both moving beacons, avoid drifting debris, then brake into the docking ring.',
    up: 'Up', down: 'Down',
    ready: 'Use Space or Brake to slow down. Docking speed must be below 52.',
  },
  ...Object.fromEntries(Object.entries(missions).map(([game, mission]) => [game, mission.copy])),
};

function createFlight(game, difficulty) {
  const common = { game, difficulty, time: 0, x: 420, y: 363, vx: 0, vy: 0, fuel: 100, thrust: false, outcome: '', won: false };
  if (missions[game]) return { ...common, ...missions[game].start(difficulty) };
  if (game === 'ascent') {
    return {
      ...common, altitude: 0, speed: 113, heat: 0, passed: 0, missed: 0, gate: 0, overheated: false,
      gates: [420, 560, 302, 528, 621, 335, 490].map((x, i) => ({ x, height: 375 + i * 420 })),
    };
  }
  if (game === 'landing') {
    return { ...common, x: 215 - difficulty * 22, y: 87, vy: 17, pad: 545 + 33 * difficulty, padWidth: 137 - 23 * difficulty, fuel: 100 - 8 * difficulty };
  }
  return { ...common, x: 102, y: 365, collected: [false, false], shields: 3, invulnerable: 0, timeLimit: 55 - 6 * difficulty };
}

function movingObjects(state) {
  const t = state.time;
  return {
    beacons: [
      [260 + 45 * Math.sin(t * .56), 135 + 31 * Math.cos(t * .54)],
      [531 + 53 * Math.cos(t * .61), 351 + 29 * Math.sin(t * .66)],
    ],
    rocks: [
      [340 + 133 * Math.sin(t * .51), 250 + 64 * Math.cos(t * .82), 23],
      [590 + 134 * Math.cos(t * .63), 242 + 101 * Math.sin(t * .52), 27],
      [190 + 93 * Math.cos(t * .72), 210 + 66 * Math.sin(t * .68), 18],
      ...Array.from({ length: state.difficulty }, (_, i) => [
        410 + 245 * Math.cos(t * (.42 + .15 * i) + i), 117 + 91 * Math.sin(t * (.55 + .12 * i) + i), 19,
      ]),
    ],
    dock: [746, 94],
  };
}

function groundAt(state, x) {
  const edge = Math.abs(x - state.pad) - state.padWidth / 2;
  return 402 - clamp(edge / 65, 0, 1) * (19 + 15 * Math.sin(x * .021) + 11 * Math.cos(x * .058));
}

function updateFlight(state, input, dt, notify) {
  if (state.outcome) return;
  state.time += dt;
  if (missions[state.game]) {
    missions[state.game].step(state, input, dt, notify);
    return;
  }
  const sideways = Number(input.has('right')) - Number(input.has('left'));
  const vertical = Number(input.has('down')) - Number(input.has('up'));
  const braking = input.has('brake');

  if (state.game === 'ascent') {
    if (state.overheated && state.heat < 48) state.overheated = false;
    state.thrust = input.has('up') && state.fuel > 0 && !state.overheated;
    const gliding = input.has('down');
    const targetSpeed = (gliding ? 78 : 124 + 12 * state.difficulty) + (state.thrust ? 67 : 0);
    state.speed += (targetSpeed - state.speed) * dt * 2.6;
    state.altitude += state.speed * dt;
    state.heat = clamp(state.heat + (state.thrust ? 23 : -31) * dt, 0, 100);
    state.fuel = Math.max(0, state.fuel - (state.thrust ? 6 : 0) * dt);
    if (state.heat >= 100) {
      state.overheated = true;
      notify('Engine hot. Glide to cool it down.');
    }
    state.vx = (state.vx + (sideways * 585 + Math.sin(state.time * 1.9) * state.difficulty * 18) * dt)
      * Math.exp(-(braking ? 5 : 2.4) * dt);
    state.x = clamp(state.x + state.vx * dt, 26, WIDTH - 26);
    const gate = state.gates[state.gate];
    if (gate && state.altitude >= gate.height) {
      if (Math.abs(state.x - gate.x) < 85 - state.difficulty * 16) {
        state.passed++;
        notify('Gate cleared. Line up for the next one.');
      } else {
        state.missed++;
        notify('Gate missed. ' + (3 - state.missed) + ' misses left.');
      }
      state.gate++;
      if (state.missed >= 3) state.outcome = 'Flight ended after three missed gates. Reset to try again.';
      else if (state.gate === state.gates.length) {
        state.won = true;
        state.outcome = 'Orbit reached with ' + state.passed + ' gates cleared and ' + Math.round(state.fuel) + '% boost fuel left.';
      }
    }
    return;
  }

  if (state.game === 'landing') {
    state.thrust = input.has('up') && state.fuel > 0;
    state.fuel = Math.max(0, state.fuel - (state.thrust ? 12 : 0) * dt);
    state.vy += (36 - (state.thrust ? 101 : 0)) * dt;
    state.vx = (state.vx + sideways * 107 * dt) * Math.exp(-(braking ? 4.2 : .58) * dt);
    state.x = clamp(state.x + state.vx * dt, 16, WIDTH - 16);
    state.y = Math.max(34, state.y + state.vy * dt);
    if (state.y === 34 && state.vy < 0) state.vy = 0;
    const ground = groundAt(state, state.x);
    if (state.y + 12 >= ground) {
      state.y = ground - 12;
      const centered = Math.abs(state.x - state.pad) < state.padWidth / 2 - 12;
      if (!centered) state.outcome = 'Touchdown outside the pad. Start moving sideways earlier on the next attempt.';
      else if (Math.abs(state.vy) >= 42 || Math.abs(state.vx) >= 32) state.outcome = 'Hard landing. Brake sooner and reduce sideways drift over the pad.';
      else {
        state.won = true;
        state.outcome = 'Soft landing confirmed. Fuel remaining: ' + Math.round(state.fuel) + '%.';
      }
    } else if (state.time > 55) state.outcome = 'Time limit reached. Set up your descent toward the pad and try again.';
    return;
  }

  state.thrust = !!(sideways || vertical);
  state.invulnerable = Math.max(0, state.invulnerable - dt);
  const drag = Math.exp(-(braking ? 5.6 : 1.25) * dt);
  state.vx = (state.vx + sideways * 263 * dt) * drag;
  state.vy = (state.vy + vertical * 263 * dt) * drag;
  state.x = clamp(state.x + state.vx * dt, 17, WIDTH - 17);
  state.y = clamp(state.y + state.vy * dt, 19, HEIGHT - 17);
  const objects = movingObjects(state);
  objects.beacons.forEach(([x, y], i) => {
    if (!state.collected[i] && magnitude(state.x - x, state.y - y) < 29) {
      state.collected[i] = true;
      notify(state.collected.every(Boolean) ? 'Both beacons recovered. Brake as you enter the docking ring.' : 'Beacon recovered. One still to find.');
    }
  });
  if (!state.invulnerable && objects.rocks.some(([x, y, r]) => magnitude(state.x - x, state.y - y) < r + 9)) {
    state.shields--;
    state.invulnerable = 1.6;
    state.vx *= -.45;
    state.vy *= -.45;
    notify('Debris strike. Shields remaining: ' + state.shields + '.');
  }
  if (!state.shields) state.outcome = 'Shields depleted. Give the drifting rocks more room next time.';
  else if (state.time > state.timeLimit) state.outcome = 'Rescue time expired. Plan a shorter route between the beacons.';
  else if (state.collected.every(Boolean) && magnitude(state.x - objects.dock[0], state.y - objects.dock[1]) < 27 &&
      magnitude(state.vx, state.vy) < 52) {
    state.won = true;
    state.outcome = 'Rescue complete. Both beacons recovered and the ship docked.';
  }
}

(() => {
  const $ = selector => document.querySelector(selector);
  const canvas = $('#flight-canvas');
  if (!canvas) return;
  const shade = canvas.getContext('2d');
  if (!shade) return;
  const viewport = canvas.parentElement;
  const cockpit = $('.arcade-cockpit');
  const area = $('#flight-arcade');
  const difficulty = $('#mission-scenario');
  const start = $('#flight-start');
  const status = $('#mission-result');
  const hud = $('#flight-hud');
  const best = $('#mission-best');
  const records = arcadeRecords.read();
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const touchLayout = matchMedia('(any-pointer: coarse)');
  const held = new Set();
  const touches = new Map();
  const taps = new Set();
  const keys = { ArrowLeft: 'left', a: 'left', ArrowRight: 'right', d: 'right', ArrowUp: 'up', w: 'up', ArrowDown: 'down', s: 'down', ' ': 'brake' };
  const stars = Array.from({ length: 95 }, (_, i) => [((i * 257 + 93) % WIDTH), ((i * 151 + 61) % HEIGHT), i % 7 === 0 ? 1.45 : .77]);
  const requested = new URLSearchParams(location.search).get('game');
  const game = Object.hasOwn(gameCopy, requested) ? requested : 'ascent';
  const copy = gameCopy[game];
  let phase = 'ready';
  let state = createFlight(game, 0);
  let priorTime = 0;
  let hudText = '';
  let needsDraw = true;

  const recordKey = () => game + ':' + difficulty.selectedIndex;
  function showRecords() {
    const fastest = records.get(recordKey());
    best.textContent = fastest ? fastest.toFixed(1) + ' s' : '—';
  }
  function saveRecord() {
    const key = recordKey();
    const elapsed = Math.max(.1, Number(state.time.toFixed(1)));
    for (const [saved, time] of arcadeRecords.read()) {
      if (time < (records.get(saved) || Infinity)) records.set(saved, time);
    }
    if (elapsed >= (records.get(key) || Infinity)) {
      showRecords();
      return false;
    }
    records.set(key, elapsed);
    arcadeRecords.write(records);
    showRecords();
    return true;
  }

  function report(message, outcome = '') {
    status.textContent = message;
    status.dataset.outcome = outcome;
  }
  function clearInputs() {
    held.clear();
    touches.clear();
    taps.clear();
    state.held?.clear();
    area.querySelectorAll('[data-input]').forEach(button => button.classList.remove('is-held'));
  }
  function reset() {
    clearInputs();
    state = createFlight(game, difficulty.selectedIndex);
    phase = 'ready';
    needsDraw = true;
    start.textContent = 'Start mission';
    report(gameCopy[game].ready);
    showRecords();
  }
  function setUpMission() {
    document.title = copy.title + ' | Space Arcade | Space Navigators';
    $('#game-exit').hash = '#mission-' + game;
    area.dataset.mission = game;
    $('#mission-title').textContent = copy.title;
    $('#mission-objective').textContent = copy.objective;
    const labels = { left: 'Left', right: 'Right', brake: 'Brake', ...copy };
    for (const button of area.querySelectorAll('[data-input]')) {
      const text = labels[button.dataset.input];
      button.disabled = !text;
      button.hidden = !text;
      $('#flight-' + button.dataset.input).textContent = text || '';
    }
    const keysHelp = copy.keys || 'Arrow keys or WASD steer and control thrust. Space applies the brake.';
    $('#flight-keys').textContent = keysHelp + ' Touch-screen controls are below or beside the board. Press P to pause.';
    canvas.setAttribute('aria-label', copy.title + ' game board');
    reset();
  }
  function toggleFlight() {
    if (phase === 'running') {
      phase = 'paused';
      needsDraw = true;
      clearInputs();
      start.textContent = 'Resume mission';
      report('Mission paused.');
      return;
    }
    if (phase === 'ended') reset();
    phase = 'running';
    start.textContent = 'Pause mission';
    const controlsView = touchLayout.matches ? cockpit : viewport;
    controlsView.scrollIntoView({ block: 'nearest' });
    canvas.focus({ preventScroll: true });
    report(gameCopy[game].objective);
  }
  difficulty.addEventListener('change', reset);
  start.addEventListener('click', toggleFlight);
  $('#flight-restart').addEventListener('click', reset);
  const actionKey = key => keys[key.length === 1 ? key.toLowerCase() : key];
  area.addEventListener('keydown', event => {
    if (event.target.tagName === 'SELECT') return;
    const action = actionKey(event.key);
    if (event.key.toLowerCase() === 'p' && !event.repeat && ['running', 'paused'].includes(phase)) toggleFlight();
    if (!action || phase !== 'running') return;
    if (event.key === ' ' && event.target.tagName === 'BUTTON') return;
    event.preventDefault();
    held.add(action);
    if (game === 'relay' && !event.repeat) taps.add(action);
  });
  window.addEventListener('keyup', event => held.delete(actionKey(event.key)));
  window.addEventListener('blur', clearInputs);
  window.addEventListener('pagehide', clearInputs);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && phase === 'running') toggleFlight();
  });
  for (const button of area.querySelectorAll('[data-input]')) {
    button.addEventListener('pointerdown', event => {
      if (event.button !== 0 || phase !== 'running') return;
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      touches.set(event.pointerId, button.dataset.input);
      if (game === 'relay') taps.add(button.dataset.input);
      button.classList.add('is-held');
    });
    const release = event => {
      touches.delete(event.pointerId);
      if (![...touches.values()].includes(button.dataset.input)) button.classList.remove('is-held');
    };
    button.addEventListener('contextmenu', event => event.preventDefault());
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) button.addEventListener(type, release);
  }
  const pick = missions[game]?.pick;
  if (pick) canvas.addEventListener('pointerdown', event => {
    if (phase !== 'running' || event.button !== 0) return;
    const bounds = canvas.getBoundingClientRect();
    pick(state, (event.clientX - bounds.left) / bounds.width * WIDTH,
      (event.clientY - bounds.top) / bounds.height * HEIGHT, Math.max(24, 22 * WIDTH / bounds.width));
  });

  function circle(x, y, r, color) {
    shade.fillStyle = color;
    shade.beginPath();
    shade.arc(x, y, r, 0, Math.PI * 2);
    shade.fill();
  }
  function line(points, color, width = 1, fill = false) {
    shade.beginPath();
    shade.moveTo(...points[0]);
    for (const point of points.slice(1)) shade.lineTo(...point);
    if (fill) { shade.fillStyle = color; shade.closePath(); shade.fill(); }
    else { shade.lineWidth = width; shade.strokeStyle = color; shade.stroke(); }
  }
  function label(text, x, y, color = '#c9daf1') {
    shade.fillStyle = color;
    shade.font = '700 13px Segoe UI, sans-serif';
    shade.fillText(text, x, y);
  }
  function background() {
    const gradient = shade.createLinearGradient(0, 0, 0, HEIGHT);
    gradient.addColorStop(0, '#091424');
    gradient.addColorStop(1, game === 'ascent' ? '#325779' : '#142a45');
    shade.fillStyle = gradient;
    shade.fillRect(0, 0, WIDTH, HEIGHT);
    for (const [x, y, r] of stars) {
      const offset = game === 'ascent' && !reducedMotion ? state.altitude * (.13 + .08 * r) : 0;
      circle(x, (y + offset) % HEIGHT, r, r > 1 ? '#c1d9f5' : '#6888af');
    }
  }
  function craft(x, y, angle) {
    shade.save();
    shade.translate(x, y);
    shade.rotate(angle);
    if (state.thrust && phase === 'running') {
      const flame = reducedMotion ? 17 : 15 + 10 * Math.abs(Math.sin(state.time * 38));
      line([[-7, 13], [7, 13], [0, 15 + flame]], '#ffab67', 1, true);
      line([[-4, 12], [4, 12], [0, 22]], '#fff1b5', 1, true);
    }
    if (game === 'landing') {
      line([[-9, 4], [-18, 12], [-22, 12]], '#d5e4f2', 2);
      line([[9, 4], [18, 12], [22, 12]], '#d5e4f2', 2);
      line([[-15, -3], [15, -3], [13, 7], [-13, 7]], '#d39754', 1, true);
      line([[-8, -3], [-11, -9], [-6, -17], [6, -17], [11, -9], [8, -3]], '#f3e5cf', 1, true);
      line([[-5, -13], [5, -13], [6, -8], [-6, -8]], '#397b9d', 1, true);
    } else if (game === 'rescue') {
      line([[0, -21], [7, -10], [21, 10], [12, 14], [0, 9], [-12, 14], [-21, 10], [-7, -10]], '#e1eeec', 1, true);
      line([[-19, 9], [-10, 5], [-7, 12], [-12, 14]], '#76adbd', 1, true);
      line([[19, 9], [10, 5], [7, 12], [12, 14]], '#76adbd', 1, true);
      circle(0, -7, 4, '#307da2');
    } else {
      line([[-8, 1], [-16, 15], [-5, 12], [5, 12], [16, 15], [8, 1]], '#f0a478', 1, true);
      line([[0, -21], [8, -11], [9, 12], [4, 15], [-4, 15], [-9, 12], [-8, -11]], '#f8eee0', 1, true);
      line([[0, -21], [8, -11], [-8, -11]], '#ffc68d', 1, true);
      circle(0, -3, 4, '#307da2');
    }
    shade.restore();
  }
  function drawAscent() {
    const half = 85 - state.difficulty * 16;
    shade.save();
    shade.setLineDash([8, 10]);
    line([[WIDTH / 2, 45], [WIDTH / 2, HEIGHT]], '#507094');
    shade.restore();
    for (let i = state.gate; i < state.gates.length; i++) {
      const { x, height } = state.gates[i];
      const y = state.y - (height - state.altitude) * .51;
      if (y < 24 || y > HEIGHT) continue;
      const color = i === state.gate ? '#ffc68d' : '#75abc9';
      line([[12, y], [x - half, y], [x - half, y - 18]], color, 3);
      line([[WIDTH - 12, y], [x + half, y], [x + half, y - 18]], color, 3);
      circle(x - half, y, 4, color);
      circle(x + half, y, 4, color);
      label('GATE ' + (i + 1), x - 24, y - 13, color);
    }
    craft(state.x, state.y, clamp(state.vx / 590, -.32, .32));
  }
  function drawLanding() {
    circle(695, 135, 51, '#556885');
    circle(680, 121, 51, '#263c58');
    const terrain = Array.from({ length: 169 }, (_, i) => [i * 5, groundAt(state, i * 5)]);
    line([...terrain, [WIDTH, HEIGHT], [0, HEIGHT]], '#35465e', 1, true);
    line(terrain, '#798ba5', 2);
    const left = state.pad - state.padWidth / 2, right = state.pad + state.padWidth / 2;
    line([[left, 403], [right, 403]], '#a7edda', 4);
    for (const edge of [left, right]) {
      line([[edge, 403], [edge, 387]], '#a7edda', 2);
      circle(edge, 386, 3.4, '#b7f4e4');
    }
    label('LANDING PAD', state.pad - 40, 433, '#b7f4e4');
    craft(state.x, state.y, clamp(state.vx / 220, -.34, .34));
  }
  function drawRescue() {
    for (let x = 0; x < WIDTH; x += 56) line([[x, 53], [x, HEIGHT]], '#29435c');
    for (let y = 78; y < HEIGHT; y += 56) line([[0, y], [WIDTH, y]], '#29435c');
    const { beacons, rocks, dock } = movingObjects(state);
    circle(...dock, 33, '#5eaa9c');
    circle(...dock, 27, '#142a45');
    label('DOCK', dock[0] - 18, dock[1] + 4, '#b8f3dc');
    for (const [i, [x, y]] of beacons.entries()) {
      if (state.collected[i]) continue;
      const glow = reducedMotion ? 12 : 11 + Math.sin(state.time * 5) * 2;
      circle(x, y, glow + 8, '#324e63');
      line([[x, y - 11], [x + 11, y], [x, y + 11], [x - 11, y]], '#ffd096', 1, true);
      label('BEACON ' + (i + 1), x - 30, y + 33, '#ffd096');
    }
    for (const [i, [x, y, radius]] of rocks.entries()) {
      const points = Array.from({ length: 8 }, (_, j) => {
        const angle = j * Math.PI / 4 + state.time * .4 + i;
        const size = radius * (.85 + .18 * ((j * 3 + i) % 4) / 3);
        return [x + Math.cos(angle) * size, y + Math.sin(angle) * size];
      });
      line(points, '#786075', 1, true);
      line([...points, points[0]], '#bc8b92', 1.5);
    }
    if (state.invulnerable > 0) circle(state.x, state.y, 25, '#425975');
    craft(state.x, state.y, magnitude(state.vx, state.vy) > 7 ? Math.atan2(state.vx, -state.vy) : 0);
  }
  function readouts() {
    if (missions[game]) return missions[game].readouts(state);
    const round = value => Math.round(value);
    if (game === 'ascent') return [
      ['Gates', state.passed + '/7'], ['Misses', state.missed + '/3'], ['Boost', round(state.fuel) + '%'], ['Heat', round(state.heat) + '%'],
    ];
    if (game === 'landing') return [
      ['Altitude', round(Math.max(0, groundAt(state, state.x) - state.y - 12))],
      ['Descent', round(state.vy)], ['Sideways', round(Math.abs(state.vx))], ['Fuel', round(state.fuel) + '%'],
    ];
    return [['Beacons', state.collected.filter(Boolean).length + '/2'], ['Shields', state.shields],
      ['Speed', round(magnitude(state.vx, state.vy))], ['Time', Math.max(0, Math.ceil(state.timeLimit - state.time)) + 's']];
  }
  const graphics = { shade, circle, line, label, reducedMotion };
  const flightGraphics = { ascent: drawAscent, landing: drawLanding, rescue: drawRescue };
  function frame(time) {
    const dt = priorTime ? Math.min(.038, (time - priorTime) / 1000) : 0;
    priorTime = time;
    requestAnimationFrame(frame);
    if (phase !== 'running' && !needsDraw) return;
    needsDraw = false;
    if (phase === 'running') {
      const input = new Set([...held, ...touches.values(), ...taps]);
      taps.clear();
      updateFlight(state, input, dt, report);
      if (state.outcome) {
        phase = 'ended';
        clearInputs();
        start.textContent = 'Play again';
        const newBest = state.won && saveRecord();
        report(state.outcome + (newBest ? ' New best time.' : ''), state.won ? 'pass' : 'fail');
      }
    }
    if (game !== 'rover') background();
    if (missions[game]) missions[game].draw(state, graphics);
    else flightGraphics[game]();
    if (phase === 'paused') {
      shade.fillStyle = '#091424bb';
      shade.fillRect(0, 0, WIDTH, HEIGHT);
      shade.textAlign = 'center';
      shade.font = '700 31px Segoe UI, sans-serif';
      shade.fillStyle = '#fff1de';
      shade.fillText('Mission paused', WIDTH / 2, HEIGHT / 2);
      shade.textAlign = 'start';
    }
    const values = readouts().map(([name, value]) => '<div><small>' + name + '</small><b>' + value + '</b></div>').join('');
    if (hudText !== values) { hudText = values; hud.innerHTML = values; }
  }
  setUpMission();
  requestAnimationFrame(frame);
})();
