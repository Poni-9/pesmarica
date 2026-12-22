// Kolo pesmi se je preselilo na /kolo/; ta service worker se samo odstrani.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.registration.unregister()));
