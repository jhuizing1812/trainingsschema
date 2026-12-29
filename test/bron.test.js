// Tests voor het meekijken: een bron die alleen leest mag nooit iets wegschrijven. Draaien met: node test/bron.test.js
var B = require('../bron.js'), M = require('../motor.js');
var fout = 0, goed = 0, verzoeken = [];
function is(a, b, wat) { if (a !== b) throw new Error((wat || '') + ' verwacht ' + JSON.stringify(b) + ', kreeg ' + JSON.stringify(a)); }
// geen echt netwerk: elk verzoek wordt alleen geteld
global.fetch = function (url, opties) {
  verzoeken.push(opties.method + ' ' + url);
  return Promise.resolve({ ok: true, status: 200, text: function () { return Promise.resolve(opties.method === 'GET' ? '[]' : '{"id":1,"external_id":"so-w01-loop-di"}'); } });
};
var sessie = M.maakWeek(1)[0];
function weigert(belofte, wat) {
  return belofte.then(function () { throw new Error(wat + ': is niet geweigerd'); }, function (e) { is(e.code, 'meekijken', wat); is(/Je kijkt mee/.test(e.message), true, wat); });
}
function test(naam, f) { return Promise.resolve().then(f).then(function () { goed++; }, function (e) { fout++; console.log('FOUT  ' + naam + '\n      ' + e.message); }); }

test('meekijken met intervals.icu: geen enkele schrijfactie bereikt het net', function () {
  var b = new B.IntervalsBron('sleutel', { alleenLezen: true }); verzoeken = [];
  return Promise.all([
    weigert(b.schrijfWelzijn('2027-01-05', { eigen: {} }), 'schrijfWelzijn'), weigert(b.schrijfTraining(sessie, '', null), 'schrijfTraining nieuw'),
    weigert(b.schrijfTraining(sessie, '', 12), 'schrijfTraining bestaand'), weigert(b.wisTraining(12), 'wisTraining'),
    weigert(b.verplaatsTraining(12, '2027-01-06'), 'verplaatsTraining'), weigert(b.schrijfZwaarte('a1', 5), 'schrijfZwaarte'),
    weigert(b.vraag('POST', '/x', {}), 'POST'), weigert(b.vraag('PUT', '/x', {}), 'PUT'), weigert(b.vraag('DELETE', '/x'), 'DELETE')
  ]).then(function () { is(verzoeken.length, 0, 'verzoeken naar het net'); });
}).then(function () {
  return test('meekijken: lezen werkt gewoon', function () {
    var b = B.alleenLezen(new B.IntervalsBron('sleutel', { alleenLezen: true })); verzoeken = [];
    return Promise.all([b.welzijn('2027-01-01', '2027-01-07'), b.activiteiten('2027-01-01', '2027-01-07'), b.agenda('2027-01-04', '2027-01-10')]).then(function () {
      is(verzoeken.length, 3); verzoeken.forEach(function (v) { is(v.indexOf('GET '), 0, v); });
    });
  });
}).then(function () {
  return test('alleenLezen vervangt elke schrijfactie, ook als het slot in de bron ontbreekt', function () {
    var b = B.alleenLezen(new B.IntervalsBron('sleutel')); b.alleenLezen = false; verzoeken = []; // het eerste slot uitgezet: het tweede moet houden
    return Promise.all(B.SCHRIJVERS.map(function (m) { return weigert(b[m](sessie, '', 12), m); })).then(function () { is(verzoeken.length, 0); });
  });
}).then(function () {
  return test('elke methode van de bron die schrijft staat in de lijst', function () {
    // een nieuwe schrijfmethode die niet in SCHRIJVERS staat valt hier door de mand: hij bereikt het net met iets anders dan GET
    var b = new B.IntervalsBron('sleutel'), namen = Object.keys(B.IntervalsBron.prototype).filter(function (n) { return n !== 'vraag' && n !== 'vandaag'; }), schrijft = [];
    return namen.reduce(function (p, n) {
      return p.then(function () { verzoeken = []; return Promise.resolve().then(function () { return b[n](sessie, '', 12); }).then(null, function () {}).then(function () {
        if (verzoeken.some(function (v) { return v.indexOf('GET ') !== 0; })) schrijft.push(n);
      }); });
    }, Promise.resolve()).then(function () { is(schrijft.sort().join(), B.SCHRIJVERS.slice().sort().join()); });
  });
}).then(function () {
  return test('zonder meekijken schrijft de bron wel', function () {
    var b = new B.IntervalsBron('sleutel'); verzoeken = [];
    return b.verplaatsTraining(12, '2027-01-06').then(function () { is(verzoeken.length, 1); is(verzoeken[0].indexOf('PUT '), 0); });
  });
}).then(function () {
  return test('meekijken met het voorbeeld: schrijven geweigerd, lezen werkt', function () {
    var b = B.alleenLezen(new B.VoorbeeldBron());
    return weigert(b.schrijfTraining(sessie, '', null), 'voorbeeld schrijfTraining').then(function () { return b.agenda('2027-01-04', '2027-01-10'); }).then(function (a) { is(a.length > 0, true, 'agenda gelezen'); });
  });
}).then(function () {
  return test('een verzoek dat niet antwoordt telt na de wachttijd als geen verbinding', function () {
    var echt = global.fetch, b = new B.IntervalsBron('sleutel'); b.wacht = 40;
    global.fetch = function (url, opties) { return new Promise(function (goed, mis) { opties.signal.addEventListener('abort', function () { mis(new Error('afgebroken')); }); }); };
    return b.agenda('2027-01-04', '2027-01-10').then(function () { throw new Error('had moeten mislukken'); }, function (e) { is(e.code, 'verbinding'); }).then(function () { global.fetch = echt; }, function (e) { global.fetch = echt; throw e; });
  });
}).then(function () {
  return test('zwemmen telt de hele training, lopen alleen de tijd in beweging', function () {
    var echt = global.fetch, b = new B.IntervalsBron('sleutel');
    global.fetch = function () { return Promise.resolve({ ok: true, status: 200, text: function () { return Promise.resolve(JSON.stringify([
      { id: 'a', start_date_local: '2027-01-10T08:30:00', type: 'Swim', moving_time: 3600, elapsed_time: 5400 },
      { id: 'b', start_date_local: '2027-01-10T15:00:00', type: 'Run', moving_time: 3600, elapsed_time: 4200 }])); } }); };
    return b.activiteiten('2027-01-04', '2027-01-10').then(function (l) { global.fetch = echt; is(l[0].minuten, 90, 'zwemmen'); is(l[1].minuten, 60, 'lopen'); });
  });
}).then(function () { console.log(goed + ' goed, ' + fout + ' fout'); if (fout) process.exit(1); });
