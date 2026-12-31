// Offline shell and the "new version available" prompt.
export function registerUpdates() {
  if (!('serviceWorker' in navigator)) return;
  let accepted = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (accepted) location.reload(); });

  function prompt(worker) {
    if (document.querySelector('.update')) return;
    const bar = document.createElement('div');
    bar.className = 'update';
    bar.innerHTML = '<span>في نسخة جديدة من البرنامج</span><button>تحديث</button>';
    bar.querySelector('button').onclick = () => { accepted = true; worker.postMessage('update'); };
    document.body.append(bar);
  }

  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
    if (reg.waiting && navigator.serviceWorker.controller) prompt(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const worker = reg.installing;
      worker.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) prompt(worker);
      });
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) reg.update().catch(() => {});
    });
  }).catch(console.warn);
}
