'use strict';

(() => {
  const layout = document.querySelector('#news-video-layout');
  if (!layout) return;

  const { element, time, https, rss, resource, htmlFragment, cleanTree } = window.SpaceNews;
  const feed = 'https://www.eso.org/public/videos/feed/';
  const cacheKey = 'space-navigators-eso-videos-v1';
  const interval = 15 * 60 * 1000;
  const limit = 5;
  const player = document.querySelector('#news-video-player');
  const title = document.querySelector('#news-video-title');
  const meta = document.querySelector('#news-video-meta');
  const credits = document.querySelector('#news-video-credit');
  const sourceLink = document.querySelector('#news-video-source');
  const list = document.querySelector('#news-video-list');
  const status = document.querySelector('#news-video-status');
  const rightsException = /all rights reserved|(?:used|reproduced) with permission|reproduction (?:is )?prohibited|not licensed for/i;
  let state = savedEdition();
  let active;
  let selectedPage = '';
  let timer;
  let previousAttempt = 0;
  let checking = false;

  function archiveURL(value) {
    const url = https(value);
    return url?.hostname === 'www.eso.org' && /^\/public\/videos\/[\w-]+\/$/.test(url.pathname) ? url : null;
  }
  function visualURL(value, pattern) {
    const url = https(value);
    return /^(?:cdn\d*\.eso\.org|www\.eso\.org)$/.test(url?.hostname || '')
      && pattern.test(url.pathname) ? url : null;
  }
  function mediaURL(value) {
    return visualURL(value, /^\/videos\/medium_podcast\/[\w-]+\.(?:mp4|m4v)$/i);
  }
  function posterURL(value) {
    return visualURL(value, /(?:^\/videos\/videoframe\/|^\/public\/archives\/videos\/thumb\/)[\w-]+\.jpe?g$/i);
  }
  function tidy(value) {
    return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
  }
  function canonicalCredits(value) {
    if (!value || typeof value !== 'string' || value.length > 5000) return '';
    const raw = htmlFragment(value);
    raw.querySelectorAll('br').forEach(node => node.replaceWith('\n'));
    raw.querySelectorAll('p,li').forEach(node => node.append('\n'));
    const safe = cleanTree(raw, 'https://www.eso.org/public/videos/');
    return safe.textContent.split(/\n/).map(tidy).filter(Boolean).join('\n');
  }
  function valid(clip) {
    const page = archiveURL(clip?.page);
    const video = mediaURL(clip?.video);
    const poster = posterURL(clip?.poster);
    const name = tidy(clip?.title);
    const date = Date.parse(clip?.published);
    if (!page || !video || !poster || !name || name.length > 200 || !Number.isFinite(date)) return null;
    if (typeof clip.credit !== 'string' || !clip.credit.trim() || clip.credit.length > 5000 || rightsException.test(clip.credit)) return null;
    return {
      page: page.href, video: video.href, poster: poster.href, title: name,
      published: new Date(date).toISOString(), credit: clip.credit,
      duration: Number.isFinite(clip.duration) && clip.duration > 0 ? Math.floor(clip.duration) : 0,
    };
  }
  function savedEdition() {
    let stored;
    try { stored = JSON.parse(localStorage.getItem(cacheKey)); } catch {}
    const editions = [stored, window.spaceVideoEdition].filter(candidate =>
      Array.isArray(candidate?.rows) && Number.isFinite(Date.parse(candidate.at)));
    editions.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
    for (const candidate of editions) {
      const rows = candidate.rows.map(valid).filter(Boolean).slice(0, limit);
      if (rows.length) return { at: candidate.at, rows };
    }
    return { at: '', rows: [] };
  }
  function durationLabel(total) {
    return Math.floor(total / 60) + ':' + String(total % 60).padStart(2, '0');
  }
  function select(clip) {
    if (!clip) return;
    if (active?.poster !== clip.poster) player.poster = clip.poster;
    if (active?.video !== clip.video) player.src = clip.video;
    active = clip;
    title.textContent = clip.title;
    sourceLink.href = clip.page;
    credits.textContent = clip.credit;
    meta.replaceChildren(time(clip.published));
    if (clip.duration) meta.append(element('span', '', durationLabel(clip.duration)));
    status.textContent = '';
    list.querySelectorAll('button').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.video === clip.page)));
  }
  function render() {
    const focus = list.contains(document.activeElement) ? document.activeElement.dataset.video : '';
    const viewing = player.currentTime > 0 && !player.ended ? active?.page : selectedPage;
    const wanted = state.rows.find(clip => clip.page === viewing) || state.rows[0];
    layout.hidden = !wanted;
    const buttons = state.rows.map(clip => {
      const button = element('button', 'news-video-option');
      button.type = 'button';
      button.dataset.video = clip.page;
      button.setAttribute('aria-controls', 'news-video-player');
      button.setAttribute('aria-pressed', String(clip.page === wanted?.page));
      button.append(element('strong', '', clip.title), time(clip.published));
      const item = element('li');
      item.append(button);
      return item;
    });
    list.replaceChildren(...buttons);
    if (focus) [...list.querySelectorAll('button')].find(button => button.dataset.video === focus)?.focus({ preventScroll: true });
    select(wanted);
  }
  async function clipFromFeed(item, signal) {
    const page = archiveURL(item.querySelector('link')?.textContent.trim());
    if (!page) return null;
    const published = Date.parse(item.querySelector('pubDate')?.textContent);
    if (!Number.isFinite(published)) return null;
    const known = state.rows.find(clip => clip.page === page.href && Date.parse(clip.published) === published);
    if (known) return known;
    const html = htmlFragment(await resource(page.href, signal));
    const column = html.querySelector('.left-column');
    const credit = canonicalCredits(column?.querySelector('.credit')?.innerHTML);
    const licence = column?.querySelector('a[href*="creativecommons.org/licenses/"]')?.getAttribute('href');
    if (!credit || licence && !/^https?:\/\/creativecommons\.org\/licenses\/by\/4\.0(?:\/|$)/i.test(licence)) return null;
    const media = [...html.querySelectorAll('a[href*="/videos/medium_podcast/"]')]
      .map(anchor => mediaURL(anchor.getAttribute('href'))).find(Boolean);
    const poster = html.querySelector('meta[property="og:image:secure_url"]')?.content
      || item.getElementsByTagNameNS('*', 'thumbnail')[0]?.getAttribute('url');
    return valid({
      page: page.href, video: media?.href, poster, credit,
      title: item.querySelector('title')?.textContent, published: new Date(published).toISOString(),
      duration: Number(item.getElementsByTagNameNS('*', 'duration')[0]?.textContent),
    });
  }
  async function update() {
    checking = true;
    previousAttempt = Date.now();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const items = await rss(feed, controller.signal);
      const results = await Promise.allSettled(items.slice(0, 9).map(item => clipFromFeed(item, controller.signal)));
      const videos = results.flatMap(result => result.status === 'fulfilled' && result.value ? [result.value] : []);
      if (!videos.length) throw new Error('No playable clips with credits');
      const merged = [...new Map([...state.rows, ...videos].map(clip => [clip.page, clip])).values()]
        .sort((a, b) => b.published.localeCompare(a.published));
      const rows = merged.slice(0, limit);
      if (!player.paused && active && !rows.some(clip => clip.page === active.page)) rows[limit - 1] = active;
      const changed = JSON.stringify(rows) !== JSON.stringify(state.rows);
      state = { at: new Date().toISOString(), rows };
      try { localStorage.setItem(cacheKey, JSON.stringify(state)); } catch {}
      if (changed) render();
      if (!player.error) status.textContent = '';
    } catch {
      status.textContent = state.rows.length ? 'The live ESO feed is unavailable. Showing the saved list.' : 'The ESO video feed is temporarily unavailable.';
    } finally {
      clearTimeout(timeout);
      checking = false;
      schedule();
    }
  }
  function schedule() {
    clearTimeout(timer);
    if (document.hidden || checking) return;
    const delay = interval - (Date.now() - (previousAttempt || Date.parse(state.at) || 0));
    if (delay <= 0) update();
    else timer = setTimeout(schedule, delay);
  }
  list.addEventListener('click', event => {
    const button = event.target.closest('button[data-video]');
    if (!button) return;
    selectedPage = button.dataset.video;
    select(state.rows.find(clip => clip.page === selectedPage));
  });
  player.addEventListener('error', () => {
    status.textContent = 'This clip could not be played here. Open the original clip at ESO.';
  });
  document.addEventListener('visibilitychange', schedule);
  render();
  schedule();
})();
