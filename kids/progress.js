'use strict';

const arcadeRecords = (() => {
  const storageKey = 'space-navigators-arcade-times-v1';

  function read() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey)) || {};
      return new Map(Object.entries(saved).filter(([key, value]) =>
        /^(?:ascent|landing|rescue|rover|solar|relay):[0-2]$/.test(key)
        && Number.isFinite(value) && value > 0 && value <= 180));
    } catch {
      return new Map();
    }
  }

  function write(records) {
    try { localStorage.setItem(storageKey, JSON.stringify(Object.fromEntries(records))); } catch {}
  }

  return { read, write };
})();

if (document.querySelector('#mission-completions')) {
  window.addEventListener('pageshow', () => {
    const records = arcadeRecords.read();
    const cards = [...document.querySelectorAll('[data-arcade-launch]')];
    let total = 0;
    for (const card of cards) {
      const completed = [0, 1, 2].some(level => records.has(card.dataset.game + ':' + level));
      card.querySelector('.lab-game-complete').hidden = !completed;
      total += Number(completed);
    }
    const progress = document.querySelector('#mission-completions');
    progress.textContent = total + ' of ' + cards.length + ' missions completed';
    progress.hidden = false;
  });
}
