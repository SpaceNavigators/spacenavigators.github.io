'use strict';

function createArcadeMissions({ width, height, clamp, magnitude }) {
  const orange = '#ffc58a';
  const mint = '#bce8dc';
  const roverBase = [94, 353];
  const charger = [407, 363];
  const samples = [[145, 139], [482, 146], [706, 320]];
  const craters = [[265, 251, 74], [573, 291, 70], [683, 119, 55], [337, 112, 43], [174, 404, 35]];
  const distance = (state, [x, y]) => magnitude(state.x - x, state.y - y);
  const remaining = state => Math.max(0, Math.ceil(state.timeLimit - state.time)) + 's';
  const percent = value => Math.round(value) + '%';
  const axis = (input, positive, negative) => Number(input.has(positive)) - Number(input.has(negative));

  function finish(state, message) {
    state.won = true;
    state.outcome = message;
  }

  function roverStart(difficulty) {
    return {
      x: roverBase[0], y: roverBase[1], bearing: -Math.PI / 2, trail: [],
      power: 83 - difficulty * 12, samples: [0, 0, 0],
      scanSeconds: 1.2 + difficulty * .38, timeLimit: 100 - difficulty * 10,
      scanning: false, charging: false, crater: false,
    };
  }

  function roverStep(state, input, dt, notify) {
    const scan = input.has('brake');
    const dx = axis(input, 'right', 'left');
    const dy = axis(input, 'down', 'up');
    const direction = magnitude(dx, dy) || 1;
    const crater = craters.some(([x, y, r]) => distance(state, [x, y]) < r * .8);
    const drive = scan ? 0 : crater ? 63 : 137;
    const response = Math.min(1, dt * (scan ? 13 : 6));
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
    if (crater && !state.crater && speed > 10) notify('Loose crater soil drains the battery faster.');
    state.crater = crater;

    const parked = scan && speed < 16;
    const site = parked ? samples.findIndex((point, index) => state.samples[index] < 1 && distance(state, point) < 33) : -1;
    state.scanning = site !== -1;
    state.charging = parked && distance(state, charger) < 37;
    state.power = clamp(state.power + dt * (state.charging ? 24 : -(
      .37 + speed / 137 * (crater ? 12 : 5.5) + (state.scanning ? 3.2 : 0)
    )), 0, 100);
    if (state.scanning) {
      state.samples[site] = Math.min(1, state.samples[site] + dt / state.scanSeconds);
      if (state.samples[site] === 1) notify('Sample ' + (site + 1) + ' logged. ' +
        (state.samples.every(value => value === 1) ? 'Return to base and hold Scan to park.' : 'Head to another blue marker.'));
    }
    if (state.power <= 0) state.outcome = 'The battery ran out. Try routing through the solar charger.';
    else if (state.time >= state.timeLimit) state.outcome = 'Survey time expired. Plan a shorter route back to base.';
    else if (parked && distance(state, roverBase) < 36 && state.samples.every(value => value === 1)) {
      finish(state, 'Survey complete. All three samples are back at base.');
    }
  }

  function roverDraw(state, { shade, circle, line, label, reducedMotion }) {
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
    for (const [x, y, radius] of craters) {
      circle(x, y, radius, '#be7a5c');
      circle(x + 4, y - 3, radius * .87, '#674046');
      circle(x - 5, y + 4, radius * .62, '#79474a');
      if (radius > 65) label('CRATER', x - 26, y + 5, '#f0b39a');
    }
    if (state.trail.length > 1) line(state.trail, '#d994779b', 2);
    const pads = [[roverBase, 'BASE', mint], [charger, 'CHARGE', orange]];
    for (const [[x, y], name, color] of pads) {
      shade.strokeStyle = color;
      shade.lineWidth = 2;
      shade.strokeRect(x - 29, y - 29, 58, 58);
      label(name, x - (name.length * 3.9), y - 36, color);
    }
    samples.forEach(([x, y], index) => {
      const progress = state.samples[index];
      circle(x, y, 30, progress === 1 ? '#395655' : '#574957');
      shade.beginPath();
      shade.arc(x, y, 27, -Math.PI / 2, Math.PI * 1.5);
      shade.strokeStyle = '#9bb8d4';
      shade.lineWidth = 2;
      shade.stroke();
      if (progress > 0) {
        shade.beginPath();
        shade.arc(x, y, 27, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
        shade.strokeStyle = mint;
        shade.lineWidth = 5;
        shade.stroke();
      }
      label('S' + (index + 1), x - 9, y + 5, '#ecf2fb');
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

  function orbitalConditions(time) {
    const cycle = time % period;
    return {
      cycle,
      light: cycle < daylight,
      contact: contactWindows.some(([start, end]) => cycle >= start && cycle < end),
      sunAngle: Math.sin(time * .35) * 62,
    };
  }

  function solarStart(difficulty) {
    return {
      angle: -24, power: 65 - difficulty * 8, data: 0, timeLimit: 68 - difficulty * 4,
      saving: false, sending: false, alignment: 0, ...orbitalConditions(0),
    };
  }

  function solarStep(state, input, dt, notify) {
    const conditions = orbitalConditions(state.time);
    if (conditions.contact !== state.contact) {
      notify(conditions.contact ? 'Ground contact open. Hold Transmit to send data.' : 'Contact closed. Prepare power for the next pass.');
    }
    Object.assign(state, conditions);
    const steering = axis(input, 'right', 'left');
    state.angle = clamp(state.angle + steering * (76 - state.difficulty * 10) * dt, -88, 88);
    state.alignment = Math.max(0, Math.cos((state.angle - state.sunAngle) * Math.PI / 180)) ** 4;
    state.saving = input.has('up');
    state.sending = !state.saving && state.contact && input.has('down');
    const charge = state.light ? (9.8 - .65 * state.difficulty) * state.alignment : 0;
    const drain = (state.saving ? .65 : 2.15 + .17 * state.difficulty)
      + (state.sending ? 8.2 + .68 * state.difficulty : 0) + Math.abs(steering) * .5;
    state.power = clamp(state.power + (charge - drain) * dt, 0, 100);
    if (state.sending) state.data = Math.min(100, state.data + (8.3 - .42 * state.difficulty) * dt);
    if (state.power <= 0) state.outcome = 'Battery depleted. Charge in sunlight and save power between contacts.';
    else if (state.data >= 100) finish(state, 'Downlink complete. All mission data reached the ground station.');
    else if (state.time >= state.timeLimit) state.outcome = 'The last pass ended. Use more of the open contact windows.';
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

    const orbit = (state.cycle / period - .5) * Math.PI * 2;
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
    const offset = value => left + value / period * band;
    shade.fillStyle = '#314663';
    shade.fillRect(left, 390, band, 22);
    shade.fillStyle = '#9b603e';
    shade.fillRect(left, 390, offset(daylight) - left, 22);
    for (const [start, end] of contactWindows) {
      shade.fillStyle = '#79c7b4';
      shade.fillRect(offset(start), 410, offset(end) - offset(start), 7);
    }
    line([[offset(state.cycle), 380], [offset(state.cycle), 424]], '#fff0d1', 2);
    label('SUNLIGHT', left, 444, orange);
    label('GROUND CONTACT', offset(6.7), 444, mint);
    label('ECLIPSE', offset(15.4), 444);
  }

  const relayStages = [
    { entry: 1, goal: 2, mirrors: [[2, 1, 0], [2, 4, 0], [7, 4, 1], [7, 2, 0], [5, 1, 0], [8, 3, 1]] },
    { entry: 4, goal: 3, mirrors: [[3, 4, 1], [3, 1, 0], [8, 1, 0], [8, 3, 0], [6, 4, 1], [6, 2, 0]] },
    { entry: 2, goal: 4, mirrors: [[1, 2, 0], [1, 5, 1], [4, 5, 1], [4, 0, 0], [8, 0, 0], [8, 4, 0], [6, 2, 1], [6, 3, 0]] },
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
      const mirror = state.mirrors.find(([column, row]) => column === x && row === y);
      if (mirror) [dx, dy] = mirror[2] ? [dy, dx] : [-dy, -dx];
    }
    return { track, hit: false };
  }

  function loadRelayStage(state, stage) {
    const { entry, goal, mirrors } = relayStages[stage];
    state.stage = stage;
    state.entry = entry;
    state.goal = goal;
    state.mirrors = mirrors.map(([x, y, face], index) => [x, y, (face + Number(state.difficulty > 0 && index % 3 === 2)) % 2]);
    state.selected = 0;
    state.guide = relayTrace(state);
  }

  function relayStart(difficulty) {
    const state = { difficulty, stage: 0, pulses: 9 - difficulty, timeLimit: 120 - difficulty * 12, held: new Set(), pulse: null };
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
        if (reached && state.stage === relayStages.length - 1) {
          finish(state, 'Relay complete. All three lunar receivers got the signal.');
        } else if (state.pulses === 0) {
          state.outcome = 'All pulses used. Line up the next receiver before transmitting.';
        } else if (reached) {
          loadRelayStage(state, state.stage + 1);
          notify('Receiver connected. A new mirror array is ready.');
        } else {
          notify('The signal missed the receiver. Rotate a mirror and try again.');
        }
      }
    } else {
      const offset = Number(pressed('right')) - Number(pressed('left'));
      state.selected = (state.selected + offset + state.mirrors.length) % state.mirrors.length;
      if (pressed('up')) {
        const mirror = state.mirrors[state.selected];
        mirror[2] = 1 - mirror[2];
        state.guide = relayTrace(state);
      }
      if (pressed('brake')) {
        state.pulses--;
        state.pulse = { ...state.guide, progress: 0 };
        notify('Pulse in transit.');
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
    const preview = state.difficulty === 0 ? state.guide.track : state.guide.track.slice(0, state.difficulty === 1 ? 4 : 2);
    shade.save();
    shade.setLineDash([6, 6]);
    line(preview.map(gridPoint), '#a6c0db', 2);
    shade.restore();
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
        objective: 'Map three samples, recharge at the solar pad, and return to base before the battery runs out.',
        up: 'Up', down: 'Down', brake: 'Scan',
        ready: 'Hold Scan on a blue sample ring, at the gold charging pad, or to park back at base. Craters cost extra power.',
        keys: 'Arrow keys or WASD drive. Hold Space or Scan to stop and use the site beneath the rover.',
      },
      start: roverStart, step: roverStep, draw: roverDraw,
      readouts: state => [
        ['Samples', state.samples.filter(value => value === 1).length + '/3'], ['Battery', percent(state.power)],
        ['Rover', state.charging ? 'Charging' : state.scanning ? 'Scanning' : state.crater ? 'Crater' : 'Ready'], ['Time', remaining(state)],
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
        ['Receivers', (state.won ? 3 : state.stage) + '/3'], ['Pulses', state.pulses], ['Mirror', state.selected + 1], ['Time', remaining(state)],
      ],
    },
  };
}
