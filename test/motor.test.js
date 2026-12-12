// Tests voor de rekenregels. Draaien met: node test/motor.test.js
var M = require('../motor.js');
var fout = 0, goed = 0;
function test(naam, f) {
  try { f(); goed++; } catch (e) { fout++; console.log('FOUT  ' + naam + '\n      ' + e.message); }
}
function is(a, b, wat) { if (a !== b) throw new Error((wat || '') + ' verwacht ' + JSON.stringify(b) + ', kreeg ' + JSON.stringify(a)); }
function waar(x, wat) { if (!x) throw new Error(wat || 'niet waar'); }

test('datums', function () {
  is(M.weekNummer('2026-12-14'), 1); is(M.weekNummer('2026-12-20'), 1); is(M.weekNummer('2026-12-21'), 2);
  is(M.weekNummer('2026-12-12'), 0); is(M.weekNummer('2027-07-11'), 30);
  is(M.weekStart(30), '2027-07-05'); is(M.dagVanWeek('2027-07-11'), 6); is(M.dagVanWeek('2026-12-14'), 0);
  is(M.plusDagen('2027-03-27', 2), '2027-03-29', 'zomertijd');
  is(M.duur(335), '5 u 35'); is(M.duur(45), '45 min'); is(M.duur(60), '1 u');
});

test('week 1 is de voorbeeldweek', function () {
  var w = M.maakWeek(1), t = M.weekTotaal(w);
  is(w.length, 8); is(t.alles, 335); is(t.zwem, 85); is(t.fiets, 60); is(t.loop, 120); is(t.kracht, 70);
  var fiets = w.filter(function (s) { return s.sleutel === 'fiets-do'; })[0];
  is(fiets.opbouw[1], '3 × 8 min stevig, met 4 min rustig ertussen'); is(fiets.opbouw[2], '14 min uitfietsen');
});

test('alle 30 weken: totaal dicht bij het plan, zaterdag vrij, unieke namen', function () {
  for (var w = 1; w <= 30; w++) {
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
    if (w < 30) waar(Math.abs(t.alles - plan) <= plan * 0.1, 'week ' + w + ': ' + t.alles + ' min tegen plan ' + plan);
  }
});

test('opbouw: lange rit op zondag, lange loop op vrijdag, week in mei rond 10 u 20', function () {
  var w = M.maakWeek(22), rit = w.filter(function (s) { return s.sleutel === 'fiets-zo'; })[0], loop = w.filter(function (s) { return s.sleutel === 'loop-vr'; })[0];
  is(M.dagVanWeek(rit.datum), 6); is(M.dagVanWeek(loop.datum), 4);
  waar(rit.minuten >= 170 && rit.minuten <= 210, 'lange rit ' + rit.minuten);
  waar(loop.minuten >= 80 && loop.minuten <= 110, 'lange loop ' + loop.minuten);
});

test('herstelweek: kracht korter, minder uren', function () {
  var w4 = M.weekTotaal(M.maakWeek(4)), w3 = M.weekTotaal(M.maakWeek(3));
  waar(w4.alles < w3.alles * 0.8); waar(w4.kracht < w3.kracht);
});

test('wedstrijdweek', function () {
  var w = M.maakWeek(30);
  is(w[w.length - 1].sport, 'wedstrijd'); is(w[w.length - 1].datum, '2027-07-11');
});

test('uitleg noemt de dagen eromheen en de plek in het schema', function () {
  var w = M.maakWeek(1);
  var wo = M.uitleg(w.filter(function (s) { return s.sleutel === 'zwem-wo'; })[0], w);
  waar(/Gisteren stond .*beenkracht/.test(wo), wo);
  waar(/Morgen volgt een stevige fietstraining/.test(wo), wo);
  var zo = M.uitleg(w.filter(function (s) { return s.sleutel === 'loop-zo'; })[0], w);
  waar(/vaste rustdag van zaterdag/.test(zo), zo);
  var a = M.uitleg(w.filter(function (s) { return s.sleutel === 'kracht-a'; })[0], w);
  waar(/dezelfde dag als een rustige loop/.test(a), a);
  waar(/week 1 van 8 van Basis 1/.test(M.plekInSchema(1)), M.plekInSchema(1));
  waar(/Volgende week is een herstelweek/.test(M.plekInSchema(3)), M.plekInSchema(3));
  waar(/herstelweek/.test(M.plekInSchema(4)));
  for (var k = 1; k <= 30; k++) M.maakWeek(k).forEach(function (s) { var u = M.uitleg(s, M.maakWeek(k)); waar(u.length > 30 && !/undefined|null/.test(u), 'week ' + k + ' ' + s.id + ': ' + u); });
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
test('beoordelen: moe maakt de stevige training rustig, even lang', function () {
  var b = M.beoordeelDag(dagInvoer(met({ vermoeidheid: 3 })));
  is(b.niveau, 1); is(b.wijzigingen.length, 1); is(b.wijzigingen[0].soort, 'rustig'); is(b.wijzigingen[0].minuten, b.wijzigingen[0].minuten);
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
  var v = M.stelWeekVoor({ w: 3, vorige: [{ w: 1, gepland: 335, gedaan: 320 }, { w: 2, gepland: 360, gedaan: 350 }] });
  is(v.soort, 'plan'); is(v.minuten, 390);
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
  is(v.soort, 'herstel'); is(v.minuten, 315);
});
test('volgende week: afbouw volgt altijd het plan', function () {
  is(M.stelWeekVoor({ w: 29, vorige: [{ w: 28, gepland: 600, gedaan: 100 }] }).minuten, 390);
});

test('verplaatsen', function () {
  var w = M.maakWeek(10), ma = M.weekStart(10);
  is(M.controleerVerplaatsing(w, 'so-w10-zwem-zo', ma).mag, false);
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
  for (var w = 1; w <= 29; w++) ['a', 'b'].forEach(function (k) {
    var l = M.krachtVanWeek(w, k), namen = {};
    waar(l.length >= 3, 'week ' + w + ' kracht ' + k + ': ' + l.length + ' oefeningen');
    l.forEach(function (o) { waar(M.OEFENING[o.naam], 'onbekende oefening ' + o.naam); waar(!namen[o.naam], 'dubbel ' + o.naam); namen[o.naam] = 1; waar(/^\d × /.test(o.reeks), o.naam + ': ' + o.reeks); });
  });
  var naam = function (w, k, plek) { return M.krachtVanWeek(w, k).filter(function (o) { return o.plek === plek; })[0]; };
  is(naam(1, 'a', 'Kniebuiging').naam, 'Goblet squat'); is(naam(9, 'a', 'Kniebuiging').naam, 'Squat met stang'); is(naam(9, 'a', 'Kniebuiging').reeks, '3 × 4-6, zwaar');
  is(naam(17, 'a', 'Kniebuiging').naam, 'Leg press'); is(naam(12, 'a', 'Kniebuiging').reeks, '2 × 4-6, zwaar', 'herstelweek een serie minder');
  is(naam(1, 'a', 'Sprong'), undefined, 'geen sprongen in Basis 1'); is(naam(9, 'a', 'Sprong').naam, 'Enkelsprongen'); is(naam(13, 'a', 'Sprong').naam, 'Squatsprong'); is(naam(17, 'a', 'Sprong').naam, 'Sprong op een verhoging');
  is(naam(1, 'a', 'Eén been').naam, 'Split squat'); is(naam(4, 'a', 'Eén been').naam, 'Split squat'); is(naam(5, 'a', 'Eén been').naam, 'Opstap');
  is(naam(5, 'a', 'Eén been').nieuw, true); is(naam(6, 'a', 'Eén been').nieuw, false);
  is(naam(1, 'a', 'Kuit').reeks, '2 × 10-12 per been'); is(M.reeksVan('Zijplank', 'basis1', false), '2 × 25 s per kant'); is(naam(5, 'a', 'Heup').naam, 'Zijwaarts lopen met band'); is(naam(5, 'a', 'Heup').nodig, 'elastiek');
  is(naam(5, 'a', 'Kniebuiging').naam, 'Squat met band om de knieën'); is(naam(21, 'a', 'Kniebuiging').naam, 'Leg press op één been'); is(naam(29, 'a', 'Kniebuiging').naam, 'Muurzit');
  var zelf = M.krachtVanWeek(1, 'a', { 'Eén been': 'Bulgaarse split squat', 'Kuit': 'bestaat niet' });
  is(zelf.filter(function (o) { return o.plek === 'Eén been'; })[0].naam, 'Bulgaarse split squat'); is(zelf.filter(function (o) { return o.plek === 'Eén been'; })[0].gekozen, true);
  is(zelf.filter(function (o) { return o.plek === 'Kuit'; })[0].naam, 'Kuitheffen op één been', 'een onbekende keuze telt niet');
  var metKeuze = M.bouwSessie('kracht-a', 1, { kracht: { a: { 'Eén been': 'Opstap' } } });
  waar(/Opstap, 2 × 10-12 per been/.test(metKeuze.opbouw.join('|')), metKeuze.opbouw.join('|'));
  var alle = {}; ['a', 'b'].forEach(function (k) { M.PLEKKEN[k].forEach(function (p) { p.oef.forEach(function (n) { waar(M.OEFENING[n], 'plek verwijst naar onbekende oefening ' + n); alle[n] = 1; }); }); });
  is(Object.keys(alle).length, Object.keys(M.OEFENING).length, 'elke oefening staat op een plek');
  var s = M.maakWeek(9).filter(function (x) { return x.sleutel === 'kracht-a'; })[0];
  waar(s.opbouw.length >= 6 && /Squat met stang, 3 × 4-6, zwaar/.test(s.opbouw.join('|')), s.opbouw.join('|')); is(s.kracht, 'a');
});

console.log(goed + ' goed, ' + fout + ' fout');
process.exit(fout ? 1 : 0);
