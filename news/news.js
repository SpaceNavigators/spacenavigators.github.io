'use strict';

(() => {
  const { topics, element, link, time, dateFormat, rows, savedEdition, saveEdition, fetchEdition, storyLink, figure } = window.SpaceNews;
  const edition = document.querySelector('#news-edition');
  const more = document.querySelector('#news-more');
  const moreGrid = document.querySelector('#news-more-grid');
  const status = document.querySelector('#news-status');
  const refresh = document.querySelector('#news-refresh');
  const filters = [...document.querySelectorAll('[data-topic]')];
  const interval = 15 * 60 * 1000;
  const failedImages = new Set();
  let selection = 'all';
  let current = savedEdition();
  let attempting = false;
  let previousAttempt = 0;
  let refreshTimer;
  let imageRenderQueued = false;

  function skipFailedImage(card, src) {
    if (!card.isConnected) return;
    card.hidden = true;
    failedImages.add(src);
    if (imageRenderQueued) return;
    imageRenderQueued = true;
    requestAnimationFrame(() => {
      imageRenderQueued = false;
      render();
    });
  }

  function article(item, layout) {
    const card = element('article', 'news-article' + (layout === 'lead' ? ' news-lead' : ''));
    const href = storyLink(item);
    const visual = figure(item, {
      priority: layout === 'lead',
      onError: () => skipFailedImage(card, item.media.src),
    });
    const heading = element(layout === 'digest' ? 'h4' : 'h3');
    heading.append(link(item.title, href));
    const meta = element('p', 'news-meta');
    meta.append(element('b', '', item.publisher), time(item.published));
    if (layout !== 'lead') card.append(visual);
    card.append(element('p', 'news-section-label', topics[item.topic]), heading, meta);
    if (item.summary && layout === 'lead') card.append(element('p', 'news-deck', item.summary));
    if (layout === 'lead') card.append(visual);
    return card;
  }
  function render() {
    const focus = document.activeElement;
    const activeStory = edition.contains(focus) || more.contains(focus) ? focus.getAttribute('href') : null;
    const visible = current.rows.filter(item => item.media && !failedImages.has(item.media.src)
      && (selection === 'all' || item.topic === selection));
    edition.replaceChildren();
    moreGrid.replaceChildren();
    more.hidden = visible.length <= 4;
    if (!visible.length) {
      edition.append(element('p', 'news-status', current.rows.length
        ? 'No stories with available images in this selection.' : 'Headlines are temporarily unavailable.'));
      return;
    }
    const spread = element('div', 'news-spread');
    spread.append(article(visible[0], 'lead'));
    if (visible.length > 1) {
      const digest = element('section', 'news-digest');
      digest.append(element('h3', '', 'Also in this edition'), ...visible.slice(1, 4).map(item => article(item, 'digest')));
      spread.append(digest);
    }
    edition.append(spread);
    if (!more.hidden) moreGrid.append(...visible.slice(4).map(item => article(item, 'grid')));
    if (activeStory) {
      const links = [...edition.querySelectorAll('a[href]'), ...moreGrid.querySelectorAll('a[href]')];
      links.find(anchor => anchor.getAttribute('href') === activeStory)?.focus({ preventScroll: true });
    }
  }
  const checkedMessage = () => current.at ? ' · checked ' + dateFormat.format(new Date(current.at)) : '';
  async function checkFeed(manual = false) {
    if (attempting) return;
    if (manual && Date.now() - previousAttempt < 60000) {
      status.textContent = 'You can refresh again in a minute' + checkedMessage() + '.';
      return;
    }
    attempting = true;
    previousAttempt = Date.now();
    refresh.disabled = true;
    status.textContent = 'Checking publishers for new stories…';
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const { fresh, partial } = await fetchEdition(controller.signal, current.rows);
      if (!fresh.length) throw new Error('No stories available');
      const next = rows([...fresh, ...current.rows]);
      const changed = JSON.stringify(next) !== JSON.stringify(current.rows);
      const retryImages = failedImages.size > 0;
      failedImages.clear();
      current = { at: new Date().toISOString(), rows: next };
      saveEdition(current);
      if (changed || retryImages) render();
      status.textContent = (partial ? 'Edition updated. Some sources are temporarily unavailable' : 'Edition updated') + checkedMessage() + '.';
    } catch {
      status.textContent = current.rows.length ? 'Live feed unavailable. Showing the saved edition' + checkedMessage() + '.' :
        'Live feed unavailable. Try Refresh headlines.';
    } finally {
      clearTimeout(timeout);
      attempting = false;
      refresh.disabled = false;
      refreshVisible();
    }
  }
  for (const filter of filters) filter.addEventListener('click', () => {
    selection = filter.dataset.topic;
    filters.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.topic === selection)));
    render();
  });
  const motion = document.querySelector('#news-motion-toggle');
  const page = document.querySelector('.space-news');
  function setMotion(paused) {
    page.dataset.motion = paused ? 'paused' : 'playing';
    motion.textContent = paused ? 'Play animation' : 'Pause animation';
  }
  const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
  setMotion(motionPreference.matches);
  motionPreference.addEventListener('change', event => setMotion(event.matches));
  motion.addEventListener('click', () => setMotion(page.dataset.motion !== 'paused'));
  refresh.addEventListener('click', () => checkFeed(true));
  render();
  const refreshVisible = () => {
    clearTimeout(refreshTimer);
    if (document.hidden || attempting) return;
    const delay = interval - (Date.now() - (previousAttempt || Date.parse(current.at) || 0));
    if (delay <= 0) checkFeed();
    else refreshTimer = setTimeout(refreshVisible, delay);
  };
  if (current.rows.length) status.textContent = 'Latest available edition' + checkedMessage() + '.';
  refreshVisible();
  document.addEventListener('visibilitychange', refreshVisible);
})();
