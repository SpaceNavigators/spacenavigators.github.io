if (location.protocol === 'file:') {
  // A local directory has no HTTP server to serve its index page.
  for (const link of document.querySelectorAll('a[href]')) {
    if (link.protocol === 'file:' && link.pathname.endsWith('/')) {
      link.pathname += 'index.html';
    }
  }
}

const movedPage = document.querySelector('[data-site-destination]');
if (movedPage) {
  const destination = new URL(movedPage.href);
  if (location.hash) destination.hash = location.hash;
  location.replace(destination);
}

const launchTriggers = document.querySelectorAll('.sim-launch, [data-arcade-launch]');
const launchScreen = document.querySelector('#sim-launch-screen');
if (launchTriggers.length && typeof launchScreen?.showModal === 'function') {
  let launchTimer;
  for (const trigger of launchTriggers) trigger.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (launchScreen.open) return;

    if (trigger.hasAttribute('data-arcade-launch')) {
      const title = trigger.querySelector('h3').textContent;
      document.querySelector('#sim-launch-status').textContent = 'Opening ' + title + '…';
    }
    launchScreen.showModal();
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    launchTimer = window.setTimeout(() => location.assign(trigger.href), reducedMotion ? 180 : 850);
  });
  launchScreen.addEventListener('cancel', () => window.clearTimeout(launchTimer));
  window.addEventListener('pagehide', () => window.clearTimeout(launchTimer));
  window.addEventListener('pageshow', (event) => {
    if (!event.persisted) return;
    window.clearTimeout(launchTimer);
    if (launchScreen.open) launchScreen.close();
  });
}

const menu = document.querySelector('.menu-toggle');
const navigation = document.querySelector('.site-nav');
const narrowViewport = window.matchMedia('(max-width: 60rem)');

function setMenuOpen(open) {
  menu.setAttribute('aria-expanded', String(open));
  navigation.classList.toggle('is-collapsed', !open);
}

if (menu && navigation) {
  function updateNavigation() {
    menu.hidden = !narrowViewport.matches;
    setMenuOpen(!narrowViewport.matches);
  }

  updateNavigation();
  narrowViewport.addEventListener('change', updateNavigation);
  menu.addEventListener('click', () => setMenuOpen(menu.getAttribute('aria-expanded') === 'false'));
  document.querySelector('.site-header').addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && narrowViewport.matches && menu.getAttribute('aria-expanded') === 'true') {
      setMenuOpen(false);
      menu.focus();
    }
  });
}

const outline = document.querySelector('.article-outline details');
if (outline && narrowViewport.matches) outline.open = false;

const catalog = document.querySelector('.catalog');
if (catalog) {
  const controls = catalog.querySelector('.catalog-controls');
  const form = controls.querySelector('form');
  const search = form.elements.q;
  const filters = Array.from(controls.querySelectorAll('[data-topic]'));
  const articles = Array.from(catalog.querySelectorAll('.article-card'));
  const status = controls.querySelector('.catalog-status');
  const empty = catalog.querySelector('.empty-message');
  let topic = '';

  function normalize(value) {
    return value.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  }

  const index = articles.map(article => normalize(`${article.textContent} ${article.dataset.keywords}`));

  function render() {
    const terms = normalize(search.value).split(/\s+/).filter(Boolean);
    catalog.toggleAttribute('data-filtered', Boolean(topic || terms.length));
    let matches = 0;

    articles.forEach((article, id) => {
      const topicMatches = !topic || article.dataset.category === topic;
      const visible = topicMatches && terms.every(term => index[id].includes(term));
      article.hidden = !visible;
      if (visible) matches += 1;
    });

    status.textContent = `${matches} ${matches === 1 ? 'article' : 'articles'}`;
    empty.hidden = matches !== 0;
    filters.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.topic === topic)));
  }

  function readUrl() {
    const params = new URLSearchParams(location.search);
    search.value = params.get('q') || '';
    const requestedTopic = params.get('topic') || '';
    topic = filters.some(button => button.dataset.topic === requestedTopic) ? requestedTopic : '';
    render();
  }

  function writeUrl() {
    const url = new URL(location.href);
    const query = search.value.trim();
    if (query) url.searchParams.set('q', query);
    else url.searchParams.delete('q');
    if (topic) url.searchParams.set('topic', topic);
    else url.searchParams.delete('topic');

    if (url.href !== location.href) {
      try {
        history.replaceState(null, '', url);
      } catch (error) {
        // Browsers can restrict history updates on locally opened files.
        if (location.protocol !== 'file:') throw error;
      }
    }
  }

  controls.hidden = false;
  readUrl();
  window.addEventListener('popstate', readUrl);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    render();
    writeUrl();
  });
  search.addEventListener('input', () => {
    render();
    writeUrl();
  });
  filters.forEach(button => button.addEventListener('click', () => {
    topic = button.dataset.topic;
    render();
    writeUrl();
  }));
}
