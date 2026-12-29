/* App: vult de schermen en reageert op wat de sporter doet.
   De rekenregels staan in motor.js, het ophalen en wegschrijven in bron.js. */
(function () {
  'use strict';
  var M = window.Motor, B = window.Bron, N = M.AANTAL_WEKEN; // N = aantal weken van het seizoen
  var S = { bron: null, vandaag: null, naam: '', act: [], wel: {}, agenda: [], geladen: false, weekZicht: null, open: {}, wijzigCheckin: false, van: null, tot: null };
  var OPSLAG_SLEUTEL = 'so-sleutel', OPSLAG_AFGEWEZEN = 'so-afgewezen', OPSLAG_NAAM = 'so-naam', OPSLAG_KOPIE = 'so-laatst', OPSLAG_MEEKIJKEN = 'so-meekijken';
  var BLADEN = ['vandaag', 'week', 'seizoen', 'kracht', 'vorm', 'waarom', 'instellingen'];
  var MAAND_LANG = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
  var VELDEN = [
    ['vermoeidheid', 'Hoe moe ben je?', ['Fris', 'Normaal', 'Moe', 'Uitgeput']],
    ['spierpijn', 'Spierpijn?', ['Geen', 'Een beetje', 'Flink', 'Heel erg']],
    ['slaap', 'Hoe heb je geslapen?', ['Heel goed', 'Goed', 'Matig', 'Slecht']]
  ];
  // Stemming en zin in trainen worden niet meer gevraagd. Wat er eerder is ingevuld blijft bij intervals.icu staan en telt voor die dagen nog mee.

  // ---------- kleine hulpjes ----------
  function h(tag, attrs, kids) {
    var e = document.createElement(tag), k;
    for (k in (attrs || {})) {
      var v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k.indexOf('on') === 0) e.addEventListener(k.slice(2), v);
      else if (k === 'style') e.style.cssText = v;
      else e.setAttribute(k, v === true ? '' : v);
    }
    voegToe(e, kids);
    return e;
  }
  function voegToe(e, kids) {
    if (kids == null || kids === false) return;
    if (Array.isArray(kids)) return kids.forEach(function (x) { voegToe(e, x); });
    e.appendChild(typeof kids === 'object' ? kids : document.createTextNode(String(kids)));
  }
  var NS = 'http://www.w3.org/2000/svg';
  function sv(tag, attrs, tekst) {
    var e = document.createElementNS(NS, tag);
    for (var k in (attrs || {})) {
      if ((k === 'fill' || k === 'stroke') && String(attrs[k]).indexOf('var(') === 0) e.style[k] = attrs[k];
      else e.setAttribute(k, attrs[k]);
    }
    if (tekst != null) e.textContent = tekst;
    return e;
  }
  function $(id) { return document.getElementById(id); }
  function lees(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } }
  function schrijf(k, v) { try { if (v == null) window.localStorage.removeItem(k); else window.localStorage.setItem(k, v); } catch (e) { /* zonder opslag werkt de rest ook */ } }
  function komma(x) { return String(Math.round(x * 10) / 10).replace('.', ','); }
  function datumLang(iso) { var d = M.naarDatum(iso); return M.DAGEN[M.dagVanWeek(iso)] + ' ' + d.getDate() + ' ' + MAAND_LANG[d.getMonth()]; }
  var berichtTimer = null;
  function bericht(tekst) {
    var b = $('bericht'); b.textContent = tekst; b.classList.add('aan');
    clearTimeout(berichtTimer); berichtTimer = setTimeout(function () { b.classList.remove('aan'); }, 3200);
  }
  /* Een knop die iets wegschrijft: uit tijdens het werk, foutmelding eronder, invoer blijft staan. */
  function doe(knop, werk, foutPlek) {
    var tekst = knop.textContent;
    knop.disabled = true; knop.textContent = 'Bezig…';
    if (foutPlek) foutPlek.textContent = '';
    return Promise.resolve().then(werk).then(function (x) { return x; }, function (e) {
      knop.disabled = false; knop.textContent = tekst;
      if (foutPlek) foutPlek.textContent = (e && e.message) || 'Dat lukte niet. Probeer het opnieuw.';
      else bericht((e && e.message) || 'Dat lukte niet.');
      throw e;
    });
  }

  // ---------- versie ----------
  /* Het nummer achter ?v= in de scripttag is de versie van de app; bij elke publicatie gaat het één omhoog.
     De app vergelijkt het met wat er live staat. Is dat nieuwer, dan laadt de pagina opnieuw.
     Een telefoon houdt een app op het beginscherm soms dagen in het geheugen: zonder deze controle blijft dan de oude versie draaien. */
  var VERSIE = +((((document.currentScript || {}).src || '').match(/[?&]v=(\d+)/) || [0, 0])[1]);
  var OPSLAG_HERLADEN = 'so-herladen';
  function liveVersie() {
    var vraag = fetch('index.html?nu=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.text() : ''; })
      .then(function (t) { var m = t.match(/app\.js\?v=(\d+)/); return m ? +m[1] : 0; }, function () { return 0; });
    // geen antwoord binnen vier seconden: verder met de versie die er is
    return Promise.race([vraag, new Promise(function (klaar) { setTimeout(function () { klaar(0); }, 4000); })]);
  }
  function toonOud(live) {
    var o = $('oud'); if (!o) return;
    o.hidden = false; o.textContent = '';
    voegToe(o, [h('strong', null, 'Er is een nieuwere versie van de app. '), 'Je gebruikt versie ' + VERSIE + ', versie ' + live + ' staat klaar. Sluit de app helemaal af en open hem opnieuw. ',
      h('button', { class: 'tekstknop', onclick: function () { window.location.reload(); } }, 'Nu vernieuwen')]);
  }
  /* Geeft true als de pagina opnieuw laadt. Herladen gebeurt één keer per nieuwe versie; helpt dat niet, dan komt er een melding. */
  var eersteControle = Promise.resolve(false); // de versiecontrole bij het openen; daarna wordt pas iets weggeschreven
  function controleerVersie() {
    if (!VERSIE) return Promise.resolve(false);
    return liveVersie().then(function (live) {
      if (live <= VERSIE) return false;
      var geprobeerd = null;
      try { geprobeerd = window.sessionStorage.getItem(OPSLAG_HERLADEN); } catch (e) { geprobeerd = String(live); }
      if (geprobeerd === String(live)) { toonOud(live); return false; }
      try { window.sessionStorage.setItem(OPSLAG_HERLADEN, String(live)); } catch (e) { toonOud(live); return false; }
      window.location.reload();
      return true;
    });
  }

  // ---------- gegevens ----------
  /* Meekijken (Instellingen, bij het koppelen): dezelfde schermen als de sporter, maar dit toestel schrijft niets weg
     en zet geen week in de agenda. De bron weigert elke schrijfactie; zie bron.js. */
  function start() {
    var sleutel = lees(OPSLAG_SLEUTEL);
    S.meekijken = lees(OPSLAG_MEEKIJKEN) === '1';
    S.bron = sleutel ? new B.IntervalsBron(sleutel, { alleenLezen: S.meekijken }) : new B.VoorbeeldBron();
    if (S.meekijken) S.bron = B.alleenLezen(S.bron); else if (S.bron.soort === 'intervals') houdKopieBij(S.bron);
    return laad();
  }
  function laad() {
    S.geladen = false; S.schuifMee = null; S.vandaag = S.bron.vandaag();
    var beurt = S.laadBeurt = (S.laadBeurt || 0) + 1, bron = S.bron; // een later begonnen ophaalronde gaat voor: een oud antwoord mag de nieuwe gegevens niet vervangen
    var verlopen = function () { return beurt !== S.laadBeurt || bron !== S.bron; };
    // alles vanaf zes weken voor het schema, zodat het seizoensoverzicht ook in juli nog laat zien wat er in december is gedaan
    var vroeg = M.plusDagen(M.SEIZOEN.start, -42), kort = M.plusDagen(S.vandaag, -77);
    S.van = vroeg < kort ? vroeg : kort; S.tot = M.plusDagen(S.vandaag, 28);
    $('laden').hidden = false; $('storing').hidden = true;
    BLADEN.forEach(function (b) { $('blad-' + b).classList.remove('aan'); });
    return Promise.all([S.bron.sporter(), S.bron.activiteiten(S.van, S.vandaag), S.bron.welzijn(S.van, S.vandaag), S.bron.agenda(M.weekStart(Math.max(1, M.weekNummer(S.van))), S.tot)])
      .then(function (r) {
        if (verlopen()) return;
        vul(r); bewaarKopie(r);
        S.geladen = true; S.zonderNet = false; S.weekZicht = null; $('laden').hidden = true; teken();
        // eerst dubbele afspraken weg, en pas schrijven als vaststaat dat de pagina niet herlaadt voor een nieuwe versie
        ruimDubbelOp().then(function () { return eersteControle; }).then(function (herlaadt) { if (!herlaadt && !verlopen()) autoWeek(); }, function () { if (!verlopen()) autoWeek(); });
      }, function (e) {
        if (verlopen()) return;
        $('laden').hidden = true;
        // Geen verbinding (in de sportschool, onderweg): dan de gegevens van de laatste keer, om te lezen. Opslaan lukt pas weer met verbinding.
        // Ook als intervals.icu zelf even niet meewerkt (storing, te druk): liever de trainingen van de laatste keer dan een leeg scherm.
        var kopie = e && (e.code === 'verbinding' || e.code === 'server' || e.code === 'druk') ? leesKopie() : null;
        if (kopie) {
          vul(kopie.r); S.geladen = true; S.zonderNet = true; S.weekZicht = null; teken();
          var geen = $('storing'); geen.hidden = false; geen.textContent = '';
          voegToe(geen, [h('strong', null, e.code === 'verbinding' ? 'Geen verbinding. ' : 'intervals.icu is niet bereikbaar. '), 'Je ziet de gegevens van ' + kopie.wanneer + '. Opslaan lukt pas weer met verbinding. ', h('button', { class: 'tekstknop', onclick: laad }, 'Opnieuw proberen')]);
          return;
        }
        var st = $('storing'); st.hidden = false; st.textContent = '';
        voegToe(st, [h('strong', null, 'De gegevens konden niet worden opgehaald. '), (e && e.message) || '', ' ',
          h('button', { class: 'tekstknop', onclick: laad }, 'Opnieuw proberen'), ' ',
          e && e.code === 'sleutel' ? h('a', { href: '#instellingen', class: 'tekstknop', onclick: function () { st.hidden = true; toonBlad(); } }, 'Naar de koppeling') : null]);
        if (e && e.code === 'sleutel') { S.geladen = false; tekenInstellingen(); }
      });
  }
  function vul(r) {
    S.profielNaam = r[0].naam || ''; S.zones = r[0].zones || {}; S.naam = lees(OPSLAG_NAAM) || S.profielNaam; S.act = r[1]; S.wel = {}; r[2].forEach(function (w) { S.wel[w.datum] = w; }); S.agenda = r[3];
    zetMaten();
  }
  /* Het drempeltempo en het drempelvermogen uit haar laatste tests: daarmee rekent de motor de richttempo's en het richtvermogen uit. */
  function zetMaten() {
    var lt = laatsteTest('loop'), ft = laatsteTest('fiets');
    M.zetMaten({ tempo: lt ? lt.uitslag.drempelTempoSec : null, vermogen: ft ? ft.uitslag.drempelVermogen : null });
  }
  /* De laatst opgehaalde gegevens blijven op het apparaat staan, zodat de app zonder verbinding de trainingen nog kan tonen. */
  function bewaarKopie(r) {
    if (S.bron.soort !== 'intervals') return;
    var nu = new Date(), tijd = (nu.getHours() < 10 ? '0' : '') + nu.getHours() + ':' + (nu.getMinutes() < 10 ? '0' : '') + nu.getMinutes();
    try { schrijf(OPSLAG_KOPIE, JSON.stringify({ wanneer: datumLang(M.naarIso(nu)) + ', ' + tijd, r: r })); } catch (e) { /* te groot of geen opslag: dan zonder kopie */ }
  }
  /* Wat ze tijdens het gebruik verandert (een training verplaatst, ingevuld hoe ze zich voelt) moet ook in die kopie
     komen: anders ziet ze zonder verbinding de stand van het moment van openen. Elke geslaagde schrijfactie werkt de kopie
     kort daarna bij, als het scherm de wijziging heeft verwerkt. */
  var kopieKlok = 0;
  function houdKopieBij(bron) {
    B.SCHRIJVERS.forEach(function (m) {
      var echt = bron[m];
      bron[m] = function () {
        return echt.apply(bron, arguments).then(function (x) {
          clearTimeout(kopieKlok);
          kopieKlok = setTimeout(function () {
            if (S.bron !== bron || !S.geladen || S.zonderNet) return; // ontkoppeld of opnieuw gestart: niets van het oude account bewaren
            bewaarKopie([{ naam: S.profielNaam, zones: S.zones }, S.act, Object.keys(S.wel).map(function (d) { return S.wel[d]; }), S.agenda]);
          }, 1500);
          return x;
        });
      };
    });
    return bron;
  }
  function leesKopie() {
    if (S.bron.soort !== 'intervals') return null;
    try { var k = JSON.parse(lees(OPSLAG_KOPIE)); return k && k.r && k.r.length === 4 && k.wanneer ? k : null; } catch (e) { return null; }
  }
  function leegDag(datum) { return { datum: datum, hrv: null, rustHr: null, slaapUren: null, vermoeidheid: null, spierpijn: null, stemming: null, motivatie: null, slaap: null, notitie: '', eigen: {} }; }
  /* Iets aan een dag veranderen. Leest eerst wat er nu bij intervals.icu staat en past alleen dat ene aan,
     zodat wat ze op een ander apparaat invulde blijft staan. Pas na een geslaagde opslag verandert het scherm. */
  function wijzigDag(datum, pasAan) {
    return S.bron.welzijn(datum, datum).then(function (lijst) {
      var d = (lijst || []).filter(function (x) { return x.datum === datum; })[0] || leegDag(datum);
      d.eigen = d.eigen || {};
      pasAan(d);
      return S.bron.schrijfWelzijn(datum, d).then(function () { S.wel[datum] = d; return d; });
    });
  }
  function huidigeWeek() { return M.weekNummer(S.vandaag); }
  /* Wat bij haar account hoort en op elk apparaat hetzelfde moet zijn (vrije dagen, welke week hoe is goedgekeurd)
     staat bij één vaste dag in het verleden: zes weken voor het schema begint. */
  function instelDatum() { return M.plusDagen(M.SEIZOEN.start, -42); }
  function instellingen() { return ((S.wel[instelDatum()] || {}).eigen) || {}; }
  function vrijeDagen() { return M.schoonVrij(instellingen().v); }
  function isVrij(dagNr) { return vrijeDagen().indexOf(dagNr) >= 0; }
  function Hoofd(x) { return x.charAt(0).toUpperCase() + x.slice(1); }
  function naarVrijeDagen() {
    return h('a', { href: '#instellingen', class: 'tekstknop', style: 'padding:0;display:inline-block;margin-top:6px', onclick: function (ev) {
      ev.preventDefault(); location.hash = '#instellingen';
      setTimeout(function () { var k = $('vrije-dagen'); if (k) k.scrollIntoView({ block: 'start' }); }, 80);
    } }, 'Vrije dagen aanpassen');
  }
  /* Na een andere keuze van vrije dagen: welke trainingen die al in de agenda staan horen nu op een andere dag?
     In de week die loopt alleen wat op een vrije dag staat; in latere weken de hele indeling. */
  function meeschuiven(vrij) {
    var uit = { schuif: [], blijft: 0 }, nuW = Math.max(1, huidigeWeek());
    for (var w = nuW; w <= N; w++) (function (w) {
      var week = sessiesVanWeek(w); if (!week.length) return;
      var k = koppel(week), doel = {};
      M.maakWeek(w, { vrij: vrij }).forEach(function (s) { doel[s.sleutel] = s.datum; });
      week.forEach(function (s) {
        var st = statusVan(s, k), naar = doel[s.sleutel], opVrij = vrij.indexOf(M.dagVanWeek(s.datum)) >= 0;
        if ((st !== 'vandaag' && st !== 'komt') || s.sport === 'wedstrijd' || !naar || naar === s.datum) return;
        if (w === nuW && !opVrij) return;
        if (naar < S.vandaag) { if (opVrij) uit.blijft++; return; }
        uit.schuif.push({ s: s, naar: naar, week: week });
      });
    })(w);
    return uit;
  }
  /* Welke varianten ze zelf koos voor de krachttrainingen van week w: {a: {plek: naam}, b: {...}}. Staat bij de maandag van die week. */
  function keuzesVan(w) { var d = S.wel[M.weekStart(w)]; return (d && d.eigen && d.eigen.k) || {}; }
  function zetKeuze(w, welke, plek, naam) {
    var ma = M.weekStart(w), p = M.PLEKKEN[welke].filter(function (x) { return x.plek === plek; })[0];
    return wijzigDag(ma, function (d) {
      d.eigen.k = d.eigen.k || {}; d.eigen.k[welke] = d.eigen.k[welke] || {};
      if (naam === M.variantVan(p, w)) delete d.eigen.k[welke][plek]; else d.eigen.k[welke][plek] = naam;
    }).then(function () {
      var week = sessiesVanWeek(w), s = week.filter(function (x) { return x.kracht === welke && !x.licht; })[0];
      return s && s.afspraakId ? schrijfSessie(s, week) : null; // de tekst in de agenda en op het horloge gaat mee
    }).then(function () { bericht(naam + ' staat erin voor deze week'); teken(); });
  }
  function sessiesVanWeek(w) {
    var volgorde = {}; M.maakWeek(w).forEach(function (s, i) { volgorde[s.sleutel] = i; });
    var uit = [], gezien = {};
    S.agenda.forEach(function (a) {
      var m = a.naam.match(/^so-w(\d+)-(.+)$/);
      if (!m || +m[1] !== w || gezien[a.naam] || a.datum < M.weekStart(w) || a.datum > M.plusDagen(M.weekStart(w), 6)) return;
      gezien[a.naam] = 1;
      var s = M.bouwSessie(m[2], w, { datum: a.datum, minuten: a.minuten || undefined, soort: a.soort || undefined, kracht: keuzesVan(w) });
      if (s) { s.afspraakId = a.afspraakId; uit.push(s); }
    });
    uit.sort(function (a, b) { return a.datum < b.datum ? -1 : a.datum > b.datum ? 1 : (volgorde[a.sleutel] || 0) - (volgorde[b.sleutel] || 0); });
    return uit;
  }
  /* Welke gedane training hoort bij welke geplande: zelfde dag, zelfde sport. */
  function koppel(sessies) {
    var gebruikt = {}, uit = {};
    sessies.forEach(function (s) {
      var beste = null;
      S.act.forEach(function (a) { if (!gebruikt[a.id] && a.datum === s.datum && a.sport === s.sport && (!beste || a.minuten > beste.minuten)) beste = a; });
      if (beste) { gebruikt[beste.id] = 1; uit[s.id] = beste; }
    });
    return uit;
  }
  function logVan(s) { var l = ((S.wel[s.datum] || {}).eigen || {}).l || {}; var x = l[s.id]; return x ? { status: x[0], rpe: x[1] || null, minuten: x[2] || null } : null; }
  /* gedaan | ingekort | gemist | open (voorbij, nog niets bekend) | vandaag | komt */
  function statusVan(s, koppeling) {
    var l = logVan(s), a = koppeling[s.id];
    if (l) return l.status === 'n' ? 'gemist' : l.status === 'i' ? 'ingekort' : 'gedaan';
    if (a) return a.minuten && a.minuten < s.minuten * 0.75 ? 'ingekort' : 'gedaan';
    return s.datum < S.vandaag ? 'open' : s.datum === S.vandaag ? 'vandaag' : 'komt';
  }
  function gedaneMinuten(s, koppeling) {
    var l = logVan(s), a = koppeling[s.id];
    if (l && l.status === 'n') return 0;
    if (a && a.minuten) return a.minuten;
    if (l) return l.minuten || (l.status === 'i' ? Math.round(s.minuten * 0.6) : s.minuten);
    return 0;
  }
  function checkinVan(datum) {
    var d = S.wel[datum];
    if (!d || !d.vermoeidheid) return null;
    return { vermoeidheid: d.vermoeidheid, spierpijn: d.spierpijn || 1, stemming: d.stemming || 2, motivatie: d.motivatie || 2, slaap: d.slaap || 2, pijn: (d.eigen || {}).p || 0, ziek: (d.eigen || {}).z || 0 };
  }
  function logsVanLaatsteWeken() {
    var uit = [], w = huidigeWeek();
    [w - 1, w].forEach(function (k) {
      if (k < 1) return;
      var week = sessiesVanWeek(k), kp = koppel(week);
      week.forEach(function (s) {
        // wat ze in de app invulde telt; vulde ze niets in, dan het cijfer dat via het horloge bij de training binnenkwam
        var l = logVan(s), a = kp[s.id], rpe = l ? l.rpe : (a && a.rpe ? a.rpe : null);
        if (rpe) uit.push({ datum: s.datum, rpe: rpe, verwacht: s.rpe });
      });
    });
    return uit;
  }
  /* Gepland en gedaan per week, ook voor de weken voor het schema begon (dan alleen gedaan). */
  function weekCijfers(w) {
    var ma = M.weekStart(w), zo = M.plusDagen(ma, 6), sessies = w >= 1 ? sessiesVanWeek(w) : [];
    var gepland = sessies.length ? M.weekTotaal(sessies).alles : null, logs = {};
    sessies.forEach(function (s) { var l = logVan(s); if (l) logs[s.id] = l; });
    // per training: de meting van het horloge, anders wat ze zelf afvinkte
    var t = M.telWeek(sessies, S.act.filter(function (a) { return a.datum >= ma && a.datum <= zo; }), logs);
    return { w: w, gepland: gepland, gedaan: zo < S.van ? null : t.gedaan, perSport: t.perSport, kaal: t.kaal, sessies: sessies };
  }
  /* De langste loop in de 30 dagen voor week w, in minuten: wat ze echt liep, plus wat er tot die week nog aan lopen gepland staat.
     null = er zijn nog geen trainingen bekend; dan rekent de motor met het plan. */
  function langsteLoopVoor(w) {
    var ma = M.weekStart(w), van = M.plusDagen(ma, -30), bekend = false, langste = 0;
    S.act.forEach(function (a) { if (a.kaal) return; bekend = true; if (a.sport === 'loop' && a.datum >= van && a.datum < ma && a.minuten > langste) langste = a.minuten; });
    for (var k = Math.max(1, huidigeWeek()); k < w; k++) sessiesVanWeek(k).forEach(function (s) {
      if (s.sport === 'loop' && s.datum >= S.vandaag && s.datum >= van) { bekend = true; if (s.minuten > langste) langste = s.minuten; }
    });
    return bekend ? langste : null;
  }
  /* Hoe vaak de lange rit en de lange loop direct voor week w achter elkaar niet doorgingen. Alleen trainingen die al voorbij zijn
     tellen, en een rit of loop van ruim de helft van de lengte op een andere dag in die week telt als gedaan. */
  function langGemistVoor(w) {
    var uit = { fiets: 0, loop: 0 };
    ['fiets', 'loop'].forEach(function (sp) {
      for (var k = w - 1; k >= Math.max(1, w - 4); k--) {
        var week = sessiesVanWeek(k), kp = koppel(week), lang = week.filter(function (s) { return s.sport === sp && s.soort === 'lang'; })[0];
        if (!lang || lang.datum >= S.vandaag) continue; // niet gepland, vervallen of nog te doen
        var st = statusVan(lang, kp), ma = M.weekStart(k), zo = M.plusDagen(ma, 6);
        var elders = S.act.some(function (a) { return a.sport === sp && a.datum >= ma && a.datum <= zo && a.minuten >= lang.minuten * 0.6; });
        if ((st === 'gemist' || st === 'open') && !elders) uit[sp]++; else break;
      }
    });
    return uit;
  }
  function weekVoorstel(w) {
    // de eerste training die bekend is: weken daarvoor zijn onbekend, niet "niets gedaan"
    var eerste = S.act.reduce(function (m, a) { return !a.kaal && (!m || a.datum < m) ? a.datum : m; }, null);
    var vorige = [w - 5, w - 4, w - 3, w - 2, w - 1].map(weekCijfers).filter(function (c) { return M.weekStart(c.w) <= S.vandaag; }).map(function (c) {
      var zo = M.plusDagen(M.weekStart(c.w), 6);
      if (zo >= S.vandaag) {
        // De week loopt nog: tel wat gedaan is plus wat er nog gepland staat. Zo is het voorstel op zondag en op maandag hetzelfde.
        // Stond er niets van de app in (de week voor de start, of een week die ze oversloeg), dan is er geen plan om bij op te tellen.
        // Op zondag is de week bijna om: dan telt wat ze deed, zodat het voorstel op zondag en op maandag hetzelfde is.
        if (!c.sessies.length) return M.dagVanWeek(S.vandaag) === 6 ? { w: c.w, gepland: c.gepland, gedaan: c.gedaan, loopt: true } : { w: c.w, gepland: null, gedaan: null };
        var k = koppel(c.sessies), rest = 0;
        c.sessies.forEach(function (s) { var st = statusVan(s, k); if (st === 'vandaag' || st === 'komt') rest += s.minuten; });
        return { w: c.w, gepland: c.gepland, gedaan: c.gedaan + rest, loopt: true };
      }
      if (!c.gedaan && (!eerste || eerste > zo)) return { w: c.w, gepland: c.gepland, gedaan: null }; // nog geen gegevens uit die tijd
      return c;
    });
    var moe = [];
    for (var t = 0; t < 7; t++) { var d = S.wel[M.plusDagen(S.vandaag, -t)]; if (d && d.vermoeidheid) moe.push(d.vermoeidheid); }
    var zwaar = logsVanLaatsteWeken().filter(function (l) { return M.dagenTussen(S.vandaag, l.datum) <= 7 && l.verwacht <= 4 && l.rpe >= 6; }).length;
    return M.stelWeekVoor({ w: w, vrij: vrijeDagen(), langsteLoop: langsteLoopVoor(w), langGemist: langGemistVoor(w), vorige: vorige, vermoeidheid7: moe.length >= 3 ? M.gemiddelde(moe) : null, zwaarGevoeld: zwaar });
  }

  // ---------- wegschrijven ----------
  function schrijfSessie(s, weekSessies) {
    return S.bron.schrijfTraining(s, M.uitleg(s, weekSessies), s.afspraakId).then(function (a) {
      var gevonden = false;
      S.agenda = S.agenda.map(function (x) { if (x.afspraakId === a.afspraakId) { gevonden = true; return a; } return x; });
      if (!gevonden) S.agenda.push(a);
      if (!a.soort) a.soort = s.soort;
      return a;
    });
  }
  function wisSessie(s) {
    return S.bron.wisTraining(s.afspraakId).then(function () { S.agenda = S.agenda.filter(function (x) { return x.afspraakId !== s.afspraakId; }); });
  }
  /* De week zoals hij is goedgekeurd: wk = {m: minuten, r: alles rustig, v: vrije dagen, l: langste loop van de 30 dagen ervoor}. */
  function weekVolgens(w, wk) { var k = { vrij: wk.v }; if (wk.m !== M.planMinuten(w)) k.minuten = wk.m; if (wk.r) k.rustig = true; if (wk.l != null) k.langsteLoop = wk.l; return M.maakWeek(w, k); }
  function goedgekeurd(w) { return (instellingen().w || {})[w] || null; }
  /* Een week in de agenda zetten. Eerst wordt vastgelegd wat er komt; valt het opslaan halverwege uit,
     dan weet de app wat er nog mist en kan ze de week afmaken. Dagen die al voorbij zijn blijven leeg. */
  function zetWeek(w, wk) {
    var ma = M.weekStart(w), zo = M.plusDagen(ma, 6);
    var loop = wk.l; wk = { m: wk.m, r: wk.r ? 1 : 0, v: wk.v || vrijeDagen() }; if (loop != null) wk.l = loop;
    var sessies = weekVolgens(w, wk), leg = function (af) { return wijzigDag(instelDatum(), function (d) { d.eigen.w = d.eigen.w || {}; var vast = { m: wk.m, r: wk.r, v: wk.v }; if (wk.l != null) vast.l = wk.l; if (af) vast.af = 1; d.eigen.w[w] = vast; }); };
    return leg(false)
      .then(function () { return S.bron.agenda(ma, zo); })
      .then(function (nu) {
        var voor = sessies.length ? sessies[0].id.slice(0, 7) : 'so-w', er = {}, keuzes = keuzesVan(w);
        S.agenda = S.agenda.filter(function (a) { return a.naam.indexOf(voor) !== 0; }).concat(nu.filter(function (a) { return a.naam.indexOf(voor) === 0; }));
        S.agenda.forEach(function (a) { er[a.naam] = 1; });
        var nog = sessies.filter(function (s) { return !er[s.id] && s.datum >= S.vandaag; });
        return naElkaar(nog, function (s) {
          return schrijfSessie(s.kracht ? M.bouwSessie(s.sleutel, w, { datum: s.datum, minuten: s.minuten, soort: s.soort, kracht: keuzes }) : s, sessies);
        });
      })
      .then(function () { return leg(true); });
  }
  /* Een week die het plan volgt zet de app zelf in de agenda, zodat hij vanzelf op het horloge komt: de week die loopt, en vanaf
     zondag ook de volgende. Wijkt het voorstel af (een kleinere stap, rustig beginnen, een lichtere week), dan kiest zij zelf onder Week.
     Een week die half is weggeschreven wordt afgemaakt. Lukt het niet, dan blijft de knop onder Week staan. */
  function autoWeek() {
    if (S.autoBezig || S.zonderNet || S.meekijken || !S.geladen) return;
    S.autoGeprobeerd = S.autoGeprobeerd || {};
    var nuW = huidigeWeek(), kandidaten = [];
    if (nuW >= 1 && nuW <= N) kandidaten.push(nuW);
    if (M.dagVanWeek(S.vandaag) === 6 && nuW + 1 >= 1 && nuW + 1 <= N) kandidaten.push(nuW + 1);
    var werk = null;
    kandidaten.some(function (k) {
      if (S.autoGeprobeerd[k]) return false;
      var staat = sessiesVanWeek(k), wk = goedgekeurd(k);
      if (wk && !wk.af) { werk = { w: k, wk: wk }; return true; }                       // onderbroken, ook voor de eerste training: afmaken
      if (staat.length || wk) return false;                                             // staat er al, of ze koos al
      var voorstel = weekVoorstel(k);
      if (voorstel.soort !== 'plan' || voorstel.teVeel || !voorstel.sessies.length) return false; // afwijkend: haar keuze
      // Scheelt de looplimiet een kwart of meer (er is van de laatste 30 dagen geen of bijna geen loop bekend), dan eerst laten zien:
      // dat kan ook een koppeling zijn die haar lopen niet doorgeeft.
      if (voorstel.loopKorter && voorstel.loopKorter.nu < voorstel.loopKorter.was * 0.75) return false;
      werk = { w: k, wk: { m: voorstel.minuten, r: voorstel.rustig, l: voorstel.langsteLoop } };
      return true;
    });
    if (!werk) return;
    S.autoGeprobeerd[werk.w] = 1; S.autoBezig = werk.w; tekenBehoudInvoer();
    zetWeek(werk.w, werk.wk).then(function () {
      S.autoBezig = null; bericht('Week ' + werk.w + ' staat in je agenda en gaat naar je horloge'); tekenBehoudInvoer(); autoWeek();
    }, function (e) {
      // Niet stil laten mislukken: zeggen wat er is, en bij de volgende keer ophalen opnieuw proberen.
      S.autoBezig = null; delete S.autoGeprobeerd[werk.w];
      bericht('Week ' + werk.w + ' staat nog niet in je agenda. ' + ((e && e.message) || '') + ' Kijk onder Week.'); tekenBehoudInvoer();
    });
  }
  /* Opnieuw tekenen zonder weg te gooien wat ze net aantikte of typte bij "Hoe voel je je". Het klaarzetten van een week loopt
     op de achtergrond en tekent als het klaar is; Vandaag volgt dan bij de eerstvolgende gewone tekenbeurt (na het opslaan). */
  function tekenBehoudInvoer() {
    var f = document.querySelector('#blad-vandaag form.kaart'), tekst = f && f.querySelector('textarea');
    S.houdVandaag = !!(f && (f.querySelector('input:checked') || (tekst && tekst.value)));
    teken(); S.houdVandaag = false;
  }
  /* Twee toestellen die tegelijk een week klaarzetten schrijven elke training dubbel. De app toont er dan een; de andere
     blijft in de agenda en op het horloge staan. Daarom bij het ophalen: van elke training met dezelfde naam blijft de eerste. */
  function ruimDubbelOp() {
    if (S.zonderNet || S.meekijken || S.bron.soort !== 'intervals') return Promise.resolve();
    var gezien = {}, weg = [];
    S.agenda.forEach(function (a) { if (!/^so-w\d\d-/.test(a.naam)) return; if (gezien[a.naam]) weg.push(a); else gezien[a.naam] = 1; });
    if (!weg.length) return Promise.resolve();
    return naElkaar(weg, function (a) {
      return S.bron.wisTraining(a.afspraakId).then(function () { S.agenda = S.agenda.filter(function (x) { return x.afspraakId !== a.afspraakId; }); });
    }).then(function () { teken(); }, function () { /* lukt het nu niet, dan de volgende keer */ });
  }
  /* Een week die al in de agenda staat een andere omvang geven (lichter, of terug naar het plan). Alleen de trainingen die nog
     komen veranderen; elke training houdt de dag waarop hij staat. Wat in de nieuwe week niet meer voorkomt vervalt, wat erbij komt wordt toegevoegd. */
  function herbouwWeek(w, wk) {
    var nieuw = weekVolgens(w, wk), nu = sessiesVanWeek(w), kp = koppel(nu), keuzes = keuzesVan(w), doel = {}, heeft = {};
    nieuw.forEach(function (s) { doel[s.sleutel] = s; }); nu.forEach(function (s) { heeft[s.sleutel] = 1; });
    var leg = function (af) { return wijzigDag(instelDatum(), function (d) { d.eigen.w = d.eigen.w || {}; var vast = { m: wk.m, r: wk.r ? 1 : 0, v: wk.v || vrijeDagen() }; if (wk.l != null) vast.l = wk.l; if (af) vast.af = 1; d.eigen.w[w] = vast; }); };
    var open = nu.filter(function (s) { var st = statusVan(s, kp); return (st === 'vandaag' || st === 'komt') && s.sport !== 'wedstrijd'; });
    var erbij = nieuw.filter(function (s) { return !heeft[s.sleutel] && s.datum >= S.vandaag && s.sport !== 'wedstrijd'; });
    var bouw = function (s, datum) { return M.bouwSessie(s.sleutel, w, { datum: datum, minuten: s.minuten, soort: s.soort, kracht: keuzes }); };
    return leg(false).then(function () {
      return naElkaar(open, function (s) {
        var d = doel[s.sleutel];
        if (!d) return wisSessie(s);
        if (d.minuten === s.minuten && d.soort === s.soort) return null;
        var n = bouw(d, s.datum); n.afspraakId = s.afspraakId;
        return schrijfSessie(n, nieuw);
      });
    }).then(function () { return naElkaar(erbij, function (s) { return schrijfSessie(bouw(s, s.datum), nieuw); }); })
      .then(function () { return leg(true); });
  }
  function naElkaar(lijst, werk) { return lijst.reduce(function (p, x) { return p.then(function () { return werk(x); }); }, Promise.resolve()); }

  // ---------- onderdelen die op meer schermen terugkomen ----------
  function tekenRoute() {
    var r = $('route'), w = huidigeWeek(), max = Math.max.apply(null, M.SEIZOEN.uren); r.textContent = '';
    M.SEIZOEN.uren.forEach(function (doel, i) {
      var u = M.planMinuten(i + 1) / 60;
      var k = i + 1, cls = (k < w ? 'klaar ' : '') + (k === w ? 'nu ' : '') + (M.isHerstelweek(k) ? 'herstel ' : '') + (k === N && k !== w ? 'start' : '');
      r.appendChild(h('i', { class: cls.trim(), style: k === N ? '' : 'height:' + Math.round(22 + (u / max) * 78) + '%' }));
    });
    var dagen = M.dagenTussen(M.SEIZOEN.wedstrijd, S.vandaag);
    r.setAttribute('aria-label', (w >= 1 && w <= N ? 'Week ' + w + ' van ' + N + '. ' : '') + (dagen > 0 ? dagen + ' dagen tot de start.' : ''));
    var links = $('routelinks'), rechts = $('routerechts'); links.textContent = ''; rechts.textContent = '';
    if (w < 1) voegToe(links, ['Schema begint ', h('b', null, M.datumKort(M.SEIZOEN.start))]);
    else if (w <= N) voegToe(links, [h('b', null, 'Week ' + w), ' van ' + N + ' · ' + M.faseVan(w).naam + (M.isHerstelweek(w) ? ' · herstelweek' : '')]);
    else links.textContent = 'Seizoen afgelopen';
    if (dagen > 0) voegToe(rechts, [h('b', null, dagen), dagen === 1 ? ' dag tot de start' : ' dagen tot de start']);
    else if (dagen === 0) voegToe(rechts, h('b', null, 'Vandaag is de wedstrijd'));
    var pil = $('voorbeeldpil'); pil.textContent = S.meekijken ? 'Meekijken' : 'Voorbeeld'; pil.hidden = !S.meekijken && S.bron.soort !== 'voorbeeld';
  }

  /* De vorm van een training als staafjes: breedte = minuten, hoogte = zwaarte. */
  function profiel(s) {
    var delen = [];
    s.stappen.forEach(function (r) { var m = r.match(/ (\d+)m (Z\d(?:-Z\d)?)/); if (m) delen.push({ min: +m[1], zone: m[2] }); });
    if (delen.length < 2) return null;
    var hoogte = { 'Z1': 0.3, 'Z1-Z2': 0.42, 'Z2': 0.52, 'Z2-Z3': 0.66, 'Z3': 0.86, 'Z3-Z4': 0.93, 'Z4': 0.97, 'Z4-Z5': 1 }, B2 = 300, H = 46, x = 0, tot = s.minuten;
    var svg = sv('svg', { class: 'profiel', viewBox: '0 0 300 60', role: 'img', 'aria-label': 'Opbouw van de training: ' + s.opbouw.join(', ') });
    delen.forEach(function (d) {
      var b = d.min / tot * B2, hh = (hoogte[d.zone] || 0.5) * H, stevig = d.zone === 'Z3' || d.zone === 'Z3-Z4' || d.zone === 'Z4' || d.zone === 'Z4-Z5';
      var r = sv('rect', { x: x + 0.75, y: H - hh, width: Math.max(1, b - 1.5), height: hh, rx: 1.5, fill: 'var(--sk)' });
      if (!stevig) r.setAttribute('opacity', '0.45');
      svg.appendChild(r); x += b;
    });
    svg.appendChild(sv('text', { x: 0, y: 58 }, '0'));
    svg.appendChild(sv('text', { x: 300, y: 58, 'text-anchor': 'end' }, M.duur(tot)));
    if (s.stevigMin) svg.appendChild(sv('text', { x: 150, y: 58, 'text-anchor': 'middle' }, 'hoog = intensief'));
    return svg;
  }

  /* De zones van deze training in slagen per minuut, volgens de zones die bij intervals.icu staan (dezelfde als op het horloge). */
  function zoneRegel(s) {
    var z = (S.zones || {})[s.sport]; if (!z || !s.stappen.length) return null;
    var gezien = [], delen = [];
    s.stappen.forEach(function (r) {
      var m = r.match(/ (Z\d(?:-Z\d)?) HR$/); if (!m || gezien.indexOf(m[1]) >= 0) return; gezien.push(m[1]);
      var b = M.zoneSlagen(z.grenzen, m[1]); if (b) delen.push({ zone: m[1], tekst: (b.van ? b.van + ' tot ' + b.tot : 'tot ' + b.tot) });
    });
    if (!delen.length) return null;
    delen.sort(function (a, b) { return a.zone < b.zone ? -1 : 1; });
    return h('p', { class: 'bron', style: 'margin:0 0 12px' }, 'Hartslag: ' + delen.map(function (d) { return d.zone + ': ' + d.tekst; }).join(' · '));
  }

  var STATUS_TEKST = { gedaan: ['Gedaan', 'goed'], ingekort: ['Ingekort', 'let'], gemist: ['Niet gedaan', ''], open: ['Hoe ging het?', 'geel'], vandaag: ['Vandaag', 'geel'], komt: ['', ''] };
  /* Eén training als uitklapbare kaart. opties: {open, voorstel, week (alle trainingen van de week)} */
  function sessieKaart(s, opties) {
    var week = opties.week, koppeling = opties.koppeling || {}, st = opties.voorstel ? 'komt' : statusVan(s, koppeling);
    var plek = opties.plek || 'v', id = 'meer-' + plek + '-' + s.id, open = S.open[s.id] != null ? S.open[s.id] : !!opties.open;
    var kaart = h('div', { class: 'sessie' + (opties.groot ? ' groot' : '') + (opties.voorstel ? ' voorstel' : '') + (st === 'gedaan' || st === 'ingekort' ? ' klaar' : '') + (st === 'gemist' ? ' gemist' : ''), 'data-s': s.sport });
    var meer = h('div', { class: 'meer', id: id, hidden: !open });
    var oefenHok = s.kracht ? h('div', null) : null;
    var vulOefeningen = function () { if (oefenHok && !oefenHok.firstChild) oefenHok.appendChild(oefeningenVan(s)); };
    var knop = h('button', { type: 'button', class: 'kopknop', 'aria-expanded': open ? 'true' : 'false', 'aria-controls': id, onclick: function () {
      var nu = knop.getAttribute('aria-expanded') !== 'true';
      S.open[s.id] = nu; knop.setAttribute('aria-expanded', nu ? 'true' : 'false'); meer.hidden = !nu;
      if (nu) vulOefeningen();
    } }, [
      h('span', null, [
        h('span', { class: 'sport' }, [h('span', { class: 'soort' }, s.sport === 'wedstrijd' ? 'Wedstrijd' : M.SPORT[s.sport]),
          STATUS_TEKST[st][0] ? h('span', { class: 'pil ' + STATUS_TEKST[st][1] }, STATUS_TEKST[st][0]) : null,
          s.aangepast ? h('span', { class: 'pil' }, 'Aangepast') : null]),
        h('span', { class: 'titel' }, s.titel)
      ]),
      h('span', { class: 'duur' }, s.minuten ? M.duur(s.minuten) : '')
    ]);
    var sleepbaar = opties.sleepbaar && !opties.voorstel && s.sport !== 'wedstrijd' && s.datum >= S.vandaag && (st === 'vandaag' || st === 'komt');
    kaart.appendChild(h('div', { class: 'kopregel' }, [sleepbaar ? greep(s, week, kaart) : null, knop]));
    var p = profiel(s); if (p) meer.appendChild(p);
    var richt = M.richtVan(s);
    if (richt.length) meer.appendChild(h('p', { class: 'bron', style: 'margin:0 0 6px;color:var(--inkt)' }, (s.sport === 'loop' ? 'Per km: ' : 'Binnen, in watt: ') + richt.map(function (x) { return x.naam + ' ' + x.tekst; }).join(' · ')));
    var zr = zoneRegel(s); if (zr) meer.appendChild(zr);
    meer.appendChild(h('dl', null, [h('dt', null, 'Doel'), h('dd', null, s.doel), h('dt', null, 'Zwaarte'), h('dd', null, s.zwaarte + (s.gevoel ? ' · ' + s.gevoel : '')),
      s.moment ? [h('dt', null, 'Wanneer'), h('dd', null, s.moment)] : null]));
    if (oefenHok) {
      meer.appendChild(h('p', { style: 'margin:0 0 10px' }, s.opbouw[0] + '.'));
      meer.appendChild(oefenHok); if (open) vulOefeningen();
      meer.appendChild(h('p', { style: 'margin:10px 0 12px' }, h('a', { href: '#kracht', class: 'tekstknop', style: 'padding:0' }, 'Alle oefeningen en varianten')));
    } else meer.appendChild(h('ol', null, s.opbouw.map(function (o) { return h('li', null, o); })));
    var letOp = M.uitleg(s, week); if (letOp) meer.appendChild(h('div', { class: 'uitleg' }, [h('b', null, 'Let op'), h('p', null, letOp)]));
    if (!opties.voorstel && s.sport !== 'wedstrijd') {
      if (s.datum <= S.vandaag) meer.appendChild(logBlok(s, koppeling, plek));
      if (s.soort === 'test' && s.datum <= S.vandaag) meer.appendChild(testBlok(s, plek));
      if (s.datum >= S.vandaag && st !== 'gedaan' && st !== 'ingekort' && st !== 'gemist') { var v = verplaatsBlok(s, week, plek); if (v) meer.appendChild(v); var eb = eigenBlok(s, week); if (eb) meer.appendChild(eb); }
    }
    kaart.appendChild(meer);
    return kaart;
  }

  /* De uitslag van een veldtest. Zij leest de getallen af van haar horloge of de Tacx; de app rekent er de drempel uit.
     De uitslag staat bij de dag van de test in haar eigen aantekeningen: {t: {loop: [hartslag, km], fiets: [watt, hartslag]}}.
     Met los (onder Vorm) kiest ze zelf de dag: voor een test die ze op een andere dag deed dan gepland, of die uit de week viel. */
  function testBlok(s, plek, los) {
    var loop = s.sport === 'loop', idD = 'test-' + plek + '-' + s.id + '-d', vroegst = M.plusDagen(M.SEIZOEN.start, -42), was = ((((S.wel[s.datum] || {}).eigen || {}).t || {})[s.sport]) || [];
    var idA = 'test-' + plek + '-' + s.id + '-a', idB = 'test-' + plek + '-' + s.id + '-b', fout = h('p', { class: 'foutregel', role: 'alert' });
    var veld = function (id, label, waarde, stap, hulp) {
      return h('div', { class: 'veld' }, [h('label', { for: id }, label), h('input', { id: id, type: 'number', inputmode: 'decimal', step: stap, min: 0, value: waarde != null ? waarde : '' }), hulp ? h('small', null, hulp) : null]);
    };
    var getal = function (id) { var v = parseFloat(String($(id).value).replace(',', '.')); return isNaN(v) ? null : v; };
    var uitslagVan = function (a, b) { return M.testUitslag(s.sport, loop ? { hartslag: a, km: b } : { watt: a, hartslag: b }); };
    var u = uitslagVan(was[0], was[1]), regels = [], staatEr = ((S.zones || {}).loop || {}).drempel;
    if (u && loop) regels = [['Drempelhartslag', u.drempelHartslag + ' slagen'], u.drempelTempo ? ['Drempeltempo', u.drempelTempo + ' per km'] : null];
    if (u && !loop) regels = [['Drempelvermogen', u.drempelVermogen + ' watt'], u.testHartslag ? ['Hartslag in de test', u.testHartslag + ' slagen'] : null];
    var form = h('form', { class: 'log', onsubmit: function (ev) {
      ev.preventDefault();
      var a = getal(idA), b = getal(idB);
      if (!uitslagVan(a, b)) { fout.textContent = loop ? 'Vul de gemiddelde hartslag van de laatste 20 minuten in, tussen 100 en 230.' : 'Vul het gemiddelde vermogen van de 20 minuten in, tussen 50 en 600 watt.'; return; }
      if (loop && b > 1000) b = Math.round(b) / 1000; // de afstand in meters ingevuld: bewaren in kilometers
      var datum = los ? $(idD).value : s.datum;
      if (!/^\d{4}-\d\d-\d\d$/.test(datum) || datum > S.vandaag || datum < vroegst) { fout.textContent = 'Kies de dag van de test: vandaag of eerder.'; return; }
      doe(form.querySelector('button[type=submit]'), function () {
        return wijzigDag(datum, function (d) { d.eigen.t = d.eigen.t || {}; d.eigen.t[s.sport] = [a, b]; }).then(function () { zetMaten(); bericht('Opgeslagen'); teken(); });
      }, fout).catch(function () {});
    } }, [
      h('h4', null, los ? (loop ? 'Looptest: 30 minuten' : 'Fietstest: 20 minuten') : 'Uitslag van de test'),
      los ? h('div', { class: 'veld' }, [h('label', { for: idD }, 'Dag van de test'), h('input', { id: idD, type: 'date', value: s.datum, min: vroegst, max: S.vandaag })]) : null,
      loop ? veld(idA, 'Gemiddelde hartslag van de laatste 20 minuten', was[0], 1, 'Dat is de tweede ronde op je horloge, als je na 10 minuten op de rondeknop drukte.')
        : veld(idA, 'Gemiddeld vermogen van de 20 minuten, in watt', was[0], 1),
      loop ? veld(idB, 'Afstand in de 30 minuten, in kilometers', was[1], 0.01, 'Hiermee rekent de app je richttempo\'s uit.')
        : veld(idB, 'Gemiddelde hartslag van de 20 minuten', was[1], 1, 'Mag leeg blijven.'),
      fout,
      h('button', { type: 'submit', class: 'knop stil' }, u ? 'Wijzig' : 'Opslaan')
    ]);
    if (u) {
      form.appendChild(h('dl', { class: 'uitslag' }, regels.filter(Boolean).map(function (r) { return [h('dt', null, r[0]), h('dd', null, r[1])]; })));
      form.appendChild(h('p', { class: 'bron' }, loop
        ? (staatEr && Math.abs(staatEr - u.drempelHartslag) <= 1 ? 'Deze drempelhartslag staat al in intervals.icu. '
            : 'Zet de drempelhartslag in intervals.icu bij de instellingen voor hardlopen' + (staatEr ? '. Daar staat nu ' + staatEr : '') + '. ') + 'Je horloge rekent de zones daarmee uit. Het is een schatting met een marge van ongeveer 8 slagen.'
        : 'Zet het drempelvermogen in intervals.icu bij de instellingen voor fietsen, als FTP. Het is 90 procent van je testvermogen.'));
    }
    return form;
  }

  function keuzeRij(naam, opties, gekozen, klasse) {
    return h('div', { class: 'keuze ' + (klasse || '') }, opties.map(function (o, i) {
      var waarde = o.waarde != null ? o.waarde : i + 1;
      return h('label', null, [h('input', { type: 'radio', name: naam, value: waarde, checked: String(gekozen) === String(waarde) }), h('span', null, o.tekst || o)]);
    }));
  }
  function gekozen(form, naam) { var e = form.querySelector('input[name="' + naam + '"]:checked'); return e ? e.value : null; }

  function logBlok(s, koppeling, plek) {
    var l = logVan(s), a = koppeling[s.id], naam = 'log-' + plek + '-' + s.id;
    var status = l ? l.status : a ? (a.minuten < s.minuten * 0.75 ? 'i' : 'g') : null, rpe = l ? l.rpe : (a ? a.rpe : null);
    var fout = h('p', { class: 'foutregel', role: 'alert' });
    var form = h('form', { class: 'log', onsubmit: function (ev) {
      ev.preventDefault();
      var stn = gekozen(form, naam + '-st'), z = gekozen(form, naam + '-rpe');
      if (!stn) { fout.textContent = 'Kies eerst of je de training hebt gedaan.'; return; }
      if (stn !== 'n' && !z) { fout.textContent = 'Geef ook aan hoe zwaar het was.'; return; }
      var knop = form.querySelector('button[type=submit]');
      doe(knop, function () {
        return wijzigDag(s.datum, function (d) {
          d.eigen.l = d.eigen.l || {};
          d.eigen.l[s.id] = stn === 'n' ? ['n'] : [stn, +z].concat(a && a.minuten ? [a.minuten] : []);
        }).then(function () {
          if (a && stn !== 'n') S.bron.schrijfZwaarte(a.id, +z).then(function () { a.rpe = +z; }, function () { /* het cijfer staat al in haar eigen aantekeningen */ });
          bericht('Opgeslagen'); teken();
        });
      }, fout).catch(function () {});
    } }, [
      h('h4', null, 'Hoe ging het?'),
      a ? h('p', { class: 'bron', style: 'margin:0 0 10px' }, 'Je horloge mat ' + M.duur(a.minuten) + (a.minuten ? '' : ' (geen duur bekend)') + '.') : null,
      h('fieldset', { class: 'vraag' }, [h('legend', null, 'Gedaan?'),
        keuzeRij(naam + '-st', [{ waarde: 'g', tekst: 'Gedaan' }, { waarde: 'i', tekst: 'Ingekort' }, { waarde: 'n', tekst: 'Niet gedaan' }], status, 'drie')]),
      h('fieldset', { class: 'vraag' }, [h('legend', null, 'Hoe zwaar was het?'),
        keuzeRij(naam + '-rpe', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(function (n) { return { waarde: n, tekst: String(n) }; }), rpe, 'zwaarte'),
        h('div', { class: 'zwaarteschaal' }, [h('span', null, '1 = heel licht'), h('span', null, '5 = zwaar'), h('span', null, '10 = alles gegeven')])]),
      fout,
      h('button', { type: 'submit', class: 'knop stil' }, l ? 'Wijzig' : 'Opslaan')
    ]);
    return form;
  }

  /* Zelf een training lichter maken: korter, of rustig in plaats van stevig. De agenda en het horloge gaan mee, en het
     weektotaal en het voorstel voor de week erna rekenen met wat er dan staat. Terug naar het plan kan ook. */
  var ZELF_RUSTIGER = { stevig: 'rustig', versnelling: 'rustig', benen: 'benen-licht' };
  function eigenBlok(s, week) {
    if (!s.afspraakId || s.sport === 'wedstrijd') return null;
    var fout = h('p', { class: 'foutregel', role: 'alert' }), knoppen = [];
    var wk = goedgekeurd(s.week), plan = wk ? weekVolgens(s.week, wk).filter(function (x) { return x.sleutel === s.sleutel; })[0] : null;
    var zet = function (soort, minuten, tekst) {
      return function (ev) {
        doe(ev.currentTarget, function () {
          var nieuw = M.bouwSessie(s.sleutel, s.week, { datum: s.datum, soort: soort, minuten: minuten, kracht: keuzesVan(s.week) }); nieuw.afspraakId = s.afspraakId;
          return schrijfSessie(nieuw, week.map(function (x) { return x.id === s.id ? nieuw : x; })).then(function () { bericht(tekst); teken(); });
        }, fout).catch(function () {});
      };
    };
    var korter = M.r5(s.minuten * 0.75);
    if (s.sport !== 'kracht' && s.soort !== 'test' && s.soort !== 'vast' && korter >= 15 && korter < s.minuten)
      knoppen.push(h('button', { type: 'button', class: 'knop stil', onclick: zet(s.soort, korter, 'Ingekort naar ' + M.duur(korter)) }, 'Korter: ' + M.duur(korter)));
    if (ZELF_RUSTIGER[s.soort])
      knoppen.push(h('button', { type: 'button', class: 'knop stil', onclick: zet(ZELF_RUSTIGER[s.soort], s.minuten, s.sport === 'kracht' ? 'De lichte versie staat erin' : 'Rustig gemaakt') }, s.sport === 'kracht' ? 'Lichte versie' : 'Rustig in plaats van intensief'));
    if (plan && (plan.soort !== s.soort || plan.minuten !== s.minuten))
      knoppen.push(h('button', { type: 'button', class: 'knop lijn', onclick: zet(plan.soort, plan.minuten, 'Terug naar het plan') }, 'Terug naar het plan'));
    if (!knoppen.length) return null;
    return h('div', { class: 'log' }, [h('h4', null, 'Lichter maken'), h('div', { class: 'knoppen', style: 'margin-top:0' }, knoppen), fout]);
  }

  function verplaats(s, week, doel) {
    return verplaatsStil(s, week, doel).then(function () { bericht('Verplaatst naar ' + M.DAGEN[M.dagVanWeek(doel)]); teken(); });
  }
  function verplaatsStil(s, week, doel) {
    return S.bron.verplaatsTraining(s.afspraakId, doel).then(function (a) {
      if (a && a.naam && a.soort) { S.agenda = S.agenda.map(function (x) { return x.afspraakId === a.afspraakId ? a : x; }); return; }
      // kwam de afspraak zonder tekst terug, dan wordt hij alsnog helemaal opnieuw weggeschreven
      var nieuw = M.bouwSessie(s.sleutel, s.week, { datum: doel, minuten: s.minuten, soort: s.soort, kracht: keuzesVan(s.week) }); nieuw.afspraakId = s.afspraakId;
      return schrijfSessie(nieuw, week.map(function (x) { return x.id === s.id ? nieuw : x; }));
    });
  }
  /* Slepen: pak de greep, sleep naar een andere dag. Past het niet zomaar, dan opent de kaart met de waarschuwing. */
  function greep(s, week, kaart) {
    var beeld = null, doel = null, bewogen = false, beginX = 0, beginY = 0;
    function dagOnder(x, y) { var e = document.elementFromPoint(x, y); e = e && e.closest ? e.closest('.dag') : null; return e && e.classList.contains('doel') ? e : null; }
    function klaar() {
      document.body.classList.remove('sleept'); kaart.classList.remove('los');
      if (beeld) beeld.remove(); beeld = null; luister(false);
      document.querySelectorAll('.dag').forEach(function (d) { d.classList.remove('doel', 'dicht', 'boven'); });
    }
    function kiesInLijst(datum) {
      S.open[s.id] = true; teken();
      var k = $('naar-w-' + s.id); if (!k) return;
      k.value = datum; k.dispatchEvent(new Event('change'));
      k.scrollIntoView({ block: 'center' }); k.focus();
    }
    function beweeg(ev) {
      if (!beeld) return;
      if (Math.abs(ev.clientX - beginX) + Math.abs(ev.clientY - beginY) > 8) bewogen = true;
      beeld.style.transform = 'translate(' + (ev.clientX + 12) + 'px,' + (ev.clientY - 20) + 'px)';
      if (ev.clientY < 70) window.scrollBy(0, -14); else if (ev.clientY > window.innerHeight - 110) window.scrollBy(0, 14);
      var nu = dagOnder(ev.clientX, ev.clientY);
      if (nu !== doel) { if (doel) doel.classList.remove('boven'); doel = nu; if (doel) doel.classList.add('boven'); }
    }
    function laatLos(ev) {
      if (!beeld) return;
      var naar = dagOnder(ev.clientX, ev.clientY), elders = document.elementFromPoint(ev.clientX, ev.clientY);
      var opDag = elders && elders.closest && elders.closest('.dag') ? M.dagVanWeek(elders.closest('.dag').id.slice(4)) : -1;
      klaar(); doel = null;
      if (!bewogen) return;
      if (!naar) { if (isVrij(opDag)) bericht(Hoofd(M.DAGEN[opDag]) + ' is een vrije dag'); return; }
      var datum = naar.id.slice(4), c = M.controleerVerplaatsing(week, s.id, datum, vrijeDagen());
      if (!c.mag) { bericht(c.waarschuwingen[0]); return; }
      if (c.waarschuwingen.length) { kiesInLijst(datum); bericht('Lees eerst de waarschuwing'); return; }
      verplaats(s, week, datum).catch(function (e) { bericht((e && e.message) || 'Verplaatsen lukte niet'); });
    }
    function breekAf() { klaar(); doel = null; }
    var luister = function (aan) { ['pointermove', 'pointerup', 'pointercancel'].forEach(function (n, i) { window[aan ? 'addEventListener' : 'removeEventListener'](n, [beweeg, laatLos, breekAf][i]); }); };
    function begin(x, y) {
      document.body.classList.add('sleept'); kaart.classList.add('los');
      document.querySelectorAll('.dag').forEach(function (d) {
        var datum = d.id.slice(4), mag = datum >= S.vandaag && datum !== s.datum && !isVrij(M.dagVanWeek(datum));
        d.classList.add(mag ? 'doel' : 'dicht');
      });
      beeld = h('div', { class: 'sleepbeeld', 'data-s': s.sport }, s.titel + ' · ' + M.duur(s.minuten));
      document.body.appendChild(beeld); beeld.style.transform = 'translate(' + (x + 12) + 'px,' + (y - 20) + 'px)';
      luister(true);
    }
    // Met de vinger begint slepen pas na even vasthouden. Een veeg over de greep is gewoon scrollen:
    // anders versleep je een training terwijl je alleen door de week bladert.
    var wacht = null, VASTHOUDEN = 350;
    function stopWachten() { if (wacht) { clearTimeout(wacht); wacht = null; } }
    var g = h('button', { type: 'button', class: 'greep', 'aria-label': 'Verplaats ' + s.titel + ' naar een andere dag', title: 'Houd vast en sleep naar een andere dag',
      onclick: function () { if (bewogen) { bewogen = false; return; } kiesInLijst(''); },
      onpointerdown: function (ev) {
        if (ev.button) return;
        bewogen = false; beginX = ev.clientX; beginY = ev.clientY;
        if (ev.pointerType === 'mouse') { begin(ev.clientX, ev.clientY); return; } // met de muis meteen
        stopWachten();
        wacht = setTimeout(function () {
          wacht = null; begin(beginX, beginY);
          try { if (navigator.vibrate) navigator.vibrate(10); } catch (e) { /* trillen is een extraatje */ }
        }, VASTHOUDEN);
      },
      onpointermove: function (ev) { if (wacht && Math.abs(ev.clientX - beginX) + Math.abs(ev.clientY - beginY) > 8) stopWachten(); },
      onpointerup: stopWachten, onpointercancel: stopWachten, onpointerleave: stopWachten,
      oncontextmenu: function (ev) { ev.preventDefault(); } // lang indrukken opent anders een menu
    }, (function () { var i = sv('svg', { viewBox: '0 0 14 22', 'aria-hidden': 'true' }); [[4, 4], [10, 4], [4, 11], [10, 11], [4, 18], [10, 18]].forEach(function (p) { i.appendChild(sv('circle', { cx: p[0], cy: p[1], r: 1.7 })); }); return i; })());
    // Tijdens het slepen mag de pagina niet meescrollen; daarvoor en daarna wel.
    g.addEventListener('touchmove', function (ev) { if (beeld && ev.cancelable) ev.preventDefault(); }, { passive: false });
    return g;
  }
  function verplaatsBlok(s, week, plek) {
    var ma = M.weekStart(s.week), dagen = [];
    for (var i = 0; i < 7; i++) { var d = M.plusDagen(ma, i); if (d >= S.vandaag && d !== s.datum && !isVrij(i)) dagen.push(d); }
    if (!dagen.length) return null;
    var uitkomst = h('div', { role: 'status' }), fout = h('p', { class: 'foutregel', role: 'alert' });
    var kies = h('select', { id: 'naar-' + plek + '-' + s.id, onchange: function () {
      uitkomst.textContent = ''; fout.textContent = '';
      if (!kies.value) return;
      var c = M.controleerVerplaatsing(week, s.id, kies.value, vrijeDagen());
      if (!c.mag) { voegToe(uitkomst, h('p', { class: 'foutregel' }, c.waarschuwingen.join(' '))); return; }
      voegToe(uitkomst, [
        c.waarschuwingen.length ? h('div', { class: 'melding', style: 'margin:10px 0 0;border-left-color:var(--let)' }, [h('strong', null, 'Let op. '), c.waarschuwingen.join(' ')])
          : h('p', { class: 'bron' }, 'Dit past in de week.'),
        h('div', { class: 'knoppen' }, h('button', { type: 'button', class: 'knop stil', onclick: function (ev) {
          var doel = kies.value;
          doe(ev.currentTarget, function () { return verplaats(s, week, doel); }, fout).catch(function () {});
        } }, c.waarschuwingen.length ? 'Toch verplaatsen' : 'Verplaats'))
      ]);
    } }, [h('option', { value: '' }, 'Kies een dag')].concat(dagen.map(function (d) { return h('option', { value: d }, datumLang(d)); })));
    return h('div', { class: 'log' }, [h('h4', null, 'Verplaatsen'), h('div', { class: 'veld', style: 'margin:0' }, [h('label', { for: 'naar-' + plek + '-' + s.id }, 'Naar een andere dag'), kies]), uitkomst, fout]);
  }

  // ---------- Vandaag ----------
  function tekenVandaag() {
    var blad = $('blad-vandaag'); blad.textContent = '';
    var w = huidigeWeek(), week = w >= 1 && w <= N ? sessiesVanWeek(w) : [], koppeling = koppel(week);
    var vandaag = week.filter(function (s) { return s.datum === S.vandaag; });
    var sporten = []; vandaag.forEach(function (s) { var n = s.sport === 'wedstrijd' ? 'Wedstrijd' : M.SPORT[s.sport]; if (sporten.indexOf(n) < 0) sporten.push(n); });
    var totaal = vandaag.reduce(function (t, s) { return t + s.minuten; }, 0);
    var titel = w < 1 ? 'Nog even' : w > N ? 'Klaar' : !week.length ? 'Nieuwe week' : sporten.length ? sporten.join(' + ') : (isVrij(M.dagVanWeek(S.vandaag)) ? 'Vrije dag' : 'Rustdag');
    var klaarVandaag = vandaag.length > 0 && vandaag.every(function (s) { var st = statusVan(s, koppeling); return st === 'gedaan' || st === 'ingekort'; });
    blad.appendChild(h('div', { class: 'dagkop' }, [
      h('h1', { class: 'datum', id: 'kop-vandaag' }, Hoofd(datumLang(S.vandaag))),
      h('p', { class: 'dagsom' }, titel + (klaarVandaag ? ' · gedaan' : totaal ? ' · ' + M.duur(totaal) + (vandaag.length > 1 ? ' · ' + vandaag.length + ' trainingen' : '') : '')),
      (w < 1 || (w <= N && M.plekInSchema(w))) ? h('p', { class: 'plek' }, w < 1 ? 'Je schema begint op ' + datumLang(M.SEIZOEN.start) + '.' : M.plekInSchema(w)) : null
    ]));

    blad.appendChild(h('h2', null, 'Hoe voel je je'));
    blad.appendChild(checkinKaart());

    var teDoen = vandaag.filter(function (s) { var st = statusVan(s, koppeling); return st === 'vandaag'; });
    var b = M.beoordeelDag({ datum: S.vandaag, sessies: teDoen, alGedaan: vandaag.length > teDoen.length, checkin: checkinVan(S.vandaag), checkinGisteren: checkinVan(M.plusDagen(S.vandaag, -1)), welzijn: Object.keys(S.wel).map(function (k) { return S.wel[k]; }), logs: logsVanLaatsteWeken() });
    var advies = adviesKaart(b, teDoen, week, klaarVandaag), stand = standRij();
    if (stand) advies.appendChild(stand);
    blad.appendChild(advies);

    if (w >= 1 && w <= N && !week.length) {
      blad.appendChild(h('div', { class: 'melding' }, [h('strong', null, 'Deze week staat nog niet in je agenda. '), 'Bekijk het voorstel en zet het erin. ',
        h('a', { href: '#week', class: 'tekstknop' }, 'Naar de week')]));
    } else if (w < 1) {
      blad.appendChild(h('div', { class: 'knoppen' }, h('a', { href: '#week', class: 'knop' }, 'Bekijk week 1')));
    } else {
      blad.appendChild(h('h2', null, vandaag.length ? 'Vandaag' : 'Vandaag geen training'));
      if (vandaag.length) blad.appendChild(h('div', { class: 'stapel' }, vandaag.map(function (s, i) { return sessieKaart(s, { open: i === 0, groot: i === 0, week: week, koppeling: koppeling }); })));
      else blad.appendChild(h('div', { class: 'rustkaart' }, [h('strong', null, isVrij(M.dagVanWeek(S.vandaag)) ? 'Je vrije dag' : 'Rustdag'),
        isVrij(M.dagVanWeek(S.vandaag)) ? naarVrijeDagen() : null]));
      var open = week.filter(function (s) { return statusVan(s, koppeling) === 'open'; });
      if (open.length) {
        blad.appendChild(h('h2', null, 'Nog invullen'));
        blad.appendChild(h('div', { class: 'stapel' }, open.map(function (s) { return sessieKaart(s, { week: week, koppeling: koppeling }); })));
      }
      if (week.length) blad.appendChild(weekStrook(w, week, koppeling));
      var morgen = M.plusDagen(S.vandaag, 1), mw = M.weekNummer(morgen), mweek = mw === w ? week : (mw <= N ? sessiesVanWeek(mw) : []);
      var straks = mweek.filter(function (s) { return s.datum === morgen; });
      blad.appendChild(h('h2', null, 'Morgen'));
      if (straks.length) blad.appendChild(h('div', { class: 'stapel' }, straks.map(function (s) { return sessieKaart(s, { week: mweek, koppeling: {} }); })));
      else blad.appendChild(h('div', { class: 'rustkaart' }, mw !== w && !mweek.length && mw <= N
        ? [h('strong', null, 'Nieuwe week'), 'Het voorstel voor volgende week staat klaar onder Week.']
        : [h('strong', null, isVrij(M.dagVanWeek(morgen)) ? 'Je vrije dag' : 'Rustdag')]));
    }
  }

  /* Wat het horloge de laatste dagen mat, tegen wat voor haar normaal is. Gebruikt op Vandaag en op Vorm. */
  function horlogeCijfers() {
    var wel = Object.keys(S.wel).map(function (k) { return S.wel[k]; });
    var sg = M.gemiddelde(laatste('slaapUren', 7)), rust = M.tegenNormaal(wel, S.vandaag, 'rustHr', 7), hrv = M.tegenNormaal(wel, S.vandaag, 'hrv', 7);
    var slaapNormaal = M.tegenNormaal(wel, S.vandaag, 'slaapUren', 7), so = M.slaapOordeel(sg, slaapNormaal ? slaapNormaal.normaal : null) || {};
    var hoog = !!rust && rust.nu >= rust.normaal + 5, laag = !!hrv && !!hrv.sd && hrv.nu < hrv.normaal - 0.5 * hrv.sd;
    return [
      { veld: 'slaapUren', naam: 'Slaap', kort: 'Slaap', waarde: sg ? M.uurMin(sg) : null, oordeel: so.tekst, oordeelKort: so.kort, cls: so.kleur },
      { veld: 'rustHr', naam: 'Rusthartslag', kort: 'Rusthartslag', waarde: rust ? String(Math.round(rust.nu)) : null,
        oordeel: hoog ? 'Hoger dan normaal (' + Math.round(rust.normaal) + ')' : 'Normaal voor jou', oordeelKort: hoog ? 'Hoger dan je ' + Math.round(rust ? rust.normaal : 0) : 'Normaal', cls: hoog ? 'let' : 'goed' },
      { veld: 'hrv', naam: 'Hartslagvariatie', kort: 'Variatie', waarde: hrv ? Math.round(hrv.nu) + ' ms' : null,
        oordeel: laag ? 'Lager dan normaal (' + Math.round(hrv.normaal) + ')' : 'Normaal voor jou', oordeelKort: laag ? 'Lager dan je ' + Math.round(hrv ? hrv.normaal : 0) : 'Normaal', cls: laag ? 'let' : 'goed' }
    ];
  }
  /* De drie cijfers van het horloge onder het advies. Ontbreekt alles, dan komt er niets. */
  function standRij() {
    var lijst = horlogeCijfers().filter(function (c) { return c.waarde; });
    if (!lijst.length) return null;
    return h('div', { class: 'stand3' }, lijst.map(function (c) { return h('div', null, [h('span', { class: 'lbl' }, c.kort), h('b', null, c.waarde), h('span', { class: 'st ' + c.cls }, c.oordeelKort)]); }));
  }
  /* De week in het klein: per dag een blok per training, gevuld als hij gedaan is. Tikken gaat naar Week. */
  function weekStrook(w, week, koppeling) {
    var ma = M.weekStart(w), c = weekCijfers(w), perDag = [], max = 60;
    for (var i = 0; i < 7; i++) (function (i) {
      var d = M.plusDagen(ma, i), ss = week.filter(function (s) { return s.datum === d; });
      max = Math.max(max, ss.reduce(function (t, s) { return t + s.minuten; }, 0)); perDag.push({ d: d, ss: ss });
    })(i);
    var schaal = 90 / max;
    return h('a', { href: '#week', class: 'kaart strook', 'aria-label': 'Deze week: ' + M.duur(c.gedaan || 0) + ' van ' + M.duur(c.gepland || 0) + ' gedaan. Naar de week.' }, [
      h('div', { class: 'strookkop' }, [h('strong', null, 'Deze week'), h('span', null, [h('b', null, M.duur(c.gedaan || 0)), ' van ' + M.duur(c.gepland || 0)])]),
      h('div', { class: 'kolommen', 'aria-hidden': 'true' }, perDag.map(function (p, i) {
        return h('div', { class: 'kol' + (p.d === S.vandaag ? ' nu' : '') }, [
          h('div', { class: 'blokken' }, p.ss.length ? p.ss.map(function (s) {
            var st = statusVan(s, koppeling);
            return h('i', { class: st === 'gedaan' || st === 'ingekort' ? 'vol' : st === 'gemist' ? 'weg' : '', 'data-s': s.sport, style: 'height:' + Math.max(8, Math.round(s.minuten * schaal)) + 'px' });
          }) : h('i', { class: 'leeg' })),
          h('span', null, M.DAGKORT[i].toLowerCase())
        ]);
      }))
    ]);
  }

  function checkinKaart() {
    var c = checkinVan(S.vandaag), d = S.wel[S.vandaag] || { notitie: '', eigen: {} };
    if (c && !S.wijzigCheckin) {
      var woord = function (i) { return VELDEN[i][2][c[VELDEN[i][0]] - 1].toLowerCase(); };
      return h('div', { class: 'kaart ingevuld' }, [
        h('p', null, [h('strong', null, 'Ingevuld: '), woord(0) + ', spierpijn ' + woord(1) + ', ' + woord(2) + ' geslapen' + (c.pijn ? ', pijn gemeld' : '') + (c.ziek ? ', ziek gemeld' : '') + '.']),
        h('button', { type: 'button', class: 'tekstknop', onclick: function () { S.wijzigCheckin = true; teken(); } }, 'Wijzig')
      ]);
    }
    var fout = h('p', { class: 'foutregel', role: 'alert' });
    // Pijn en ziek zijn bijna altijd nee: daarom twee schakelaars, en pas bij aanzetten de vraag hoe erg.
    var pijnNu = c ? c.pijn : 0, ziekNu = c ? c.ziek : 0;
    var pijnRij = h('fieldset', { class: 'vraag', hidden: !pijnNu }, [h('legend', null, 'Hoeveel pijn?'), keuzeRij('pijn', [{ waarde: 1, tekst: 'Een pijntje' }, { waarde: 2, tekst: 'Echt pijn' }], pijnNu || 1, 'twee')]);
    var ziekRij = h('fieldset', { class: 'vraag', hidden: !ziekNu }, [h('legend', null, 'Hoe ziek?'), keuzeRij('ziek', [{ waarde: 1, tekst: 'Verkouden' }, { waarde: 2, tekst: 'Ziek of koorts' }], ziekNu || 1, 'twee')]);
    var schakel = function (naam, tekst, aan, rij) {
      return h('label', { class: 'schakel' }, [h('input', { type: 'checkbox', name: naam, checked: !!aan, onchange: function (ev) { rij.hidden = !ev.target.checked; } }), h('span', null, tekst)]);
    };
    var form = h('form', { class: 'kaart', onsubmit: function (ev) {
      ev.preventDefault();
      var w = {}, mist = [];
      VELDEN.forEach(function (v) { var x = gekozen(form, v[0]); if (x) w[v[0]] = +x; else mist.push(v[1]); });
      if (mist.length) { fout.textContent = 'Nog niet ingevuld: ' + mist.join(' ').toLowerCase(); return; }
      doe(form.querySelector('button[type=submit]'), function () {
        var pijn = form.querySelector('input[name=heeftpijn]').checked ? +(gekozen(form, 'pijn') || 1) : 0, ziek = form.querySelector('input[name=isziek]').checked ? +(gekozen(form, 'ziek') || 1) : 0, notitie = form.querySelector('textarea').value.trim();
        return wijzigDag(S.vandaag, function (dag) {
          VELDEN.forEach(function (v) { dag[v[0]] = w[v[0]]; });
          dag.eigen.p = pijn; dag.eigen.z = ziek;
          if (!dag.eigen.p) delete dag.eigen.p; if (!dag.eigen.z) delete dag.eigen.z;
          dag.notitie = notitie;
        }).then(function () {
          S.wijzigCheckin = false; bericht('Opgeslagen'); teken();
          // het formulier klapt in: zet de regel 'Ingevuld' met het advies eronder in beeld
          var regel = document.querySelector('#blad-vandaag .ingevuld'); if (regel) regel.scrollIntoView({ block: 'start' });
        });
      }, fout).catch(function () {});
    } }, [
      VELDEN.map(function (v) { return h('fieldset', { class: 'vraag' }, [h('legend', null, v[1]), keuzeRij(v[0], v[2], c ? c[v[0]] : null)]); }),
      h('div', { class: 'schakels' }, [schakel('heeftpijn', 'Ik heb pijn', pijnNu, pijnRij), schakel('isziek', 'Ik ben ziek', ziekNu, ziekRij)]),
      pijnRij, ziekRij,
      h('details', { class: 'notitie', open: !!d.notitie }, [h('summary', null, 'Notitie'),
        h('div', { class: 'veld' }, [h('textarea', { id: 'notitie', rows: 2, 'aria-label': 'Notitie, alleen voor jezelf' }, d.notitie || ''), h('small', null, 'Alleen voor jezelf.')])]),
      fout,
      h('button', { type: 'submit', class: 'knop' }, 'Opslaan')
    ]);
    return form;
  }

  function adviesKaart(b, teDoen, week, klaar) {
    // Wat ze eerder vandaag goedkeurde: {n: niveau, p: pijn, z: ziek, s: [trainingen die zijn aangepast]}.
    var dag = S.wel[S.vandaag] || { eigen: {} }, a = (dag.eigen || {}).a, eerder = a ? (typeof a === 'object' ? a : { n: 9, p: 9, z: 9, s: null }) : null;
    var erger = function (toen) { return b.niveau > toen.n || b.pijn > toen.p || b.ziek > toen.z; };
    var slechter = !!eerder && erger(eerder);
    // nog voor te stellen: alles als het sindsdien slechter gaat, anders alleen wat nog niet is aangepast
    var open = b.wijzigingen.filter(function (wz) { return !eerder || slechter || (eerder.s && eerder.s.indexOf(wz.sessieId) < 0); });
    var toegepast = !!eerder && !open.length;
    var nee = (lees(OPSLAG_AFGEWEZEN) || '').split('|'), afgewezen = nee[0] === S.vandaag && !erger({ n: nee[1] == null ? 9 : +nee[1], p: nee[2] == null ? 9 : +nee[2], z: nee[3] == null ? 9 : +nee[3] });
    // Nog niets ingevuld en geen voorstel: dan is wat het horloge mat een aanwijzing, nog geen waarschuwing.
    var wacht = !b.ingevuld && !open.length && b.niveau < 2;
    // De trainingen van vandaag zitten erop en er is niets ernstigs: dan is de dag rond.
    var rond = !!klaar && !teDoen.length && b.niveau < 2 && !b.pijn && !b.ziek;
    var kaart = h('div', { class: 'advies ' + (rond ? 'goed' : wacht ? 'leeg' : b.ingevuld || b.niveau ? b.kleur : 'leeg') });
    kaart.appendChild(h('div', { class: 'stand' }, rond ? 'Klaar voor vandaag' : wacht ? 'Nog niet ingevuld' : b.niveau >= 2 ? 'Stap terug' : b.niveau === 1 ? 'Let op' : b.ingevuld ? 'Groen licht' : 'Advies'));
    kaart.appendChild(h('h3', null, toegepast ? 'Training aangepast' : rond ? 'Je training zit erop' : wacht ? 'Vul in hoe je je voelt' : b.kop));
    // Gaat het goed, dan staat dat er ook: anders lijkt invullen niets te doen.
    var regels = b.signalen.slice();
    if (b.ingevuld && !regels.some(function (s) { return s.bron === 'jij'; })) regels.unshift({ bron: 'jij', tekst: 'Je gaf aan dat het goed gaat' });
    if (regels.length) kaart.appendChild(h('ul', null, regels.map(function (s) { return h('li', null, [h('span', { class: 'van' }, s.bron === 'jij' ? 'Jij' : 'Horloge'), h('span', null, s.tekst)]); })));
    if (wacht) kaart.appendChild(h('p', { style: 'margin:' + (regels.length ? '10px' : '0') + ' 0 0' }, 'Daarna zie je of de training van vandaag past.'));
    if (b.ingevuld && !b.niveau && !b.signalen.length && !teDoen.length) kaart.appendChild(h('p', { style: 'margin:0' }, 'Er staat vandaag niets meer op het programma.'));
    b.advies.forEach(function (a) { kaart.appendChild(h('p', null, rond ? a.replace('Je training van vandaag zit erop. ', '') : a)); });
    if (toegepast) { if (teDoen.length) kaart.appendChild(h('p', null, 'De training hieronder is de aangepaste versie.')); return kaart; }
    if (!open.length) return kaart;
    if (eerder) kaart.appendChild(h('p', null, slechter ? 'Je keurde eerder vandaag al een aanpassing goed. Sindsdien gaf je aan dat het minder gaat.' : 'Een deel van het voorstel is al doorgevoerd. Dit staat nog open.'));
    kaart.appendChild(h('p', { style: 'color:var(--inkt);font-weight:600' }, 'Voorstel voor vandaag'));
    open.forEach(function (wz) { kaart.appendChild(h('div', { class: 'wijziging' }, wz.tekst)); });
    if (afgewezen) { kaart.appendChild(h('p', null, 'Je hebt ervoor gekozen de training te laten staan. Stop als het tijdens de training slechter gaat.')); return kaart; }
    var fout = h('p', { class: 'foutregel', role: 'alert' });
    kaart.appendChild(h('div', { class: 'knoppen' }, [
      h('button', { type: 'button', class: 'knop', onclick: function (ev) {
        doe(ev.currentTarget, function () {
          var straks = M.pasToe(week, open, keuzesVan(huidigeWeek())), opId = {}, gelukt = [];
          week.forEach(function (s) { opId[s.id] = s; });
          // vastleggen wat is doorgevoerd, ook als het halverwege misgaat: dan stelt de app alleen de rest nog voor
          var legVast = function () {
            if (!gelukt.length) return Promise.resolve();
            return wijzigDag(S.vandaag, function (d) {
              var was = d.eigen.a && typeof d.eigen.a === 'object' && !slechter ? d.eigen.a.s || [] : [];
              d.eigen.a = { n: b.niveau, p: b.pijn, z: b.ziek, s: was.concat(gelukt) };
            });
          };
          return naElkaar(open, function (wz) {
            var oud = opId[wz.sessieId], stap;
            if (wz.type === 'vervalt') stap = wisSessie(oud);
            else { var nieuw = straks.filter(function (s) { return s.id === wz.sessieId; })[0]; nieuw.afspraakId = oud.afspraakId; stap = schrijfSessie(nieuw, straks); }
            return stap.then(function () { gelukt.push(wz.sessieId); });
          }).then(legVast, function (e) { var door = function () { throw e; }; return legVast().then(door, door); })
            .then(function () { bericht('Aangepast'); teken(); });
        }, fout).catch(function (e) { teken(); bericht('Niet alles is aangepast. ' + ((e && e.message) || '') + ' Probeer het opnieuw.'); });
      } }, 'Pas aan'),
      h('button', { type: 'button', class: 'knop lijn', onclick: function () { schrijf(OPSLAG_AFGEWEZEN, [S.vandaag, b.niveau, b.pijn, b.ziek].join('|')); teken(); } }, 'Laat staan')
    ]));
    kaart.appendChild(fout);
    return kaart;
  }

  // ---------- Week ----------
  function tekenWeek() {
    var blad = $('blad-week'); blad.textContent = '';
    var nuW = huidigeWeek(), w = S.weekZicht != null ? S.weekZicht : Math.min(N, Math.max(1, nuW));
    var minW = Math.max(1, M.weekNummer(S.van) + 1), maxW = Math.min(N, Math.max(1, nuW) + 3);
    var ma = M.weekStart(w), zo = M.plusDagen(ma, 6), inAgenda = sessiesVanWeek(w), voorstel = null;
    if (!inAgenda.length && w >= Math.max(1, nuW)) voorstel = weekVoorstel(w);
    var week = inAgenda.length ? inAgenda : voorstel ? voorstel.sessies : [], koppeling = inAgenda.length ? koppel(week) : {};
    var pijl = function (richting, uit) {
      return h('button', { type: 'button', class: 'pijl', disabled: uit, 'aria-label': richting < 0 ? 'Vorige week' : 'Volgende week', onclick: function () { S.weekZicht = w + richting; teken(); window.scrollTo(0, 0); } },
        h('span', { 'aria-hidden': 'true' }, sv2(richting < 0 ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7')));
    };
    blad.appendChild(h('div', { class: 'weekkop' }, [
      h('p', { class: 'etiket' }, M.datumKort(ma) + ' t/m ' + M.datumKort(zo) + (w === nuW ? ' · deze week' : w === nuW + 1 ? ' · volgende week' : '')),
      pijl(-1, w <= minW), h('h1', { id: 'kop-week' }, ['Week ' + w + ' · ', h('span', { class: 'geel' }, M.faseVan(w).naam)]), pijl(1, w >= maxW)
    ]));
    if (M.plekInSchema(w)) blad.appendChild(h('p', { class: 'plek', style: 'text-align:center;margin-left:auto;margin-right:auto' }, M.plekInSchema(w)));

    var nietAf = function (e) { teken(); bericht(e && e.code === 'meekijken' ? e.message : 'Niet alles is opgeslagen. ' + ((e && e.message) || '') + ' Probeer het opnieuw.'); };
    var wk = goedgekeurd(w);
    if (inAgenda.length && wk && !wk.af && w >= Math.max(1, nuW)) {
      var hoort = weekVolgens(w, wk), mist = hoort.filter(function (s) { return s.datum >= S.vandaag && !inAgenda.some(function (x) { return x.id === s.id; }); });
      if (mist.length && S.autoBezig !== w) blad.appendChild(h('div', { class: 'advies let', style: 'margin-top:18px' }, [
        h('div', { class: 'stand' }, 'Niet af'),
        h('h3', null, 'Deze week staat maar half in je agenda'),
        h('p', { style: 'margin:0 0 8px' }, 'Het opslaan is onderbroken. Er ' + (mist.length === 1 ? 'mist nog 1 training' : 'missen nog ' + mist.length + ' trainingen') + ': ' + mist.map(function (s) { return s.titel.toLowerCase() + ' op ' + M.DAGEN[M.dagVanWeek(s.datum)]; }).join(', ') + '.'),
        h('div', { class: 'knoppen' }, h('button', { type: 'button', class: 'knop', onclick: function (ev) {
          doe(ev.currentTarget, function () { return zetWeek(w, wk).then(function () { bericht('Week ' + w + ' staat nu helemaal in je agenda'); teken(); }); }).catch(nietAf);
        } }, 'Maak de week af'))
      ]));
    }
    if (voorstel && S.autoBezig === w) {
      blad.appendChild(h('div', { class: 'advies leeg', style: 'margin-top:18px' }, [h('div', { class: 'stand' }, 'Bezig'), h('h3', null, 'Deze week wordt in je agenda gezet')]));
    } else if (voorstel) {
      var definitief = w <= (nuW >= 1 ? nuW + 1 : 1), fout = h('p', { class: 'foutregel', role: 'alert' });
      var lichter = M.r5(voorstel.plan * 0.75); if (M.isHerstelweek(w) || w >= M.SEIZOEN.fasen[4].van || lichter >= voorstel.minuten) lichter = 0;
      var voorbij = w === nuW && voorstel.sessies.some(function (s) { return s.datum < S.vandaag; });
      blad.appendChild(h('div', { class: 'advies ' + (voorstel.soort === 'plan' && !voorstel.teVeel ? 'goed' : 'let'), style: 'margin-top:18px' }, [
        h('div', { class: 'stand' }, 'Voorstel'),
        h('h3', null, voorstel.soort === 'plan' ? (voorstel.teVeel ? 'Het plan, niet meer' : 'Volgens het plan') : voorstel.soort === 'herhaal' ? 'Vorige week herhalen' : voorstel.soort === 'herstel' ? 'Een lichtere week' : voorstel.soort === 'terugkomen' ? 'Rustig weer beginnen' : 'Een kleinere stap'),
        voorstel.redenen.map(function (r) { return h('p', { style: 'margin:0 0 8px' }, r); }),
        voorbij ? h('p', { style: 'margin:0 0 8px' }, 'Alleen de trainingen vanaf vandaag komen in je agenda.') : null,
        definitief && voorstel.loopt ? h('p', { style: 'margin:0 0 8px' }, 'Dit voorstel kan nog veranderen als deze week anders loopt.') : null,
        definitief ? h('div', { class: 'knoppen' }, [h('button', { type: 'button', class: 'knop', onclick: function (ev) {
          doe(ev.currentTarget, function () {
            return zetWeek(w, { m: voorstel.minuten, r: voorstel.rustig, l: voorstel.langsteLoop }).then(function () { bericht('Week ' + w + ' staat in je agenda'); teken(); });
          }, fout).catch(nietAf);
        } }, 'Zet in mijn agenda'),
        // klopt de reden niet (bijvoorbeeld omdat trainingen niet zijn binnengekomen), dan kan ze het gewone plan nemen
        voorstel.soort !== 'plan' ? h('button', { type: 'button', class: 'knop lijn', onclick: function (ev) {
          doe(ev.currentTarget, function () {
            return zetWeek(w, { m: voorstel.plan, r: 0, l: voorstel.langsteLoop }).then(function () { bericht('Week ' + w + ' staat volgens het plan in je agenda'); teken(); });
          }, fout).catch(nietAf);
        } }, 'Toch het plan (' + M.duur(voorstel.plan) + ')') : null,
        // een drukke week of vakantie: dezelfde trainingen, driekwart van de tijd
        lichter ? h('button', { type: 'button', class: 'knop lijn', onclick: function (ev) {
          doe(ev.currentTarget, function () {
            return zetWeek(w, { m: lichter, r: 0, l: voorstel.langsteLoop }).then(function () { bericht('Week ' + w + ' staat als lichtere week in je agenda'); teken(); });
          }, fout).catch(nietAf);
        } }, 'Lichtere week (' + M.duur(lichter) + ')') : null]) : h('p', { style: 'margin:0' }, 'Eerste opzet: het voorstel staat pas vast in de week ervoor.'),
        fout
      ]));
    } else if (!inAgenda.length) {
      blad.appendChild(h('div', { class: 'melding' }, 'Voor deze week stond niets in je agenda.'));
    }
    if (!week.length) return;

    // de week in één oogopslag
    var rail = h('div', { class: 'rail', 'aria-label': 'De week per dag' });
    for (var i = 0; i < 7; i++) (function (i) {
      var d = M.plusDagen(ma, i), sessies = week.filter(function (s) { return s.datum === d; });
      rail.appendChild(h('a', { href: '#week', class: d === S.vandaag ? 'nu' : '', 'aria-label': M.DAGEN[i] + ': ' + (sessies.length ? sessies.map(function (s) { return s.titel + ' ' + M.duur(s.minuten); }).join(', ') : 'rust'),
        onclick: function (ev) { ev.preventDefault(); var doel = $('dag-' + d); if (doel) doel.scrollIntoView({ block: 'start' }); } }, [
        h('span', { class: 'dn' }, M.DAGKORT[i]), h('span', { class: 'dd' }, M.naarDatum(d).getDate()),
        sessies.length ? h('span', { class: 'blokken' }, sessies.map(function (s) {
          var st = voorstel ? 'komt' : statusVan(s, koppeling);
          return h('span', { class: 'blok' + (st === 'gemist' ? ' weg' : st === 'gedaan' || st === 'ingekort' ? '' : ' open'), 'data-s': s.sport, style: 'height:' + Math.max(8, Math.round(s.minuten / 2.4)) + 'px' });
        })) : h('span', { class: 'vrij' }, isVrij(i) ? 'Vrij' : 'Rust')
      ]));
    })(i);
    blad.appendChild(rail);
    blad.appendChild(h('p', { class: 'bron' }, 'Gevuld = gedaan, omlijnd = nog te doen.'));

    // gepland tegen gedaan
    var t = M.weekTotaal(week), c = inAgenda.length ? weekCijfers(w) : null, begonnen = c && ma <= S.vandaag;
    var kaart = h('div', { class: 'kaart', style: 'margin-top:18px' }, [
      h('div', { class: 'totaal' }, [h('span', { class: 'groot' }, M.duur(t.alles)),
        h('span', null, 'gepland in ' + t.aantal + ' trainingen' + (begonnen ? ', waarvan ' + M.duur(c.gedaan) + ' gedaan' : ''))])
    ]);
    var meters = h('div', { class: 'meters' });
    ['zwem', 'fiets', 'loop', 'kracht'].forEach(function (k) {
      if (!t[k]) return;
      var gedaan = begonnen ? c.perSport[k] : 0;
      meters.appendChild(h('div', { class: 'meter', 'data-s': k }, [
        h('span', { class: 'naam' }, M.SPORT[k]),
        h('span', { class: 'spoor plan' }, [h('i', { style: 'width:100%' }), begonnen ? h('i', { style: 'width:' + Math.min(100, Math.round(gedaan / t[k] * 100)) + '%;outline:0;background:var(--sk)' }) : null]),
        h('span', { class: 'getal' }, begonnen ? [h('b', null, M.duur(gedaan)), ' / ' + M.duur(t[k])] : h('b', null, M.duur(t[k])))
      ]));
    });
    kaart.appendChild(meters);
    blad.appendChild(kaart);
    var staat = inAgenda.length ? goedgekeurd(w) : null;
    if (staat && w >= Math.max(1, nuW) && w < M.SEIZOEN.fasen[4].van && week.some(function (s) { var x = statusVan(s, koppeling); return x === 'vandaag' || x === 'komt'; })) {
      var planMin = M.planMinuten(w), lichtMin = M.r5(planMin * 0.75), foutW = h('p', { class: 'foutregel', role: 'alert' }), keuzes = [];
      var anders = function (minuten, tekst) {
        return function (ev) {
          doe(ev.currentTarget, function () {
            return herbouwWeek(w, { m: minuten, r: 0, l: staat.l, v: staat.v }).then(function () { bericht(tekst); teken(); });
          }, foutW).catch(nietAf);
        };
      };
      if (!M.isHerstelweek(w) && staat.m > lichtMin) keuzes.push(h('button', { type: 'button', class: 'knop lijn', onclick: anders(lichtMin, 'Week ' + w + ' is lichter gemaakt') }, 'Maak deze week lichter (' + M.duur(lichtMin) + ')'));
      if (staat.m < planMin || staat.r) keuzes.push(h('button', { type: 'button', class: 'knop lijn', onclick: anders(planMin, 'Week ' + w + ' volgt weer het plan') }, 'Terug naar het plan (' + M.duur(planMin) + ')'));
      if (keuzes.length) blad.appendChild(h('div', null, [h('div', { class: 'knoppen' }, keuzes),
        h('p', { class: 'bron' }, 'Alleen de trainingen die nog komen veranderen.'), foutW]));
    }

    var rustig = Math.round((t.alles - t.stevig) / t.alles * 100);
    blad.appendChild(h('h2', null, 'Rustig en intensief'));
    blad.appendChild(h('div', { class: 'kaart' }, [
      h('div', { class: 'balk', role: 'img', 'aria-label': rustig + ' procent rustig, ' + (100 - rustig) + ' procent intensief' }, [h('i', { style: 'width:' + rustig + '%;background:var(--goed)' }), h('i', { style: 'width:' + (100 - rustig) + '%;background:var(--let)' })]),
      h('div', { class: 'legenda' }, [h('span', null, [h('span', { class: 'stip', style: 'background:var(--goed)' }), h('b', null, rustig + '%'), ' rustig, je kunt blijven praten']),
        h('span', null, [h('span', { class: 'stip', style: 'background:var(--let)' }), h('b', null, (100 - rustig) + '%'), ' intensief'])])
    ]));

    blad.appendChild(h('h2', null, 'Dag voor dag'));
    var lijst = h('div', { class: 'stapel' });
    for (var j = 0; j < 7; j++) {
      var dd = M.plusDagen(ma, j), ss = week.filter(function (s) { return s.datum === dd; });
      lijst.appendChild(h('div', { class: 'dag' + (dd === S.vandaag ? ' nu' : ''), id: 'dag-' + dd }, [
        h('div', { class: 'dagnaam' }, [M.DAGKORT[j], h('small', null, M.datumKort(dd))]),
        h('div', { class: 'stapel' }, ss.length ? ss.map(function (s) { return sessieKaart(s, { week: week, koppeling: koppeling, voorstel: !!voorstel, sleepbaar: true, plek: 'w' }); })
          : h('div', { class: 'rustkaart' }, [h('strong', null, isVrij(j) ? 'Vrije dag' : 'Rustdag'), isVrij(j) ? naarVrijeDagen() : null]))
      ]));
    }
    blad.appendChild(lijst);
  }
  function sv2(pad) { var s = sv('svg', { viewBox: '0 0 24 24' }); s.appendChild(sv('path', { d: pad })); return s; }

  // ---------- Seizoen ----------
  function tekenSeizoen() {
    var blad = $('blad-seizoen'); blad.textContent = '';
    var nuW = huidigeWeek(), dagen = M.dagenTussen(M.SEIZOEN.wedstrijd, S.vandaag);
    blad.appendChild(h('div', { class: 'bladkop' }, [h('p', { class: 'etiket' }, 'Zondag 11 juli 2027 · 1,9 km zwemmen · 90 km fietsen · 21,1 km lopen'),
      h('h1', { id: 'kop-seizoen' }, [N + ' weken naar ', h('span', { class: 'geel' }, 'Jönköping')])]));
    blad.appendChild(h('p', { class: 'onder' }, 'Elke balk is een week: drie weken opbouwen, de vierde lichter.'));
    var svg = sv('svg', { viewBox: '0 0 640 236', role: 'img', 'aria-label': 'Trainingsuren per week, van week 1 tot de week van de wedstrijd. De getallen staan ook in de tabel eronder.' });
    var L = 40, R = 634, T = 22, Bo = 176, max = 13, stap = (R - L) / N, y = function (u) { return Bo - (u / max) * (Bo - T); };
    var defs = sv('defs'), pat = sv('pattern', { id: 'arcering', width: 6, height: 6, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' });
    pat.appendChild(sv('rect', { width: 6, height: 6, fill: 'var(--vlak2)' })); pat.appendChild(sv('line', { x1: 1.5, y1: 0, x2: 1.5, y2: 6, stroke: 'var(--balk)', 'stroke-width': 3 }));
    defs.appendChild(pat); svg.appendChild(defs);
    [0, 4, 8, 12].forEach(function (u) { svg.appendChild(sv('line', { x1: L, x2: R, y1: y(u), y2: y(u), stroke: 'var(--lijn)', 'stroke-width': 1 })); svg.appendChild(sv('text', { x: L - 6, y: y(u) + 4, 'text-anchor': 'end' }, u + ' u')); });
    var rijen = [];
    M.SEIZOEN.uren.forEach(function (doel, i) {
      var u = Math.round(M.planMinuten(i + 1) / 6) / 10;
      var w = i + 1, x = L + i * stap + 2, herstel = M.isHerstelweek(w), wed = w === N, voorbij = w < nuW, c = voorbij ? weekCijfers(w) : null;
      var gedaan = c && c.gedaan != null ? c.gedaan / 60 : null;
      var plan = sv('rect', { x: x, y: y(u), width: stap - 4, height: Bo - y(u), rx: 2, fill: wed ? 'var(--accent)' : voorbij ? 'none' : herstel ? 'url(#arcering)' : 'var(--balk)' });
      if (voorbij) { plan.style.stroke = 'var(--zacht)'; plan.setAttribute('stroke-width', '1'); plan.setAttribute('stroke-dasharray', '2 2'); }
      plan.appendChild(sv('title', null, 'Week ' + w + ' (' + M.datumKort(M.weekStart(w)) + '): ' + komma(u) + ' uur gepland' + (gedaan != null ? ', ' + komma(gedaan) + ' uur gedaan' : '') + (herstel ? ', herstelweek' : '') + (wed ? ', week van de wedstrijd' : '')));
      svg.appendChild(plan);
      if (gedaan != null && gedaan > 0) svg.appendChild(sv('rect', { x: x, y: y(Math.min(max, gedaan)), width: stap - 4, height: Bo - y(Math.min(max, gedaan)), rx: 2, fill: 'var(--balk)' }));
      svg.appendChild(sv('text', { x: x + (stap - 4) / 2, y: y(Math.max(u, gedaan || 0)) - 4, 'text-anchor': 'middle', style: 'font-family:var(--letter);font-size:8.5px' }, komma(gedaan != null ? gedaan : u)));
      if (w === nuW) svg.appendChild(sv('rect', { x: x - 2, y: T - 12, width: stap, height: Bo - T + 14, fill: 'none', stroke: 'var(--accent)', 'stroke-width': 1.5, rx: 3 }));
      if (w === 1 || w % 5 === 0) svg.appendChild(sv('text', { x: x + (stap - 4) / 2, y: Bo + 13, 'text-anchor': 'middle' }, w));
      rijen.push(h('tr', null, [h('td', { class: 'n' }, w), h('td', null, M.datumKort(M.weekStart(w))), h('td', null, M.faseVan(w).naam + (herstel ? ', herstelweek' : '') + (wed ? ', wedstrijd' : '')),
        h('td', { class: 'n' }, komma(u) + ' u'), h('td', { class: 'n' }, gedaan != null ? komma(gedaan) + ' u' : '')]));
    });
    M.SEIZOEN.fasen.forEach(function (f) {
      var x1 = L + (f.van - 1) * stap + 2, x2 = L + f.tot * stap - 2;
      svg.appendChild(sv('line', { x1: x1, x2: x2, y1: Bo + 22, y2: Bo + 22, stroke: 'var(--accent)', 'stroke-width': 2 }));
      svg.appendChild(sv('text', { x: (x1 + x2) / 2, y: Bo + 35, 'text-anchor': 'middle', style: 'font-size:9px' }, f.naam));
    });
    svg.appendChild(sv('text', { x: L, y: Bo + 54 }, 'Gevuld = gedaan of gepland · stippellijn = plan van een week die voorbij is · gearceerd = herstelweek'));
    blad.appendChild(h('div', { class: 'kaart schuif' }, svg));
    blad.appendChild(h('details', { class: 'alstabel' }, [h('summary', null, 'Bekijk de weken als tabel'),
      h('div', { class: 'kaart tabel' }, h('table', null, [h('thead', null, h('tr', null, ['Week', 'Begint op', 'Fase', 'Gepland', 'Gedaan'].map(function (k) { return h('th', null, k); }))), h('tbody', null, rijen)]))]));
    blad.appendChild(h('h2', null, 'De vijf fasen'));
    blad.appendChild(h('div', { class: 'fasen' }, M.SEIZOEN.fasen.map(function (f) {
      var nu = nuW >= f.van && nuW <= f.tot;
      return h('div', { class: 'kaart fase' + (nu ? ' nu' : '') }, [h('h3', null, f.naam),
        h('p', { class: 'wk' }, 'week ' + f.van + '-' + f.tot + ' · ' + M.datumKort(M.weekStart(f.van)) + ' t/m ' + M.datumKort(M.plusDagen(M.weekStart(f.tot), 6)) + (nu ? ' · hier ben je' : '')), h('p', null, f.tekst)]);
    })));
  }

  // ---------- Kracht ----------
  function oefenKaart(naam, reeks, pil, kies) {
    var o = M.OEFENING[naam], beeld = window.Oefening ? window.Oefening.maak(naam) : null;
    return h('article', { class: 'oefening' }, [beeld,
      h('div', { class: 'tekst' }, [h('h3', null, naam), h('p', { class: 'reeks' }, [reeks, pil ? h('span', { class: 'pil geel' }, pil) : null]), h('p', null, o[1]),
        h('p', { class: 'voor' }, 'Goed voor: ' + o[0].charAt(0).toLowerCase() + o[0].slice(1)), h('p', { class: 'nodig' }, o[4] ? 'Nodig: ' + o[4] : 'Zonder materiaal'),
        kies ? h('button', { type: 'button', class: 'tekstknop', 'aria-label': 'Kies ' + naam + ' voor deze week', onclick: function (ev) { doe(ev.currentTarget, kies).catch(function () {}); } }, 'Kies voor deze week') : null])]);
  }
  function tekenKracht() {
    var hok = $('kracht-lijst'), echt = S.geladen && huidigeWeek() >= 1 && huidigeWeek() <= N;
    var w = Math.min(N, Math.max(1, M.weekNummer(S.vandaag || M.naarIso(new Date())))), fase = M.faseVan(w).id, keuzes = echt ? keuzesVan(w) : {};
    var merk = w + '|' + echt + '|' + JSON.stringify(keuzes);
    if (hok.getAttribute('data-stand') === merk) return;
    hok.setAttribute('data-stand', merk); hok.textContent = '';
    [['a', 'Kracht A · benen en romp'], ['b', 'Kracht B · bovenlichaam, heupen en romp']].forEach(function (p) {
      var deze = {}; M.krachtVanWeek(w, p[0], keuzes[p[0]]).forEach(function (o) { deze[o.naam] = o; });
      hok.appendChild(h('h2', null, p[1]));
      M.PLEKKEN[p[0]].forEach(function (plek) {
        var actief = !plek.fasen || plek.fasen.indexOf(fase) >= 0;
        hok.appendChild(h('h3', { class: 'plekkop' }, [plek.plek, h('small', null, plek.oef.length + ' varianten' + (actief ? '' : ' · niet in deze fase'))]));
        hok.appendChild(h('div', { class: 'oefeningen' }, plek.oef.map(function (naam) {
          var d = deze[naam];
          return oefenKaart(naam, d ? d.reeks : M.reeksVan(naam, fase, false, w), d ? (d.gekozen ? 'Deze week, zelf gekozen' : 'Deze week') : '',
            !d && actief && echt ? function () { return zetKeuze(w, p[0], plek.plek, naam); } : null);
        })));
      });
    });
  }
  /* De oefeningen van een krachttraining, klein, in de kaart van die training. */
  function oefeningenVan(s) {
    var lijst = M.krachtVanWeek(s.week, s.kracht, keuzesVan(s.week)[s.kracht]).filter(function (o) { return !(s.licht && o.plek === 'Sprong'); });
    var magKiezen = !s.licht && s.week <= huidigeWeek() && s.datum >= S.vandaag;
    return h('div', { class: 'oefeningen rij' }, lijst.map(function (o) {
      var beeld = window.Oefening ? window.Oefening.maak(o.naam) : null, volgende = o.varianten[(o.varianten.indexOf(o.naam) + 1) % o.varianten.length];
      return h('article', { class: 'oefening' }, [beeld, h('div', { class: 'tekst' }, [
        h('h3', null, o.naam), h('p', { class: 'reeks' }, [s.licht ? '1-2 series, half gewicht' : o.reeks, o.gekozen ? h('span', { class: 'pil geel' }, 'Zelf gekozen') : o.nieuw ? h('span', { class: 'pil geel' }, 'Nieuw') : null]),
        h('p', null, o.hoe), o.nodig ? h('p', { class: 'nodig' }, 'Nodig: ' + o.nodig) : null,
        magKiezen && o.varianten.length > 1 ? h('button', { type: 'button', class: 'tekstknop', 'aria-label': 'Wissel ' + o.naam + ' voor ' + volgende,
          onclick: function (ev) { doe(ev.currentTarget, function () { return zetKeuze(s.week, s.kracht, o.plek, volgende); }).catch(function () {}); } }, 'Andere variant') : null])]);
    }));
  }

  // ---------- Vorm ----------
  function laatste(veld, dagen) {
    var uit = [];
    for (var t = 0; t < dagen; t++) { var d = S.wel[M.plusDagen(S.vandaag, -t)]; if (d && d[veld] > 0) uit.push(d[veld]); }
    return uit;
  }
  /* Haar hartslagzones op één plek: de grenzen zoals ze bij intervals.icu staan (dezelfde als op het horloge), wat elke zone in het
     schema betekent, en de laatste uitslag van de veldtests. */
  var ZONE_WAARVOOR = ['Herstel', 'Duur: je kunt hele zinnen praten', 'Tempo en wedstrijdtempo: korte zinnen lukken nog', 'Drempel', 'Boven de drempel'];
  function laatsteTest(sport) {
    var beste = null;
    Object.keys(S.wel).forEach(function (d) { var t = ((S.wel[d].eigen || {}).t || {})[sport]; if (t && (!beste || d > beste.datum)) beste = { datum: d, waarden: t }; });
    if (!beste) return null;
    beste.uitslag = M.testUitslag(sport, sport === 'loop' ? { hartslag: beste.waarden[0], km: beste.waarden[1] } : { watt: beste.waarden[0], hartslag: beste.waarden[1] });
    return beste.uitslag ? beste : null;
  }
  function zoneKaart() {
    var z = S.zones || {}, loop = z.loop, fiets = z.fiets, hok = h('div', null), regels = [];
    var cel = function (g, k) { var b = g ? M.zoneSlagen(g.grenzen, 'Z' + k) : null; return b ? (b.van ? b.van + ' tot ' + b.tot : 'tot ' + b.tot) : ''; };
    if (!loop && !fiets) {
      hok.appendChild(h('div', { class: 'kaart' }, h('p', { style: 'margin:0' }, 'Je zones staan nog niet in intervals.icu. Na de looptest in week ' + M.SEIZOEN.tests.loop[0] + ' en de fietstest in week ' + M.SEIZOEN.tests.fiets[0] + ' vul je daar je drempel in. Daarna staan je zones hier en bij elke training.')));
    } else {
      var rijen = [];
      for (var k = 1; k <= 5; k++) {
        if (!cel(loop, k) && !cel(fiets, k)) continue;
        rijen.push(h('tr', null, [h('td', null, [h('strong', null, 'Zone ' + k), h('br'), h('small', { style: 'color:var(--zacht)' }, ZONE_WAARVOOR[k - 1])]), h('td', { class: 'n' }, cel(loop, k)), h('td', { class: 'n' }, cel(fiets, k))]));
      }
      hok.appendChild(h('div', { class: 'kaart tabel' }, h('table', null, [h('thead', null, h('tr', null, ['Zone', 'Lopen', 'Fietsen'].map(function (kop) { return h('th', null, kop); }))), h('tbody', null, rijen)])));
      regels.push('In slagen per minuut, zoals ze in intervals.icu staan.');
    }
    var ro = M.richtOverzicht(), tabel = function (kop, eenheid, lijst) {
      return h('div', { class: 'kaart tabel', style: 'margin-top:12px' }, h('table', null, [h('thead', null, h('tr', null, [h('th', null, kop), h('th', null, eenheid)])),
        h('tbody', null, lijst.map(function (x) { return h('tr', null, [h('td', null, Hoofd(x.naam)), h('td', { class: 'n' }, x.tekst)]); }))]));
    };
    hok.appendChild(tabel('Lopen', 'Tempo per km', ro.loop));
    if (!ro.uitTest) regels.push('Tempo geschat uit je ' + M.SEIZOEN.tempoBron + '. Na de looptest in week ' + M.SEIZOEN.tests.loop[0] + ' rekent de app opnieuw.');
    if (ro.fiets.length) { hok.appendChild(tabel('Fietsen, binnen', 'Watt', ro.fiets)); regels.push('Buiten rijd je op hartslag en gevoel.'); }
    else regels.push('Vermogen voor binnen volgt na de fietstest in week ' + M.SEIZOEN.tests.fiets[0] + '.');
    var lt = laatsteTest('loop'), ft = laatsteTest('fiets');
    if (lt) regels.push('Looptest van ' + M.datumKort(lt.datum) + ': drempelhartslag ' + lt.uitslag.drempelHartslag + (lt.uitslag.drempelTempo ? ', drempeltempo ' + lt.uitslag.drempelTempo + ' per km' : '') + '.' +
      (loop && loop.drempel && Math.abs(loop.drempel - lt.uitslag.drempelHartslag) > 1 ? ' In intervals.icu staat ' + loop.drempel + ': zet die gelijk aan je test.' : ''));
    if (ft) regels.push('Fietstest van ' + M.datumKort(ft.datum) + ': drempelvermogen ' + ft.uitslag.drempelVermogen + ' watt' + (ft.uitslag.testHartslag ? ', hartslag in de test ' + ft.uitslag.testHartslag : '') + '.');
    if (!lt && !ft && (loop || fiets)) regels.push('Nog geen test ingevuld. De looptest staat in week ' + M.SEIZOEN.tests.loop.join(' en ') + ', de fietstest in week ' + M.SEIZOEN.tests.fiets.join(' en ') + '.');
    regels.forEach(function (r) { hok.appendChild(h('p', { class: 'bron' }, r)); });
    // Een test invullen los van de testdag: de laatste uitslag staat erin en is te wijzigen.
    var losse = function (sport, t) { return testBlok({ sport: sport, datum: t ? t.datum : S.vandaag, id: 'los-' + sport }, 'vorm', true); };
    var klap = h('details', { class: 'kaart testklap', style: 'margin-top:12px', open: !!S.testOpen }, [h('summary', null, lt || ft ? 'Test invullen of wijzigen' : 'Test invullen'), losse('loop', lt), losse('fiets', ft)]);
    klap.addEventListener('toggle', function () { S.testOpen = klap.open; });
    hok.appendChild(klap);
    return hok;
  }
  function tekenVorm() {
    var blad = $('blad-vorm'); blad.textContent = '';
    var nuW = huidigeWeek(), wel = Object.keys(S.wel).map(function (k) { return S.wel[k]; });
    blad.appendChild(h('div', { class: 'bladkop' }, h('h1', { id: 'kop-vorm' }, 'Hoe gaat het')));
    blad.appendChild(h('p', { class: 'onder' }, 'Wat je invulde en wat je horloge mat, vergeleken met wat voor jou normaal is.'));
    var gepland = 0, gedaan = 0;
    for (var k = Math.max(1, nuW - 3); k <= Math.min(N, nuW); k++) { var ss = sessiesVanWeek(k), kp = koppel(ss); ss.forEach(function (s) { if (s.datum >= S.vandaag) return; gepland++; var st = statusVan(s, kp); if (st === 'gedaan' || st === 'ingekort') gedaan++; }); }
    // per cijfer: naam en oordeel, het verloop van zeven dagen, en het getal
    var regel = function (c) {
      var dagen = [], lo = Infinity, hi = -Infinity;
      for (var t = 6; t >= 0; t--) { var v = (S.wel[M.plusDagen(S.vandaag, -t)] || {})[c.veld]; v = v > 0 ? v : null; dagen.push(v); if (v != null) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }
      var span = (hi - lo) || 1;
      return h('div', { class: 'cijfer ' + (c.waarde ? c.cls : '') }, [
        h('div', { class: 'wat' }, [h('strong', null, c.naam), h('span', { class: 'st ' + (c.waarde ? c.cls : '') }, c.waarde ? c.oordeel : 'Nog geen gegevens')]),
        c.waarde ? h('div', { class: 'verloop', 'aria-hidden': 'true' }, dagen.map(function (v, i) { return h('i', { class: i === 6 ? 'nu' : '', style: 'height:' + (v == null ? 3 : Math.round(16 + (v - lo) / span * 16)) + 'px' }); })) : null,
        h('span', { class: 'w' }, c.waarde || '-')
      ]);
    };
    var op = gepland ? gedaan / gepland >= 0.8 : false;
    blad.appendChild(h('div', { class: 'kaart cijfers' }, horlogeCijfers().map(regel).concat([
      h('div', { class: 'cijfer ' + (gepland ? (op ? 'goed' : 'let') : '') }, [
        h('div', { class: 'wat' }, [h('strong', null, 'Trainingen'), h('span', { class: 'st ' + (gepland ? (op ? 'goed' : 'let') : '') }, gepland ? (op ? 'Op schema' : 'Minder dan gepland') + ', laatste 4 weken' : 'Nog geen weken gehad')]),
        h('span', { class: 'w' }, gepland ? gedaan + ' / ' + gepland : '-')
      ]),
      h('p', { class: 'bron' }, 'De staafjes zijn de laatste 7 dagen.')
    ])));

    // gedaan van gepland, per week
    var rijen = [nuW, nuW - 1, nuW - 2].filter(function (k) { return k >= 1 && k <= N; }).map(weekCijfers).filter(function (c) { return c.gepland; });
    if (rijen.length) {
      blad.appendChild(h('h2', null, 'Gedaan van gepland'));
      blad.appendChild(h('div', { class: 'kaart', style: 'padding-top:6px;padding-bottom:6px' }, rijen.map(function (c) {
        return h('div', { class: 'voortgang' + (c.w === nuW ? ' nu' : '') }, [
          h('div', null, [h('span', null, c.w === nuW ? 'Deze week' : 'Week van ' + M.datumKort(M.weekStart(c.w))), h('span', null, [h('b', null, M.duur(c.gedaan || 0)), ' van ' + M.duur(c.gepland)])]),
          h('span', { class: 'spoor' }, h('i', { style: 'width:' + Math.min(100, Math.round((c.gedaan || 0) / c.gepland * 100)) + '%' }))
        ]);
      })));
    }

    // acht weken per sport
    var weken = []; for (var w = nuW - 7; w <= nuW; w++) weken.push(weekCijfers(w));
    var top = Math.max(4, Math.ceil(Math.max.apply(null, weken.map(function (c) { return (c.gedaan || 0) / 60; })) / 2) * 2);
    var svg = sv('svg', { viewBox: '0 0 640 210', role: 'img', 'aria-label': 'Trainingsuren per week in de laatste 8 weken, verdeeld over zwemmen, fietsen, lopen en kracht' });
    var L = 36, R = 634, T = 14, Bo = 170, stap = (R - L) / 8, y = function (u) { return Bo - (u / top) * (Bo - T); };
    for (var u = 0; u <= top; u += top / 4) { svg.appendChild(sv('line', { x1: L, x2: R, y1: y(u), y2: y(u), stroke: 'var(--lijn)', 'stroke-width': 1 })); svg.appendChild(sv('text', { x: L - 6, y: y(u) + 4, 'text-anchor': 'end' }, komma(u) + ' u')); }
    var tabelRijen = [];
    weken.forEach(function (c, i) {
      var onder = 0, x = L + i * stap + 12, som = 0;
      ['zwem', 'fiets', 'loop', 'kracht'].forEach(function (k2) {
        var uur = c.perSport[k2] / 60; if (!uur) return;
        svg.appendChild(sv('rect', { x: x, y: y(onder + uur), width: stap - 24, height: Math.max(1, y(onder) - y(onder + uur) - 2), rx: 1.5, fill: 'var(--' + k2 + ')' }));
        onder += uur; som += uur;
      });
      if (c.gepland) svg.appendChild(sv('line', { x1: x - 5, x2: x + stap - 19, y1: y(c.gepland / 60), y2: y(c.gepland / 60), stroke: 'var(--accent)', 'stroke-width': 2 }));
      svg.appendChild(sv('text', { x: x + (stap - 24) / 2, y: y(som) - 5, 'text-anchor': 'middle' }, som ? komma(som) : ''));
      svg.appendChild(sv('text', { x: x + (stap - 24) / 2, y: Bo + 16, 'text-anchor': 'middle' }, M.datumKort(M.weekStart(c.w))));
      tabelRijen.push(h('tr', null, [h('td', null, M.datumKort(M.weekStart(c.w))), ['zwem', 'fiets', 'loop', 'kracht'].map(function (k3) { return h('td', { class: 'n' }, M.duur(c.perSport[k3])); }), h('td', { class: 'n' }, c.gepland ? M.duur(c.gepland) : '')]));
    });
    blad.appendChild(h('h2', null, 'Je laatste 8 weken'));
    blad.appendChild(h('div', { class: 'kaart schuif' }, [svg, h('div', { class: 'legenda', style: 'margin-top:8px' }, [['zwem', 'zwemmen'], ['fiets', 'fietsen'], ['loop', 'lopen'], ['kracht', 'kracht']].map(function (p) {
      return h('span', null, [h('span', { class: 'stip', style: 'background:var(--' + p[0] + ')' }), p[1]]);
    }).concat([h('span', null, [h('span', { class: 'stip', style: 'background:var(--accent);height:3px;width:14px;vertical-align:middle' }), 'gepland'])]))]));
    blad.appendChild(h('details', { class: 'alstabel' }, [h('summary', null, 'Bekijk de weken als tabel'), h('div', { class: 'kaart tabel' }, h('table', null, [
      h('thead', null, h('tr', null, ['Week van', 'Zwemmen', 'Fietsen', 'Lopen', 'Kracht', 'Gepland'].map(function (k4) { return h('th', null, k4); }))), h('tbody', null, tabelRijen)]))]));
    if (weken.some(function (c) { return c.kaal; })) blad.appendChild(h('div', { class: 'melding' }, [h('strong', null, 'Van sommige trainingen komt alleen de datum binnen. '), 'Vul bij die trainingen zelf in of je ze hebt gedaan en hoe zwaar ze waren.']));

    // wat ze zelf invulde, 14 dagen
    blad.appendChild(h('h2', null, 'Wat je de laatste twee weken invulde'));
    var raster = h('div', { class: 'gevoel kaart' }), dagen = []; for (var t = 13; t >= 0; t--) dagen.push(M.plusDagen(S.vandaag, -t));
    raster.appendChild(h('div', { class: 'regel dagen' }, [h('span', null, '')].concat(dagen.map(function (d) { return h('span', null, M.DAGKORT[M.dagVanWeek(d)].charAt(0)); }))));
    [['vermoeidheid', 'Moe'], ['spierpijn', 'Spierpijn'], ['slaap', 'Slaap']].forEach(function (p) {
      raster.appendChild(h('div', { class: 'regel' }, [h('span', null, p[1])].concat(dagen.map(function (d) { var v = (S.wel[d] || {})[p[0]]; return h('span', { class: 'v' + (v ? ' v' + v : ''), title: datumLang(d) }, v || '·'); }))));
    });
    blad.appendChild(raster);
    blad.appendChild(h('p', { class: 'bron' }, '1 = goed, 4 = slecht.'));

    blad.appendChild(h('h2', null, 'Je zones en tempo'));
    blad.appendChild(zoneKaart());

    blad.appendChild(h('h2', null, 'Wanneer je stopt of hulp zoekt'));
    var sein = function (kleur, kop, tekst) { return h('div', { class: 'sein' }, [h('i', { style: 'background:var(--' + kleur + ')' }), h('div', null, [h('strong', null, kop + ' '), tekst])]); };
    blad.appendChild(h('div', { class: 'kaart stapel' }, [
      sein('stop', 'Koorts of ziek onder de nek:', 'niet trainen.'),
      sein('stop', 'Pijn die bij het lopen erger wordt of \'s nachts blijft:', 'stoppen en ernaar laten kijken door een fysiotherapeut of sportarts.'),
      sein('stop', 'Menstruatie die wegblijft, weken achter elkaar moe, vaak ziek of afvallen zonder dat je dat wilt:', 'dat kan betekenen dat je te weinig eet voor wat je traint. Ga ermee naar de huisarts of een sportarts. Meer trainen lost het niet op.')
    ]));
    blad.appendChild(h('p', { class: 'bron' }, h('a', { href: '#waarom' }, 'Hoe het schema zich aanpast')));

    blad.appendChild(h('h2', null, 'Samenvatting om te delen'));
    var tekst = samenvatting(), vak = h('textarea', { readonly: true, rows: 8, id: 'samenvatting', 'aria-label': 'Samenvatting van de laatste vier weken' }, tekst);
    blad.appendChild(h('div', { class: 'kaart' }, [
      h('div', { class: 'veld', style: 'margin:0' }, vak),
      h('div', { class: 'knoppen' }, h('button', { type: 'button', class: 'knop stil', onclick: function () {
        var klaar = function () { bericht('Gekopieerd'); }, mis = function () { vak.focus(); vak.select(); bericht('Selecteer de tekst en kopieer hem zelf'); };
        try { navigator.clipboard.writeText(tekst).then(klaar, mis); } catch (e) { mis(); }
      } }, 'Kopieer'))
    ]));
  }
  function samenvatting() {
    var nuW = huidigeWeek(), r = ['Samenvatting trainingsschema, ' + datumLang(S.vandaag) + ' (week ' + nuW + ' van ' + N + ', ' + M.faseVan(nuW).naam + ')' + (VERSIE ? ', versie ' + VERSIE + ' van de app' : ''), ''];
    for (var w = Math.max(1, nuW - 3); w <= Math.min(N, nuW); w++) {
      var c = weekCijfers(w), kp = koppel(c.sessies), st = { gedaan: 0, ingekort: 0, gemist: 0, open: 0 }, rustig = [], stevig = [];
      c.sessies.forEach(function (s) { var x = statusVan(s, kp); if (st[x] != null) st[x]++; var l = logVan(s); if (l && l.rpe) (s.rpe <= 4 ? rustig : stevig).push(l.rpe); });
      r.push('Week ' + w + (M.isHerstelweek(w) ? ' (herstelweek)' : '') + ': gepland ' + (c.gepland ? M.duur(c.gepland) : 'niets') + ', gedaan ' + M.duur(c.gedaan || 0) +
        ' (zwemmen ' + M.duur(c.perSport.zwem) + ', fietsen ' + M.duur(c.perSport.fiets) + ', lopen ' + M.duur(c.perSport.loop) + ', kracht ' + M.duur(c.perSport.kracht) + ')');
      r.push('  trainingen: ' + st.gedaan + ' gedaan, ' + st.ingekort + ' ingekort, ' + st.gemist + ' niet gedaan, ' + st.open + ' niet ingevuld' +
        (rustig.length ? '; zwaarte rustige trainingen gemiddeld ' + komma(M.gemiddelde(rustig)) : '') + (stevig.length ? '; intensieve trainingen ' + komma(M.gemiddelde(stevig)) : ''));
    }
    var g = function (veld) { var l = laatste(veld, 14); return l.length ? komma(M.gemiddelde(l)) + ' (' + l.length + ' dagen)' : 'niet ingevuld'; };
    r.push(''); r.push('Laatste 14 dagen, schaal 1 goed tot 4 slecht: vermoeidheid ' + g('vermoeidheid') + ', spierpijn ' + g('spierpijn') + ', slaap ' + g('slaap'));
    var sl = laatste('slaapUren', 14), hr = laatste('rustHr', 14), hv = laatste('hrv', 14);
    r.push('Horloge, laatste 14 dagen: slaap ' + (sl.length ? komma(M.gemiddelde(sl)) + ' uur' : 'onbekend') + ', rusthartslag ' + (hr.length ? Math.round(M.gemiddelde(hr)) : 'onbekend') + ', hartslagvariatie ' + (hv.length ? Math.round(M.gemiddelde(hv)) : 'onbekend'));
    var pijn = 0, ziek = 0, aangepast = 0;
    for (var t = 0; t < 28; t++) { var e = (S.wel[M.plusDagen(S.vandaag, -t)] || {}).eigen || {}; if (e.p) pijn++; if (e.z) ziek++; if (e.a) aangepast++; }
    r.push('Laatste 28 dagen: ' + pijn + ' dagen pijn gemeld, ' + ziek + ' dagen ziek gemeld, ' + aangepast + ' keer een voorstel goedgekeurd');
    return r.join('\n');
  }

  // ---------- Instellingen ----------
  /* Zelf kiezen op welke dagen nooit een training komt. De week wordt over de andere dagen verdeeld. */
  function vrijeDagenKaart(blad) {
    var nu = vrijeDagen(), fout = h('p', { class: 'foutregel', role: 'alert' }), beeld = h('div', { role: 'status' });
    var gekozen = function () { return [].slice.call(form.querySelectorAll('input[name=vrij]:checked')).map(function (e) { return +e.value; }); };
    var toon = function () {
      var v = gekozen(); beeld.textContent = ''; fout.textContent = '';
      if (v.length > 3) { fout.textContent = 'Kies hooguit drie vrije dagen. Het schema heeft minstens vier dagen nodig.'; return false; }
      var w = Math.min(N - 1, Math.max(1, huidigeWeek())), week = M.maakWeek(w, { vrij: v }), rijen = [];
      for (var i = 0; i < 7; i++) (function (i) {
        var d = M.plusDagen(M.weekStart(w), i), ss = week.filter(function (s) { return s.datum === d; });
        rijen.push(h('li', null, [h('b', null, M.DAGKORT[i]), ' ', ss.length ? ss.map(function (s) { return s.titel.toLowerCase(); }).join(', ') : (v.indexOf(i) >= 0 ? 'vrij' : 'rust')]));
      })(i);
      voegToe(beeld, [h('p', { class: 'bron', style: 'margin:14px 0 6px' }, 'Zo ziet week ' + w + ' er dan uit:'), h('ul', { class: 'weekbeeld' }, rijen),
        M.dagIndeling(v).let.map(function (x) { return h('p', { class: 'foutregel', style: 'margin:8px 0 0' }, x); })]);
      return true;
    };
    var form = h('form', { class: 'kaart', onchange: toon, onsubmit: function (ev) {
      ev.preventDefault();
      if (!toon()) return;
      var v = M.schoonVrij(gekozen());
      doe(form.querySelector('button[type=submit]'), function () {
        return wijzigDag(instelDatum(), function (d) { d.eigen.v = v; }).then(function () {
          var m = meeschuiven(v); S.schuifMee = m.schuif.length || m.blijft ? m : null;
          bericht('Opgeslagen'); teken();
          var k = $('vrije-dagen'); if (k && S.schuifMee) k.scrollIntoView({ block: 'start' });
        });
      }, fout).catch(function () {});
    } }, [
      h('fieldset', { class: 'vraag' }, [h('legend', null, 'Op welke dagen train je niet?'),
        h('div', { class: 'keuze zeven' }, M.DAGKORT.map(function (naam, i) { return h('label', null, [h('input', { type: 'checkbox', name: 'vrij', value: i, checked: nu.indexOf(i) >= 0, 'aria-label': M.DAGEN[i] }), h('span', null, naam)]); }))]),
      h('small', { style: 'display:block;color:var(--zacht);margin-top:8px' }, 'Staan er al trainingen in je agenda, dan vraagt de app of die mee moeten schuiven.'),
      beeld, fout, h('button', { type: 'submit', class: 'knop stil', style: 'margin-top:14px' }, 'Bewaar')
    ]);
    blad.appendChild(h('h2', { id: 'vrije-dagen', style: 'scroll-margin-top:80px' }, 'Je vrije dagen'));
    var m = S.schuifMee;
    if (m) {
      var fout2 = h('p', { class: 'foutregel', role: 'alert' });
      blad.appendChild(h('div', { class: 'advies let', style: 'margin-bottom:12px' }, [
        h('div', { class: 'stand' }, 'Al in je agenda'),
        h('h3', null, m.schuif.length ? (m.schuif.length === 1 ? '1 training hoort nu op een andere dag' : m.schuif.length + ' trainingen horen nu op een andere dag') : 'Er staat nog een training op een vrije dag'),
        m.schuif.length ? h('ul', { class: 'weekbeeld', style: 'margin:0 0 10px' }, m.schuif.map(function (x) {
          return h('li', { style: 'display:block' }, x.s.titel + ': ' + datumLang(x.s.datum) + ' wordt ' + datumLang(x.naar));
        })) : null,
        m.blijft ? h('p', { style: 'margin:0 0 8px' }, (m.blijft === 1 ? 'Eén training staat' : m.blijft + ' trainingen staan') + ' deze week nog op een vrije dag en ' + (m.blijft === 1 ? 'past' : 'passen') + ' niet vanzelf op een andere dag. Verplaats die zelf onder Week.') : null,
        h('div', { class: 'knoppen' }, [
          m.schuif.length ? h('button', { type: 'button', class: 'knop', onclick: function (ev) {
            doe(ev.currentTarget, function () {
              return naElkaar(m.schuif, function (x) { return verplaatsStil(x.s, x.week, x.naar); }).then(function () { S.schuifMee = null; bericht('Verschoven'); teken(); });
            }, fout2).catch(function () { S.schuifMee = null; teken(); bericht('Niet alles is verschoven. Kijk onder Week wat er nog staat.'); });
          } }, 'Verschuif ze mee') : null,
          h('button', { type: 'button', class: 'knop lijn', onclick: function () { S.schuifMee = null; teken(); } }, m.schuif.length ? 'Laat staan' : 'Begrepen')
        ]), fout2
      ]));
    }
    blad.appendChild(form);
    toon();
  }
  function tekenInstellingen() {
    var blad = $('blad-instellingen'); blad.textContent = '';
    var gekoppeld = S.bron.soort === 'intervals';
    blad.appendChild(h('div', { class: 'bladkop' }, [h('p', { class: 'etiket' }, 'Instellingen'), h('h1', { id: 'kop-instellingen' }, gekoppeld ? 'Gekoppeld' : 'Koppel je gegevens')]));
    if (gekoppeld) {
      blad.appendChild(h('div', { class: 'kaart' }, [
        h('p', { style: 'margin:0' }, [h('strong', null, S.meekijken
          ? 'Je kijkt mee met het intervals.icu-account' + (S.naam ? ' van ' + S.naam : '') + '. Dit toestel verandert niets en zet niets in de agenda.'
          : 'De app leest en schrijft in je eigen intervals.icu-account' + (S.naam ? ' (' + S.naam + ').' : '.'))]),
        h('div', { class: 'knoppen' }, [h('button', { type: 'button', class: 'knop stil', onclick: laad }, 'Gegevens opnieuw ophalen'),
          h('button', { type: 'button', class: 'knop lijn', onclick: function () { schrijf(OPSLAG_SLEUTEL, null); schrijf(OPSLAG_KOPIE, null); schrijf(OPSLAG_MEEKIJKEN, null); start(); bericht('Ontkoppeld'); } }, 'Ontkoppel')])
      ]));
    } else {
      blad.appendChild(h('p', { class: 'onder' }, 'Je kijkt nu naar een voorbeeld met verzonnen gegevens. Koppel je eigen account om je echte trainingen te zien en trainingen naar je horloge te sturen.'));
      var fout = h('p', { class: 'foutregel', role: 'alert' });
      var form = h('form', { class: 'kaart', autocomplete: 'off', onsubmit: function (ev) {
        ev.preventDefault();
        var veld = form.querySelector('input'), sleutel = veld.value.trim();
        if (!sleutel) { fout.textContent = 'Plak eerst je sleutel in het vak.'; veld.focus(); return; }
        doe(form.querySelector('button[type=submit]'), function () {
          var proef = new B.IntervalsBron(sleutel), mee = form.querySelector('input[name=meekijken]').checked;
          return proef.sporter().then(function () { schrijf(OPSLAG_SLEUTEL, sleutel); schrijf(OPSLAG_MEEKIJKEN, mee ? '1' : null); location.hash = '#vandaag'; return start(); });
        }, fout).catch(function () {});
      } }, [
        h('ol', { class: 'stappen' }, [
          h('li', null, ['Maak een gratis account op ', h('a', { href: 'https://intervals.icu', rel: 'noopener' }, 'intervals.icu'), '.']),
          h('li', null, 'Koppel je Garmin bij de instellingen daar, en zet alles aan: trainingen ophalen, hersteldata ophalen en geplande trainingen naar Garmin sturen.'),
          h('li', null, 'Maak een sleutel aan. Onderaan dezelfde instellingenpagina, bij de instellingen voor ontwikkelaars, staat "API key". Kopieer hem.'),
          h('li', null, 'Plak de sleutel hieronder. Doe dit op elk apparaat waarop je de app gebruikt.')
        ]),
        h('div', { class: 'veld', style: 'margin-top:14px' }, [h('label', { for: 'sleutel' }, 'Je sleutel van intervals.icu'),
          h('input', { id: 'sleutel', type: 'password', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' }),
          h('small', null, 'Geef deze sleutel aan niemand. Wie hem heeft kan bij je trainingsgegevens.')]),
        h('label', { class: 'schakel', style: 'margin:4px 0 14px' }, [h('input', { type: 'checkbox', name: 'meekijken' }), h('span', null, 'Alleen meekijken: dit toestel verandert niets')]),
        fout, h('button', { type: 'submit', class: 'knop' }, 'Koppel')
      ]);
      blad.appendChild(form);
      blad.appendChild(h('div', { class: 'knoppen' }, h('button', { type: 'button', class: 'knop lijn', onclick: function () { S.bron.opnieuw(); schrijf(OPSLAG_AFGEWEZEN, null); laad(); bericht('Voorbeeld opnieuw begonnen'); } }, 'Voorbeeld opnieuw beginnen')));
    }
    if (S.geladen) vrijeDagenKaart(blad);
  }

  // ---------- bladen wisselen ----------
  function huidigBlad() { var n = (location.hash || '').replace('#', ''); return BLADEN.indexOf(n) < 0 ? 'vandaag' : n; }
  function toonBlad() {
    var naam = huidigBlad();
    if (!S.geladen && naam !== 'kracht' && naam !== 'waarom' && naam !== 'instellingen') naam = $('storing').hidden ? naam : 'instellingen';
    BLADEN.forEach(function (b) { $('blad-' + b).classList.toggle('aan', b === naam && (S.geladen || b === 'kracht' || b === 'waarom' || b === 'instellingen')); });
    document.querySelectorAll('nav.tabs a').forEach(function (a) { if (a.getAttribute('href') === '#' + naam) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  }
  /* Gaat het opbouwen van één scherm mis, dan blijven de andere schermen werken. */
  function veilig(naam, werk) {
    try { werk(); } catch (e) {
      if (window.console) window.console.error(e);
      if (!naam) return;
      var blad = $('blad-' + naam); blad.textContent = '';
      blad.appendChild(h('div', { class: 'melding' }, [h('strong', null, 'Dit scherm kon niet worden opgebouwd. '), 'De andere schermen werken wel. ', h('button', { type: 'button', class: 'tekstknop', onclick: laad }, 'Opnieuw laden')]));
    }
  }
  function teken() {
    tekenKracht(); tekenInstellingen();
    if (S.geladen) { veilig(null, tekenRoute); if (!S.houdVandaag) veilig('vandaag', tekenVandaag); veilig('week', tekenWeek); veilig('seizoen', tekenSeizoen); veilig('vorm', tekenVorm); }
    if (window.Oefening) window.Oefening.ruimOp();
    toonBlad();
  }
  window.addEventListener('hashchange', function () { toonBlad(); window.scrollTo(0, 0); });
  // Blijft het tabblad open tot na middernacht, dan moet "vandaag" mee veranderen: anders komt de invoer bij gisteren terecht.
  // Na een half uur weg wordt alles opnieuw opgehaald, zodat een training die net van het horloge kwam erbij staat.
  var wegSinds = 0;
  function nieuweDag() { return !!S.bron && !!S.vandaag && S.bron.vandaag() !== S.vandaag; }
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { wegSinds = Date.now(); return; }
    // Eerst kijken of er een nieuwere versie staat: dan laadt de hele pagina opnieuw en hoeft het ophalen niet meer.
    if (nieuweDag() || (S.geladen && wegSinds && Date.now() - wegSinds > 30 * 60000)) controleerVersie().then(function (herlaadt) { if (!herlaadt) laad(); });
  });
  setInterval(function () { if (!document.hidden && S.geladen && nieuweDag()) laad(); }, 60000);
  if (VERSIE && $('versie')) $('versie').textContent = ' · Versie ' + VERSIE;
  /* De bestanden van de app bewaren voor als er geen verbinding is (sw.js). De eerste keer staat alles al op de pagina voordat
     sw.js meekijkt: daarom hier de bestanden van deze versie erbij zetten, en die van oudere versies opruimen. */
  function bewaarApp() {
    if (!window.caches) return;
    var eigen = function (u) { try { return new URL(u, location.href).origin === location.origin; } catch (e) { return false; } };
    var lijst = ['./', 'index.html'];
    [].forEach.call(document.querySelectorAll('script[src], link[rel=stylesheet][href], link[rel=icon][href], link[rel=apple-touch-icon][href], link[rel=manifest][href], img[src]'), function (e) {
      var u = e.getAttribute('src') || e.getAttribute('href'); if (u && eigen(u) && lijst.indexOf(u) < 0) lijst.push(u);
    });
    window.caches.open('so-app-1').then(function (kast) {
      return Promise.all(lijst.map(function (u) { return kast.add(u).then(null, function () { /* een bestand dat niet lukt houdt de rest niet tegen */ }); })).then(function () { return kast.keys(); }).then(function (alle) {
        alle.forEach(function (vraag) { var m = vraag.url.match(/[?&]v=(\d+)/); if (m && VERSIE && +m[1] < VERSIE) kast.delete(vraag); });
      });
    }).then(null, function () {});
  }
  if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0)
    navigator.serviceWorker.register('sw.js').then(function () { return navigator.serviceWorker.ready; }).then(bewaarApp, function () { /* zonder sw.js werkt de app gewoon, alleen niet zonder verbinding */ });
  tekenKracht();
  eersteControle = controleerVersie().then(null, function () { return false; });
  start();
})();
