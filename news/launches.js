'use strict';

(() => {
  const board = document.querySelector('#launches');
  if (!board) return;

  const { element, dateFormat } = window.SpaceNews;
  const byId = id => document.getElementById(id);
  const feed = 'https://ll.thespacedevs.com/2.3.0/launches/upcoming/?format=json&mode=normal&limit=20&ordering=net';
  const cacheKey = 'space-navigators-launch-schedule-v1';
  const refreshEvery = 15 * 60 * 1000;
  const minute = 60000;
  const hour = 60 * minute;
  const day = 24 * hour;
  const statusMap = {
    1: ['Go for launch', 'go'], 2: ['To be determined', 'pending'],
    5: ['On hold', 'hold'], 8: ['Awaiting confirmation', 'pending'],
  };
  const dayFormat = new Intl.DateTimeFormat('en-GB', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  });
  const shortDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const clockFormat = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23', timeZone: 'UTC',
  });
  const monthFormat = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const utc = byId('news-utc');
  const clock = byId('news-utc-time');
  const calendar = byId('news-utc-date');
  const refresh = byId('launch-refresh');
  const feedback = byId('launch-feed-status');
  const manifest = byId('launch-list');
  const more = byId('launch-more');
  const previewCount = 3;
  const countdown = byId('launch-countdown');
  const digits = ['days', 'hours', 'minutes', 'seconds'].map(unit => byId('launch-' + unit));
  const windowDetail = byId('launch-window-detail');
  const clockText = value => new Date(value).toISOString().slice(11, 16);
  const tidy = value => typeof value === 'string' ? value.trim().slice(0, 230) : '';

  let edition = saved();
  let selected = '';
  let featured;
  let expanded = false;
  let previousAttempt = 0;
  let refreshTimer;
  let clockTimer;
  let version = 0;
  let manifestKey = '';
  let featureKey = '';
  let waiting = false;

  function saved() {
    let previous;
    try { previous = JSON.parse(localStorage.getItem(cacheKey)); } catch {}
    const versions = [previous, window.spaceLaunchEdition].filter(item =>
      Array.isArray(item?.rows) && Number.isFinite(Date.parse(item.at)));
    versions.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
    return versions[0] || { at: '', rows: [] };
  }
  function fromFeed(launch) {
    return {
      id: launch.id, name: launch.name, mission: launch.mission?.name,
      vehicle: launch.rocket?.configuration?.name || launch.rocket?.configuration?.full_name,
      provider: launch.launch_service_provider?.name, pad: launch.pad?.name, location: launch.pad?.location?.name,
      net: launch.net, windowStart: launch.window_start, windowEnd: launch.window_end,
      status: launch.status?.id, precision: launch.net_precision?.abbrev,
    };
  }
  function schedule(row) {
    const id = tidy(row?.id);
    const name = tidy(row?.name);
    const net = Date.parse(row?.net);
    if (!id || !name || !Number.isFinite(net) || !Object.hasOwn(statusMap, row.status)) return null;
    const [rocket, payload] = name.split(' | ', 2);
    const precision = tidy(row.precision).toUpperCase();
    const exact = (precision === 'MIN' || precision === 'SEC') && Number(row.status) !== 2;
    const start = Date.parse(row.windowStart);
    const end = Date.parse(row.windowEnd);
    const hasWindow = exact && Number.isFinite(start) && Number.isFinite(end) && end > start;
    const date = new Date(net);
    const year = date.getUTCFullYear();
    const month = date.getUTCMonth();
    let expires = net + day - net % day;
    if (exact) expires = Math.max(net + 2 * minute, hasWindow ? end : net);
    else if (precision === 'HR') expires = net + hour - net % hour;
    else if (precision === 'M' || precision === 'MONTH') expires = Date.UTC(year, month + 1);
    else if (/^Q[1-4]$/.test(precision)) expires = Date.UTC(year, Number(precision[1]) * 3);
    else if (/^H[12]$/.test(precision)) expires = Date.UTC(year, Number(precision[1]) * 6);
    else if (precision === 'Y') expires = Date.UTC(year + 1, 0);
    return {
      id, title: tidy(row.mission) || payload || name, vehicle: tidy(row.vehicle) || (payload ? rocket : ''),
      provider: tidy(row.provider), pad: tidy(row.pad), location: tidy(row.location),
      net, start, end, hasWindow, exact, expires, precision, status: Number(row.status),
    };
  }
  function upcoming(now) {
    const seen = new Set();
    return edition.rows.map(schedule).filter(row => {
      if (!row || row.expires <= now || seen.has(row.id)) return false;
      seen.add(row.id);
      return true;
    }).sort((a, b) => a.net - b.net);
  }
  const canCount = (row, now) => row.exact && (row.status === 1 || row.status === 8) && row.net > now;
  function timing(row) {
    const date = new Date(row.net);
    const iso = date.toISOString();
    const year = date.getUTCFullYear();
    if (row.exact) return { label: shortDate.format(date), detail: clockText(date) + ' UTC', iso };
    if (row.precision === 'HR') {
      const start = iso.slice(11, 13);
      return { label: shortDate.format(date), detail: start + ':00–' + start + ':59 UTC est.', iso: iso.slice(0, 10) };
    }
    if (row.precision === 'M' || row.precision === 'MONTH') return { label: monthFormat.format(date), detail: 'Day to be set', iso: iso.slice(0, 7) };
    if (/^[QH][1-4]$/.test(row.precision)) return { label: row.precision + ' ' + year, detail: 'Date to be set', iso: String(year) };
    if (row.precision === 'Y') return { label: year, detail: 'Date to be set', iso: String(year) };
    return { label: shortDate.format(date), detail: 'Time to be set', iso: iso.slice(0, 10) };
  }
  function showSchedule(rows, next) {
    const focusId = manifest.contains(document.activeElement) ? document.activeElement.dataset.launch : '';
    const entries = rows.slice(0, expanded ? rows.length : previewCount).map(row => {
      const item = element('li');
      const button = element('button');
      const time = element('time');
      const target = timing(row);
      time.dateTime = target.iso;
      time.append(String(target.label), element('span', '', target.detail));
      const description = element('span', 'launch-row-description');
      const location = row.location || row.provider || 'Launch site to be set';
      const hint = row.status === 5 ? 'On hold · ' : row.status === 8 ? 'Provisional · ' : '';
      description.append(element('strong', '', row.title), element('small', '', hint + location));
      button.type = 'button';
      button.dataset.launch = row.id;
      button.setAttribute('aria-pressed', String(row.id === next?.id));
      button.setAttribute('aria-controls', 'launch-feature');
      button.append(time, description);
      item.append(button);
      return item;
    });
    if (!entries.length) entries.push(element('li', 'launch-list-empty', 'No upcoming launches in the current schedule.'));
    const scrollTop = manifest.scrollTop;
    manifest.replaceChildren(...entries);
    manifest.dataset.expanded = String(expanded);
    manifest.scrollTop = expanded ? scrollTop : 0;
    more.hidden = rows.length <= previewCount;
    more.textContent = expanded ? 'Show fewer launches' : 'Show more launches';
    more.setAttribute('aria-expanded', String(expanded));
    if (focusId) [...manifest.querySelectorAll('button')].find(button => button.dataset.launch === focusId)?.focus({ preventScroll: true });
  }
  function phase(row, now) {
    if (canCount(row, now)) return 'counting';
    if (row.status === 5) return 'hold';
    if (row.exact && now >= row.net) return row.hasWindow && now >= row.start && now < row.end ? 'window' : 'elapsed';
    return 'pending';
  }
  function showFeature(row, state) {
    const stateBadge = byId('launch-state');
    const note = byId('launch-countdown-note');
    const details = byId('launch-details');
    const label = byId('launch-feature-label');
    const title = byId('launch-name');
    const vehicle = byId('launch-vehicle');
    details.hidden = !row;
    byId('launch-target-line').hidden = !row;
    stateBadge.hidden = !row;
    countdown.hidden = state !== 'counting';
    windowDetail.hidden = !row?.hasWindow;
    if (!row) {
      label.textContent = 'Launch countdown';
      title.textContent = 'No launch time available';
      vehicle.textContent = '';
      note.textContent = 'The countdown will appear when a timed launch is listed.';
      return;
    }
    label.textContent = selected ? 'Selected launch' : (state === 'counting' ? 'Next timed launch' : 'Launch countdown');
    title.textContent = row.title;
    vehicle.textContent = [row.vehicle, row.provider].filter(Boolean).join(' · ');
    const [status, color] = statusMap[row.status];
    stateBadge.textContent = state === 'window' ? 'Window open' : state === 'elapsed' ? 'Awaiting status' : status;
    stateBadge.dataset.state = ['window', 'elapsed'].includes(state) ? 'pending' : color;
    const notes = {
      counting: row.status === 8 ? 'Countdown to a provisional target. Awaiting confirmation.' : '',
      hold: 'A launch hold is in effect. The countdown is paused.',
      pending: 'Countdown pending a precise launch time.',
      window: 'The published window is open. Waiting for a launch status update.',
      elapsed: 'The scheduled time has passed. Waiting for a launch status update.',
    };
    note.textContent = notes[state];
    const target = timing(row);
    const targetTime = byId('launch-target');
    targetTime.dateTime = target.iso;
    targetTime.textContent = row.exact ? dateFormat.format(new Date(row.net)) : target.label + ' · ' + target.detail;
    byId('launch-site').textContent = [row.pad, row.location].filter((part, index, parts) => part && parts.indexOf(part) === index).join(' · ') || 'To be set';
    if (row.hasWindow) {
      const first = new Date(row.start);
      const end = new Date(row.end);
      byId('launch-window').textContent = first.toISOString().slice(0,10) === end.toISOString().slice(0,10)
        ? shortDate.format(first) + ' · ' + clockText(first) + '–' + clockText(end) + ' UTC'
        : dateFormat.format(first) + ' to ' + dateFormat.format(end);
    }
  }
  function paint() {
    const now = Date.now();
    const date = new Date(now);
    utc.dateTime = date.toISOString();
    clock.textContent = clockFormat.format(date);
    calendar.textContent = dayFormat.format(date);

    const rows = upcoming(now);
    if (!rows.some(row => row.id === selected)) selected = '';
    const last = rows.find(row => row.id === featured?.id && row.exact && row.net <= now);
    featured = rows.find(row => row.id === selected) || last || rows.find(row => canCount(row, now)) || rows[0];
    const state = featured ? phase(featured, now) : 'empty';
    const nextKey = [version, rows.map(row => row.id).join(','), featured?.id, expanded].join('|');
    if (nextKey !== manifestKey) {
      manifestKey = nextKey;
      showSchedule(rows, featured);
    }
    const nextFeature = [version, featured?.id, state, selected].join('|');
    if (nextFeature !== featureKey) {
      featureKey = nextFeature;
      showFeature(featured, state);
    }
    if (state === 'counting') {
      const seconds = Math.ceil((featured.net - now) / 1000);
      const parts = [Math.floor(seconds / 86400), Math.floor(seconds % 86400 / 3600), Math.floor(seconds % 3600 / 60), seconds % 60];
      digits.forEach((node, index) => { node.textContent = String(parts[index]).padStart(2, '0'); });
      countdown.setAttribute('aria-label', parts.map((number, index) => number + ' ' + ['days', 'hours', 'minutes', 'seconds'][index]).join(', ') + ' to launch');
    }
  }
  const checked = () => edition.at ? ' · checked ' + dateFormat.format(new Date(edition.at)) : '';
  const hasSchedule = () => upcoming(Date.now()).length > 0;
  async function update(manual = false) {
    if (waiting) return;
    if (manual && Date.now() - previousAttempt < minute) {
      feedback.textContent = 'You can refresh launches again in a minute' + checked() + '.';
      return;
    }
    waiting = true;
    previousAttempt = Date.now();
    refresh.disabled = true;
    feedback.textContent = 'Checking the launch schedule…';
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(feed, { signal: controller.signal, credentials: 'omit' });
      if (!response.ok) throw new Error('Schedule unavailable');
      const data = await response.json();
      if (!Array.isArray(data.results)) throw new Error('Invalid launch schedule');
      const rows = data.results.filter(row => row && typeof row === 'object').map(fromFeed);
      if (data.results.length && !rows.some(schedule)) throw new Error('No usable launch records');
      edition = { at: new Date().toISOString(), rows };
      try { localStorage.setItem(cacheKey, JSON.stringify(edition)); } catch {}
      version++;
      paint();
      feedback.textContent = (hasSchedule() ? 'Launch schedule updated' : 'No upcoming launches returned') + checked() + '.';
    } catch {
      feedback.textContent = hasSchedule() ? 'Live schedule unavailable. Showing saved launches' + checked() + '.' : 'Live launch schedule unavailable. Try Refresh launches.';
    } finally {
      clearTimeout(timeout);
      waiting = false;
      refresh.disabled = false;
      scheduleRefresh();
    }
  }
  function scheduleRefresh() {
    clearTimeout(refreshTimer);
    if (document.hidden || waiting) return;
    const delay = refreshEvery - (Date.now() - (previousAttempt || Date.parse(edition.at) || 0));
    if (delay <= 0) update();
    else refreshTimer = setTimeout(scheduleRefresh, delay);
  }
  function syncClock() {
    clearInterval(clockTimer);
    if (!document.hidden) {
      paint();
      clockTimer = setInterval(paint, 1000);
    }
    scheduleRefresh();
  }
  manifest.addEventListener('click', event => {
    const button = event.target.closest('button[data-launch]');
    if (!button) return;
    selected = selected === button.dataset.launch ? '' : button.dataset.launch;
    paint();
    if (event.detail > 0 && selected && byId('launch-feature').getBoundingClientRect().top < 0) {
      byId('launch-feature').scrollIntoView({ block: 'start' });
    }
  });
  more.addEventListener('click', () => {
    expanded = !expanded;
    paint();
  });
  refresh.addEventListener('click', () => update(true));
  document.addEventListener('visibilitychange', syncClock);
  if (hasSchedule()) feedback.textContent = 'Latest available launch schedule' + checked() + '.';
  syncClock();
})();
