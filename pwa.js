// Turns on offline play for the home page and shows whether the games are saved yet.
(() => {
  if (!('serviceWorker' in navigator)) return;

  const status = document.createElement('div');
  status.setAttribute('role', 'status');
  status.style.marginTop = '8px';
  document.querySelector('footer')?.append(status);
  const say = text => { status.textContent = text; };

  const save = async () => {
    if (!navigator.onLine) return say('You’re offline. Saved games still work.');
    say('Saving games for offline play…');
    const reg = await navigator.serviceWorker.ready;
    reg.active.postMessage('save-all');
  };

  navigator.serviceWorker.addEventListener('message', ({ data }) => {
    if (data?.type !== 'save-all-done') return;
    if (data.total > 0 && data.saved === data.total) say(`✓ All ${data.total} games are saved for offline play.`);
    else if (!navigator.onLine) say('You’re offline. Saved games still work.');
    else if (data.total < 1) say('Couldn’t reach AI-CADE’s website. Saved games still work.');
    else say(`${data.saved} of ${data.total} games are saved for offline play. Reopen AI-CADE to save the rest.`);
  });

  // updateViaCache: always check the server for a newer sw.js.
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
    .then(save)
    .catch(err => { console.warn('Offline play is unavailable', err); say(''); });
  addEventListener('online', save);
  addEventListener('offline', () => say('You’re offline. Saved games still work.'));
  if (matchMedia('(display-mode: standalone)').matches) navigator.storage?.persist?.();
})();
