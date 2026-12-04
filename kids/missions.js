'use strict';

function createArcadeMissions({ width, height, clamp, magnitude }) {
  const orange = '#ffc58a';
  const mint = '#bce8dc';
  const roverBase = [94, 353];
  const charger = [407, 363];
  const samples = [[145, 139], [482, 146], [706, 320]];
  const roverRadius = { base: 42, charger: 44, sample: 39 };
  const craters = [[265, 251, 74], [573, 291, 70], [683, 119, 55], [337, 112, 43], [174, 404, 35]];
  const roverChallenges = [
    { sites: [[742, 112]], charger: [408, 359], craters: [[362, 277, 45]], power: 55, chargeRate: 22, scanSeconds: 2.1, timeLimit: 89, reserve: 0 },
    { sites: [[742, 112], [292, 351]], charger: [494, 379], craters: [[379, 275, 52], [765, 232, 43]], power: 51, chargeRate: 20, scanSeconds: 2.3, timeLimit: 87, reserve: 0 },
    { sites: [[742, 112], [292, 351], [449, 265]], charger: [471, 407], craters: [[376, 284, 56], [763, 232, 47]], power: 47, chargeRate: 18, scanSeconds: 2.5, timeLimit: 85, reserve: 12 },
  ];
  const distance = (state, [x, y]) => magnitude(state.x - x, state.y - y);
  const remaining = state => Math.max(0, Math.ceil(state.timeLimit - state.time)) + 's';
  const percent = value => Math.round(value) + '%';
  const axis = (input, positive, negative) => Number(input.has(positive)) - Number(input.has(negative));

  function finish(state, message) {
    state.won = true;
    state.outcome = message;
  }

  function roverStart(difficulty) {
    const challenge = roverChallenges[difficulty - 3];
    const sites = [...samples, ...(challenge?.sites ?? [])];
    const briefing = challenge ? 'Log ' + sites.length + ' waypoints. Plan a recharge and return to base' +
      (challenge.reserve ? ' with at least ' + challenge.reserve + '% battery.' : ' before time runs out.') : null;
    return {
      x: roverBase[0], y: roverBase[1], bearing: -Math.PI / 2, trail: [],
      power: challenge?.power ?? 83 - difficulty * 12, samples: Array(sites.length).fill(0),
      sites, charger: challenge?.charger ?? charger, craters: [...craters, ...(challenge?.craters ?? [])],
      chargeRate: challenge?.chargeRate ?? 24, reserve: challenge?.reserve ?? 0, briefing,
      scanSeconds: challenge?.scanSeconds ?? 1.2 + difficulty * .38, timeLimit: challenge?.timeLimit ?? 100 - difficulty * 10,
      scanning: false, charging: false, parked: true, zone: { kind: 'base' }, crater: false,
    };
  }

  function roverZone(state) {
    if (distance(state, state.charger) <= roverRadius.charger) return { kind: 'charger' };
    if (distance(state, roverBase) <= roverRadius.base) return { kind: 'base' };
    const site = state.sites.findIndex(point => distance(state, point) <= roverRadius.sample);
    return site < 0 ? null : { kind: 'sample', site };
  }

  function roverStep(state, input, dt, notify) {
    const brake = input.has('brake');
    const dx = axis(input, 'right', 'left');
    const dy = axis(input, 'down', 'up');
    const driving = !brake && Boolean(dx || dy);
    const direction = magnitude(dx, dy) || 1;
    const crater = state.craters.some(([x, y, r]) => distance(state, [x, y]) < r * .8);
    const drive = driving ? (crater ? 63 : 137) : 0;
    const response = !driving && state.zone ? 1 : Math.min(1, dt * (brake ? 18 : 6));
    state.vx += (dx * drive / direction - state.vx) * response;
    state.vy += (dy * drive / direction - state.vy) * response;
    state.x = clamp(state.x + state.vx * dt, 24, width - 24);
    state.y = clamp(state.y + state.vy * dt, 63, height - 24);

    const speed = magnitude(state.vx, state.vy);
    if (speed > 10) {
      state.bearing = Math.atan2(state.vy, state.vx);
      if (!state.trail.length || distance(state, state.trail.at(-1)) > 9) {
        state.trail.push([state.x, state.y]);
        if (state.trail.length > 76) state.trail.shift();
      }
    }
    if (crater && !state.crater && speed > 10) notify('Loose crater soil drains the battery faster.', 'miss');
    state.crater = crater;

    state.zone = roverZone(state);
    state.parked = !driving && speed < 16;
    const site = state.zone?.site;
    const docked = state.parked && state.zone?.kind === 'charger';
    const scanning = state.parked && site !== undefined && state.samples[site] < 1;
    const charging = docked && state.power < 100;
    if (scanning && !state.scanning) notify('', 'scan');
    if (charging && !state.charging) notify('Solar charger connected. Stay parked to recharge.', 'charge');
    state.scanning = scanning;
    state.power = clamp(state.power + dt * (docked ? state.chargeRate : -(
      .37 + speed / 137 * (crater ? 12 : 5.5) + (state.scanning ? 3.2 : 0)
    )), 0, 100);
    state.charging = docked && state.power < 100;
    if (charging && !state.charging) notify('Battery fully charged.', 'charge');
    if (state.scanning) {
      state.samples[site] = Math.min(1, state.samples[site] + dt / state.scanSeconds);
      if (state.samples[site] === 1) {
        state.scanning = false;
        notify('Waypoint S' + (site + 1) + ' logged. ' +
          (state.samples.every(value => value === 1) ? 'Return to base.' : 'Head to another blue ring.'), 'sample');
      }
    }
    const parkedAtBase = state.parked && state.zone?.kind === 'base' && state.samples.every(value => value === 1);
    if (state.power <= 0) state.outcome = 'The battery ran out. Try routing through the solar charger.';
    else if (state.time >= state.timeLimit) state.outcome = 'Survey time expired. Plan a shorter route back to base.';
    else if (parkedAtBase && state.power >= state.reserve) {
      finish(state, 'Survey complete. All ' + state.samples.length + ' samples are back at base.');
    }
    if (parkedAtBase && !state.parkedAtBase && state.power < state.reserve) {
      notify('Samples returned. Recharge and park with at least ' + state.reserve + '% battery.', 'charge');
    }
    state.parkedAtBase = parkedAtBase;
  }

  function roverHint(state) {
    if (state.outcome) return state.won ? 'Survey log returned to base.' : 'Reset to try another route.';
    const { kind, site } = state.zone ?? {};
    if (kind === 'charger') {
      if (!state.parked) return 'Release steering inside the gold ring to recharge.';
      return state.charging ? 'Charging automatically. Drive away when you have enough power.' :
        'Battery fully charged.';
    }
    if (kind === 'sample' && state.samples[site] < 1) {
      const waypoint = 'S' + (site + 1);
      return state.scanning ? 'Scanning ' + waypoint + '. Stay parked until it’s logged.' :
        'Release steering inside ' + waypoint + ' to scan.';
    }
    if (state.samples.every(value => value === 1)) {
      if (state.power < state.reserve) return 'Recharge before returning. This level needs ' + state.reserve + '% battery at base.';
      return 'All waypoints logged. Park inside the green base ring.';
    }
    if (state.power < 25) return 'Battery low. Park inside the gold charging ring.';
    return kind === 'sample' ? 'S' + (site + 1) + ' is logged. Head to another blue ring.' :
      'Park inside any blue waypoint to scan it.';
  }

  function roverDraw(state, { shade, circle, line, label, reducedMotion }) {
    function marker(text, x, y, color) {
      const size = clamp(10 * width / (shade.canvas.clientWidth || width), 16, 30);
      shade.save();
      shade.fillStyle = color;
      shade.font = '700 ' + size + 'px Segoe UI, sans-serif';
      shade.textAlign = 'center';
      shade.fillText(text, x, y);
      shade.restore();
    }
    const dust = shade.createLinearGradient(0, 0, width, height);
    dust.addColorStop(0, '#522f32');
    dust.addColorStop(.63, '#935344');
    dust.addColorStop(1, '#a1644d');
    shade.fillStyle = dust;
    shade.fillRect(0, 0, width, height);
    for (let i = 0; i < 95; i++) {
      const x = (i * 137 + 31) % width;
      const y = 58 + (i * 101 + 41) % (height - 60);
      circle(x, y, i % 6 === 0 ? 2.8 : 1, i % 2 ? '#ce8c6a' : '#613b40');
    }
    for (const [x, y, radius] of state.craters) {
      circle(x, y, radius, '#be7a5c');
      circle(x + 4, y - 3, radius * .87, '#674046');
      circle(x - 5, y + 4, radius * .62, '#79474a');
      if (radius > 65) label('CRATER', x - 26, y + 5, '#f0b39a');
    }
    if (state.trail.length > 1) line(state.trail, '#d994779b', 2);
    const pads = [[roverBase, 'BASE', mint, 'base'], [state.charger, 'CHARGE', orange, 'charger']];
    for (const [[x, y], name, color, zone] of pads) {
      const radius = roverRadius[zone];
      circle(x, y, radius, zone === 'base' ? '#254b49' : '#573b3e');
      shade.beginPath();
      shade.arc(x, y, radius, 0, Math.PI * 2);
      shade.strokeStyle = color;
      shade.lineWidth = state.zone?.kind === zone ? 4 : 2.5;
      shade.stroke();
      marker(name, x, y - radius - 8, color);
    }
    state.sites.forEach(([x, y], index) => {
      const progress = state.samples[index];
      const logged = progress === 1;
      const radius = roverRadius.sample;
      circle(x, y, radius, logged ? '#264f48' : '#283f59');
      shade.beginPath();
      shade.arc(x, y, radius, 0, Math.PI * 2);
      shade.strokeStyle = logged ? mint : '#a6cdef';
      shade.lineWidth = state.zone?.site === index ? 4 : 2.5;
      shade.stroke();
      if (progress > 0 && !logged) {
        shade.beginPath();
        shade.arc(x, y, radius - 5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
        shade.strokeStyle = mint;
        shade.lineWidth = 5;
        shade.stroke();
      }
      marker('S' + (index + 1), x, logged ? y - 2 : y + 7, '#ecf2fb');
      if (logged) line([[x - 6, y + 9], [x - 1, y + 14], [x + 8, y + 5]], mint, 2.5);
    });
    if (state.scanning || state.charging) {
      const radius = reducedMotion ? 26 : 23 + Math.sin(state.time * 13) * 4;
      shade.beginPath();
      shade.arc(state.x, state.y, radius, 0, Math.PI * 2);
      shade.strokeStyle = state.charging ? orange : mint;
      shade.lineWidth = 3;
      shade.stroke();
    }
    shade.save();
    shade.translate(state.x, state.y);
    shade.rotate(state.bearing);
    shade.fillStyle = '#251f2a';
    for (const x of [-13, -2, 9]) {
      shade.fillRect(x, -17, 8, 7);
      shade.fillRect(x, 10, 8, 7);
    }
    shade.fillStyle = '#f6d8ad';
    shade.fillRect(-13, -10, 29, 20);
    shade.fillStyle = '#456580';
    shade.fillRect(-10, -7, 13, 14);
    circle(13, 0, 4, '#fff3d0');
    shade.restore();
  }

  const period = 18;
  const daylight = 11;
  const contactWindows = [[5.25, 9.5], [14, 17.25]];
  const solarChallenges = [
    { period: 19, daylight: 10.2, windows: [[[4.4, 7.45], [13.1, 15.95]]], power: 40, steering: 63, charge: 9.2,
      idle: 2.61, transmit: 9.6, dataRate: 7.7, timeLimit: 68, reserve: 0, briefing: 'Short ground passes leave less time to downlink. Align the panel before the link opens.' },
    { period: 20, daylight: 9.55, windows: [[[3, 6.2], [13.2, 15.55]], [[5.9, 8.8], [15.9, 18.9]]], power: 33, steering: 60, charge: 8.9,
      idle: 2.75, transmit: 10.2, dataRate: 7.4, timeLimit: 75, reserve: 0, briefing: 'Ground contact shifts every orbit. Read the timeline and save power through the wait.' },
    { period: 20.5, daylight: 8.8, windows: [[[2.7, 5.45], [13.8, 16.35]], [[5.25, 8.05], [16.3, 18.65]]], power: 29, steering: 58, charge: 8.65,
      idle: 2.9, transmit: 10.55, dataRate: 7.2, timeLimit: 79, reserve: 22, briefing: 'Downlink all data and finish with at least 22% battery. You can recharge after the last packet.' },
  ];

  function orbitalConditions(state) {
    const cycle = state.time % state.period;
    const orbit = Math.floor(state.time / state.period);
    const contacts = state.windows[orbit % state.windows.length];
    return {
      cycle, contacts,
      light: cycle < state.daylight,
      contact: contacts.some(([start, end]) => cycle >= start && cycle < end),
      sunAngle: Math.sin(state.time * .35) * 62,
    };
  }

  function solarStart(difficulty) {
    const settings = solarChallenges[difficulty - 3] || {
      period, daylight, windows: [contactWindows], power: 65 - difficulty * 8, steering: 76 - difficulty * 10,
      charge: 9.8 - .65 * difficulty, idle: 2.15 + .17 * difficulty, transmit: 8.2 + .68 * difficulty,
      dataRate: 8.3 - .42 * difficulty, timeLimit: 68 - difficulty * 4, reserve: 0,
    };
    const state = { ...settings, time: 0, angle: -24, data: 0, saving: false, sending: false, alignment: 0 };
    return { ...state, ...orbitalConditions(state) };
  }

  function solarStep(state, input, dt, notify) {
    const conditions = orbitalConditions(state);
    if (conditions.contact !== state.contact) {
      notify(conditions.contact ? 'Ground contact open. Hold Transmit to send data.' : 'Contact closed. Prepare power for the next pass.',
        conditions.contact ? 'contact' : 'contactEnd');
    }
    Object.assign(state, conditions);
    const steering = axis(input, 'right', 'left');
    state.angle = clamp(state.angle + steering * state.steering * dt, -88, 88);
    state.alignment = Math.max(0, Math.cos((state.angle - state.sunAngle) * Math.PI / 180)) ** 4;
    state.saving = input.has('up');
    const sending = state.data < 100 && !state.saving && state.contact && input.has('down');
    if (sending && !state.sending) notify('', 'transmit');
    state.sending = sending;
    const charge = state.light ? state.charge * state.alignment : 0;
    const drain = (state.saving ? .65 : state.idle) + (state.sending ? state.transmit : 0) + Math.abs(steering) * .5;
    state.power = clamp(state.power + (charge - drain) * dt, 0, 100);
    if (state.sending) {
      state.data = Math.min(100, state.data + state.dataRate * dt);
      if (state.data === 100 && state.power < state.reserve) notify('Data sent. Recharge to ' + state.reserve + '% battery to finish.');
    }
    if (state.power <= 0) state.outcome = 'Battery depleted. Charge in sunlight and save power between contacts.';
    else if (state.data >= 100 && state.power >= state.reserve) finish(state, 'Downlink complete. All mission data reached the ground station.');
    else if (state.time >= state.timeLimit) {
      state.outcome = state.data >= 100 ? 'Data delivered, but the battery reserve is too low.' :
        'The last pass ended. Use more of the open contact windows.';
    }
  }

  function solarDraw(state, { shade, circle, line, label, reducedMotion }) {
    const earth = [420, 233];
    const radius = [234, 106];
    circle(110, 154, 44, '#3a3c53');
    circle(110, 154, 26, '#ffbd79');
    label('SUN', 96, 218, orange);
    shade.save();
    shade.translate(...earth);
    shade.beginPath();
    shade.ellipse(0, 0, ...radius, 0, 0, Math.PI * 2);
    shade.strokeStyle = '#7999b7';
    shade.lineWidth = 1.5;
    shade.setLineDash([5, 8]);
    shade.stroke();
    shade.restore();
    const planet = shade.createLinearGradient(earth[0] - 81, 0, earth[0] + 72, 0);
    planet.addColorStop(0, '#6ba0bf');
    planet.addColorStop(.46, '#2c596f');
    planet.addColorStop(1, '#0b192a');
    circle(...earth, 75, '#789bb7');
    circle(...earth, 73, planet);
    circle(earth[0] - 44, earth[1] + 44, 7, state.contact ? mint : '#7b9dbb');
    label('GROUND', earth[0] - 71, earth[1] + 73);

    const orbit = (state.cycle / state.period - .5) * Math.PI * 2;
    const x = earth[0] + Math.cos(orbit) * radius[0];
    const y = earth[1] + Math.sin(orbit) * radius[1];
    if (state.sending) {
      shade.save();
      shade.setLineDash([8, 8]);
      shade.lineDashOffset = reducedMotion ? 0 : -state.time * 48;
      line([[x, y], [earth[0] - 44, earth[1] + 44]], mint, 3);
      shade.restore();
    }
    shade.save();
    shade.translate(x, y);
    shade.rotate(state.angle * Math.PI / 180);
    shade.fillStyle = state.light ? '#477da5' : '#374f72';
    shade.fillRect(-30, -6, 60, 12);
    for (const gap of [-23, -15, 15, 23]) line([[gap, -6], [gap, 6]], '#9ab4d2', 1);
    circle(0, 0, 9, '#e8e2cd');
    shade.restore();

    const instrument = [720, 198];
    shade.beginPath();
    shade.arc(...instrument, 46, 0, 2 * Math.PI);
    shade.strokeStyle = '#557fa0';
    shade.lineWidth = 2;
    shade.stroke();
    const vector = (angle, length) => [instrument[0] + Math.sin(angle * Math.PI / 180) * length,
      instrument[1] - Math.cos(angle * Math.PI / 180) * length];
    line([instrument, vector(state.sunAngle, 37)], orange, 3);
    line([instrument, vector(state.angle, 42)], mint, 3);
    circle(...instrument, 4, '#d8e6f5');
    label('SUN', 680, 265, orange);
    label('PANEL', 722, 265, mint);
    label(state.light ? 'ALIGNMENT ' + percent(state.alignment * 100) : 'IN EARTH SHADOW', 661, 290);

    const left = 110;
    const band = 620;
    const offset = value => left + value / state.period * band;
    shade.fillStyle = '#314663';
    shade.fillRect(left, 390, band, 22);
    shade.fillStyle = '#9b603e';
    shade.fillRect(left, 390, offset(state.daylight) - left, 22);
    for (const [start, end] of state.contacts) {
      shade.fillStyle = '#79c7b4';
      shade.fillRect(offset(start), 410, offset(end) - offset(start), 7);
    }
    line([[offset(state.cycle), 380], [offset(state.cycle), 424]], '#fff0d1', 2);
    label('SUNLIGHT', left, 444, orange);
    label('GROUND CONTACT', left + 262, 444, mint);
    label('ECLIPSE', left + 519, 444);
  }

  const relayStages = [
    { entry: 1, goal: 2, mirrors: [[2, 1, 0], [2, 4, 0], [7, 4, 1], [7, 2, 0], [5, 1, 0], [8, 3, 1]] },
    { entry: 4, goal: 3, mirrors: [[3, 4, 1], [3, 1, 0], [8, 1, 0], [8, 3, 0], [6, 4, 1], [6, 2, 0]] },
    { entry: 2, goal: 4, mirrors: [[1, 2, 0], [1, 5, 1], [4, 5, 1], [4, 0, 0], [8, 0, 0], [8, 4, 0], [6, 2, 1], [6, 3, 0]] },
  ];
  // The paired turns describe a valid route. Decoys and barriers sit off that route.
  function relayBoard(entry, turns, decoys, blocks) {
    const mirrors = turns.map(([x, y], index) => {
      const face = Number(index % 2 ? y > turns[index - 1][1] : turns[index + 1][1] > y);
      return [x, y, face ^ Number((x + index) % 3 !== 0)];
    });
    return { entry, goal: turns.at(-1)[1], mirrors: [...mirrors, ...decoys], blocks };
  }
  const relayBoards = [
    relayBoard(1, [[2, 1], [2, 4], [5, 4], [5, 2], [8, 2], [8, 5]],
      [[4, 1, 0], [6, 4, 1], [9, 2, 0]], [[2, 0], [5, 5], [9, 3]]),
    relayBoard(4, [[1, 4], [1, 1], [4, 1], [4, 3], [7, 3], [7, 0]],
      [[3, 4, 1], [8, 1, 0], [5, 5, 1], [9, 3, 0]], [[1, 5], [4, 0], [8, 2]]),
    relayBoard(2, [[2, 2], [2, 5], [4, 5], [4, 1], [7, 1], [7, 4], [9, 4], [9, 2]],
      [[3, 2, 0], [6, 5, 1], [9, 0, 0]], [[2, 1], [4, 0], [7, 0], [8, 2]]),
    relayBoard(5, [[1, 5], [1, 2], [3, 2], [3, 4], [6, 4], [6, 0], [8, 0], [8, 3]],
      [[4, 2, 1], [5, 5, 0], [7, 1, 1], [9, 4, 0]], [[1, 1], [3, 5], [6, 5], [8, 4]]),
    relayBoard(0, [[1, 0], [1, 3], [4, 3], [4, 5], [6, 5], [6, 2], [9, 2], [9, 4]],
      [[2, 0, 1], [6, 1, 0], [7, 4, 1], [9, 0, 0]], [[1, 4], [4, 2], [6, 0], [9, 5]]),
    relayBoard(3, [[2, 3], [2, 1], [4, 1], [4, 5], [7, 5], [7, 0], [9, 0], [9, 4]],
      [[1, 5, 1], [4, 0, 1], [5, 3, 0], [8, 2, 0]], [[2, 0], [5, 4], [8, 4], [9, 5]]),
  ];
  const relayChallenges = [
    { sequence: [0, 1, 2], pulses: 8, timeLimit: 125, preview: 2 },
    { sequence: [3, 0, 4, 2], pulses: 8, timeLimit: 138, preview: 2 },
    { sequence: [1, 3, 4, 2, 5], pulses: 8, timeLimit: 148, preview: 0 },
  ];
  const grid = { columns: 11, rows: 6, x: 106, y: 91, stepX: 62, stepY: 57 };
  const gridPoint = ([x, y]) => [grid.x + x * grid.stepX, grid.y + y * grid.stepY];

  function pickRelayMirror(state, x, y, radius) {
    if (state.pulse) return;
    let nearest = radius;
    state.mirrors.forEach((mirror, index) => {
      const [mx, my] = gridPoint(mirror);
      const distance = magnitude(x - mx, y - my);
      if (distance < nearest) {
        nearest = distance;
        state.selected = index;
      }
    });
  }

  function relayTrace(state) {
    let x = 0;
    let y = state.entry;
    let dx = 1;
    let dy = 0;
    const track = [[x, y]];
    for (let step = 0; step < grid.columns * grid.rows * 2; step++) {
      x += dx;
      y += dy;
      track.push([x, y]);
      if (x === grid.columns - 1 && y === state.goal) return { track, hit: true };
      if (x < 0 || x >= grid.columns || y < 0 || y >= grid.rows) break;
      if (state.blocks.some(([column, row]) => column === x && row === y)) break;
      const mirror = state.mirrors.find(([column, row]) => column === x && row === y);
      if (mirror) [dx, dy] = mirror[2] ? [dy, dx] : [-dy, -dx];
    }
    return { track, hit: false };
  }

  function loadRelayStage(state, stage) {
    const { entry, goal, mirrors, blocks = [] } = state.boards[stage];
    state.stage = stage;
    state.entry = entry;
    state.goal = goal;
    state.blocks = blocks;
    state.mirrors = mirrors.map(([x, y, face], index) =>
      [x, y, face ^ Number(state.difficulty > 0 && state.difficulty < 3 && index % 3 === 2)]);
    state.selected = 0;
    state.guide = relayTrace(state);
  }

  function relayStart(difficulty) {
    const challenge = relayChallenges[difficulty - 3];
    const boards = challenge ? challenge.sequence.map(index => relayBoards[index]) : relayStages;
    const state = {
      difficulty, boards, pulses: challenge?.pulses ?? 9 - difficulty, timeLimit: challenge?.timeLimit ?? 120 - difficulty * 12,
      preview: challenge?.preview ?? [Infinity, 4, 2][difficulty], held: new Set(), pulse: null,
      briefing: challenge ? 'Connect ' + boards.length + ' receivers with ' + challenge.pulses + ' pulses. Avoid the dark barriers.' +
        (challenge.preview === 0 ? ' Trace the beam without a preview.' : '') : null,
    };
    loadRelayStage(state, 0);
    return state;
  }

  function relayStep(state, input, dt, notify) {
    const pressed = key => input.has(key) && !state.held.has(key);
    if (state.time >= state.timeLimit) state.outcome = 'Relay time expired. Trace the path one mirror at a time.';
    else if (state.pulse) {
      state.pulse.progress += dt * 14;
      if (state.pulse.progress >= state.pulse.track.length - 1) {
        const reached = state.pulse.hit;
        state.pulse = null;
        if (reached && state.stage === state.boards.length - 1) {
          finish(state, 'Relay complete. All ' + state.boards.length + ' lunar receivers got the signal.');
        } else if (state.pulses === 0) {
          state.outcome = 'All pulses used. Line up the next receiver before transmitting.';
        } else if (reached) {
          loadRelayStage(state, state.stage + 1);
          notify('Receiver connected. A new mirror array is ready.', 'receiver');
        } else {
          notify('The signal missed the receiver. Rotate a mirror and try again.', 'miss');
        }
      }
    } else {
      const offset = Number(pressed('right')) - Number(pressed('left'));
      state.selected = (state.selected + offset + state.mirrors.length) % state.mirrors.length;
      if (pressed('up')) {
        const mirror = state.mirrors[state.selected];
        mirror[2] = 1 - mirror[2];
        state.guide = relayTrace(state);
        notify('', 'rotate');
      }
      if (pressed('brake')) {
        state.pulses--;
        state.pulse = { ...state.guide, progress: 0 };
        notify('Pulse in transit.', 'pulse');
      }
    }
    state.held = input;
  }

  function relayDraw(state, { shade, circle, line, label }) {
    shade.fillStyle = '#2b3c56';
    shade.fillRect(76, 67, 687, 333);
    for (let y = 0; y < grid.rows; y++) {
      for (let x = 0; x < grid.columns; x++) circle(...gridPoint([x, y]), 2, '#728eaf');
    }
    const emitter = gridPoint([0, state.entry]);
    const receiver = gridPoint([grid.columns - 1, state.goal]);
    circle(...emitter, 14, '#b76c4a');
    circle(...emitter, 7, orange);
    circle(...receiver, 18, '#549f9d');
    circle(...receiver, 12, '#192d44');
    label('TRANSMITTER', emitter[0] - 34, emitter[1] + 32, orange);
    label('RECEIVER', receiver[0] - 28, receiver[1] + 32, mint);
    if (state.preview) {
      shade.save();
      shade.setLineDash([6, 6]);
      line(state.guide.track.slice(0, state.preview).map(gridPoint), '#a6c0db', 2);
      shade.restore();
    }
    for (const block of state.blocks) {
      const [x, y] = gridPoint(block);
      shade.fillStyle = '#0c1829';
      shade.fillRect(x - 15, y - 15, 30, 30);
      line([[x - 7, y - 7], [x + 7, y + 7]], '#a5777b', 2);
      line([[x - 7, y + 7], [x + 7, y - 7]], '#a5777b', 2);
    }
    if (state.pulse) {
      const index = Math.min(Math.floor(state.pulse.progress), state.pulse.track.length - 2);
      const first = gridPoint(state.pulse.track[index]);
      const last = gridPoint(state.pulse.track[index + 1]);
      const fraction = clamp(state.pulse.progress - index, 0, 1);
      const bright = [first[0] + (last[0] - first[0]) * fraction, first[1] + (last[1] - first[1]) * fraction];
      line([...state.pulse.track.slice(0, index + 1).map(gridPoint), bright], '#ffe2a6', 3);
      circle(...bright, 7, '#fff6d4');
    }
    state.mirrors.forEach(([column, row, face], index) => {
      const [x, y] = gridPoint([column, row]);
      const accent = index === state.selected ? orange : '#b0c7de';
      circle(x, y, 17, index === state.selected ? '#725340' : '#455e79');
      line([[x - 10, y + (face ? -10 : 10)], [x + 10, y + (face ? 10 : -10)]], accent, 3);
      label(String(index + 1), x + 12, y - 12, accent);
    });
    label('Each mirror turns the beam by 90°.', 106, 435, '#dae6f5');
  }

  return {
    rover: {
      copy: {
        title: 'Mars Rover Survey',
        objective: 'Log each blue waypoint, recharge at the gold solar pad, then return to the green base.',
        up: 'Up', down: 'Down', brake: 'Brake',
        ready: 'Release steering inside a ring to park. Scanning and charging start automatically.',
        keys: 'Arrow keys or WASD drive. Space or Brake stops the rover faster. Craters cost extra power.',
      },
      start: roverStart, step: roverStep, draw: roverDraw, surveyHint: roverHint,
      readouts: state => [
        ['Samples', state.samples.filter(value => value === 1).length + '/' + state.samples.length], ['Battery', percent(state.power)],
        ['Rover', state.charging ? 'Charging' : state.scanning ? 'Scanning' :
          state.parked && state.zone?.kind === 'charger' ? 'Charged' : state.crater ? 'Crater' :
            state.parked ? 'Parked' : 'Driving'], ['Time', remaining(state)],
      ],
    },
    solar: {
      copy: {
        title: 'Satellite Power Link',
        objective: 'Keep a satellite charged through eclipse and send its science data during short ground contacts.',
        left: 'Tilt left', right: 'Tilt right', up: 'Save power', down: 'Transmit', brake: null,
        ready: 'Match the mint panel pointer to the amber Sun pointer. Send data while the link is open. Save power in the shadow.',
        keys: 'Left and Right tilt the panel. Hold Up to save power or Down to transmit during contact.',
      },
      start: solarStart, step: solarStep, draw: solarDraw,
      readouts: state => [
        ['Data sent', percent(state.data)], ['Battery', percent(state.power)],
        ['Orbit', state.light ? 'Daylight' : 'Eclipse'], ['Link', state.sending ? 'Sending' : state.contact ? 'Open' : 'Closed'],
      ],
    },
    relay: {
      copy: {
        title: 'Lunar Mirror Relay',
        objective: 'Turn mirrors to guide a light pulse to each of three receivers on the Moon.',
        left: 'Previous mirror', right: 'Next mirror', up: 'Rotate mirror', down: null, brake: 'Send pulse',
        ready: 'Select and rotate a mirror, then send a pulse once the path reaches the receiver. Pulses are limited.',
        keys: 'Tap a mirror or select it with Left and Right. Use Rotate mirror or Up, then Send pulse or Space.',
      },
      start: relayStart, step: relayStep, draw: relayDraw, pick: pickRelayMirror,
      readouts: state => [
        ['Receivers', (state.won ? state.boards.length : state.stage) + '/' + state.boards.length],
        ['Pulses', state.pulses], ['Mirror', state.selected + 1], ['Time', remaining(state)],
      ],
    },
  };
}
