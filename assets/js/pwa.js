/* ==========================================================================
   pwa.js — Phase 7: install the app, keep it working offline.

   Three jobs:
     1. Register sw.js (skipped on file:// and on browsers without support).
     2. Show an "Install" item in the options menu when the browser offers one,
        and hide it again once installed.
     3. Tell the user, in the status pill, when a new version is waiting — and
        let them apply it.

   The service worker is deliberately quiet: it never shows its own UI, and a
   failed registration is a console warning, not a broken page. The atlas works
   without any of this.
   ========================================================================== */

import { app, setStatus } from './state.js';

let deferredPrompt = null;
let registration = null;

function canRegister() {
  return 'serviceWorker' in navigator && /^https?:$/.test(location.protocol);
}

async function register() {
  if (!canRegister()) return null;
  try {
    registration = await navigator.serviceWorker.register('./sw.js', { scope: './' });

    /* a worker that has installed and is waiting means a new version is ready */
    registration.addEventListener('updatefound', () => {
      const installing = registration.installing;
      if (!installing) return;
      installing.addEventListener('statechange', () => {
        if (installing.state === 'installed' && navigator.serviceWorker.controller) {
          showUpdateBar();
        }
      });
    });
    return registration;
  } catch (err) {
    console.warn('Service worker registration failed:', err);
    return null;
  }
}

function showUpdateBar() {
  const bar = document.getElementById('update-bar');
  if (!bar) return;
  bar.hidden = false;
  bar.querySelector('[data-update-apply]')?.addEventListener('click', () => {
    if (registration && registration.waiting) registration.waiting.postMessage('SKIP_WAITING');
    bar.hidden = true;
  });
  bar.querySelector('[data-update-dismiss]')?.addEventListener('click', () => { bar.hidden = true; });
}

function wireInstallButton() {
  const btn = document.getElementById('opt-install');
  if (!btn) return;

  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  if (standalone) { btn.hidden = true; return; }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    btn.hidden = false;
  });

  btn.addEventListener('click', async (e) => {
    e.stopPropagation();
    if (app.hooks.closeMenu) app.hooks.closeMenu();
    if (!deferredPrompt) {
      setStatus('Use your browser menu → “Add to Home screen” to install.');
      setTimeout(() => setStatus(''), 3600);
      return;
    }
    deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice.catch(() => null);
    deferredPrompt = null;
    btn.hidden = true;
    setStatus(choice && choice.outcome === 'accepted' ? 'Installed. It opens offline from now on.' : 'Install dismissed.');
    setTimeout(() => setStatus(''), 3200);
  });

  window.addEventListener('appinstalled', () => {
    btn.hidden = true;
    deferredPrompt = null;
    setStatus('Installed.');
    setTimeout(() => setStatus(''), 2600);
  });
}

/* Ask the worker to cache the layers the user actually turned on, so the next
   offline session has them. Called from app.js when a layer is enabled. */
export function rememberLayer(file) {
  if (!registration || !registration.active || !file) return;
  registration.active.postMessage({ type: 'CACHE_DATA', url: file });
}

export function initPWA() {
  wireInstallButton();
  register();

  /* a reload after SKIP_WAITING should pick up the new cache */
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      const bar = document.getElementById('update-bar');
      if (bar) bar.hidden = true;
    });
  }
}
