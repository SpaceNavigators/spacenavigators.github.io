'use strict';

window.SpaceNews = (() => {
  const topics = { science: 'Science', technology: 'Technology', missions: 'Missions & industry' };
  const articleHosts = new Set(['www.nasa.gov', 'science.nasa.gov', 'www.eso.org', 'esawebb.org']);
  const nasaImages = /^(?:www|images-assets|assets\.science)\.nasa\.gov$/;
  const nasaFeeds = [
    'https://www.nasa.gov/feed/',
    'https://www.nasa.gov/technology/feed/',
    'https://www.nasa.gov/missions/station/feed/',
  ];
  const europeanFeeds = [
    'https://www.eso.org/public/news/feed/',
    'https://esawebb.org/news/feed/',
  ];
  const dateFormat = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC', timeZoneName: 'short',
  });
  const dayFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const cacheKey = 'space-navigators-source-edition-v1';
  const ccBy = 'https://creativecommons.org/licenses/by/4.0/';
  const reusableTags = new Set(['P', 'H2', 'H3', 'H4', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'EM', 'I', 'STRONG', 'B', 'SUP', 'SUB', 'CODE', 'A', 'BR', 'CITE']);
  const hiddenBlocks = 'script, style, iframe, noscript, template, form, svg, video, audio, object, figure, figcaption, [hidden], [aria-hidden="true"], [class*="carousel"], [class*="feature-card"], [class*="related"], [class*="credits-and-details"], [class*="article-intro"], [class*="article-meta"], .hds-credits, .hds-caption, nav, header, footer, aside';

  function https(value, base) {
    if (!value || typeof value !== 'string') return null;
    try {
      const url = new URL(value, base);
      return url.protocol === 'https:' && !url.username && !url.password && !url.port ? url : null;
    } catch { return null; }
  }
  function sourceURL(value) {
    const url = https(value);
    if (!url || !articleHosts.has(url.hostname) || url.pathname.length > 330) return null;
    if (url.hostname === 'www.eso.org' && !/^\/public\/news\/eso\d+\/$/.test(url.pathname)) return null;
    if (url.hostname === 'esawebb.org' && !/^\/news\/weic\d+\/$/.test(url.pathname)) return null;
    url.search = '';
    url.hash = '';
    if (!url.pathname.endsWith('/')) url.pathname += '/';
    return url;
  }
  function source(url) {
    if (url.hostname === 'www.eso.org') return 'ESO';
    if (url.hostname === 'esawebb.org') return 'ESA/Webb';
    return url.hostname === 'science.nasa.gov' ? 'NASA Science' : 'NASA';
  }
  function category(title, sample = '') {
    const tech = /\b(technology|engine|propulsion|robot\w*|reusable|manufactur\w*|instrument|design|thermal|comput\w*|software|architecture|hardware|laser|foundation model|test\w*|power system|power systems|reactor|communications)\b/i;
    const science = /\b(discover\w*|research|science|stud\w*|astronom\w*|asteroid|exoplanet|nebula|universe|webb|hubble|black hole|galaxy|galaxies|observ\w*|comet|physics|stars|supernova|solar flare)\b/i;
    if (tech.test(title)) return 'technology';
    if (science.test(title) || science.test(sample)) return 'science';
    return 'missions';
  }
  function htmlFragment(markup) {
    const template = document.createElement('template');
    template.innerHTML = String(markup || '');
    return template.content;
  }
  const cleanText = text => String(text || '').replace(/\s+/g, ' ').trim();
  const text = node => cleanText(node?.textContent);
  function element(tag, className, value) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (value) node.textContent = value;
    return node;
  }
  function link(label, href) {
    const anchor = element('a', '', label);
    anchor.href = href;
    return anchor;
  }
  function time(value) {
    const stamp = element('time', '', (value.length === 10 ? dayFormat : dateFormat).format(new Date(value)));
    stamp.dateTime = value;
    return stamp;
  }
  function cleanTree(raw, base) {
    function copy(node, target) {
      if (node.nodeType === Node.TEXT_NODE) {
        target.append(document.createTextNode(node.data));
      } else if (node.nodeType === Node.ELEMENT_NODE && !node.matches(hiddenBlocks)) {
        let branch = target;
        if (reusableTags.has(node.tagName)) {
          const href = node.tagName === 'A' ? https(node.getAttribute('href'), base) : null;
          if (node.tagName !== 'A' || href) {
            branch = document.createElement(node.tagName.toLowerCase());
            if (href) branch.href = href.href;
            target.append(branch);
          }
        }
        node.childNodes.forEach(child => copy(child, branch));
      }
    }
    const clean = document.createElement('div');
    raw.childNodes.forEach(node => copy(node, clean));
    return clean;
  }
  function articleBody(raw, base) {
    const body = cleanTree(raw, base);
    const blocks = [...body.children].filter(block => text(block));
    if (!blocks.some(block => block.tagName === 'P' && text(block).length >= 65)) return '';
    return blocks.map(block => block.outerHTML).join('');
  }
  function mediaAllowed(src, credit, owner) {
    if (!src || !credit || /©|all rights reserved|used (?:under|with) permission|copyright|shutterstock|getty|stock photo/i.test(credit)) return false;
    if (owner === 'ESO') return src.hostname === 'cdn.eso.org' && /\bESO\b/.test(credit);
    if (owner === 'ESA/Webb') return src.hostname === 'cdn.esawebb.org' && /\b(?:ESA|NASA|STScI)\b/.test(credit);
    return nasaImages.test(src.hostname) && /\bNASA\b/.test(credit)
      && !/flickr|spacex|northrop|boeing|lockheed|\bula\b|astrium|airbus|unsplash|\bcc[- ]by/i.test(credit)
      && !/meatball|insignia|nasa[-_ ]logo/i.test(src.pathname);
  }
  function nasaImage(raw, url) {
    for (const figure of raw.querySelectorAll('.hds-media-wrapper, figure')) {
      const credit = text(figure.querySelector('.hds-credits'));
      const image = figure.querySelector('img');
      const src = https(image?.getAttribute('src'), url);
      if (!mediaAllowed(src, credit, source(url))) continue;
      const caption = figure.querySelector('figcaption')?.cloneNode(true);
      caption?.querySelectorAll('.hds-credits').forEach(node => node.remove());
      return { src: src.href, alt: cleanText(image.getAttribute('alt')), credit, caption: text(caption) };
    }
    return null;
  }
  function normalize(fields) {
    const url = sourceURL(fields?.url);
    const title = cleanText(fields?.title);
    const date = Date.parse(fields?.published);
    if (!url || !title || title.length > 300 || !Number.isFinite(date) || date > Date.now() + 3600000) return null;
    if (!fields.body || typeof fields.body !== 'string' || fields.body.length > 100000) return null;
    const owner = source(url);
    const src = https(fields.media?.src);
    const credit = cleanText(fields.media?.credit);
    const creditPage = imagePage(src, owner);
    const media = mediaAllowed(src, credit, owner) ? {
      src: src.href, credit, alt: cleanText(fields.media.alt), caption: cleanText(fields.media.caption), creditPage,
    } : null;
    return {
      url: url.href, title, publisher: owner, published: new Date(date).toISOString().slice(0, fields.dateOnly || /^\d{4}-\d{2}-\d{2}$/.test(fields.published) ? 10 : undefined), body: fields.body, media,
      author: cleanText(fields.author).slice(0, 180),
      summary: cleanText(fields.summary).slice(0, 320),
      topic: Object.hasOwn(topics, fields.topic) ? fields.topic : category(title, fields.summary),
    };
  }
  function rows(items) {
    if (!Array.isArray(items)) return [];
    const unique = new Map();
    for (const item of items) {
      const valid = normalize(item);
      if (valid && !unique.has(valid.url)) unique.set(valid.url, valid);
    }
    return [...unique.values()].sort((a, b) => b.published.localeCompare(a.published)).slice(0, 36);
  }
  function savedEdition() {
    let cached;
    try { cached = JSON.parse(localStorage.getItem(cacheKey)); } catch {}
    const editions = [cached, window.spaceNewsEdition].filter(item => Number.isFinite(Date.parse(item?.at)));
    editions.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
    return { at: editions[0]?.at || '', rows: rows(editions.flatMap(item => item.rows || [])) };
  }
  function saveEdition(edition) {
    try { localStorage.setItem(cacheKey, JSON.stringify(edition)); } catch {}
  }
  async function resource(url, signal, format = 'text') {
    const response = await fetch(url, { signal, credentials: 'omit' });
    if (!response.ok) throw new Error('Source unavailable');
    return response[format]();
  }
  async function rss(url, signal) {
    const raw = await resource(url, signal);
    const feed = new DOMParser().parseFromString(raw, 'application/xml');
    if (!feed.querySelector('rss channel') || feed.querySelector('parsererror')) throw new Error('Invalid feed');
    return [...feed.querySelectorAll('channel > item')];
  }
  function rssFields(item) {
    return {
      url: text(item.querySelector('link')),
      title: text(item.querySelector('title')),
      published: text(item.querySelector('pubDate')),
      summary: text(htmlFragment(item.querySelector('description')?.textContent)),
      author: text(item.getElementsByTagNameNS('http://purl.org/dc/elements/1.1/', 'creator')[0]),
    };
  }
  function nasaStory(fields, markup) {
    const url = sourceURL(fields.url);
    if (!url || !['www.nasa.gov', 'science.nasa.gov'].includes(url.hostname)
        || /\/earth\/earth-observatory\/|\/image-article\/apod-|\/podcasts\/|\/es\//.test(url.pathname)
        || /^(APOD:|What.s Up:|NASA Image of the Day)/i.test(fields.title)) return null;
    const raw = htmlFragment(markup);
    if (raw.querySelector('.entry-content')) {
      fields.author = text(raw.querySelector('.article-meta-item.subtitle p')) || fields.author;
    }
    const body = articleBody(raw.querySelector('.entry-content') || raw, url);
    if (!body || /(?:©\s*\d{4}|all rights reserved|reprinted with permission)/i.test(text(htmlFragment(body)))) return null;
    return normalize({ ...fields, body, media: nasaImage(raw, url) });
  }
  async function nasaFeed(url, signal) {
    const items = await rss(url, signal);
    return items.map(item => nasaStory(rssFields(item), item.getElementsByTagNameNS('http://purl.org/rss/1.0/modules/content/', 'encoded')[0]?.textContent)).filter(Boolean);
  }
  function imagePage(src, owner) {
    if (!src) return '';
    const id = src.pathname.match(/\/([a-z0-9_-]+)\.jpe?g$/i)?.[1];
    if (id && owner === 'ESO' && src.hostname === 'cdn.eso.org') return 'https://www.eso.org/public/images/' + id + '/';
    if (id && owner === 'ESA/Webb' && src.hostname === 'cdn.esawebb.org') return 'https://esawebb.org/images/' + id + '/';
    return '';
  }
  async function europeImage(src, url, signal) {
    const mediaURL = https(src);
    const owner = source(url);
    const page = imagePage(mediaURL, owner);
    if (!page) return null;
    try {
      const raw = htmlFragment(await resource(page, signal));
      const credit = text(raw.querySelector('.left-column .credit'));
      if (!mediaAllowed(mediaURL, credit, owner)) return null;
      return {
        src: mediaURL.href, credit,
        alt: cleanText(raw.querySelector('.left-column img[alt]')?.getAttribute('alt')) || text(raw.querySelector('.left-column h1')),
        caption: text(raw.querySelector('.left-column h1')),
      };
    } catch { return null; }
  }
  async function europeStory(fields, signal) {
    const url = sourceURL(fields.url);
    if (!url) return null;
    const raw = htmlFragment(await resource(url, signal));
    const title = raw.querySelector('.left-column .pr_title');
    const intro = title?.parentElement.querySelector('.pr_first');
    if (!intro) return null;
    const excerpt = document.createElement('div');
    for (let block = intro; block; block = block.nextElementSibling) {
      if (block.matches('h2, h3, h4') && /^(Contacts|More information)$/i.test(text(block))) break;
      if (block.matches('p, h2, h3, h4, ul, ol, blockquote') && !/^Image Credit:/i.test(text(block))) excerpt.append(block.cloneNode(true));
    }
    const body = articleBody(excerpt, url);
    if (!body || /(?:©\s*\d{4}|all rights reserved|reprinted with permission)/i.test(text(excerpt))) return null;
    const media = await europeImage(fields.image || raw.querySelector('meta[property="og:image:secure_url"]')?.content, url, signal);
    return normalize({
      ...fields, title: text(title), summary: fields.summary || text(intro), body, media,
      published: fields.published || text(title.parentElement.querySelector('p.date')) + ' UTC',
      dateOnly: !fields.published,
      topic: source(url) === 'ESA/Webb' ? 'science' : category(text(title), fields.summary),
    });
  }
  async function europeFeed(url, signal, known) {
    const items = await rss(url, signal);
    const results = await Promise.allSettled(items.slice(0, 4).map(item => {
      const fields = rssFields(item);
      fields.image = item.querySelector('enclosure[type^="image/"]')?.getAttribute('url');
      const prior = known.get(fields.url);
      if (prior && prior.media?.src === fields.image && Date.parse(prior.published) === Date.parse(fields.published)) return prior;
      return europeStory(fields, signal);
    }));
    const stories = results.flatMap(result => result.status === 'fulfilled' && result.value ? [result.value] : []);
    if (!stories.length) throw new Error('No release text available');
    return stories;
  }
  async function fetchEdition(signal, previous = []) {
    const known = new Map(previous.map(item => [item.url, item]));
    const results = await Promise.allSettled([
      ...nasaFeeds.map(url => nasaFeed(url, signal)),
      ...europeanFeeds.map(url => europeFeed(url, signal, known)),
    ]);
    return {
      fresh: rows(results.flatMap(result => result.status === 'fulfilled' ? result.value : [])),
      partial: results.some(result => result.status === 'rejected'),
    };
  }
  async function lookupStory(url, signal) {
    const publisher = source(url);
    if (publisher === 'ESO' || publisher === 'ESA/Webb') return europeStory({ url: url.href }, signal);
    const slug = url.pathname.split('/').filter(Boolean).at(-1);
    if (!slug || !/^[\w-]+$/.test(slug)) return null;
    let type = 'posts';
    if (url.hostname === 'www.nasa.gov') {
      if (url.pathname.startsWith('/news-release/')) type = 'press-release';
      else if (url.pathname.startsWith('/image-article/')) type = 'image-article';
      else if (url.pathname.startsWith('/blogs/')) type = 'nasa-blog';
    }
    const endpoint = new URL('/wp-json/wp/v2/' + type, url);
    endpoint.search = new URLSearchParams({ slug, _embed: 'author', per_page: '3' });
    const entries = await resource(endpoint, signal, 'json');
    const article = Array.isArray(entries) ? entries.find(item => sourceURL(item?.link)?.href === url.href) : null;
    if (!article) return null;
    return nasaStory({
      url: url.href,
      title: text(htmlFragment(article.title?.rendered)),
      summary: text(htmlFragment(article.excerpt?.rendered)),
      author: article._embedded?.author?.[0]?.name,
      published: article.date_gmt ? article.date_gmt + 'Z' : '',
    }, article.content?.rendered);
  }
  function storyLink(item) {
    return 'article.html?' + new URLSearchParams({ story: item.url });
  }
  function figure(item, { priority = false, full = false, onError } = {}) {
    if (!item.media) return null;
    const { src, alt, credit, caption, creditPage } = item.media;
    const frame = element('figure', 'news-photo');
    const photo = element('img');
    photo.alt = alt || '';
    photo.decoding = 'async';
    if (!priority) photo.loading = 'lazy';
    if (priority) photo.fetchPriority = 'high';
    photo.addEventListener('error', () => {
      if (onError) onError();
      else frame.remove();
    }, { once: true });
    photo.src = src;
    const description = element('figcaption');
    if (full && caption) description.append(element('span', 'news-photo-caption', caption), ' ');
    if (!full && /artist.s (?:concept|illustration)|artistic rendering/i.test(caption || alt)) description.append('Publisher illustration · ');
    description.append(creditPage ? link(credit, creditPage) : credit);
    if (creditPage) description.append(' · ', link('CC BY 4.0', ccBy));
    frame.append(photo, description);
    return frame;
  }
  return { topics, ccBy, sourceURL, element, link, time, dateFormat, rows, savedEdition, saveEdition, fetchEdition, lookupStory, htmlFragment, cleanTree, storyLink, figure, https, rss, resource };
})();
