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

const ascentRoutes = [
  [420, 560, 302, 528, 621, 335, 490],
  [420, 548, 302, 515, 607, 338, 499, 296, 442],
  [390, 540, 300, 513, 625, 389, 531, 310, 475, 618],
  [405, 553, 298, 490, 633, 355, 530, 314, 515, 626, 406, 285],
];
const ascentChallenges = [
  { motion: 48, gateWidth: 58, maxMisses: 2, speed: 157, timeLimit: 48 },
  { motion: 63, gateWidth: 50, maxMisses: 1, speed: 165, timeLimit: 45 },
  { motion: 74, gateWidth: 46, maxMisses: 1, speed: 174, timeLimit: 43, glideWindows: true },
];
const landingChallenges = [
  { x: 173, y: 86, vx: -22, vy: 22, pad: 594, padWidth: 84, fuel: 83, bias: 0, descentLimit: 38, driftLimit: 28, reserve: 0 },
  { x: 139, y: 71, vx: 31, vy: 23, pad: 645, padWidth: 70, fuel: 80, bias: 16, descentLimit: 35, driftLimit: 25, reserve: 0 },
  { x: 155, y: 64, vx: -29, vy: 27, pad: 666, padWidth: 62, fuel: 77, bias: 24, descentLimit: 32, driftLimit: 22, reserve: 26 },
];
const rescueChallenges = [
  { beacons: 3, debris: 3, shields: 3, timeLimit: 46, dockRadius: 27, dockLimit: 49, dockTravel: 0 },
  { beacons: 4, debris: 4, shields: 3, timeLimit: 45, dockRadius: 26, dockLimit: 45, dockTravel: 29 },
  { beacons: 5, debris: 4, shields: 2, timeLimit: 43, dockRadius: 23, dockLimit: 39, dockTravel: 43 },
];

function createFlight(game, difficulty) {
  const common = { game, difficulty, time: 0, x: 420, y: 363, vx: 0, vy: 0, fuel: 100, thrust: false, outcome: '', won: false };
  if (missions[game]) return { ...common, ...missions[game].start(difficulty) };
  if (game === 'ascent') {
    const challenge = ascentChallenges[difficulty - 3];
    const route = challenge ? ascentRoutes[difficulty - 2] : ascentRoutes[0];
    const maxMisses = challenge?.maxMisses ?? 2;
    const required = route.length - maxMisses;
    return {
      ...common, altitude: 0, speed: 113, heat: 0, passed: 0, missed: 0, gate: 0, overheated: false,
      challenge, required, maxMisses,
      gateWidth: challenge?.gateWidth ?? 85 - difficulty * 16,
      cruise: challenge?.speed ?? 124 + 12 * difficulty,
      gates: route.map((x, i) => ({
        x, height: 375 + i * (challenge ? 397 : 420), slow: Boolean(challenge?.glideWindows && i % 4 === 3),
      })),
      briefing: challenge
        ? 'Clear ' + required + ' of ' + route.length + ' moving gates in ' + challenge.timeLimit + ' seconds.' +
          (challenge.glideWindows ? ' Glide through the striped gates at speed 98 or lower.' : ' Glide to buy time across the wider turns.')
        : null,
    };
  }
  if (game === 'landing') {
    const settings = landingChallenges[difficulty - 3] || {
      x: 215 - difficulty * 22, y: 87, vy: 17, pad: 545 + 33 * difficulty,
      padWidth: 137 - 23 * difficulty, fuel: 100 - 8 * difficulty, bias: 0, descentLimit: 42, driftLimit: 32, reserve: 0,
    };
    return { ...common, ...settings, briefing: difficulty < 3 ? null :
      'Touch down on the pad below ' + settings.descentLimit + ' descent speed and ' + settings.driftLimit + ' sideways speed.' +
      (settings.reserve ? ' Keep at least ' + settings.reserve + '% fuel.' : ' Cancel the sideways drift before contact.') };
  }
  const rescue = rescueChallenges[difficulty - 3] || {
    beacons: 2, debris: difficulty, shields: 3, timeLimit: 55 - 6 * difficulty, dockRadius: 27, dockLimit: 52, dockTravel: 0,
  };
  return { ...common, ...rescue, x: 102, y: 365, collected: Array(rescue.beacons).fill(false), invulnerable: 0,
    briefing: difficulty < 3 ? null : 'Recover ' + rescue.beacons + ' beacons, then match the ' +
      (rescue.dockTravel ? 'moving' : 'fixed') + ' dock at a relative speed below ' + rescue.dockLimit + '.' };
}

function gateCenter(state, gate, index) {
  const motion = state.challenge?.motion ?? 0;
  return gate.x + motion * Math.sin(state.time * (1 + (index % 3) * .16) + index * 1.35);
}

function movingObjects(state) {
  const t = state.time;
  return {
    beacons: [
      [260 + 45 * Math.sin(t * .56), 135 + 31 * Math.cos(t * .54)],
      [531 + 53 * Math.cos(t * .61), 351 + 29 * Math.sin(t * .66)],
      [683 + 45 * Math.sin(t * .72), 237 + 50 * Math.cos(t * .62)],
      [407 + 53 * Math.sin(t * .63), 106 + 28 * Math.cos(t * .89)],
      [219 + 48 * Math.cos(t * .92), 352 + 36 * Math.sin(t * .82)],
    ].slice(0, state.beacons),
    rocks: [
      [340 + 133 * Math.sin(t * .51), 250 + 64 * Math.cos(t * .82), 23],
      [590 + 134 * Math.cos(t * .63), 242 + 101 * Math.sin(t * .52), 27],
      [190 + 93 * Math.cos(t * .72), 210 + 66 * Math.sin(t * .68), 18],
      ...Array.from({ length: state.debris }, (_, i) => [
        410 + 245 * Math.cos(t * (.42 + .15 * i) + i), 117 + 91 * Math.sin(t * (.55 + .12 * i) + i), 19,
      ]),
    ],
    dock: [746 + state.dockTravel * Math.cos(t * .52), 94 + state.dockTravel * .62 * Math.sin(t * .52)],
    dockVelocity: [-.52 * state.dockTravel * Math.sin(t * .52), .52 * .62 * state.dockTravel * Math.cos(t * .52)],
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
    const targetSpeed = (gliding ? 78 : state.cruise) + (state.thrust ? 67 : 0);
    state.speed += (targetSpeed - state.speed) * dt * 2.6;
    state.altitude += state.speed * dt;
    state.heat = clamp(state.heat + (state.thrust ? 23 : -31) * dt, 0, 100);
    state.fuel = Math.max(0, state.fuel - (state.thrust ? 6 : 0) * dt);
    if (state.heat >= 100 && !state.overheated) {
      state.overheated = true;
      notify('Engine hot. Glide to cool it down.', 'heat');
    }
    state.vx = (state.vx + (sideways * 585 + Math.sin(state.time * 1.9) * state.difficulty * 18) * dt)
      * Math.exp(-(braking ? 5 : 2.4) * dt);
    state.x = clamp(state.x + state.vx * dt, 26, WIDTH - 26);
    const gate = state.gates[state.gate];
    if (gate && state.altitude >= gate.height) {
      const aligned = Math.abs(state.x - gateCenter(state, gate, state.gate)) < state.gateWidth;
      if (aligned && (!gate.slow || state.speed <= 98)) {
        state.passed++;
        notify('Gate cleared. Line up for the next one.', 'gate');
      } else {
        state.missed++;
        notify((aligned ? 'Too fast for the glide gate. ' : 'Gate missed. ') +
          Math.max(0, state.maxMisses - state.missed) + ' more misses allowed.', 'miss');
      }
      state.gate++;
      if (state.missed > state.maxMisses) state.outcome = 'Flight ended. This route needs ' + state.required + ' gates cleared.';
      else if (state.gate === state.gates.length) {
        state.won = true;
        state.outcome = 'Orbit reached with ' + state.passed + ' gates cleared and ' + Math.round(state.fuel) + '% boost fuel left.';
      }
    }
    if (!state.outcome && state.challenge && state.time >= state.challenge.timeLimit) {
      state.outcome = 'The launch window closed. Cruise between gates to save time.';
    }
    return;
  }

  if (state.game === 'landing') {
    state.thrust = input.has('up') && state.fuel > 0;
    state.fuel = Math.max(0, state.fuel - (state.thrust ? 12 : 0) * dt);
    state.vy += (36 - (state.thrust ? 101 : 0)) * dt;
    const bias = state.bias * Math.sin(state.time * 1.55 + .7);
    state.vx = (state.vx + (sideways * 107 + bias) * dt) * Math.exp(-(braking ? 4.2 : .58) * dt);
    state.x = clamp(state.x + state.vx * dt, 16, WIDTH - 16);
    state.y = Math.max(34, state.y + state.vy * dt);
    if (state.y === 34 && state.vy < 0) state.vy = 0;
    const ground = groundAt(state, state.x);
    if (state.y + 12 >= ground) {
      state.y = ground - 12;
      const centered = Math.abs(state.x - state.pad) < state.padWidth / 2 - 12;
      if (!centered) state.outcome = 'Touchdown outside the pad. Start moving sideways earlier on the next attempt.';
      else if (Math.abs(state.vy) >= state.descentLimit || Math.abs(state.vx) >= state.driftLimit) state.outcome = 'Hard landing. Brake sooner and reduce sideways drift over the pad.';
      else if (state.fuel < state.reserve) state.outcome = 'Soft landing, but the mission needs a ' + state.reserve + '% fuel reserve.';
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
      const left = state.collected.filter(value => !value).length;
      notify(left ? 'Beacon recovered. ' + left + ' still to find.' : 'All beacons recovered. Brake as you enter the docking ring.', 'beacon');
    }
  });
  if (!state.invulnerable && objects.rocks.some(([x, y, r]) => magnitude(state.x - x, state.y - y) < r + 9)) {
    state.shields--;
    state.invulnerable = 1.6;
    state.vx *= -.45;
    state.vy *= -.45;
    notify('Debris strike. Shields remaining: ' + state.shields + '.', 'impact');
  }
  if (!state.shields) state.outcome = 'Shields depleted. Give the drifting rocks more room next time.';
  else if (state.time > state.timeLimit) state.outcome = 'Rescue time expired. Plan a shorter route between the beacons.';
  else if (state.collected.every(Boolean) && magnitude(state.x - objects.dock[0], state.y - objects.dock[1]) < state.dockRadius &&
      magnitude(state.vx - objects.dockVelocity[0], state.vy - objects.dockVelocity[1]) < state.dockLimit) {
    state.won = true;
    state.outcome = 'Rescue complete. ' + state.beacons + ' beacons recovered and the ship docked.';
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
  const levelPicker = $('#mission-scenario');
  const start = $('#flight-start');
  const next = $('#flight-next');
  const status = $('#mission-result');
  const hud = $('#flight-hud');
  const best = $('#mission-best');
  const sound = createArcadeAudio($('#game-sound'));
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
  const levels = arcadeCampaign[game];
  const surveyHint = missions[game]?.surveyHint;
  const survey = surveyHint ? $('#rover-survey') : null;
  const guidance = survey?.querySelector('#rover-guidance');
  const waypoints = survey?.querySelector('.rover-waypoints');
  let phase = 'ready';
  let state = createFlight(game, 0);
  let priorTime = 0;
  let hudText = '';
  let needsDraw = true;

  const recordKey = () => game + ':' + levelPicker.selectedIndex;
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
  function gameEvent(message, cue) {
    if (message) report(message);
    if (cue) sound.play(cue);
  }
  function updateSurvey() {
    if (!survey) return;
    if (waypoints.children.length !== state.samples.length) {
      waypoints.replaceChildren(...state.samples.map((_, index) => {
        const item = document.createElement('li');
        const label = document.createElement('strong');
        label.textContent = 'S' + (index + 1);
        item.append(label, document.createElement('span'));
        return item;
      }));
    }
    state.samples.forEach((progress, index) => {
      const item = waypoints.children[index];
      const label = item.lastElementChild;
      const mode = progress === 1 ? 'logged' : state.scanning && state.zone?.site === index ? 'scanning' : 'pending';
      const text = mode === 'logged' ? 'Logged' : progress > 0 || mode === 'scanning' ?
        Math.floor(progress * 100) + '%' : 'Pending';
      if (item.dataset.state !== mode) item.dataset.state = mode;
      if (label.textContent !== text) label.textContent = text;
    });
    const hint = phase === 'paused' ? 'Resume to continue the survey.' : surveyHint(state);
    if (guidance.textContent !== hint) guidance.textContent = hint;
    survey.hidden = false;
  }
  function clearInputs() {
    held.clear();
    touches.clear();
    taps.clear();
    state.held?.clear();
    sound.thrust(false);
    area.querySelectorAll('[data-input]').forEach(button => button.classList.remove('is-held'));
  }
  function reset() {
    clearInputs();
    sound.silence();
    state = createFlight(game, levelPicker.selectedIndex);
    phase = 'ready';
    needsDraw = true;
    next.hidden = true;
    start.textContent = 'Start mission';
    $('#mission-objective').textContent = state.briefing || copy.objective;
    report(state.briefing ? 'Start when you’re ready.' : copy.ready);
    showRecords();
    updateSurvey();
  }
  function setUpMission() {
    document.title = copy.title + ' | Space Arcade | Space Navigators';
    $('#game-exit').hash = '#mission-' + game;
    area.dataset.mission = game;
    $('#mission-title').textContent = copy.title;
    for (const [index, name] of levels.entries()) {
      levelPicker.add(new Option('Level ' + (index + 1) + ' · ' + name));
    }
    const firstUnfinished = levels.findIndex((_, index) => !records.has(game + ':' + index));
    levelPicker.selectedIndex = Math.max(0, firstUnfinished);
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
    if (survey) canvas.setAttribute('aria-describedby', 'flight-keys rover-guidance');
    reset();
  }
  function toggleFlight() {
    if (phase === 'running') {
      phase = 'paused';
      needsDraw = true;
      clearInputs();
      sound.silence();
      start.textContent = 'Resume mission';
      report('Mission paused.');
      return;
    }
    if (phase === 'ended') reset();
    sound.activate();
    if (phase === 'ready') sound.play('start');
    phase = 'running';
    start.textContent = 'Pause mission';
    const controlsView = touchLayout.matches ? cockpit : viewport;
    controlsView.scrollIntoView({ block: 'nearest' });
    canvas.focus({ preventScroll: true });
    report(state.briefing ? 'Mission in progress.' : copy.objective);
  }
  levelPicker.addEventListener('change', reset);
  next.addEventListener('click', () => {
    levelPicker.selectedIndex += 1;
    reset();
    start.focus();
  });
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
  window.addEventListener('pagehide', () => {
    clearInputs();
    sound.silence();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return;
    if (phase === 'running') toggleFlight();
    else sound.silence();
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
    const half = state.gateWidth;
    shade.save();
    shade.setLineDash([8, 10]);
    line([[WIDTH / 2, 45], [WIDTH / 2, HEIGHT]], '#507094');
    shade.restore();
    for (let i = state.gate; i < state.gates.length; i++) {
      const gate = state.gates[i];
      const x = gateCenter(state, gate, i);
      const height = gate.height;
      const y = state.y - (height - state.altitude) * .51;
      if (y < 24 || y > HEIGHT) continue;
      const color = i === state.gate ? '#ffc68d' : '#75abc9';
      if (gate.slow) {
        shade.save();
        shade.setLineDash([5, 5]);
        line([[x - half, y], [x + half, y]], '#bce8dc', 2);
        shade.restore();
      }
      line([[12, y], [x - half, y], [x - half, y - 18]], color, 3);
      line([[WIDTH - 12, y], [x + half, y], [x + half, y - 18]], color, 3);
      circle(x - half, y, 4, color);
      circle(x + half, y, 4, color);
      label(gate.slow ? 'GLIDE · ' + (i + 1) : 'GATE ' + (i + 1), x - 27, y - 13, color);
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
    circle(...dock, state.dockRadius + 6, '#5eaa9c');
    circle(...dock, state.dockRadius, '#142a45');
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
    if (game === 'ascent') {
      const cleared = ['Cleared', state.passed + '/' + state.gates.length];
      const heat = ['Heat', round(state.heat) + '%'];
      const boost = ['Boost', round(state.fuel) + '%'];
      if (state.challenge) {
        const time = ['Time', Math.max(0, Math.ceil(state.challenge.timeLimit - state.time)) + 's'];
        return [cleared, time, state.challenge.glideWindows ? ['Speed', round(state.speed)] : boost, heat];
      }
      return [cleared, ['Misses', state.missed + '/' + state.maxMisses], boost, heat];
    }
    if (game === 'landing') return [
      ['Altitude', round(Math.max(0, groundAt(state, state.x) - state.y - 12))],
      ['Descent', round(state.vy)], ['Sideways', round(Math.abs(state.vx))], ['Fuel', round(state.fuel) + '%'],
    ];
    return [['Beacons', state.collected.filter(Boolean).length + '/' + state.beacons], ['Shields', state.shields],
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
      updateFlight(state, input, dt, gameEvent);
      if (state.outcome) {
        phase = 'ended';
        clearInputs();
        sound.silence();
        sound.play(state.won ? 'success' : 'failure');
        start.textContent = 'Play again';
        const newBest = state.won && saveRecord();
        next.hidden = !state.won || levelPicker.selectedIndex === levels.length - 1;
        const complete = state.won && levels.every((_, index) => records.has(game + ':' + index));
        report(state.outcome + (complete ? ' All ' + levels.length + ' levels complete.' : '') +
          (newBest ? ' New best time.' : ''), state.won ? 'pass' : 'fail');
      } else sound.thrust(state.thrust);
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
    updateSurvey();
  }
  setUpMission();
  requestAnimationFrame(frame);
})();
