// Tests voor de rekenregels. Draaien met: node test/motor.test.js
var M = require('../motor.js');
var fout = 0, goed = 0;
function test(naam, f) {
  try { f(); goed++; } catch (e) { fout++; console.log('FOUT  ' + naam + '\n      ' + e.message); }
}
function is(a, b, wat) { if (a !== b) throw new Error((wat || '') + ' verwacht ' + JSON.stringify(b) + ', kreeg ' + JSON.stringify(a)); }
function waar(x, wat) { if (!x) throw new Error(wat || 'niet waar'); }

// Het seizoen: 27 weken, van maandag 4 januari tot de wedstrijd op zondag 11 juli 2027.
var N = M.AANTAL_WEKEN, B2 = 5, AFB = 26; // B2 = eerste week van Basis 2, AFB = eerste week van de afbouw
test('datums', function () {
  is(N, 27); is(M.SEIZOEN.fasen[1].van, B2); is(M.SEIZOEN.fasen[4].van, AFB);
  is(M.weekNummer('2027-01-04'), 1); is(M.weekNummer('2027-01-10'), 1); is(M.weekNummer('2027-01-11'), 2);
  is(M.weekNummer('2027-01-02'), 0); is(M.weekNummer('2026-12-15'), -2, 'voor de start'); is(M.weekNummer('2027-07-11'), N);
  is(M.weekStart(N), '2027-07-05'); is(M.dagVanWeek('2027-07-11'), 6); is(M.dagVanWeek('2027-01-04'), 0);
  is(M.weekStart(4), '2027-01-25', 'de eerste herstelweek valt in de toetsweek van eind januari'); is(M.isHerstelweek(4), true);
  is(M.plusDagen('2027-03-27', 2), '2027-03-29', 'zomertijd');
  is(M.duur(335), '5 u 35'); is(M.duur(45), '45 min'); is(M.duur(60), '1 u');
});

test('week 1: acht trainingen, ruim zes en een half uur', function () {
  var w = M.maakWeek(1), t = M.weekTotaal(w);
  is(w.length, 8); is(t.alles, 395); is(t.zwem, 95); is(t.fiets, 75); is(t.loop, 155); is(t.kracht, 70);
  var fiets = w.filter(function (s) { return s.sleutel === 'fiets-do'; })[0];
  is(fiets.opbouw[1], '4 × 8 min stevig, met 4 min rustig ertussen'); is(fiets.opbouw[2], '17 min uitfietsen');
});

test('alle weken: totaal dicht bij het plan, zaterdag vrij, unieke namen', function () {
  is(M.maakWeek(N + 1).length, 0, 'na de wedstrijd is er geen week meer');
  for (var w = 1; w <= N; w++) {
    var s = M.maakWeek(w), t = M.weekTotaal(s), plan = M.SEIZOEN.uren[w - 1] * 60, ids = {};
    waar(s.length >= 4, 'week ' + w + ' heeft trainingen');
    s.forEach(function (x) {
      waar(M.dagVanWeek(x.datum) !== 5, 'week ' + w + ': training op zaterdag');
      waar(M.dagVanWeek(x.datum) !== 0, 'week ' + w + ': training op maandag');
      waar(!ids[x.id], 'dubbele naam ' + x.id); ids[x.id] = 1;
      waar(M.weekNummer(x.datum) === w, 'datum buiten de week');
      waar(x.sport === 'wedstrijd' || x.minuten >= 10, 'week ' + w + ' ' + x.id + ' te kort: ' + x.minuten);
      waar(x.titel && x.opbouw.length, 'geen inhoud ' + x.id);
      // de stappen voor het horloge tellen op tot de duur van de training
      if (x.stappen.length) {
        var som = 0; x.stappen.forEach(function (r) { var m = r.match(/ (\d+)m /); waar(m, 'stap zonder duur: ' + r); som += +m[1]; });
        is(som, x.minuten, 'week ' + w + ' ' + x.id + ' stappen');
      }
    });
    // de eerste week van een fase mag iets onder het plan blijven: de opbouw per sport gaat voor het weektotaal
    if (w < N) waar(Math.abs(t.alles - plan) <= plan * 0.12, 'week ' + w + ': ' + t.alles + ' min tegen plan ' + plan);
  }
});

test('opbouw: lange rit op zondag, lange loop op vrijdag, week in mei rond 10 u 20', function () {
  var w = M.maakWeek(19), rit = w.filter(function (s) { return s.sleutel === 'fiets-zo'; })[0], loop = w.filter(function (s) { return s.sleutel === 'loop-vr'; })[0];
  is(M.dagVanWeek(rit.datum), 6); is(M.dagVanWeek(loop.datum), 4);
  waar(rit.minuten >= 170 && rit.minuten <= 210, 'lange rit ' + rit.minuten);
  waar(loop.minuten >= 80 && loop.minuten <= 110, 'lange loop ' + loop.minuten);
});

test('herstelweek: kracht korter, minder uren', function () {
  var w4 = M.weekTotaal(M.maakWeek(4)), w3 = M.weekTotaal(M.maakWeek(3));
  waar(w4.alles < w3.alles * 0.8); waar(w4.kracht < w3.kracht);
});

test('wedstrijdweek', function () {
  var w = M.maakWeek(N);
  is(w[w.length - 1].sport, 'wedstrijd'); is(w[w.length - 1].datum, '2027-07-11');
});

test('uitleg noemt de dagen eromheen en de plek in het schema', function () {
  var w = M.maakWeek(1);
  var wo = M.uitleg(w.filter(function (s) { return s.sleutel === 'zwem-wo'; })[0], w);
  waar(/Gisteren stond .*beenkracht/.test(wo), wo);
  waar(/Morgen volgt een stevige fietstraining/.test(wo), wo);
  var zo = M.uitleg(w.filter(function (s) { return s.sleutel === 'loop-zo'; })[0], w);
  waar(/Na de rustdag van gisteren/.test(zo), zo);
  var a = M.uitleg(w.filter(function (s) { return s.sleutel === 'kracht-a'; })[0], w);
  waar(/dezelfde dag als een rustige loop/.test(a), a);
  waar(/week 1 van 4 van Basis 1/.test(M.plekInSchema(1)), M.plekInSchema(1)); waar(/Nog 26 weken tot de start/.test(M.plekInSchema(1)), M.plekInSchema(1));
  waar(/Volgende week is een herstelweek/.test(M.plekInSchema(3)), M.plekInSchema(3));
  waar(/herstelweek/.test(M.plekInSchema(4)));
  for (var k = 1; k <= N; k++) M.maakWeek(k).forEach(function (s) { var u = M.uitleg(s, M.maakWeek(k)); waar(u.length > 30 && !/undefined|null/.test(u), 'week ' + k + ' ' + s.id + ': ' + u); });
});

function dagInvoer(checkin, extra) {
  var w = M.maakWeek(3), datum = M.plusDagen(M.weekStart(3), 3); // donderdag: stevige fiets
  var o = { datum: datum, sessies: w.filter(function (s) { return s.datum === datum; }), checkin: checkin, welzijn: [], logs: [] };
  for (var k in (extra || {})) o[k] = extra[k];
  return o;
}
var GOED = { vermoeidheid: 2, spierpijn: 1, stemming: 2, motivatie: 2, slaap: 2, pijn: 0, ziek: 0 };
function met(o) { var c = {}; for (var k in GOED) c[k] = GOED[k]; for (var j in o) c[j] = o[j]; return c; }

test('beoordelen: alles goed geeft geen voorstel', function () {
  var b = M.beoordeelDag(dagInvoer(GOED));
  is(b.niveau, 0); is(b.wijzigingen.length, 0); is(b.kleur, 'goed');
});
test('beoordelen: een keer moe is opletten, twee dagen op rij maakt de stevige training rustig', function () {
  var b = M.beoordeelDag(dagInvoer(met({ vermoeidheid: 3 })));
  is(b.niveau, 1); is(b.wijzigingen.length, 0); is(b.kop, 'Vandaag goed opletten'); waar(b.advies.some(function (a) { return /Begin rustig/.test(a); }), b.advies.join(' '));
  var i = dagInvoer(met({ vermoeidheid: 3 }), { checkinGisteren: met({ vermoeidheid: 3 }) }), c = M.beoordeelDag(i);
  is(c.niveau, 1); is(c.wijzigingen.length, 1); is(c.wijzigingen[0].soort, 'rustig'); is(c.wijzigingen[0].minuten, i.sessies[0].minuten);
});
test('beoordelen: pijn geeft nooit groen licht en maakt ook de fietstraining rustiger', function () {
  var b = M.beoordeelDag(dagInvoer(met({ pijn: 2 })));
  is(b.niveau, 2); is(b.kleur, 'stop'); waar(b.kop !== 'Je kunt trainen zoals gepland'); is(b.wijzigingen.length, 1); is(b.wijzigingen[0].soort, 'rustig');
  var licht = M.beoordeelDag(dagInvoer(met({ pijn: 1 })));
  is(licht.niveau, 1); is(licht.wijzigingen.length, 1); is(licht.wijzigingen[0].minuten, dagInvoer(GOED).sessies[0].minuten);
});
test('beoordelen: moe en spierpijn maakt rustig en korter', function () {
  var i = dagInvoer(met({ vermoeidheid: 3, spierpijn: 3 })), b = M.beoordeelDag(i);
  is(b.niveau, 2); waar(b.wijzigingen[0].minuten < i.sessies[0].minuten);
  var na = M.pasToe(i.sessies, b.wijzigingen);
  is(na[0].soort, 'rustig'); is(na[0].sport, 'fiets'); waar(na[0].aangepast); is(na[0].id, i.sessies[0].id);
});
test('beoordelen: ziek laat alles vervallen', function () {
  var i = dagInvoer(met({ ziek: 2 })), b = M.beoordeelDag(i);
  is(b.niveau, 3); is(M.pasToe(i.sessies, b.wijzigingen).length, 0);
});
test('beoordelen: pijn laat alleen lopen en beenkracht vervallen', function () {
  var w = M.maakWeek(3), datum = M.plusDagen(M.weekStart(3), 1);
  var i = { datum: datum, sessies: w.filter(function (s) { return s.datum === datum; }), checkin: met({ pijn: 2 }) };
  var b = M.beoordeelDag(i);
  is(b.wijzigingen.length, 2); is(M.pasToe(i.sessies, b.wijzigingen).length, 0);
  var zo = M.plusDagen(M.weekStart(3), 6), j = { datum: zo, sessies: w.filter(function (s) { return s.datum === zo; }), checkin: met({ pijn: 2 }) };
  var na = M.pasToe(j.sessies, M.beoordeelDag(j).wijzigingen);
  is(na.length, 1); is(na[0].sport, 'zwem');
});
test('beoordelen: horloge alleen telt hooguit als "iets rustiger"', function () {
  var welzijn = [], d = M.plusDagen(M.weekStart(3), 3);
  for (var k = 40; k >= 0; k--) welzijn.push({ datum: M.plusDagen(d, -k), hrv: k < 7 ? 50 : 65 + (k % 5), rustHr: k < 2 ? 60 : 52, slaapUren: k === 0 ? 5 : 8 });
  var b = M.beoordeelDag(dagInvoer(GOED, { welzijn: welzijn }));
  is(b.signalen.filter(function (s) { return s.bron === 'horloge'; }).length, 3); is(b.niveau, 1);
  var zonder = M.beoordeelDag(dagInvoer(null, { welzijn: welzijn }));
  is(zonder.ingevuld, false); is(zonder.niveau, 1);
});
test('beoordelen: rustige trainingen die zwaar voelen', function () {
  var d = M.plusDagen(M.weekStart(3), 3);
  var logs = [{ datum: M.plusDagen(d, -1), rpe: 7, verwacht: 3 }, { datum: M.plusDagen(d, -2), rpe: 6, verwacht: 4 }, { datum: M.plusDagen(d, -3), rpe: 7, verwacht: 6 }];
  is(M.beoordeelDag(dagInvoer(GOED, { logs: logs })).niveau, 1);
});

test('volgende week: op schema volgt het plan', function () {
  var p1 = M.planMinuten(1), p2 = M.planMinuten(2);
  var v = M.stelWeekVoor({ w: 3, vorige: [{ w: 1, gepland: p1, gedaan: p1 - 15 }, { w: 2, gepland: p2, gedaan: p2 - 10 }] });
  is(v.soort, 'plan'); is(v.minuten, M.planMinuten(3));
});
test('volgende week: niet te snel omhoog', function () {
  var v = M.stelWeekVoor({ w: 3, vorige: [{ w: 1, gepland: 335, gedaan: 200 }, { w: 2, gepland: 360, gedaan: 240 }] });
  is(v.soort, 'rustiger'); is(v.minuten, 290); waar(M.weekTotaal(v.sessies).alles <= 300, 'week past bij de grens: ' + M.weekTotaal(v.sessies).alles);
});
test('volgende week: weinig gedaan betekent herhalen', function () {
  var v = M.stelWeekVoor({ w: 7, vorige: [{ w: 5, gepland: 390, gedaan: 400 }, { w: 6, gepland: 420, gedaan: 150 }] });
  is(v.soort, 'herhaal'); is(v.minuten, 420);
});
test('volgende week: vaak moe geeft een lichtere week', function () {
  var v = M.stelWeekVoor({ w: 6, vorige: [{ w: 5, gepland: 390, gedaan: 390 }], vermoeidheid7: 3.2 });
  is(v.soort, 'herstel'); is(v.minuten, M.r5(M.planMinuten(6) * 0.75));
});
test('volgende week: afbouw volgt altijd het plan', function () {
  is(M.stelWeekVoor({ w: AFB, vorige: [{ w: AFB - 1, gepland: 600, gedaan: 100 }] }).minuten, 390); is(M.planMinuten(AFB), 390);
});

test('verplaatsen', function () {
  var w = M.maakWeek(10), ma = M.weekStart(10);
  is(M.controleerVerplaatsing(w, 'so-w10-zwem-zo', ma).mag, true);
  is(M.controleerVerplaatsing(w, 'so-w10-loop-wo', M.plusDagen(ma, 5)).mag, false);
  is(M.controleerVerplaatsing(w, 'so-w10-loop-wo', M.plusDagen(ma, 9)).mag, false);
  var naarWo = M.controleerVerplaatsing(w, 'so-w10-fiets-do', M.plusDagen(ma, 2));
  is(naarWo.mag, true); waar(naarWo.waarschuwingen.length >= 1, 'stevig na stevig en na beenkracht');
  var rustig = M.controleerVerplaatsing(w, 'so-w10-loop-wo', M.plusDagen(ma, 0));
  is(rustig.mag, true); is(rustig.waarschuwingen.length, 0);
  var kracht = M.controleerVerplaatsing(w, 'so-w10-kracht-a', M.plusDagen(ma, 3));
  waar(kracht.waarschuwingen.some(function (x) { return /48 uur/.test(x); }), 'beenkracht voor de lange loop');
});

test('kracht: elke week een lijst, wisselen per vier weken en per fase', function () {
  for (var w = 1; w < N; w++) ['a', 'b'].forEach(function (k) {
    var l = M.krachtVanWeek(w, k), namen = {};
    waar(l.length >= 3, 'week ' + w + ' kracht ' + k + ': ' + l.length + ' oefeningen');
    l.forEach(function (o) { waar(M.OEFENING[o.naam], 'onbekende oefening ' + o.naam); waar(!namen[o.naam], 'dubbel ' + o.naam); namen[o.naam] = 1; waar(/^\d × /.test(o.reeks), o.naam + ': ' + o.reeks); });
  });
  var naam = function (w, k, plek) { return M.krachtVanWeek(w, k).filter(function (o) { return o.plek === plek; })[0]; };
  // Basis 1 (week 1-4) leert de oefeningen; Basis 2 werkt in twee weken naar zwaar toe
  is(naam(1, 'a', 'Kniebuiging').naam, 'Goblet squat'); is(naam(4, 'a', 'Kniebuiging').naam, 'Goblet squat'); is(naam(B2, 'a', 'Kniebuiging').naam, 'Squat met stang'); is(naam(B2, 'a', 'Kniebuiging').reeks, '3 × 6-8'); is(naam(B2 + 1, 'a', 'Kniebuiging').reeks, '3 × 5-6, zwaarder'); is(naam(B2 + 2, 'a', 'Kniebuiging').reeks, '3 × 4-6, zwaar');
  is(naam(17, 'a', 'Kniebuiging').naam, 'Leg press'); is(naam(8, 'a', 'Kniebuiging').reeks, '2 × 4-6, zwaar', 'herstelweek een serie minder');
  is(naam(1, 'a', 'Sprong'), undefined, 'geen sprongen in Basis 1'); is(naam(B2, 'a', 'Sprong'), undefined, 'sprongen pas in de derde week van Basis 2'); is(naam(B2 + 2, 'a', 'Sprong').naam, 'Enkelsprongen'); is(naam(B2 + 6, 'a', 'Sprong').naam, 'Squatsprong'); is(naam(B2 + 10, 'a', 'Sprong').naam, 'Sprong op een verhoging');
  is(naam(1, 'a', 'Eén been').naam, 'Split squat'); is(naam(4, 'a', 'Eén been').naam, 'Split squat'); is(naam(5, 'a', 'Eén been').naam, 'Opstap');
  is(naam(5, 'a', 'Eén been').nieuw, true); is(naam(6, 'a', 'Eén been').nieuw, false);
  is(naam(1, 'a', 'Kuit').reeks, '2 × 10-12 per been'); is(M.reeksVan('Zijplank', 'basis1', false), '2 × 25 s per kant'); is(naam(5, 'a', 'Heup').naam, 'Zijwaarts lopen met band'); is(naam(5, 'a', 'Heup').nodig, 'elastiek');
  is(naam(13, 'a', 'Kniebuiging').naam, 'Leg press op één been'); is(naam(21, 'a', 'Kniebuiging').naam, 'Leg press op één been'); is(naam(24, 'a', 'Kniebuiging').naam, 'Leg press'); is(naam(AFB, 'a', 'Kniebuiging').naam, 'Muurzit');
  var zelf = M.krachtVanWeek(1, 'a', { 'Eén been': 'Bulgaarse split squat', 'Kuit': 'bestaat niet' });
  is(zelf.filter(function (o) { return o.plek === 'Eén been'; })[0].naam, 'Bulgaarse split squat'); is(zelf.filter(function (o) { return o.plek === 'Eén been'; })[0].gekozen, true);
  is(zelf.filter(function (o) { return o.plek === 'Kuit'; })[0].naam, 'Kuitheffen op één been', 'een onbekende keuze telt niet');
  var metKeuze = M.bouwSessie('kracht-a', 1, { kracht: { a: { 'Eén been': 'Opstap' } } });
  waar(/Opstap, 2 × 10-12 per been/.test(metKeuze.opbouw.join('|')), metKeuze.opbouw.join('|'));
  var alle = {}; ['a', 'b'].forEach(function (k) { M.PLEKKEN[k].forEach(function (p) { p.oef.forEach(function (n) { waar(M.OEFENING[n], 'plek verwijst naar onbekende oefening ' + n); alle[n] = 1; }); }); });
  is(Object.keys(alle).length, Object.keys(M.OEFENING).length, 'elke oefening staat op een plek');
  var s = M.maakWeek(B2 + 2).filter(function (x) { return x.sleutel === 'kracht-a'; })[0];
  waar(s.opbouw.length >= 6 && /Squat met stang, 3 × 4-6, zwaar/.test(s.opbouw.join('|')), s.opbouw.join('|')); is(s.kracht, 'a');
});

test('week 24, de eerste van de piek, is geen herstelweek', function () {
  is(M.isHerstelweek(24), false); is(M.isHerstelweek(20), true); waar(!/herstelweek/.test(M.plekInSchema(24)), M.plekInSchema(24));
  waar(/Over 2 weken begint de afbouw/.test(M.plekInSchema(24)), M.plekInSchema(24)); waar(/Volgende week begint de afbouw/.test(M.plekInSchema(25)), M.plekInSchema(25));
  waar(/Over 3 weken begint de afbouw/.test(M.plekInSchema(23)), M.plekInSchema(23)); is(M.krachtVanWeek(25, 'a')[1].reeks, '2 × 6, licht');
});

test('opbouw per sport: geen week veel zwaarder dan de drie ervoor, ook niet bij een nieuwe fase', function () {
  var per = [];
  for (var w = 1; w < N; w++) { var p = { zwem: 0, fiets: 0, loop: 0, lang: { zwem: 0, fiets: 0, loop: 0 } }; M.maakWeek(w).forEach(function (s) { if (p[s.sport] != null) { p[s.sport] += s.minuten; p.lang[s.sport] = Math.max(p.lang[s.sport], s.minuten); } }); per[w] = p; }
  for (var k = 2; k < N; k++) ['zwem', 'fiets', 'loop'].forEach(function (sp) {
    var vorige = [per[k - 1], per[k - 2], per[k - 3]].filter(Boolean);
    var som = Math.max.apply(null, vorige.map(function (p) { return p[sp]; })), lang = Math.max.apply(null, vorige.map(function (p) { return p.lang[sp]; }));
    waar(per[k][sp] <= som * 1.25 + 10, 'week ' + k + ' ' + sp + ': ' + per[k][sp] + ' na hoogstens ' + som);
    waar(per[k].lang[sp] <= lang * 1.2 + 5, 'week ' + k + ' langste ' + sp + ': ' + per[k].lang[sp] + ' na hoogstens ' + lang);
  });
  // de eerste week van Basis 2 brengt de lange rit erbij, maar het fietsen groeit in stappen
  waar(per[B2].fiets <= 125, 'fietsen in de eerste week van Basis 2: ' + per[B2].fiets); waar(per[B2 + 2].fiets >= 170, 'twee weken later op het plan: ' + per[B2 + 2].fiets);
  var di = M.maakWeek(B2).filter(function (s) { return s.sleutel === 'loop-di'; })[0];
  is(di.soort, 'versnelling', 'tempoloop pas een week later'); is(M.maakWeek(B2 + 1).filter(function (s) { return s.sleutel === 'loop-di'; })[0].soort, 'stevig');
});

test('terugkomen na weken zonder training', function () {
  var een = M.stelWeekVoor({ w: 11, vorige: [{ w: 8, gepland: 305, gedaan: 300 }, { w: 9, gepland: 415, gedaan: 440 }, { w: 10, gepland: 465, gedaan: 0 }] });
  is(een.soort, 'terugkomen'); is(een.minuten, 310); waar(een.sessies.some(function (s) { return s.soort === 'stevig'; }), 'na een week mag stevig blijven');
  var twee = M.stelWeekVoor({ w: 11, vorige: [{ w: 8, gepland: 305, gedaan: 300 }, { w: 9, gepland: 415, gedaan: 0 }, { w: 10, gepland: 465, gedaan: 20 }] });
  is(twee.soort, 'terugkomen'); is(twee.minuten, 150); waar(!twee.sessies.some(function (s) { return s.soort === 'stevig' || s.soort === 'benen'; }), 'na twee weken alles rustig');
  var drie = M.stelWeekVoor({ w: 13, vorige: [{ w: 10, gepland: 465, gedaan: 0 }, { w: 11, gepland: 510, gedaan: 0 }, { w: 12, gepland: 355, gedaan: 0 }] });
  is(drie.soort, 'terugkomen'); waar(drie.minuten <= M.planMinuten(13) * 0.41, 'zonder houvast 40 procent van het plan: ' + drie.minuten);
  // de week na het terugkomen bouwt op vanaf die week, niet vanaf het volle plan
  var daarna = M.stelWeekVoor({ w: 12, vorige: [{ w: 9, gepland: 415, gedaan: 0 }, { w: 10, gepland: 465, gedaan: 0 }, { w: 11, gepland: 150, gedaan: 150 }] });
  is(daarna.soort, 'rustiger'); is(daarna.minuten, 210);
  var na = M.stelWeekVoor({ w: 13, vorige: [{ w: 10, gepland: 465, gedaan: 0 }, { w: 11, gepland: 150, gedaan: 150 }, { w: 12, gepland: 190, gedaan: 190 }] });
  is(na.soort, 'rustiger'); is(na.minuten, 260);
  // de zware week van voor de onderbreking telt niet meer als maatstaf, ook niet als hij nog in beeld is
  var metOud = M.stelWeekVoor({ w: 12, vorige: [{ w: 7, gepland: 445, gedaan: 440 }, { w: 8, gepland: 305, gedaan: 300 }, { w: 9, gepland: 415, gedaan: 0 }, { w: 10, gepland: 465, gedaan: 0 }, { w: 11, gepland: 150, gedaan: 150 }] });
  is(metOud.minuten, 210);
  // na één week ziek: een week op 70 procent, daarna snel terug
  var naEen = M.stelWeekVoor({ w: 13, vorige: [{ w: 9, gepland: 415, gedaan: 440 }, { w: 10, gepland: 465, gedaan: 0 }, { w: 11, gepland: 310, gedaan: 310 }, { w: 12, gepland: 355, gedaan: 355 }] });
  is(naEen.minuten, 475);
  // onbekend is iets anders dan niets gedaan
  var onbekend = M.stelWeekVoor({ w: 2, vorige: [{ w: 0, gepland: null, gedaan: null }, { w: 1, gepland: null, gedaan: null }] });
  is(onbekend.soort, 'plan');
});

test('een verlaagde week telt op tot wat het voorstel zegt, met minder trainingen in plaats van hele korte', function () {
  [[11, 150], [11, 210], [5, 155], [18, 135], [13, 290], [3, 200], [22, 400], [9, 300]].forEach(function (p) {
    var s = M.maakWeek(p[0], { minuten: p[1] }), t = M.weekTotaal(s);
    waar(Math.abs(t.alles - p[1]) <= 25, 'week ' + p[0] + ' gevraagd ' + p[1] + ', opgeteld ' + t.alles);
    waar(s.length >= 3, 'minstens drie trainingen');
    s.forEach(function (x) { waar(x.minuten >= (x.soort === 'koppel' ? 5 : 15), 'week ' + p[0] + ' ' + x.sleutel + ' is ' + x.minuten + ' min'); }); // de koppelloop is van zichzelf kort
    waar(s.some(function (x) { return x.soort === 'vast'; }), 'de vaste zwemtraining blijft');
    waar(s.some(function (x) { return x.sleutelsessie; }), 'de lange training blijft');
  });
  var v = M.stelWeekVoor({ w: 11, vorige: [{ w: 8, gepland: 305, gedaan: 300 }, { w: 9, gepland: 415, gedaan: 0 }, { w: 10, gepland: 465, gedaan: 0 }] });
  waar(v.redenen.some(function (r) { return /trainingen in plaats van/.test(r); }), v.redenen.join(' '));
});

test('te veel trainen wordt opgemerkt', function () {
  var v = M.stelWeekVoor({ w: 7, vorige: [{ w: 5, gepland: 395, gedaan: 500 }, { w: 6, gepland: 420, gedaan: 520 }] });
  is(v.teVeel, true); is(v.minuten, v.plan); waar(v.redenen.some(function (r) { return /meer dan gepland/.test(r); }), v.redenen.join(' '));
  is(M.stelWeekVoor({ w: 7, vorige: [{ w: 5, gepland: 395, gedaan: 400 }, { w: 6, gepland: 420, gedaan: 520 }] }).teVeel, false, 'een week telt nog niet');
});

test('duur van de krachttraining volgt uit de oefeningen', function () {
  for (var w = 1; w < N; w++) M.maakWeek(w).forEach(function (s) {
    if (s.sport !== 'kracht') return;
    is(s.minuten, M.krachtDuur(w, s.kracht), 'week ' + w + ' ' + s.sleutel);
    waar(s.minuten >= 15 && s.minuten <= 55, 'week ' + w + ' ' + s.sleutel + ': ' + s.minuten + ' min');
  });
  waar(M.krachtDuur(11, 'a') >= 45, 'zware weken duren langer: ' + M.krachtDuur(11, 'a')); waar(M.krachtDuur(12, 'a') < M.krachtDuur(11, 'a'), 'herstelweek korter');
});

test('een heel korte loop krijgt geen stap van 0 minuten', function () {
  var s = M.bouwSessie('loop-di', 1, { minuten: 15 });
  is(s.soort, 'versnelling'); is(s.stappen.length, 1); waar(!/ 0m /.test(s.stappen.join(' ')) && !/^0 min/.test(s.opbouw[0]), s.opbouw.join(' | '));
  for (var m = 15; m <= 60; m += 5) ['loop-di', 'fiets-do'].forEach(function (k) { [1, 10, 18].forEach(function (w) {
    var x = M.bouwSessie(k, w, { minuten: m }); x.stappen.forEach(function (r) { var d = r.match(/ (\d+)m /); waar(d && +d[1] > 0, 'week ' + w + ' ' + k + ' ' + m + ' min: ' + r); });
  }); });
});

test('de vaste zwemtraining mag naar een andere dag, maar niet naar zaterdag', function () {
  var week = M.maakWeek(3), z = week.filter(function (s) { return s.soort === 'vast'; })[0];
  is(M.controleerVerplaatsing(week, z.id, M.plusDagen(M.weekStart(3), 0)).mag, true);
  is(M.controleerVerplaatsing(week, z.id, M.plusDagen(M.weekStart(3), 5)).mag, false);
});

test('vrije dagen: de week schuift naar de dagen die overblijven', function () {
  var gewoon = M.maakWeek(10), zelfde = M.maakWeek(10, { vrij: [5] });
  is(zelfde.map(function (s) { return s.datum; }).join(), gewoon.map(function (s) { return s.datum; }).join(), 'zaterdag vrij is de gewone week');
  for (var a = 0; a < 7; a++) for (var b = a; b < 7; b++) for (var c = b; c < 7; c++) [1, 10, 20, 25, N].forEach(function (w) {
    var vrij = [a, b, c], week = M.maakWeek(w, { vrij: vrij });
    is(week.length, M.maakWeek(w).length, 'even veel trainingen');
    is(M.weekTotaal(week).alles, M.weekTotaal(M.maakWeek(w)).alles, 'even veel minuten');
    week.forEach(function (s) {
      if (s.sport !== 'wedstrijd') waar(vrij.indexOf(M.dagVanWeek(s.datum)) < 0, 'week ' + w + ', vrij ' + vrij + ': ' + s.sleutel + ' staat op een vrije dag');
      waar(M.weekNummer(s.datum) === w, 'blijft in de week');
    });
    if (w === N) { is(M.dagVanWeek(week[week.length - 1].datum), 6, 'de wedstrijd blijft op zondag'); week.forEach(function (s) { if (s.sport !== 'wedstrijd') waar(M.dagVanWeek(s.datum) <= 4, 'niets op de dag voor de wedstrijd'); }); }
  });
  is(M.schoonVrij([0, 1, 2, 3, 4]).length, 3, 'hooguit drie vrije dagen'); is(M.schoonVrij(null).join(), '5');
  is(M.controleerVerplaatsing(gewoon, 'so-w10-loop-wo', M.plusDagen(M.weekStart(10), 5), []).mag, true, 'zonder vrije dag mag zaterdag');
  is(M.controleerVerplaatsing(gewoon, 'so-w10-loop-wo', M.weekStart(10), [0]).mag, false);
  is(M.dagIndeling([5]).let.length, 0); waar(M.dagIndeling([5, 6]).let.length > 0, 'een krappe week geeft een waarschuwing');
});

var B = require('../bron.js');
test('haar invoer: een beschadigde regel blijft bewaard en nieuwe invoer komt erbij', function () {
  var o = B.leesOpmerking('mijn notitie\n#stepone {"l":{"so-w01-loop-di":["g",4]},"p":1');
  is(o.notitie, 'mijn notitie'); is(Object.keys(o.eigen).length, 0); is(o.bewaard.length, 1);
  var terug = B.maakOpmerking(o.notitie, { z: 1 }, o.bewaard), weer = B.leesOpmerking(terug);
  is(weer.notitie, 'mijn notitie'); is(weer.eigen.z, 1); is(weer.bewaard.length, 1); waar(weer.bewaard[0].indexOf('so-w01-loop-di') > 0, weer.bewaard[0]);
  is(B.maakOpmerking('', {}, []), ''); is(B.leesOpmerking(B.maakOpmerking('', { a: 1 })).eigen.a, 1);
});
test('een training is ook te herkennen aan de tekst, zonder eigen kenmerk van intervals.icu', function () {
  var s = M.bouwSessie('loop-di', 3), tekst = B.beschrijving(s, 'omdat');
  var a = B.vormAfspraak({ id: 7, description: tekst, start_date_local: '2026-12-29T00:00:00', moving_time: 1800 });
  is(a.naam, 'so-w03-loop-di'); is(a.soort, 'versnelling'); is(a.minuten, 30);
  is(B.vormAfspraak({ id: 8, external_id: 'so-w03-zwem-wo', description: '' }).naam, 'so-w03-zwem-wo');
  is(B.vormAfspraak({ id: 9, description: 'iets van haarzelf' }).naam, '');
  is(B.vormWelzijn({ id: '2026-12-30', fatigue: 7, soreness: 2 }).vermoeidheid, null, 'een waarde buiten 1-4 telt niet');
});
test('de week die loopt telt mee in het voorstel', function () {
  var p4 = M.planMinuten(4), p5 = M.planMinuten(5);
  var v = M.stelWeekVoor({ w: 6, vorige: [{ w: 4, gepland: p4, gedaan: p4 }, { w: 5, gepland: p5, gedaan: p5, loopt: true }] });
  is(v.minuten, v.plan); waar(v.redenen.some(function (r) { return /die nu loopt/.test(r); }), v.redenen.join(' '));
});
test('de week tellen: horloge waar het kan, anders de eigen afvink', function () {
  var S = [{ id: 'a', sport: 'loop', datum: '2026-12-15', minuten: 40 }, { id: 'b', sport: 'kracht', datum: '2026-12-15', minuten: 40 },
    { id: 'c', sport: 'zwem', datum: '2026-12-16', minuten: 50 }, { id: 'd', sport: 'fiets', datum: '2026-12-17', minuten: 60 }];
  var loop = { id: '1', sport: 'loop', datum: '2026-12-15', minuten: 43 };
  // alleen het horloge
  var t = M.telWeek(S, [loop], {}); is(t.gedaan, 43); is(t.perSport.loop, 43);
  // alleen afgevinkt, niets gemeten
  t = M.telWeek(S, [], { a: { status: 'g' }, b: { status: 'g' } }); is(t.gedaan, 80); is(t.perSport.kracht, 40);
  // de fout van eerst: het horloge mat de loop, de krachttraining is alleen afgevinkt
  t = M.telWeek(S, [loop], { b: { status: 'g' } }); is(t.gedaan, 83, 'kracht telt mee naast de gemeten loop'); is(t.perSport.kracht, 40);
  // gemeten en ook afgevinkt: één keer
  t = M.telWeek(S, [loop], { a: { status: 'g', minuten: 43 } }); is(t.gedaan, 43, 'niet dubbel');
  // een dag later gedaan dan gepland: de meting van die sport telt, de afvink niet erbij
  t = M.telWeek(S, [{ id: '2', sport: 'zwem', datum: '2026-12-18', minuten: 48 }], { c: { status: 'g' } }); is(t.gedaan, 48, 'verplaatst telt één keer');
  // niet gedaan telt niet, ingekort zonder duur is zes tiende
  t = M.telWeek(S, [], { a: { status: 'n' }, d: { status: 'i' } }); is(t.gedaan, 36); is(t.perSport.fiets, 36); is(t.perSport.loop, 0);
  // een extra training buiten het schema telt mee
  t = M.telWeek(S, [loop, { id: '3', sport: 'loop', datum: '2026-12-19', minuten: 30 }], {}); is(t.perSport.loop, 73);
  // alleen een datum van het horloge: dan telt de eigen afvink
  t = M.telWeek(S, [{ id: '4', sport: 'onbekend', datum: '2026-12-16', minuten: 0, kaal: true }], { c: { status: 'g' } }); is(t.gedaan, 50); is(t.kaal, 1);
  // een andere sport op dezelfde dag is geen meting van deze training
  t = M.telWeek(S, [loop], { b: { status: 'i', minuten: 25 } }); is(t.perSport.kracht, 25); is(t.gedaan, 68);
});
test('slaap: onder 7 uur te kort, daarboven alleen tegen wat ze gewend is', function () {
  is(M.slaapOordeel(7.97).kleur, 'goed', '7 u 58 is genoeg'); is(M.slaapOordeel(7.0).tekst, 'Genoeg'); is(M.slaapOordeel(9.6).kleur, 'goed', 'veel slapen is geen waarschuwing');
  is(M.slaapOordeel(6.9).kleur, 'let'); is(M.slaapOordeel(6.9).kort, 'Iets kort'); is(M.slaapOordeel(5.5).kleur, 'stop');
  is(M.slaapOordeel(7.2, 8.2).kleur, 'let', 'een uur minder dan gewend'); is(M.slaapOordeel(7.2, 8.2).tekst, 'Minder dan je gewend bent (8 u 12)');
  is(M.slaapOordeel(7.8, 8.2).kleur, 'goed', 'een kleine dip telt niet'); is(M.slaapOordeel(0), null); is(M.slaapOordeel(null), null);
  is(M.uurMin(7.97), '7 u 58'); is(M.uurMin(7.996), '8 u 00', 'geen 7 u 60'); is(M.uurMin(8), '8 u 00');
});
test('veldtests: in week 2 en 13 de looptest, in week 3 en 14 de fietstest, in plaats van de stevige training', function () {
  var van = function (w, k) { return M.maakWeek(w).filter(function (s) { return s.sleutel === k; })[0]; };
  var l = van(2, 'loop-di'); is(l.soort, 'test'); is(l.titel, 'Looptest: 30 minuten'); is(l.minuten, 55); is(l.zwaar, true); is(M.dagVanWeek(l.datum), 1);
  is(l.stappen.join('|'), '- Inlopen 15m Z1-Z2 HR|- Test 30m Z4-Z5 HR|- Uitlopen 10m Z1 HR');
  var f = van(3, 'fiets-do'); is(f.soort, 'test'); is(f.titel, 'Fietstest: 20 minuten'); is(f.minuten, 50); is(M.dagVanWeek(f.datum), 3);
  is(van(13, 'loop-di').soort, 'test'); is(van(14, 'fiets-do').soort, 'test');
  // nooit twee tests in één week, en buiten de testweken de gewone training
  is(van(2, 'fiets-do').soort, 'stevig'); is(van(3, 'loop-di').soort, 'versnelling'); is(van(13, 'fiets-do').soort, 'stevig'); is(van(1, 'loop-di').soort, 'versnelling'); is(van(15, 'loop-di').soort, 'stevig');
  for (var w = 1; w < N; w++) waar(M.maakWeek(w).filter(function (s) { return s.soort === 'test'; }).length <= 1, 'week ' + w + ' heeft meer dan één test');
  is(M.isHerstelweek(2) || M.isHerstelweek(3) || M.isHerstelweek(13) || M.isHerstelweek(14), false, 'geen test in een herstelweek');
  // de test blijft even lang, ook als de week wordt verlaagd; in een rustige week na een onderbreking vervalt hij tot een rustige loop
  is(M.maakWeek(2, { minuten: 360 }).filter(function (s) { return s.sleutel === 'loop-di'; })[0].minuten, 55);
  is(M.maakWeek(2, { minuten: 300, rustig: true }).filter(function (s) { return s.sleutel === 'loop-di'; })[0].soort, 'rustig');
  waar(/schat de app je drempelhartslag/.test(M.uitleg(l, M.maakWeek(2))), M.uitleg(l, M.maakWeek(2)));
});
test('veldtests: moe of pijn betekent niet testen', function () {
  var week = M.maakWeek(2), datum = M.plusDagen(M.weekStart(2), 1), vandaag = week.filter(function (s) { return s.datum === datum; });
  var b = M.beoordeelDag({ datum: datum, sessies: vandaag, checkin: { vermoeidheid: 4, spierpijn: 1, stemming: 2, motivatie: 2, slaap: 2, pijn: 0, ziek: 0 }, welzijn: [], logs: [] });
  var wz = b.wijzigingen.filter(function (x) { return x.sessieId === 'so-w02-loop-di'; })[0];
  is(wz.soort, 'rustig', 'uitgeput: de test wordt een rustige loop'); waar(b.advies.some(function (a) { return /Een test doe je alleen als je fris bent/.test(a); }), b.advies.join(' '));
  var goed = M.beoordeelDag({ datum: datum, sessies: vandaag, checkin: { vermoeidheid: 1, spierpijn: 1, stemming: 1, motivatie: 1, slaap: 1, pijn: 0, ziek: 0 }, welzijn: [], logs: [] });
  is(goed.wijzigingen.length, 0); waar(!goed.advies.some(function (a) { return /test/.test(a); }), 'fris: geen opmerking over de test');
  var na = M.pasToe(week, b.wijzigingen); is(na.filter(function (s) { return s.sleutel === 'loop-di'; })[0].titel.indexOf('Looptest'), -1, 'na goedkeuren is het geen test meer');
});
test('veldtests: de uitslag geeft de drempel', function () {
  var l = M.testUitslag('loop', { hartslag: 171.6, km: 6.4 }); is(l.drempelHartslag, 172); is(l.drempelTempo, '4:41');
  is(M.testUitslag('loop', { hartslag: 172 }).drempelTempo, undefined, 'zonder afstand geen tempo'); is(M.testUitslag('loop', { km: 6 }), null, 'zonder hartslag geen uitslag');
  is(M.testUitslag('loop', { hartslag: 60, km: 6 }), null, 'een hartslag die niet kan'); is(M.testUitslag('loop', { hartslag: 170, km: 30 }).drempelTempo, undefined, 'een afstand die niet kan');
  var f = M.testUitslag('fiets', { watt: 200, hartslag: 168 }); is(f.drempelVermogen, 180, '90 procent van 20 minuten'); is(f.testHartslag, 168);
  is(M.testUitslag('fiets', { watt: 200 }).testHartslag, undefined); is(M.testUitslag('fiets', { hartslag: 168 }), null); is(M.testUitslag('zwem', {}), null);
});
console.log(goed + ' goed, ' + fout + ' fout');
process.exit(fout ? 1 : 0);
