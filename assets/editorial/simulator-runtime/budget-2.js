(() => {
  const earth = { radius: 6371000, mu: 3.986e14, field: 3.12e-5, solarPressure: 4.56e-6 };
  const colors = { ink: '#142139', muted: '#506078', rule: '#c5d2e2', blue: '#244e82', amber: '#a36325' };
  const byId = id => document.getElementById(id);
  const form = byId('budget-config');
  const status = byId('budget-status');
  const presets = { 'p-1u': [1.3, .1, .1, .1], 'p-3u': [4, .1, .1, .34], 'p-6u': [8, .1, .22, .34] };
  const geometryFields = ['i-mass', 'i-x', 'i-y', 'i-z'];
  const tabs = ['t-dash', 't-plot', 't-sim'].map(byId);
  const displayed = Object.create(null);

  function atmosphere(altitude, solarActivity) {
    const bands = [[700, 3.61e-14, 88], [600, 1.45e-13, 71], [500, 6.96e-13, 63],
      [400, 3.72e-12, 58], [300, 2.41e-11, 53], [200, 2.27e-10, 40]];
    const [reference, density, scale] = bands.find(([height]) => altitude > height) || bands.at(-1);
    const solarFactor = 1 + ((solarActivity - 150) / 150) * 2.5;
    return density * Math.exp(-(altitude - reference) / scale) * Math.max(.1, solarFactor);
  }

  function estimate({ mass, x, y, z, dipole, altitude, solar, offset, slew, duration }) {
    const radius = earth.radius + altitude * 1000;
    const speedSquared = earth.mu / radius;
    const period = 2 * Math.PI * Math.sqrt(radius ** 3 / earth.mu);
    const inertia = [y * y + z * z, x * x + z * z, x * x + y * y].map(value => mass * value / 12);
    const maxInertia = Math.max(...inertia);
    const angle = Math.PI / 12;
    const dragArea = y * z * Math.cos(angle) + x * y * Math.sin(angle);
    const field = 2 * earth.field * (earth.radius / radius) ** 3;
    const gravity = 1.5 * earth.mu / radius ** 3 * (maxInertia - Math.min(...inertia)) * Math.sin(2 * angle);
    const drag = .5 * atmosphere(altitude, solar) * speedSquared * 2.2 * dragArea * offset;
    const magnetic = dipole * field;
    const radiation = earth.solarPressure * dragArea * offset;
    // Equal acceleration and braking times for a symmetric rest-to-rest slew.
    const slewTorque = maxInertia * 4 * (slew * Math.PI / 180) / duration ** 2;
    const wheelTorque = 1.5 * (Math.max(gravity, drag, magnetic, radiation) + slewTorque);
    return { gravity, drag, magnetic, radiation, inertia, period, wheelTorque, momentum: drag * period, unloading: 2 * drag / field };
  }

  function format(value, digits = 3) {
    if (value !== 0 && Math.abs(value) < .01) return value.toExponential(2);
    return new Intl.NumberFormat('en', { maximumFractionDigits: digits }).format(value);
  }

  function chart(label, contents, height = 240) {
    return '<svg viewBox="0 0 640 ' + height + '" role="img" aria-label="' + label
      + '" xmlns="http://www.w3.org/2000/svg" font-size="13" font-family="inherit" fill="' + colors.ink + '">' + contents + '</svg>';
  }

  function bars(rows) {
    const maximum = Math.max(...rows.map(([, value]) => value), .0001);
    const items = rows.map(([name, torque], position) => {
      const y = 33 + position * 40;
      const width = 340 * torque / maximum;
      return '<text x="15" y="' + (y + 15) + '">' + name + '</text>'
        + '<rect x="160" y="' + y + '" width="' + width + '" height="20" rx="2" fill="' + colors.blue + '" />'
        + '<text x="' + (172 + width) + '" y="' + (y + 15) + '" fill="' + colors.muted + '">' + format(torque) + '</text>';
    });
    return chart('Disturbance torque estimates', items.join(''), 194);
  }

  function lines(label, xs, xTicks, series, logarithmic = false) {
    const values = series.flatMap(item => item.values).filter(value => !logarithmic || value > 0);
    const transformed = values.map(value => logarithmic ? Math.log10(value) : value);
    let low = logarithmic ? Math.floor(Math.min(0, ...transformed)) : 0;
    let high = logarithmic ? Math.ceil(Math.max(0, ...transformed)) : Math.max(1, ...transformed) * 1.1;
    if (low === high) high += 1;
    const left = 79, right = 610, top = 20, bottom = 176;
    const xAt = x => left + (x - xs[0]) * (right - left) / (xs.at(-1) - xs[0]);
    const yAt = y => bottom - (y - low) * (bottom - top) / (high - low);
    const yTicks = Array.from({ length: 5 }, (_, index) => low + (high - low) * index / 4);
    const grid = yTicks.map(value => {
      const y = yAt(value);
      return '<path d="M' + left + ' ' + y + 'H' + right + '" stroke="' + colors.rule + '"/>'
        + '<text x="' + (left - 8) + '" y="' + (y + 4) + '" text-anchor="end" fill="' + colors.muted + '">' + format(logarithmic ? 10 ** value : value, 2) + '</text>';
    }).join('');
    const axes = xTicks.map(value => '<text x="' + xAt(value) + '" y="198" text-anchor="middle" fill="' + colors.muted + '">' + value + '</text>').join('');
    const curves = series.map(({ values: row, color, name, dashed }, index) => {
      let connected = false;
      let path = '';
      row.forEach((value, i) => {
        if (logarithmic && value <= 0) { connected = false; return; }
        path += (connected ? 'L' : 'M') + xAt(xs[i]) + ',' + yAt(logarithmic ? Math.log10(value) : value);
        connected = true;
      });
      return '<path d="' + path + '" stroke="' + color + '" stroke-width="2.4" fill="none"'
        + (dashed ? ' stroke-dasharray="6 4"' : '') + ' />'
        + '<text x="' + (80 + index * 235) + '" y="226" fill="' + color + '">' + name + '</text>';
    }).join('');
    return chart(label, grid + axes + curves);
  }

  function readInputs() {
    return {
      mass: byId('i-mass').valueAsNumber, x: byId('i-x').valueAsNumber,
      y: byId('i-y').valueAsNumber, z: byId('i-z').valueAsNumber,
      dipole: byId('i-dip').valueAsNumber, altitude: byId('i-alt').valueAsNumber,
      solar: Number(byId('i-solar').value), offset: byId('i-offset').valueAsNumber,
      capacity: byId('i-cap').valueAsNumber, slew: byId('i-slew').valueAsNumber,
      duration: byId('i-duration').valueAsNumber,
    };
  }

  function runAnalysis() {
    if (!form.reportValidity()) return;
    const inputs = readInputs();
    const result = estimate(inputs);
    const rows = [['Gravity gradient', result.gravity], ['Aerodynamic drag', result.drag],
      ['Residual magnetic', result.magnetic], ['Solar radiation', result.radiation]];
    const torqueScale = 1e6;
    const strongest = rows.reduce((a, b) => a[1] >= b[1] ? a : b);
    byId('k-dom').textContent = strongest[1] > 0 ? strongest[0] : 'None in this estimate';
    byId('k-mom').textContent = format(result.momentum * 1e3) + ' mN·m·s';
    byId('k-req').textContent = format(result.wheelTorque * 1e3) + ' mN·m';
    byId('k-dip').textContent = format(result.unloading) + ' A·m²';
    result.inertia.forEach((value, position) => {
      const axis = ['xx', 'yy', 'zz'][position];
      byId('v-i' + axis).textContent = 'I' + axis + ' ' + format(value, 5);
    });
    byId('c-main').innerHTML = bars(rows.map(([name, value]) => [name, value * torqueScale]));

    const altitudes = Array.from({ length: 17 }, (_, index) => 200 + 50 * index);
    const trade = altitudes.map(altitude => estimate({ ...inputs, altitude }));
    const drag = trade.map(row => row.drag * torqueScale);
    const gravity = trade.map(row => row.gravity * torqueScale);
    byId('c-trade').innerHTML = lines('Disturbance torque versus altitude', altitudes, [200, 400, 600, 800, 1000], [
      { color: colors.amber, name: 'Aerodynamic drag', values: drag },
      { color: colors.blue, name: 'Gravity gradient', values: gravity },
    ], true);
    byId('budget-trade-data').innerHTML = altitudes.map((altitude, index) =>
      '<tr><th scope="row">' + altitude + '</th><td>' + format(drag[index]) + '</td><td>' + format(gravity[index]) + '</td></tr>').join('');

    const orbits = [0, 1, 2, 3, 4, 5];
    const perOrbit = result.momentum * 1e3;
    byId('c-sim').innerHTML = lines('Wheel momentum demand and selected capacity over five orbits', orbits, orbits, [
      { color: colors.blue, name: 'Demand (mN·m·s)', values: orbits.map(orbit => orbit * perOrbit) },
      { color: colors.amber, name: 'Selected capacity', values: orbits.map(() => inputs.capacity), dashed: true },
    ]);
    byId('sim-time').textContent = perOrbit > 0 ? format(inputs.capacity / perOrbit, 2) : 'No accumulation from drag';
    Object.assign(displayed, { inputs, result, rows, altitudes, trade });
    status.classList.remove('is-error');
    status.textContent = 'Budget calculated for ' + inputs.altitude + ' km. Estimated orbit period ' + format(result.period / 60, 1) + ' min.';
  }

  function setPreset(activeId) {
    for (const id of Object.keys(presets)) byId(id).setAttribute('aria-pressed', String(id === activeId));
  }

  function selectTab(selected) {
    for (const tab of tabs) {
      const active = tab === selected;
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
      byId(tab.getAttribute('aria-controls')).hidden = !active;
    }
  }

  for (const [id, values] of Object.entries(presets)) {
    byId(id).addEventListener('click', () => {
      geometryFields.forEach((field, index) => { byId(field).value = values[index]; });
      setPreset(id);
      runAnalysis();
    });
  }
  form.addEventListener('input', event => {
    if (geometryFields.includes(event.target.id)) setPreset(null);
    byId('disp-alt').textContent = byId('i-alt').value + ' km';
    status.classList.remove('is-error');
    status.textContent = 'Inputs changed. Calculate the budget to update the results.';
  });
  form.addEventListener('invalid', () => {
    status.classList.add('is-error');
    status.textContent = 'Enter valid values for the highlighted fields.';
  }, true);
  form.addEventListener('submit', event => {
    event.preventDefault();
    runAnalysis();
  });

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => selectTab(tab));
    tab.addEventListener('keydown', event => {
      const to = { ArrowLeft: (index + tabs.length - 1) % tabs.length, ArrowRight: (index + 1) % tabs.length, Home: 0, End: tabs.length - 1 }[event.key];
      if (to === undefined) return;
      event.preventDefault();
      selectTab(tabs[to]);
      tabs[to].focus();
    });
  });

  byId('budget-print').addEventListener('click', () => {
    if (form.reportValidity()) { runAnalysis(); window.print(); }
  });
  byId('budget-export').addEventListener('click', () => {
    if (!form.reportValidity()) return;
    runAnalysis();
    const { inputs, result, rows, altitudes, trade } = displayed;
    const csv = [
      ['quantity', 'value', 'unit'],
      ['altitude', inputs.altitude, 'km'],
      ['orbit_period', result.period, 's'],
      ...rows.map(([name, value]) => [name, value, 'N m']),
      ['wheel_torque_estimate', result.wheelTorque, 'N m'],
      ['wheel_capacity', inputs.capacity, 'mN m s'],
      ['drag_momentum_per_orbit', result.momentum, 'N m s'],
      ['unloading_dipole_estimate', result.unloading, 'A m^2'],
      ...altitudes.flatMap((altitude, index) => [
        ['drag_at_' + altitude + '_km', trade[index].drag, 'N m'],
        ['gravity_at_' + altitude + '_km', trade[index].gravity, 'N m'],
      ]),
    ].map(row => row.join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'cubesat-attitude-control-budget.csv';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  });
  runAnalysis();
})();
