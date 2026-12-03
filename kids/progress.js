'use strict';

const arcadeCampaign = {
  ascent: ['Cadet', 'Flight crew', 'Commander', 'Moving gates', 'Long climb', 'Glide windows'],
  landing: ['Cadet', 'Flight crew', 'Commander', 'Sideways approach', 'Thruster imbalance', 'Fuel reserve'],
  rescue: ['Cadet', 'Flight crew', 'Commander', 'Beacon sweep', 'Drifting dock', 'Debris field'],
  rover: ['Cadet', 'Flight crew', 'Commander', 'Crater traverse', 'Far-side survey', 'Return reserve'],
  solar: ['Cadet', 'Flight crew', 'Commander', 'Short passes', 'Alternating orbits', 'Eclipse reserve'],
  relay: ['Cadet', 'Flight crew', 'Commander', 'Shadow barriers', 'Receiver chain', 'Unassisted relay'],
};

const arcadeRecords = (() => {
  const storageKey = 'space-navigators-arcade-times-v1';

  function read() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey)) || {};
      return new Map(Object.entries(saved).filter(([key, value]) => {
        const [game, level] = key.split(':');
        return Object.hasOwn(arcadeCampaign, game) && /^\d+$/.test(level)
          && Number(level) < arcadeCampaign[game].length && key === game + ':' + Number(level)
          && Number.isFinite(value) && value > 0 && value <= 180;
      }));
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
    let completed = 0;
    let available = 0;
    for (const card of cards) {
      const game = card.dataset.game;
      const levels = arcadeCampaign[game].length;
      const cleared = arcadeCampaign[game].filter((_, level) => records.has(game + ':' + level)).length;
      const badge = card.querySelector('.lab-game-complete');
      badge.textContent = cleared ? cleared + '/' + levels + ' complete' : levels + ' levels';
      badge.dataset.complete = String(cleared === levels);
      card.setAttribute('aria-describedby', game + '-description ' + badge.id);
      completed += cleared;
      available += levels;
    }
    const progress = document.querySelector('#mission-completions');
    progress.textContent = completed + ' of ' + available + ' levels completed';
    progress.hidden = false;
  });
}
