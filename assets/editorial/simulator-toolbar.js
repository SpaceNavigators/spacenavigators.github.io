(() => {
  const button = document.querySelector('.sn-sim-fullscreen');
  const workspace = document.documentElement;
  if (!button || !document.fullscreenEnabled || typeof workspace.requestFullscreen !== 'function') return;

  const label = button.querySelector('.sn-sim-fullscreen-label');
  const status = document.querySelector('.sn-sim-toolbar-status');

  function updateFullscreenControl() {
    const active = document.fullscreenElement === workspace;
    label.textContent = active ? 'Exit full screen' : 'Full screen';
    status.hidden = true;
  }

  button.addEventListener('keydown', (event) => {
    if (event.key === ' ' || event.key === 'Enter') event.stopPropagation();
  });

  button.addEventListener('click', async () => {
    status.hidden = true;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await workspace.requestFullscreen();
    } catch {
      status.textContent = 'Full screen is unavailable in this window.';
      status.hidden = false;
    }
  });

  document.addEventListener('fullscreenchange', updateFullscreenControl);
  updateFullscreenControl();
  button.hidden = false;
})();
