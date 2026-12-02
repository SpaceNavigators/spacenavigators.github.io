'use strict';

(() => {
  const { topics, ccBy, element, link, time, sourceURL, savedEdition, lookupStory, fetchEdition, cleanTree, htmlFragment, figure } = window.SpaceNews;
  const reading = document.querySelector('#news-story');
  const status = document.querySelector('#reader-status');
  const url = sourceURL(new URLSearchParams(location.search).get('story'));

  function render(item) {
    const body = cleanTree(htmlFragment(item.body), item.url);
    if (!body.querySelector('p')) return false;
    const header = element('header', 'news-reading-header');
    const meta = element('p', 'news-meta');
    meta.append(element('b', '', item.publisher));
    if (item.author && item.author !== item.publisher) meta.append(element('span', '', item.author));
    meta.append(time(item.published));
    header.append(element('p', 'news-section-label', topics[item.topic]), element('h1', '', item.title), meta);
    reading.append(header);
    const photo = figure(item, { priority: true, full: true });
    if (photo) reading.append(photo);
    body.className = 'news-story-body';
    const attribution = element('footer', 'news-attribution');
    attribution.append(element('p', '', 'Originally published by ' + item.publisher + '.'));
    if (item.publisher === 'ESA/Webb' || item.publisher === 'ESO') {
      const license = element('p', '', 'Release text and credited image shared under ');
      license.append(link('CC BY 4.0', ccBy), '. Reformatted for Space Navigators.');
      attribution.append(license);
    }
    attribution.append(link('Original publication at ' + item.publisher, item.url));
    reading.append(body, attribution);
    document.title = item.title + ' | Space Navigators';
    const canonical = element('link');
    canonical.rel = 'canonical';
    canonical.href = item.url;
    document.head.append(canonical);
    reading.hidden = false;
    status.hidden = true;
    return true;
  }
  async function open() {
    if (!url) {
      status.textContent = 'Choose a story from Latest Space Industry News.';
      return;
    }
    const saved = savedEdition();
    const local = saved.rows.find(item => item.url === url.href);
    if (local && render(local)) return;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const direct = await lookupStory(url, controller.signal).catch(() => null);
      if (direct && render(direct)) return;
      const { fresh } = await fetchEdition(controller.signal, saved.rows);
      const current = fresh.find(item => item.url === url.href);
      if (current && render(current)) return;
    } catch {
      // Keep the reader and its navigation available when the source is unreachable.
    } finally {
      clearTimeout(timer);
    }
    status.textContent = 'This story is temporarily unavailable here. ';
    status.append(link('Open the original publication', url.href));
  }

  open();
})();
