/* Bron: waar de gegevens vandaan komen en naartoe gaan.
   IntervalsBron praat rechtstreeks met intervals.icu, met de sleutel van de sporter zelf.
   VoorbeeldBron doet hetzelfde met verzonnen gegevens, zodat de app zonder account te bekijken is.
   Beide geven dezelfde vorm terug, zodat de rest van de app het verschil niet merkt. */
(function (root, maak) {
  if (typeof module === 'object' && module.exports) module.exports = maak(require('./motor.js'));
  else root.Bron = maak(root.Motor);
})(this, function (M) {
  'use strict';

  var root = typeof window !== 'undefined' ? window : {};
  var API = 'https://intervals.icu/api/v1';
  var SOORT_NAAR_TYPE = { loop: 'Run', fiets: 'Ride', zwem: 'Swim', kracht: 'WeightTraining' };
  var TYPE_NAAR_SPORT = {
    Run: 'loop', TrailRun: 'loop', VirtualRun: 'loop', Treadmill: 'loop',
    Ride: 'fiets', VirtualRide: 'fiets', GravelRide: 'fiets', MountainBikeRide: 'fiets', EBikeRide: 'fiets', TrackRide: 'fiets',
    Swim: 'zwem', OpenWaterSwim: 'zwem',
    WeightTraining: 'kracht', Workout: 'kracht', Crossfit: 'kracht', HighIntensityIntervalTraining: 'kracht', Pilates: 'kracht', Yoga: 'kracht'
  };
  var MERK = '#stepone ', KAPOT = '#stepone-beschadigd ';

  // ----- eigen aantekeningen in het opmerkingenveld van de dag -----
  // Wat zij invult over een training (gedaan, zwaarte) is haar eigen invoer en blijft dus altijd uit te lezen,
  // ook als het horloge-merk later minder gegevens doorgeeft.
  function leesOpmerking(tekst) {
    var notitie = [], eigen = {}, bewaard = [];
    String(tekst || '').split('\n').forEach(function (regel) {
      if (regel.indexOf(MERK) === 0) {
        // Is de regel beschadigd (afgekapt, of er is iets achter getypt), dan blijft hij als gewone tekst bewaard
        // onder een andere naam, zodat een volgende opslag hem niet stilletjes wist.
        try { eigen = JSON.parse(regel.slice(MERK.length)) || {}; } catch (e) { eigen = {}; bewaard.push(KAPOT + regel.slice(MERK.length)); }
      } else if (regel.indexOf(KAPOT) === 0) { bewaard.push(regel);
      } else notitie.push(regel);
    });
    return { notitie: notitie.join('\n').trim(), eigen: eigen, bewaard: bewaard };
  }
  function maakOpmerking(notitie, eigen, bewaard) {
    var leeg = !eigen || !Object.keys(eigen).length;
    return [(notitie || '').trim()].concat(bewaard || [], leeg ? [] : [MERK + JSON.stringify(eigen)]).join('\n').replace(/^\n+/, '');
  }

  function vormActiviteit(a) {
    var kaal = !a.type && !a.moving_time; // alleen een verwijzing, geen inhoud (zo geeft intervals.icu Strava door, en straks mogelijk Garmin)
    return {
      id: String(a.id), datum: String(a.start_date_local || '').slice(0, 10), sport: TYPE_NAAR_SPORT[a.type] || (kaal ? 'onbekend' : 'anders'),
      // Bij baanzwemmen telt het horloge de rust aan de kant niet als bewegen. Het plan rekent met de hele training.
      minuten: Math.round(((TYPE_NAAR_SPORT[a.type] === 'zwem' ? a.elapsed_time || a.moving_time : a.moving_time || a.elapsed_time) || 0) / 60), rpe: a.icu_rpe || null, belasting: a.icu_training_load || null,
      naam: a.name || '', kaal: kaal
    };
  }
  function schaal(x) { return x >= 1 && x <= 4 ? Math.round(x) : null; } // de app kent alleen 1 (goed) tot en met 4 (slecht)
  function vormWelzijn(w) {
    var o = leesOpmerking(w.comments);
    return {
      datum: w.id, hrv: w.hrv || null, rustHr: w.restingHR || null, slaapUren: w.sleepSecs ? Math.round(w.sleepSecs / 360) / 10 : null,
      vermoeidheid: schaal(w.fatigue), spierpijn: schaal(w.soreness), stemming: schaal(w.mood), motivatie: schaal(w.motivation), slaap: schaal(w.sleepQuality),
      notitie: o.notitie, eigen: o.eigen, bewaard: o.bewaard
    };
  }
  function vormAfspraak(e) {
    var m = String(e.description || '').match(/\(Step One: ([a-z-]+)(?:, (so-w\d\d-[a-z0-9-]+))?\)/);
    var kenmerk = String(e.external_id || '');
    return { afspraakId: e.id, naam: kenmerk.indexOf('so-') === 0 ? kenmerk : (m && m[2]) || '', datum: String(e.start_date_local || '').slice(0, 10),
      minuten: Math.round((e.moving_time || 0) / 60), soort: m ? m[1] : null, titel: e.name || '' };
  }
  /* De tekst die bij de training in de agenda en op het horloge komt. */
  function beschrijving(sessie, uitleg) {
    var r = ['Doel: ' + sessie.doel].concat(sessie.gevoel ? ['Let op: ' + sessie.gevoel] : []), richt = M.richtVan(sessie);
    if (richt.length) r.push((sessie.sport === 'loop' ? 'Per km: ' : 'Binnen, in watt: ') + richt.map(function (x) { return x.naam + ' ' + x.tekst; }).join(', '));
    if (sessie.moment) r.push('Wanneer: ' + sessie.moment);
    r.push('');
    sessie.opbouw.forEach(function (o, i) { r.push((i + 1) + '. ' + o); });
    if (uitleg) { r.push(''); r.push('Waarom: ' + uitleg); }
    if (sessie.stappen.length) { r.push(''); r = r.concat(sessie.stappen); }
    r.push(''); r.push('(Step One: ' + sessie.soort + ', ' + sessie.id + ')');
    return r.join('\n');
  }
  function welzijnNaarApi(datum, v) {
    var uit = { id: datum };
    if (v.vermoeidheid) uit.fatigue = v.vermoeidheid;
    if (v.spierpijn) uit.soreness = v.spierpijn;
    if (v.stemming) uit.mood = v.stemming;
    if (v.motivatie) uit.motivation = v.motivatie;
    if (v.slaap) uit.sleepQuality = v.slaap;
    uit.comments = maakOpmerking(v.notitie, v.eigen, v.bewaard);
    return uit;
  }

  // ---------- intervals.icu ----------
  /* Meekijken: iemand anders dan de sporter opent haar schema op een eigen toestel. Lezen mag, schrijven niet.
     Er zitten twee sloten op: hier weigert de bron alles wat geen GET is, en alleenLezen() hieronder vervangt elke
     schrijfactie door een weigering. Zo kan een nieuwe knop in de app nooit per ongeluk in haar agenda schrijven. */
  var MEEKIJKTEKST = 'Je kijkt mee: dit toestel verandert niets.';
  var SCHRIJVERS = ['schrijfWelzijn', 'schrijfTraining', 'wisTraining', 'verplaatsTraining', 'schrijfZwaarte'];
  function alleenLezen(bron) {
    bron.alleenLezen = true;
    SCHRIJVERS.forEach(function (m) { bron[m] = function () { return Promise.reject(fout('meekijken', MEEKIJKTEKST)); }; });
    return bron;
  }
  function IntervalsBron(sleutel, opties) { this.sleutel = sleutel; this.soort = 'intervals'; this.alleenLezen = !!(opties && opties.alleenLezen); }
  IntervalsBron.prototype.wacht = 25000; // milliseconden
  IntervalsBron.prototype.vraag = function (methode, pad, inhoud) {
    if (this.alleenLezen && methode !== 'GET') return Promise.reject(fout('meekijken', MEEKIJKTEKST));
    var opties = { method: methode, headers: { Authorization: 'Basic ' + btoa('API_KEY:' + this.sleutel), Accept: 'application/json' } };
    if (inhoud !== undefined) { opties.headers['Content-Type'] = 'application/json'; opties.body = JSON.stringify(inhoud); }
    // Zwak bereik: het net antwoordt soms niet in plaats van te weigeren. Na 25 seconden telt dat als geen verbinding.
    var klok = null, stop = typeof AbortController !== 'undefined' ? new AbortController() : null;
    if (stop) { opties.signal = stop.signal; klok = setTimeout(function () { stop.abort(); }, this.wacht); }
    var klaar = function (x) { clearTimeout(klok); return x; };
    return fetch(API + pad, opties).then(klaar, function (e) { clearTimeout(klok); throw e; }).then(function (r) {
      if (r.status === 401) throw fout('sleutel', 'De sleutel klopt niet of is ingetrokken.', 401);
      if (r.status === 403) throw fout('toegang', 'intervals.icu staat dit niet toe voor dit onderdeel.', 403);
      if (r.status === 429) throw fout('druk', 'intervals.icu vraagt om even te wachten. Probeer het over een paar minuten opnieuw.', 429);
      if (!r.ok) throw fout('server', 'intervals.icu gaf een fout (' + r.status + ').', r.status);
      return r.status === 204 ? null : r.text().then(function (t) { return t ? JSON.parse(t) : null; });
    }, function () { throw fout('verbinding', 'Geen verbinding met intervals.icu. Controleer je internet.'); });
  };
  function fout(code, tekst, status) { var e = new Error(tekst); e.code = code; e.status = status || 0; return e; }

  /* De hartslagzones per sport zoals ze bij intervals.icu staan: {loop: {drempel, grenzen: [bovengrens per zone]}, fiets: {...}}.
     Het horloge gebruikt dezelfde zones. Staan ze er niet (of heet het veld anders), dan blijft het leeg en toont de app geen slagen. */
  function vormZones(a) {
    var uit = {};
    ((a && (a.sportSettings || a.sport_settings)) || []).forEach(function (s) {
      var grenzen = Array.isArray(s.hr_zones) ? s.hr_zones.filter(function (x) { return x > 0; }) : [];
      if (!grenzen.length) return;
      (s.types || []).forEach(function (t) { var sp = TYPE_NAAR_SPORT[t]; if ((sp === 'loop' || sp === 'fiets') && !uit[sp]) uit[sp] = { drempel: s.lthr > 0 ? Math.round(s.lthr) : null, grenzen: grenzen }; });
    });
    return uit;
  }
  IntervalsBron.prototype.sporter = function () {
    return this.vraag('GET', '/athlete/0').then(function (a) { return { id: a.id, naam: a.firstname || String(a.name || '').split(' ')[0] || '', zones: vormZones(a) }; });
  };
  IntervalsBron.prototype.activiteiten = function (van, tot) {
    return this.vraag('GET', '/athlete/0/activities?oldest=' + van + '&newest=' + tot + 'T23:59:59&fields=id,start_date_local,type,moving_time,elapsed_time,icu_rpe,icu_training_load,name').then(function (l) { return (l || []).map(vormActiviteit); });
  };
  IntervalsBron.prototype.welzijn = function (van, tot) {
    return this.vraag('GET', '/athlete/0/wellness?oldest=' + van + '&newest=' + tot + '&fields=id,hrv,restingHR,sleepSecs,fatigue,soreness,mood,motivation,sleepQuality,comments').then(function (l) { return (l || []).map(vormWelzijn); });
  };
  IntervalsBron.prototype.schrijfWelzijn = function (datum, velden) {
    return this.vraag('PUT', '/athlete/0/wellness/' + datum, welzijnNaarApi(datum, velden));
  };
  IntervalsBron.prototype.agenda = function (van, tot) {
    return this.vraag('GET', '/athlete/0/events?oldest=' + van + '&newest=' + tot + '&category=WORKOUT,RACE_A').then(function (l) {
      return (l || []).map(vormAfspraak).filter(function (a) { return a.naam.indexOf('so-') === 0; });
    });
  };
  IntervalsBron.prototype.schrijfTraining = function (sessie, uitleg, afspraakId) {
    var wed = sessie.sport === 'wedstrijd';
    var inhoud = { category: wed ? 'RACE_A' : 'WORKOUT', start_date_local: sessie.datum + 'T00:00:00', type: wed ? 'Triathlon' : SOORT_NAAR_TYPE[sessie.sport],
      name: sessie.titel, description: beschrijving(sessie, uitleg), moving_time: sessie.minuten * 60, external_id: sessie.id };
    var klaar = afspraakId ? this.vraag('PUT', '/athlete/0/events/' + afspraakId, inhoud) : this.vraag('POST', '/athlete/0/events?upsertOnUid=false', inhoud);
    return klaar.then(vormAfspraak);
  };
  IntervalsBron.prototype.wisTraining = function (afspraakId) {
    return this.vraag('DELETE', '/athlete/0/events/' + afspraakId).then(null, function (e) { if (e.status === 404) return null; throw e; });
  };
  /* Alleen de dag wijzigen. Naam en tekst blijven zoals ze zijn, dus ook wat ze er zelf bij heeft gezet. */
  IntervalsBron.prototype.verplaatsTraining = function (afspraakId, datum) {
    return this.vraag('PUT', '/athlete/0/events/' + afspraakId, { start_date_local: datum + 'T00:00:00' }).then(vormAfspraak);
  };
  IntervalsBron.prototype.schrijfZwaarte = function (activiteitId, rpe) { return this.vraag('PUT', '/activity/' + activiteitId, { icu_rpe: rpe }); };
  IntervalsBron.prototype.vandaag = function () { return M.naarIso(new Date()); };

  // ---------- voorbeeld ----------
  var VOORBEELD_VANDAAG = M.plusDagen(M.SEIZOEN.start, 16); // woensdag in week 3
  var OPSLAG = 'so-voorbeeld-4'; // nieuw nummer bij een andere startdatum: oude voorbeeldgegevens kloppen dan niet meer
  function willekeur(zaad) { var s = zaad; return function () { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }

  function maakVoorbeeld() {
    var kans = willekeur(7), act = [], wel = {}, afs = [], nr = 1, afNr = 1;
    var vandaag = VOORBEELD_VANDAAG;
    function doe(datum, sport, minuten, rpe) { act.push({ id: 'v' + (nr++), datum: datum, sport: sport, minuten: minuten, rpe: null, belasting: null, naam: '', kaal: false }); return rpe; }
    function dag(datum) { return wel[datum] || (wel[datum] = { datum: datum, hrv: null, rustHr: null, slaapUren: null, vermoeidheid: null, spierpijn: null, stemming: null, motivatie: null, slaap: null, notitie: '', eigen: {} }); }
    // zes weken voor de start van het schema: haar eigen ritme
    for (var k = 6; k >= 1; k--) {
      var ma = M.plusDagen(M.SEIZOEN.start, -7 * k);
      doe(M.plusDagen(ma, 1), 'loop', 30 + Math.round(kans() * 2) * 5); doe(M.plusDagen(ma, 1), 'kracht', 35);
      doe(M.plusDagen(ma, 2), 'zwem', 40);
      if (k !== 4) doe(M.plusDagen(ma, 3), 'fiets', 50 + Math.round(kans() * 3) * 5);
      if (k % 2) doe(M.plusDagen(ma, 4), 'loop', 25);
      if (k !== 2) doe(M.plusDagen(ma, 4), 'kracht', 30);
      doe(M.plusDagen(ma, 6), 'zwem', 45); doe(M.plusDagen(ma, 6), 'loop', 40 + Math.round(kans() * 2) * 5);
    }
    // week 1 en 2 van het schema: gepland en grotendeels gedaan; week 3 loopt
    [1, 2, 3].forEach(function (w) {
      M.maakWeek(w).forEach(function (s) {
        afs.push({ afspraakId: afNr++, naam: s.id, datum: s.datum, minuten: s.minuten, soort: s.soort, titel: s.titel });
        if (s.datum >= vandaag) return;
        if (w === 2 && s.sleutel === 'loop-vr') return;                 // gemist
        var korter = w === 2 && s.sleutel === 'fiets-do' ? 15 : 0;     // ingekort
        doe(s.datum, s.sport, s.minuten - korter + (kans() > 0.6 ? 5 : 0));
        var rpe = s.rpe + (kans() > 0.75 ? 1 : 0) + (w === 3 && s.sleutel === 'loop-di' ? 3 : 0);
        dag(s.datum).eigen.l = dag(s.datum).eigen.l || {};
        dag(s.datum).eigen.l[s.id] = ['g', rpe];
      });
    });
    // de looptest van week 2 is ingevuld, zodat het voorbeeld de zones met een uitslag laat zien
    M.maakWeek(2).forEach(function (s) { if (s.soort === 'test' && s.sport === 'loop') { dag(s.datum).eigen.t = { loop: [172, 6.4] }; } });
    // wat het horloge mat, 60 dagen terug; de laatste dagen iets minder hersteld
    for (var t = 60; t >= 0; t--) {
      var d = dag(M.plusDagen(vandaag, -t));
      d.hrv = Math.round((t < 5 ? 57 : 66) + (kans() - 0.5) * 8);
      d.rustHr = Math.round((t < 2 ? 55 : 52) + (kans() - 0.5) * 3);
      d.slaapUren = Math.round((t === 0 ? 6.4 : 7.4 + kans() * 1.2) * 10) / 10;
      if (t > 0 && t < 17 && kans() > 0.25) { d.vermoeidheid = t < 3 ? 3 : 1 + Math.round(kans() * 1.4); d.spierpijn = 1 + Math.round(kans() * 1.3); d.stemming = 1 + Math.round(kans()); d.motivatie = 1 + Math.round(kans()); d.slaap = 1 + Math.round(kans() * 1.5); }
    }
    return { activiteiten: act, welzijn: wel, agenda: afs, afNr: afNr };
  }

  function VoorbeeldBron() {
    this.soort = 'voorbeeld';
    var bewaard = null;
    try { bewaard = JSON.parse(root.localStorage.getItem(OPSLAG)); } catch (e) { bewaard = null; }
    this.d = bewaard || maakVoorbeeld();
  }
  VoorbeeldBron.prototype.bewaar = function () { try { root.localStorage.setItem(OPSLAG, JSON.stringify(this.d)); } catch (e) { /* zonder opslag werkt het voorbeeld ook */ } };
  VoorbeeldBron.prototype.opnieuw = function () { try { root.localStorage.removeItem(OPSLAG); } catch (e) { /* niets */ } this.d = maakVoorbeeld(); };
  function klaar(x) { return new Promise(function (ok) { setTimeout(function () { ok(x); }, 120); }); }
  function tussen(d, van, tot) { return d >= van && d <= tot; }
  VoorbeeldBron.prototype.sporter = function () { return klaar({ id: 'voorbeeld', naam: '', zones: { loop: { drempel: 172, grenzen: [146, 153, 162, 170, 175, 182, 195] }, fiets: { drempel: 165, grenzen: [134, 147, 154, 163, 168, 175, 190] } } }); };
  VoorbeeldBron.prototype.activiteiten = function (van, tot) { return klaar(this.d.activiteiten.filter(function (a) { return tussen(a.datum, van, tot); })); };
  VoorbeeldBron.prototype.welzijn = function (van, tot) {
    var w = this.d.welzijn;
    return klaar(Object.keys(w).filter(function (k) { return tussen(k, van, tot); }).sort().map(function (k) { return JSON.parse(JSON.stringify(w[k])); }));
  };
  VoorbeeldBron.prototype.schrijfWelzijn = function (datum, v) {
    var d = this.d.welzijn[datum] || (this.d.welzijn[datum] = { datum: datum, hrv: null, rustHr: null, slaapUren: null });
    ['vermoeidheid', 'spierpijn', 'stemming', 'motivatie', 'slaap'].forEach(function (k) { if (v[k]) d[k] = v[k]; });
    d.notitie = v.notitie || ''; d.eigen = JSON.parse(JSON.stringify(v.eigen || {}));
    this.bewaar(); return klaar(null);
  };
  VoorbeeldBron.prototype.agenda = function (van, tot) { return klaar(this.d.agenda.filter(function (a) { return tussen(a.datum, van, tot); }).map(function (a) { return JSON.parse(JSON.stringify(a)); })); };
  VoorbeeldBron.prototype.schrijfTraining = function (sessie, uitleg, afspraakId) {
    var a = null, lijst = this.d.agenda;
    if (afspraakId) lijst.forEach(function (x) { if (x.afspraakId === afspraakId) a = x; });
    if (!a) { a = { afspraakId: this.d.afNr++ }; lijst.push(a); }
    a.naam = sessie.id; a.datum = sessie.datum; a.minuten = sessie.minuten; a.soort = sessie.soort; a.titel = sessie.titel;
    this.bewaar(); return klaar(JSON.parse(JSON.stringify(a)));
  };
  VoorbeeldBron.prototype.verplaatsTraining = function (afspraakId, datum) {
    var a = null; this.d.agenda.forEach(function (x) { if (x.afspraakId === afspraakId) a = x; });
    if (!a) return Promise.reject(fout('server', 'Deze training bestaat niet meer.', 404));
    a.datum = datum; this.bewaar(); return klaar(JSON.parse(JSON.stringify(a)));
  };
  VoorbeeldBron.prototype.wisTraining = function (afspraakId) { this.d.agenda = this.d.agenda.filter(function (x) { return x.afspraakId !== afspraakId; }); this.bewaar(); return klaar(null); };
  VoorbeeldBron.prototype.schrijfZwaarte = function (id, rpe) { this.d.activiteiten.forEach(function (a) { if (a.id === id) a.rpe = rpe; }); this.bewaar(); return klaar(null); };
  VoorbeeldBron.prototype.vandaag = function () { return VOORBEELD_VANDAAG; };

  return { IntervalsBron: IntervalsBron, VoorbeeldBron: VoorbeeldBron, alleenLezen: alleenLezen, SCHRIJVERS: SCHRIJVERS, leesOpmerking: leesOpmerking, maakOpmerking: maakOpmerking,
    beschrijving: beschrijving, vormZones: vormZones, vormActiviteit: vormActiviteit, vormWelzijn: vormWelzijn, vormAfspraak: vormAfspraak, welzijnNaarApi: welzijnNaarApi };
});
