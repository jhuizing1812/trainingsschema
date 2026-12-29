/* Zonder verbinding de app toch kunnen openen, bijvoorbeeld in de sportschool.
   Met verbinding komt alles van het net, zodat de versiecontrole in app.js blijft werken en niemand op een oude versie
   blijft hangen. Wat binnenkomt wordt bewaard; alleen als het net niet antwoordt komt de bewaarde kopie.
   Alleen de bestanden van de app zelf: de gegevens van intervals.icu gaan hier niet doorheen. */
var KAST = 'so-app-1';
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (ev) {
  ev.waitUntil(caches.keys().then(function (namen) {
    return Promise.all(namen.filter(function (n) { return n !== KAST; }).map(function (n) { return caches.delete(n); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (ev) {
  var vraag = ev.request, url = new URL(vraag.url);
  if (vraag.method !== 'GET' || url.origin !== self.location.origin) return;
  ev.respondWith(fetch(vraag).then(function (antwoord) {
    // de versiecontrole vraagt index.html?nu=<tijd>: elke keer een nieuw adres, dat hoeft niet bewaard
    if (antwoord && antwoord.ok && !url.searchParams.has('nu')) { var kopie = antwoord.clone(); caches.open(KAST).then(function (kast) { kast.put(vraag, kopie); }); }
    return antwoord;
  }, function () {
    // geen verbinding: de bewaarde kopie, desnoods zonder het stuk achter het vraagteken (de versiecontrole vraagt index.html?nu=...)
    return caches.match(vraag).then(function (hit) { return hit || caches.match(vraag, { ignoreSearch: true }); })
      .then(function (hit) { if (hit) return hit; throw new Error('geen verbinding'); });
  }));
});
