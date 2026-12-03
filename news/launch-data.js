'use strict';

window.SpaceLaunchSchedule = (() => {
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
  const tidy = value => typeof value === 'string' ? value.trim().slice(0, 230) : '';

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
  function upcoming(edition, now) {
    const seen = new Set();
    return edition.rows.map(schedule).filter(row => {
      if (!row || row.expires <= now || seen.has(row.id)) return false;
      seen.add(row.id);
      return true;
    }).sort((a, b) => a.net - b.net);
  }
  const canCount = (row, now) => row.exact && (row.status === 1 || row.status === 8) && row.net > now;

  async function load() {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(feed, { signal: controller.signal, credentials: 'omit' });
      if (!response.ok) throw new Error('Schedule unavailable');
      const data = await response.json();
      if (!Array.isArray(data.results)) throw new Error('Invalid launch schedule');
      const rows = data.results.filter(row => row && typeof row === 'object').map(fromFeed);
      if (data.results.length && !rows.some(schedule)) throw new Error('No usable launch records');
      const edition = { at: new Date().toISOString(), rows };
      try { localStorage.setItem(cacheKey, JSON.stringify(edition)); } catch {}
      return edition;
    } finally {
      clearTimeout(timeout);
    }
  }

  return { saved, load, upcoming, canCount, statusMap, refreshEvery, minute };
})();
