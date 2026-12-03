'use strict';

{
  const board = document.querySelector('#home-launch-board');
  const launchData = window.SpaceLaunchSchedule;
  if (board && launchData) {
    const details = board.querySelector('.home-launch-details');
    const name = board.querySelector('#home-launch-name');
    const time = board.querySelector('#home-launch-time');
    const date = new Intl.DateTimeFormat('en-GB', {
      day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
      hourCycle: 'h23', timeZone: 'UTC',
    });
    const cacheLimit = 48 * 60 * launchData.minute;
    let edition = launchData.saved();
    let lastAttempt = 0;
    let inView = false;
    let timer;

    function renderLaunch(now) {
      const recent = now - Date.parse(edition.at) < cacheLimit;
      const launch = recent && launchData.upcoming(edition, now).find(row => launchData.canCount(row, now));
      details.hidden = !launch;
      if (launch) {
        name.textContent = launch.title;
        time.dateTime = new Date(launch.net).toISOString();
        time.textContent = date.format(launch.net) + ' UTC' + (launch.status === 8 ? ' · provisional' : '');
      }
    }

    async function refreshLaunch() {
      const now = Date.now();
      const cached = launchData.saved();
      if (cached.at && (!edition.at || Date.parse(cached.at) > Date.parse(edition.at))) edition = cached;
      renderLaunch(now);
      const lastRefresh = Math.max(lastAttempt, Date.parse(edition.at) || 0);
      if (now - lastRefresh < launchData.refreshEvery) return;
      lastAttempt = now;
      try {
        edition = await launchData.load();
        renderLaunch(Date.now());
      } catch {
        // Keep the last usable schedule while the launch feed is unavailable.
      }
    }

    function watchLaunch() {
      clearInterval(timer);
      if (!document.hidden && inView) {
        refreshLaunch();
        timer = setInterval(refreshLaunch, launchData.minute);
      }
    }
    document.addEventListener('visibilitychange', watchLaunch);
    if ('IntersectionObserver' in window) {
      const observer = new IntersectionObserver(([entry]) => {
        inView = entry.isIntersecting;
        watchLaunch();
      }, { rootMargin: '160px' });
      observer.observe(board);
    } else {
      inView = true;
      watchLaunch();
    }
  }
}
