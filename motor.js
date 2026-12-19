/* Motor: de rekenregels van het trainingsschema.
   Maakt de weken, beoordeelt hoe het vandaag gaat en doet voorstellen.
   Leest of schrijft zelf niets: krijgt gegevens binnen en geeft een uitkomst terug.
   Werkt in de browser (window.Motor) en in node (voor de tests). */
(function (root, maak) {
  if (typeof module === 'object' && module.exports) module.exports = maak();
  else root.Motor = maak();
})(this, function () {
  'use strict';

  // ---------- seizoen ----------
  var SEIZOEN = {
    start: '2027-01-04',      // maandag van week 1
    wedstrijd: '2027-07-11',  // zondag van de laatste week
    // 27 weken: vijf blokken van drie weken opbouwen en één lichter, dan drie weken opbouw, twee weken piek en twee weken afbouw
    // Haar vaste zwemtraining op zondag duurt anderhalf uur (8:30 tot 10:00); die drie kwartier boven een gewone zwemtraining zitten in deze uren.
    uren: [7.25, 7.75, 8.25, 5.75, 8.25, 8.75, 9.25, 6.75, 9.25, 9.75, 10.25, 7.25, 10.25, 10.75, 11.25, 7.75, 11.25, 11.75, 12.25, 8.75, 11.25, 11.75, 12.25, 11.75, 10.75, 7.25, 3],
    herstelTot: 20,           // de laatste herstelweek; daarna komen opbouw, piek en afbouw zonder lichte week
    // Veldtests om de drempel en daarmee de zones te schatten. Een test vervangt de stevige training van die week in die sport.
    // Eerst in Basis 1, opnieuw aan het begin van de opbouw, net na een herstelweek; lopen en fietsen nooit in dezelfde week.
    tests: { loop: [2, 13], fiets: [3, 14] },
    fasen: [
      { id: 'basis1', naam: 'Basis 1', van: 1, tot: 4, doel: 'In deze fase leg je een brede basis en leer je de krachtoefeningen.',
        tekst: 'Je huidige ritme: 2 keer zwemmen, 1 keer fietsen, 2 tot 3 keer lopen, 2 keer kracht. Bijna alles rustig, veel zwemtechniek, krachtoefeningen leren.' },
      { id: 'basis2', naam: 'Basis 2', van: 5, tot: 12, doel: 'In deze fase maak je meer uren, vooral op de fiets, en wordt de krachttraining zwaar.',
        tekst: 'De uren gaan omhoog, vooral op de fiets: er komt een lange rit op zondag bij. Krachttraining wordt zwaar. Eén stevige training per sport.' },
      { id: 'opbouw', naam: 'Opbouw', van: 13, tot: 23, doel: 'In deze fase wen je aan het wedstrijdtempo en aan lang achter elkaar bezig zijn.',
        tekst: 'Trainen op wedstrijdtempo, lange ritten en koppelen van fietsen naar lopen. Oefenen met eten en drinken onderweg. Kracht op onderhoud.' },
      { id: 'piek', naam: 'Piek', van: 24, tot: 25, doel: 'In deze twee weken oefen je de wedstrijd, met het materiaal en de voeding van de dag zelf.',
        tekst: 'Twee generale repetities op wedstrijdtempo, met het materiaal en de voeding van de wedstrijd.' },
      { id: 'afbouw', naam: 'Afbouw', van: 26, tot: 27, doel: 'In deze twee weken rust je uit en houd je het tempo erin.',
        tekst: 'Ongeveer half zoveel uren, terwijl het tempo erin blijft. Zo sta je uitgerust aan de start.' }
    ]
  };
  var AANTAL_WEKEN = SEIZOEN.uren.length;
  // Alle weeknummers in de regels hieronder zijn afgeleid van de fasen hierboven: wie het seizoen verschuift past alleen SEIZOEN aan.
  function faseBegin(id) { for (var i = 0; i < SEIZOEN.fasen.length; i++) if (SEIZOEN.fasen[i].id === id) return SEIZOEN.fasen[i].van; return 0; }
  var BASIS2 = faseBegin('basis2'), AFBOUW = faseBegin('afbouw');

  // ---------- datums (altijd lokale dag, als tekst JJJJ-MM-DD) ----------
  function twee(n) { return (n < 10 ? '0' : '') + n; }
  function naarDatum(iso) { var p = iso.split('-'); return new Date(+p[0], +p[1] - 1, +p[2], 12); }
  function naarIso(d) { return d.getFullYear() + '-' + twee(d.getMonth() + 1) + '-' + twee(d.getDate()); }
  function plusDagen(iso, n) { var d = naarDatum(iso); d.setDate(d.getDate() + n); return naarIso(d); }
  function dagenTussen(a, b) { return Math.round((naarDatum(a) - naarDatum(b)) / 86400000); }
  function dagVanWeek(iso) { return (naarDatum(iso).getDay() + 6) % 7; } // 0 = maandag
  function maandag(iso) { return plusDagen(iso, -dagVanWeek(iso)); }
  var DAGEN = ['maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag', 'zondag'];
  var DAGKORT = ['Ma', 'Di', 'Wo', 'Do', 'Vr', 'Za', 'Zo'];
  var MAANDEN = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
  function datumKort(iso) { var d = naarDatum(iso); return d.getDate() + ' ' + MAANDEN[d.getMonth()]; }

  function weekNummer(iso) { return Math.floor(dagenTussen(iso, SEIZOEN.start) / 7) + 1; }
  function weekStart(w) { return plusDagen(SEIZOEN.start, (w - 1) * 7); }
  function faseVan(w) {
    for (var i = 0; i < SEIZOEN.fasen.length; i++) if (w >= SEIZOEN.fasen[i].van && w <= SEIZOEN.fasen[i].tot) return SEIZOEN.fasen[i];
    return w < 1 ? SEIZOEN.fasen[0] : SEIZOEN.fasen[SEIZOEN.fasen.length - 1];
  }
  // Elke vierde week is lichter, tot en met SEIZOEN.herstelTot. De generale repetities in de piek horen daar niet bij.
  function isHerstelweek(w) { return w % 4 === 0 && w <= SEIZOEN.herstelTot; }

  function duur(min) {
    min = Math.round(min);
    if (min < 60) return min + ' min';
    var u = Math.floor(min / 60), m = min % 60;
    return u + ' u' + (m ? ' ' + twee(m) : '');
  }
  function r5(x) { return Math.max(5, Math.round(x / 5) * 5); }
  function klem(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }

  // ---------- soorten trainingen ----------
  var SPORT = { zwem: 'Zwemmen', fiets: 'Fietsen', loop: 'Lopen', kracht: 'Kracht', rust: 'Rust' };
  // zwaar = telt mee bij "niet twee zware dagen achter elkaar" en bij voorstellen
  var ZWAAR = { stevig: true, lang: true, benen: true, test: true };
  var VERWACHT_RPE = { rustig: 3, versnelling: 4, stevig: 6, lang: 4, koppel: 5, techniek: 3, duur: 4, vast: 5, benen: 5, 'benen-licht': 4, boven: 4, wedstrijd: 8, test: 9 };

  // ---------- krachtoefeningen ----------
  // naam: [goed voor, hoe je het doet, soort, per wat, wat je nodig hebt]. De animatie staat onder dezelfde naam in oefening.js.
  // soort bepaalt het aantal series en herhalingen: hoofd = grote beenoefening, bij = aanvullend, sprong, houd = vasthouden,
  // kant = rompoefening per kant, schouder = licht en veel herhalingen.
  var OEFENING = {
    'Enkelsprongen': ['Verende pezen, daardoor zuiniger lopen', 'Kleine sprongetjes op de bal van je voet. Knieën bijna gestrekt, zo kort mogelijk op de grond.', 'sprong', '', ''],
    'Squatsprong': ['Explosieve afzet', 'Zak tot je dijen bijna horizontaal zijn en spring recht omhoog. Land zacht en zak meteen weer.', 'sprong', '', ''],
    'Sprong op een verhoging': ['Explosieve afzet met een zachte landing', 'Spring met twee voeten op een stevige verhoging en land met gebogen knieën. Stap er rustig weer af.', 'sprong', '', 'bank of kist'],
    'Goblet squat': ['Kracht op de fiets en bergop', 'Gewicht voor je borst, hielen op de grond, knieën boven je tenen.', 'hoofd', '', 'dumbbell'],
    'Squat met stang': ['Kracht op de fiets en bergop', 'Stang op je schouders, zak tot je dijen horizontaal zijn, borst vooruit.', 'hoofd', '', 'stang'],
    'Leg press': ['Zware beenkracht zonder dat je rug meedoet', 'Voeten op heupbreedte op de plaat. Laat rustig komen en duw uit zonder je knieën op slot te zetten.', 'hoofd', '', 'apparaat'],
    'Roemeense deadlift': ['Hamstrings en billen: afzet bij het lopen', 'Rug recht, heupen naar achteren, stang of dumbbells langs je benen.', 'hoofd', '', 'dumbbells of stang'],
    'Deadlift op één been': ['Hamstrings, billen en balans per been', 'Sta op één been, scharnier in je heup en strek het andere been naar achteren. Rug recht.', 'bij', 'per been', 'dumbbell'],
    'Split squat': ['Kracht per been, zoals bij lopen en fietsen', 'Grote stap, recht omlaag zakken, romp rechtop.', 'bij', 'per been', ''],
    'Opstap': ['Kracht per been: de afzet bij lopen en de trap op de fiets', 'Zet één voet op een bank en duw jezelf omhoog. Zak rustig terug, zonder af te zetten met het onderste been.', 'bij', 'per been', 'bank'],
    'Uitvalspas achteruit': ['Kracht per been met weinig druk op de knie', 'Stap ver naar achteren, zak tot je achterste knie bijna de grond raakt en kom terug.', 'bij', 'per been', ''],
    'Kuitheffen op één been': ['Sterke kuiten en achillespees', 'Op een traptrede, langzaam omlaag, helemaal omhoog.', 'bij', 'per been', 'traptrede'],
    'Kuitheffen zittend': ['De diepe kuitspier, die bij lopen het meeste werk doet', 'Zit met gebogen knieën, gewicht op je knieën, voorvoeten op een verhoging. Hielen langzaam omlaag en omhoog.', 'bij', '', 'bank en gewicht'],
    'Plank': ['Romp stil houden als je moe wordt', 'Rechte lijn van schouders tot hielen, billen aangespannen.', 'houd', '', ''],
    'Bird dog': ['Romp stil houden terwijl armen en benen bewegen', 'Op handen en knieën. Strek een arm en het andere been, houd je rug stil.', 'kant', 'per kant', ''],
    'Dead bug': ['Onderrug stabiel', 'Op je rug, onderrug tegen de mat. Strek een arm en het andere been.', 'kant', 'per kant', ''],
    'Zijplank': ['Heupen recht houden bij het lopen', 'Elleboog onder je schouder, heup omhoog tot je lichaam recht is.', 'houd', 'per kant', ''],
    'Zijwaarts been heffen': ['De spieren aan de buitenkant van je heup, die je bekken recht houden bij het lopen', 'Lig op je zij, benen gestrekt. Til het bovenste been op zonder je bekken mee te kantelen.', 'bij', 'per been', ''],
    'Lat pulldown': ['De trekfase van je zwemslag', 'Borst vooruit, stang naar je sleutelbeen, ellebogen omlaag.', 'bij', '', 'apparaat'],
    'Pulldown met gestrekte armen': ['De doorhaal van je zwemslag', 'Sta voor de kabel, armen bijna gestrekt. Trek de stang in een boog naar je dijen.', 'bij', '', 'kabel'],
    'Roeien met dumbbell': ['Bovenrug: houding op de fiets', 'Hand en knie op de bank, elleboog langs je lichaam omhoog.', 'bij', 'per arm', 'dumbbell en bank'],
    'Zittend roeien': ['Bovenrug: houding op de fiets', 'Zit rechtop, trek de greep naar je buik en knijp je schouderbladen samen.', 'bij', '', 'kabel'],
    'Push-up': ['Schouders en romp samen', 'Lichaam als een plank. Te zwaar? Zet je handen op een bank.', 'bij', '', ''],
    'Drukken boven je hoofd': ['Sterke schouders boven je hoofd, zoals bij het insteken van je zwemslag', 'Dumbbells bij je schouders, duw ze recht omhoog en laat ze rustig zakken. Romp stil.', 'bij', '', 'dumbbells'],
    'Hip thrust': ['Billen: kracht bij lopen en fietsen', 'Schouders op de bank, heupen omhoog tot je lichaam recht is.', 'bij', '', 'bank en gewicht'],
    'Brug op één been': ['Billen en hamstrings per been', 'Op je rug, één voet op de grond, het andere been gestrekt. Duw je heup omhoog en zak rustig terug.', 'bij', 'per been', ''],
    'Pallof press': ['Romp die niet meedraait', 'Kabel of band van opzij. Duw je handen recht vooruit en houd even stil.', 'kant', 'per kant', 'kabel of elastiek'],
    'Naar buiten draaien met band': ['De kleine spieren die je schouder bij het zwemmen op zijn plek houden', 'Elleboog tegen je zij, onderarm rustig naar buiten draaien.', 'schouder', 'per arm', 'elastiek'],
    'Band uit elkaar trekken': ['Bovenrug en achterkant van je schouders', 'Band op schouderhoogte voor je, armen gestrekt. Trek hem uit elkaar tot hij je borst raakt.', 'schouder', '', 'elastiek'],
    'Y heffen': ['De spieren rond je schouderbladen', 'Lig op je buik, armen schuin naar voren. Til ze op met je duimen omhoog, zonder je rug hol te trekken.', 'schouder', '', '']
    ,'Kopenhagen-plank': ['De binnenkant van je bovenbeen en de zijkant van je romp', 'Zijplank met je bovenste been op een bank. Til je heup op tot je lichaam recht is en houd vast.', 'houd', 'per kant', 'bank'],
    'Monsterloop met band': ['De buitenkant van je heup, bij elke stap', 'Band om je enkels, knieën licht gebogen. Stap om en om schuin naar voren, met je voeten steeds breed. Houd de band op spanning en loop net zo terug.', 'bij', 'per kant', 'elastiek'],
    'Squat met band om de knieën': ['Leert je knieën recht boven je voeten te houden', 'Band net boven je knieën. Zak in een squat en druk je knieën licht naar buiten tegen de band.', 'hoofd', '', 'elastiek'],
    'Leg press op één been': ['Zware beenkracht per been, zoals je ook trapt en afzet', 'Eén voet midden op de plaat, de andere op de grond. Laat rustig komen en duw uit.', 'hoofd', 'per been', 'apparaat'],
    'Afstap van een trede': ['Controle over je knie bij het landen, zoals bij elke loopstap', 'Sta op één been op een trede. Zak langzaam tot je andere hiel de grond aantikt en kom terug.', 'bij', 'per been', 'traptrede of bank'],
    'Benen heffen liggend': ['Onderbuik en de spieren die je been optillen', 'Op je rug, onderrug tegen de mat. Laat je gestrekte benen langzaam zakken tot net boven de grond en til ze weer op.', 'kant', '', ''],
    'Superman': ['Onderrug en billen', 'Op je buik, armen naar voren. Til armen en benen tegelijk een stukje op en houd kort vast.', 'kant', '', ''],
    'Optrekken': ['De trekkracht van je zwemslag, met je eigen gewicht', 'Hang aan de stang en trek je kin erboven. Lukt dat nog niet, zet dan een voet in een elastiek dat aan de stang hangt.', 'bij', '', 'optrekstang'],
    'Face pull': ['De achterkant van je schouders en de spieren rond je schouderbladen', 'Kabel of band op gezichtshoogte. Trek je handen naast je oren, ellebogen hoog en wijd.', 'schouder', '', 'kabel of elastiek'],
    'Schelp': ['De spier aan de buitenkant van je heup, die je bekken recht houdt bij het lopen', 'Op je zij, knieën gebogen, voeten op elkaar. Draai je bovenste knie open zonder je bekken mee te laten rollen.', 'bij', 'per kant', ''],
    'Brug met band': ['Billen en de buitenkant van je heup', 'Band net boven je knieën, voeten op heupbreedte. Duw je heup omhoog en druk je knieën licht naar buiten.', 'bij', '', 'elastiek'],
    'Hamstringcurl op een handdoek': ['Hamstrings, die bij het lopen je onderbeen afremmen', 'Op je rug, hielen op een handdoek op een gladde vloer. Til je heup op, schuif je hielen langzaam uit en trek ze weer in.', 'bij', '', 'handdoek en gladde vloer'],
    'Muurzit': ['Beenkracht zonder beweging, voor weken waarin je benen al veel te verwerken hebben', 'Rug tegen de muur, zak tot je dijen horizontaal zijn en houd vast.', 'houd', '', 'muur'],
    'Lat pulldown met band': ['De trekfase van je zwemslag, ook thuis te doen', 'Band hoog vast, bijvoorbeeld boven een deur. Kniel eronder en trek je handen naar je schouders, ellebogen omlaag.', 'bij', '', 'elastiek'],
    'Bulgaarse split squat': ['Kracht per been met een diepe rek in de heup', 'Achterste voet op een bank, zak recht omlaag en duw je met het voorste been omhoog.', 'bij', 'per been', 'bank'],
    'Holle houding': ['De spanning in je romp die je bij het zwemmen vlak houdt', 'Op je rug, onderrug tegen de mat. Til je schouders en gestrekte benen een stukje van de grond en houd vast.', 'houd', '', ''],
    'Bergbeklimmer': ['Romp stil houden terwijl je benen snel bewegen', 'Steun op je handen, lichaam recht. Trek om en om een knie naar je borst.', 'houd', '', ''],
    'Zijwaarts lopen met band': ['De spieren aan de buitenkant van je heup, die je knie recht houden bij het lopen', 'Band om je enkels, knieën licht gebogen. Stap opzij en houd de band steeds op spanning.', 'bij', 'per kant', 'elastiek'],
    'Been naar achteren met band': ['Billen: de afzet bij het lopen', 'Band om je enkels, hand tegen de muur. Breng één been gestrekt naar achteren zonder je rug hol te trekken.', 'bij', 'per been', 'elastiek'],
    'Knie heffen met band': ['De spieren die je knie optillen bij lopen en bij de trap omhoog op de fiets', 'Band om je voeten, hand tegen de muur. Til één knie tot heuphoogte en laat rustig zakken.', 'bij', 'per been', 'elastiek'],
    'Zwemtrek met band': ['De hele onderwaterfase van je zwemslag', 'Band vast op schouderhoogte, buig voorover. Trek met hoge ellebogen door tot je handen naast je heupen zijn.', 'bij', '', 'elastiek'],
    'Roeien met band': ['Bovenrug: houding op de fiets', 'Band vast op borsthoogte. Trek je handen naar je ribben en knijp je schouderbladen samen.', 'bij', '', 'elastiek'],
    'Borstpers met band': ['Schouders en borst, met een romp die stil moet blijven', 'Band achter je vast op borsthoogte, één voet voor. Duw je handen recht vooruit en kom rustig terug.', 'bij', '', 'elastiek']
  };
  // Per plek in de training een paar varianten. Grote beenoefeningen wisselen per fase, de rest om de vier weken.
  var PLEKKEN = {
    a: [
      { plek: 'Sprong', fasen: ['basis2', 'opbouw', 'piek'], start: BASIS2 + 2, oef: ['Enkelsprongen', 'Squatsprong', 'Sprong op een verhoging'] },
      { plek: 'Kniebuiging', oef: ['Goblet squat', 'Squat met stang', 'Leg press', 'Muurzit', 'Squat met band om de knieën', 'Leg press op één been'],
        // Zwaar werk doet ze op de leg press: ze heeft weinig ervaring met de stang en er kijkt niemand mee. De squat met stang blijft te kiezen.
        perFase: { basis1: [0, 4], basis2: 2, opbouw: [2, 5], piek: 2, afbouw: 3 } },
      { plek: 'Heupscharnier', fasen: ['basis1', 'basis2', 'opbouw'], oef: ['Roemeense deadlift', 'Deadlift op één been'], perFase: { basis1: 0, basis2: 0, opbouw: 1 } },
      { plek: 'Eén been', fasen: ['basis1', 'basis2'], oef: ['Split squat', 'Opstap', 'Afstap van een trede', 'Uitvalspas achteruit', 'Bulgaarse split squat'] },
      { plek: 'Kuit', oef: ['Kuitheffen op één been', 'Kuitheffen zittend'] },
      { plek: 'Romp', oef: ['Plank', 'Zijplank', 'Bird dog', 'Bergbeklimmer', 'Superman'] },
      { plek: 'Heup', fasen: ['basis1', 'basis2', 'opbouw'], oef: ['Zijwaarts been heffen', 'Zijwaarts lopen met band', 'Knie heffen met band', 'Schelp', 'Monsterloop met band', 'Kopenhagen-plank'] }
    ],
    b: [
      { plek: 'Trekken', oef: ['Lat pulldown', 'Pulldown met gestrekte armen', 'Zwemtrek met band', 'Lat pulldown met band', 'Optrekken'] },
      { plek: 'Roeien', fasen: ['basis1', 'basis2'], oef: ['Roeien met dumbbell', 'Zittend roeien', 'Roeien met band'] },
      { plek: 'Duwen', fasen: ['basis1', 'basis2'], oef: ['Push-up', 'Drukken boven je hoofd', 'Borstpers met band'] },
      { plek: 'Bil', fasen: ['basis1', 'basis2'], oef: ['Hip thrust', 'Brug op één been', 'Brug met band', 'Hamstringcurl op een handdoek', 'Been naar achteren met band'] },
      { plek: 'Romp', oef: ['Pallof press', 'Dead bug', 'Holle houding', 'Benen heffen liggend'] },
      { plek: 'Schouder', oef: ['Naar buiten draaien met band', 'Band uit elkaar trekken', 'Y heffen', 'Face pull'] }
    ]
  };
  var REEKS = {
    hoofd: { basis1: '3 × 8-10', basis2: '3 × 4-6, zwaar', opbouw: '2 × 4-6', piek: '2 × 6, licht', afbouw: '1 × 8, licht' },
    bij: { basis1: '2 × 10-12', basis2: '2 × 8-10', opbouw: '2 × 8-10', piek: '2 × 10', afbouw: '2 × 10' },
    sprong: { basis1: '2 × 10', basis2: '2 × 10', opbouw: '3 × 10', piek: '2 × 8', afbouw: '2 × 8' },
    houd: { alle: '3 × 30-40 s' }, kant: { alle: '2 × 8' }, schouder: { alle: '2 × 12-15' }
  };
  function reeksVan(naam, fase, herstel, w) {
    var o = OEFENING[naam], soort = o[2], r = (REEKS[soort][fase] || REEKS[soort].alle);
    // naar zwaar toe werken in twee weken: de eerste week van Basis 2 nog 6-8 herhalingen, de tweede 5-6, daarna zwaar
    if (soort === 'hoofd' && fase === 'basis2' && w === BASIS2) r = '3 × 6-8';
    if (soort === 'hoofd' && fase === 'basis2' && w === BASIS2 + 1) r = '3 × 5-6, zwaarder';
    if (soort === 'houd' && o[3]) r = '2 × 25 s';
    if (herstel) r = r.replace(/^(\d)/, function (c) { return String(Math.max(1, +c - 1)); });
    return r + (o[3] ? ' ' + o[3] : '');
  }
  /* Welke variant deze week op een plek staat. */
  function variantVan(plek, w) {
    var fase = faseVan(w).id, blok4 = Math.floor(Math.max(0, w - (plek.start || 1)) / 4);
    if (plek.perFase) {
      var v = plek.perFase[fase] != null ? plek.perFase[fase] : 0;
      return plek.oef[Array.isArray(v) ? v[blok4 % v.length] : v];
    }
    return plek.oef[blok4 % plek.oef.length];
  }
  /* De oefeningen van Kracht A of B in week w: [{plek, naam, reeks, hoe, voor, nodig, nieuw, gekozen, varianten}]
     keuzes = {plek: naam} voor plekken waar ze zelf een andere variant koos. */
  function krachtVanWeek(w, welke, keuzes) {
    var fase = faseVan(w).id, herstel = isHerstelweek(w);
    keuzes = keuzes || {};
    return PLEKKEN[welke].filter(function (p) { return (!p.fasen || p.fasen.indexOf(fase) >= 0) && (!p.start || w >= p.start); }).map(function (p) {
      var eigen = keuzes[p.plek] && p.oef.indexOf(keuzes[p.plek]) >= 0 ? keuzes[p.plek] : null;
      var standaard = variantVan(p, w), naam = eigen || standaard;
      var vorige = w > 1 && (!p.fasen || p.fasen.indexOf(faseVan(w - 1).id) >= 0) ? variantVan(p, w - 1) : null;
      return { plek: p.plek, naam: naam, reeks: reeksVan(naam, fase, herstel, w), hoe: OEFENING[naam][1], voor: OEFENING[naam][0], nodig: OEFENING[naam][4],
        nieuw: !eigen && vorige !== naam, gekozen: !!eigen && eigen !== standaard, varianten: p.oef };
    });
  }

  /* Hoe lang een krachttraining duurt, opgeteld uit de oefeningen van die week: warm worden plus per serie de tijd
     voor de serie en de rust erna. Zware series vragen meer rust; oefeningen per been of per kant duren langer. */
  function krachtDuur(w, welke, keuzes) {
    var tot = welke === 'a' ? 8 : 5;
    krachtVanWeek(w, welke, keuzes).forEach(function (o) {
      var soort = OEFENING[o.naam][2], series = +(o.reeks.match(/^(\d)/) || [0, 2])[1];
      var perSerie = soort === 'hoofd' ? (/zwaar|4-6|5-6/.test(o.reeks) ? 3 : 2) : soort === 'sprong' || soort === 'houd' ? 1 : soort === 'schouder' ? 1.2 : 1.5;
      tot += series * perSerie * (OEFENING[o.naam][3] ? 1.7 : 1);
    });
    return Math.max(15, r5(tot));
  }

  // ---------- bouwers: maken van (soort, minuten, fase) een complete training ----------
  // stappen = de opbouw in de schrijfwijze van intervals.icu, zodat het horloge je door de training leidt.
  // Alleen voor lopen en fietsen; zwemmen en kracht gaan als tekst mee.
  /* Verdeel een training in blokken. voor/na = minuten in- en uitlopen; het deel dat overblijft komt bij 'rek' ('voor' of 'na').
     Past het niet met twee blokken, dan worden de blokken korter. De som is altijd gelijk aan min. */
  function indeling(min, werk, rust, voor, na, rek, hoogstens) {
    var w = werk, r = rust, n;
    for (;;) {
      n = Math.floor((min - voor - na + r) / (w + r));
      if (n >= 2 || w <= 3) break;
      w = w > 6 ? 6 : w - 1; r = Math.min(r, 2);
    }
    n = Math.max(1, n); if (hoogstens) n = Math.min(n, hoogstens);
    var tijd = n * w + (n - 1) * r, over = min - tijd - voor - na;
    return { n: n, werk: w, rust: r, tijd: tijd, voor: voor + (rek === 'voor' ? over : 0), na: na + (rek === 'na' ? over : 0) };
  }
  function stapBlokken(naam, n, werk, rust, zone, rustNaam) {
    var uit = [];
    for (var i = 1; i <= n; i++) {
      uit.push('- ' + naam + ' ' + i + ' van ' + n + ' ' + werk + 'm ' + zone);
      if (i < n) uit.push('- ' + rustNaam + ' ' + rust + 'm Z1-Z2 HR');
    }
    return uit;
  }

  // ---------- wisselende vormen ----------
  /* De stevige loop, de stevige rit, het duurzwemmen en de lange rit wisselen per week van vorm. De plek in het blok van
     vier weken bepaalt welke: drie opbouwweken met elk een andere vorm, en in de herstelweek de gewone vorm in het kort.
     Elke vorm komt zo om de vier weken terug en is dan te vergelijken met de vorige keer. In Basis 1, de piek en de
     afbouw blijft het bij de gewone vorm (0). Past een vorm niet in de minuten, bijvoorbeeld na inkorten, dan valt hij
     terug op de gewone vorm. De volgorde per reeks is zo gekozen dat de eerste keer in een fase de gewone vorm is. */
  var VORMVOLGORDE = { loop: [2, 0, 1], fiets: [0, 1, 2], zwem: [0, 1, 2], rit: [0, 1, 2] };
  function vormVan(reeks, w, fase, herstel) {
    if (!w || herstel || fase === 'basis1' || fase === 'piek' || fase === 'afbouw' || w >= AANTAL_WEKEN) return 0;
    return VORMVOLGORDE[reeks][(w - 1) % 4 % 3];
  }
  /* De grootste piramide uit de lijst die in de training past. rijen = [[4, 6, 8, 6, 4], ...], van groot naar klein. */
  function piramide(min, rijen, rust, voor, na, rek) {
    for (var i = 0; i < rijen.length; i++) {
      var p = rijen[i], werk = p.reduce(function (a, b) { return a + b; }, 0), tijd = werk + (p.length - 1) * rust;
      if (tijd > min - voor - na) continue;
      var over = min - tijd - voor - na;
      return { blokken: p, rust: rust, werk: werk, voor: voor + (rek === 'voor' ? over : 0), na: na + (rek === 'na' ? over : 0) };
    }
    return null;
  }
  function stapPiramide(p, rustNaam) {
    var uit = [];
    p.blokken.forEach(function (b, i) {
      uit.push('- Stevig ' + (i + 1) + ' van ' + p.blokken.length + ' ' + b + 'm Z3 HR');
      if (i < p.blokken.length - 1) uit.push('- ' + rustNaam + ' ' + p.rust + 'm Z1-Z2 HR');
    });
    return uit;
  }
  function reeksTekst(lijst) { return lijst.slice(0, -1).join(', ') + ' en ' + lijst[lijst.length - 1]; }

  var ZWEMOEFENING = [['bijhaal', 'de ene hand wacht voor je tot de andere erbij is'], ['vuistzwemmen', 'met gebalde vuisten, zodat je onderarm het water pakt'],
    ['zijligging', 'zes beenslagen op je zij met één arm voor, dan wisselen'], ['vingers slepen', 'sleep je vingertoppen over het water naar voren, elleboog hoog']];
  var ZWEMPAREN = [[0, 1], [2, 3], [0, 2], [1, 3]];
  function buitenwater(w) { return !!w && naarDatum(weekStart(w)).getMonth() >= 4; } // vanaf mei kan zwemmen in buitenwater

  var BOUW = {
    loop: {
      rustig: function (m) {
        return { titel: m <= 35 ? 'Korte rustige loop' : 'Rustige duurloop', zwaarte: 'Rustig', gevoel: 'Je kunt hele zinnen praten',
          doel: 'Kilometers maken zonder dat het vermoeidheid kost', stevigMin: 0,
          opbouw: [m + ' min rustig, echt rustig'],
          stappen: ['- Rustig lopen ' + m + 'm Z2 HR'] };
      },
      versnelling: function (m) {
        if (m < 25) return BOUW.loop.rustig(m); // te kort voor inlopen, versnellingen en uitlopen
        var rustig = Math.max(5, m - 20), inl = m - rustig - 10;
        return { titel: 'Rustige duurloop met versnellingen', zwaarte: 'Rustig', gevoel: 'Je kunt hele zinnen praten',
          doel: 'Basisconditie en een vlotte pas', stevigMin: 2,
          opbouw: [inl + ' min rustig inlopen', rustig + ' min rustig doorlopen', '6 × 20 seconden vlot, met 40 seconden wandelen ertussen', '4 min uitlopen'],
          stappen: ['- Inlopen ' + inl + 'm Z1-Z2 HR', '- Rustig doorlopen ' + rustig + 'm Z2 HR', '- 6 keer 20 sec vlot en 40 sec wandelen 6m Z2 HR', '- Uitlopen 4m Z1 HR'] };
      },
      stevig: function (m, fase, herstel, w) {
        var wed = fase === 'opbouw' || fase === 'piek' || fase === 'afbouw', vorm = vormVan('loop', w, fase, herstel);
        var uit = m < 40 ? 6 : 10, b;
        if (!wed && vorm === 1) { // piramide
          var p = piramide(m, [[4, 6, 8, 6, 4], [3, 5, 7, 5, 3], [3, 4, 5, 4, 3], [4, 6, 4]], 2, 10, m < 40 ? 5 : 8, 'voor');
          if (p) return { titel: 'Piramideloop', zwaarte: 'Stevig', gevoel: 'Korte zinnen lukken nog',
            doel: 'Je tempo vasthouden terwijl de blokken langer en weer korter worden', stevigMin: p.werk,
            opbouw: [p.voor + ' min rustig inlopen', 'Piramide: ' + reeksTekst(p.blokken) + ' min stevig, met ' + p.rust + ' min rustig ertussen', p.na + ' min uitlopen'],
            stappen: ['- Inlopen ' + p.voor + 'm Z1-Z2 HR'].concat(stapPiramide(p, 'Rustig'), ['- Uitlopen ' + p.na + 'm Z1 HR']) };
        }
        if (!wed && vorm === 2 && m >= 25) { // rustig beginnen, stevig eindigen
          var slot = klem(r5(m * 0.4), 10, 25), eerst = m - slot - 5;
          return { titel: 'Duurloop met een stevig slot', zwaarte: 'Stevig', gevoel: 'Eerst hele zinnen, in het slot korte zinnen',
            doel: 'Stevig lopen als je al een tijd onderweg bent', stevigMin: slot,
            opbouw: [eerst + ' min rustig lopen', 'Daarna ' + slot + ' min aaneen stevig', '5 min uitlopen'],
            stappen: ['- Rustig lopen ' + eerst + 'm Z2 HR', '- Stevig slot ' + slot + 'm Z3 HR', '- Uitlopen 5m Z1 HR'] };
        }
        if (wed && vorm === 1 && m >= 25) { // één lang blok
          var blok = klem(r5(m * 0.45), 10, 30), inl = m - blok - uit;
          return { titel: 'Eén lang blok op wedstrijdtempo', zwaarte: 'Stevig', gevoel: 'Korte zinnen lukken nog',
            doel: 'Het tempo van de halve marathon lang achter elkaar vasthouden', stevigMin: blok,
            opbouw: [inl + ' min rustig inlopen', blok + ' min aaneen op wedstrijdtempo', uit + ' min uitlopen'],
            stappen: ['- Inlopen ' + inl + 'm Z1-Z2 HR', '- Wedstrijdtempo ' + blok + 'm Z3 HR', '- Uitlopen ' + uit + 'm Z1 HR'] };
        }
        if (wed && vorm === 2) { // korte blokken, iets sneller
          b = indeling(m, 5, 2, 10, uit, 'voor', 4);
          if (b.werk === 5 && b.n >= 2) return { titel: 'Korte blokken boven wedstrijdtempo', zwaarte: 'Stevig', gevoel: 'Een paar woorden lukken nog',
            doel: 'Iets sneller lopen dan in de wedstrijd, zodat wedstrijdtempo makkelijker voelt', stevigMin: b.n * b.werk,
            opbouw: [b.voor + ' min rustig inlopen', b.n + ' × 5 min iets sneller dan wedstrijdtempo, met 2 min rustig ertussen', b.na + ' min uitlopen'],
            stappen: ['- Inlopen ' + b.voor + 'm Z1-Z2 HR'].concat(stapBlokken('Vlot', b.n, 5, 2, 'Z3-Z4 HR', 'Rustig'), ['- Uitlopen ' + b.na + 'm Z1 HR']) };
        }
        b = indeling(m, wed ? 10 : 8, 3, 10, uit, 'voor');
        return { titel: wed ? 'Lopen op wedstrijdtempo' : 'Lopen met tempoblokken', zwaarte: 'Stevig', gevoel: 'Korte zinnen lukken nog',
          doel: wed ? 'Het tempo van de halve marathon leren voelen' : 'Langer een stevig tempo vasthouden', stevigMin: b.n * b.werk,
          opbouw: [b.voor + ' min rustig inlopen', b.n + ' × ' + b.werk + ' min ' + (wed ? 'op wedstrijdtempo' : 'stevig') + ', met ' + b.rust + ' min rustig ertussen', b.na + ' min uitlopen'],
          stappen: ['- Inlopen ' + b.voor + 'm Z1-Z2 HR'].concat(stapBlokken(wed ? 'Wedstrijdtempo' : 'Stevig', b.n, b.werk, b.rust, 'Z3 HR', 'Rustig'), ['- Uitlopen ' + b.na + 'm Z1 HR']) };
      },
      lang: function (m) {
        var o = [m + ' min rustig, op vlak terrein of in het bos'];
        if (m >= 75) o.push('Neem water mee en eet na een uur iets kleins');
        return { titel: 'Lange rustige duurloop', zwaarte: 'Rustig', gevoel: 'Je kunt hele zinnen praten',
          doel: 'Uithoudingsvermogen en sterke pezen', stevigMin: 0, opbouw: o,
          stappen: ['- Lange duurloop ' + m + 'm Z2 HR'] };
      },
      test: function (m) {
        var inl = Math.max(10, m - 40);
        return { titel: 'Looptest: 30 minuten', zwaarte: 'Alles', gevoel: 'Zo hard als je 30 minuten gelijkmatig volhoudt',
          doel: 'Je drempelhartslag en drempeltempo vinden, voor je zones', stevigMin: 30,
          opbouw: [inl + ' min rustig inlopen, met drie korte versnellingen', '30 min alleen, zo hard als je gelijkmatig volhoudt. Druk na 10 minuten op de rondeknop',
            '10 min uitlopen', 'Doe de test op vlak terrein of de baan, met een borstband. Loop op gevoel en let niet op de meldingen van je horloge'],
          stappen: ['- Inlopen ' + inl + 'm Z1-Z2 HR', '- Test 30m Z4-Z5 HR', '- Uitlopen 10m Z1 HR'] };
      },
      koppel: function (m, fase) {
        if (fase === 'piek' && m >= 20) return { titel: 'Koppelloop, meteen van de fiets', zwaarte: 'Rustig tot stevig', gevoel: 'De eerste minuten voelen je benen raar, dat hoort zo',
          doel: 'Op wedstrijdtempo lopen met fietsbenen', stevigMin: 10,
          opbouw: ['Binnen 5 minuten na de fiets je loopschoenen aan', (m - 10) + ' min rustig beginnen', 'De laatste 10 min op wedstrijdtempo'],
          stappen: ['- Koppelloop ' + (m - 10) + 'm Z2 HR', '- Wedstrijdtempo 10m Z3 HR'] };
        return { titel: 'Koppelloop, meteen van de fiets', zwaarte: 'Rustig tot stevig', gevoel: 'De eerste minuten voelen je benen raar, dat hoort zo',
          doel: 'Wennen aan lopen met fietsbenen', stevigMin: 0,
          opbouw: ['Binnen 5 minuten na de fiets je loopschoenen aan', m + ' min lopen: rustig beginnen, daarna je normale duurlooptempo'],
          stappen: ['- Koppelloop ' + m + 'm Z2-Z3 HR'] };
      }
    },
    fiets: {
      rustig: function (m) {
        return { titel: 'Rustige fietsrit', zwaarte: 'Rustig', gevoel: 'Je kunt hele zinnen praten',
          doel: 'Fietsuren maken zonder dat het vermoeidheid kost', stevigMin: 0,
          opbouw: [m + ' min rustig, lichte versnelling, vlot ronddraaien', 'Binnen op de trainer kan ook'],
          stappen: ['- Rustig fietsen ' + m + 'm Z2 HR'] };
      },
      stevig: function (m, fase, herstel, w) {
        var wed = fase === 'opbouw' || fase === 'piek' || fase === 'afbouw', vorm = vormVan('fiets', w, fase, herstel);
        var inf = m < 50 ? 10 : 14, uit = m < 50 ? 6 : 10, b;
        if (!wed && vorm === 2) { // korte intervallen: 30 seconden hard, 15 seconden rustig (Rønnestad 2014), in een lichte dosis
          b = indeling(m, 6, 3, inf, uit, 'na', 4);
          if (b.werk === 6 && b.n >= 2) return { titel: 'Korte intervallen', zwaarte: 'Hard', gevoel: 'In de harde stukken lukt praten niet meer. Houd elke serie hetzelfde tempo',
            doel: 'Je hoogste tempo verhogen met korte, harde stukken', stevigMin: b.n * 6, rpe: 7,
            opbouw: [b.voor + ' min infietsen, met drie keer 1 minuut stevig', b.n + ' series van 6 min: 8 × 30 seconden hard en 15 seconden rustig, met 3 min rustig tussen de series', b.na + ' min rustig uitfietsen', 'Doe deze training binnen'],
            stappen: ['- Infietsen ' + b.voor + 'm Z1-Z2 HR'].concat(stapBlokken('Serie', b.n, 6, 3, 'Z4 HR', 'Rustig'), ['- Uitfietsen ' + b.na + 'm Z1 HR']) };
        }
        if (!wed && vorm === 1) { // minder blokken, wel langer
          b = indeling(m, 15, 5, inf, uit, 'na', 3);
          if (b.werk === 15 && b.n >= 2) return { titel: 'Lange tempoblokken', zwaarte: 'Stevig', gevoel: 'Korte zinnen lukken nog',
            doel: 'Een stevig tempo een kwartier achter elkaar vasthouden', stevigMin: b.n * 15,
            opbouw: [b.voor + ' min infietsen', b.n + ' × 15 min stevig, met 5 min rustig ertussen', b.na + ' min uitfietsen', 'Binnen op de trainer kan ook'],
            stappen: ['- Infietsen ' + b.voor + 'm Z1-Z2 HR'].concat(stapBlokken('Stevig', b.n, 15, 5, 'Z3 HR', 'Rustig'), ['- Uitfietsen ' + b.na + 'm Z1 HR']) };
        }
        if (wed && vorm === 1 && m >= 45) { // één lang blok
          var blok = klem(r5(m * 0.45), 15, 40), voor = m - blok - uit;
          return { titel: 'Eén lang blok op wedstrijdtempo', zwaarte: 'Stevig', gevoel: 'Korte zinnen lukken nog',
            doel: 'Het tempo van de 90 km lang achter elkaar vasthouden, in je wedstrijdhouding', stevigMin: blok,
            opbouw: [voor + ' min rustig infietsen', blok + ' min aaneen op wedstrijdtempo. Blijf in je wedstrijdhouding en drink onderweg', uit + ' min uitfietsen', 'Binnen op de trainer kan ook'],
            stappen: ['- Infietsen ' + voor + 'm Z1-Z2 HR', '- Wedstrijdtempo ' + blok + 'm Z3 HR', '- Uitfietsen ' + uit + 'm Z1 HR'] };
        }
        if (wed && vorm === 2) { // elk blok eindigt met een versnelling
          b = indeling(m, 10, 5, inf, uit, 'na', 4);
          if (b.werk === 10 && b.n >= 2) {
            var st = ['- Infietsen ' + b.voor + 'm Z1-Z2 HR'];
            for (var i = 1; i <= b.n; i++) {
              st.push('- Wedstrijdtempo ' + i + ' van ' + b.n + ' 8m Z3 HR'); st.push('- Versnelling ' + i + ' van ' + b.n + ' 2m Z3-Z4 HR');
              if (i < b.n) st.push('- Rustig 5m Z1-Z2 HR');
            }
            return { titel: 'Wedstrijdtempo met een versnelling', zwaarte: 'Stevig', gevoel: 'Korte zinnen lukken nog, in de versnelling een paar woorden',
              doel: 'Na een versnelling terugkomen op wedstrijdtempo, zoals na een klim of een inhaalactie', stevigMin: b.n * 10,
              opbouw: [b.voor + ' min infietsen', b.n + ' × 10 min: 8 min op wedstrijdtempo en de laatste 2 min harder, met 5 min rustig ertussen', b.na + ' min uitfietsen', 'Binnen op de trainer kan ook'],
              stappen: st.concat(['- Uitfietsen ' + b.na + 'm Z1 HR']) };
          }
        }
        b = indeling(m, wed ? 12 : 8, wed ? 5 : 4, inf, uit, 'na');
        return { titel: wed ? 'Fietsen op wedstrijdtempo' : 'Tempoblokken', zwaarte: 'Stevig', gevoel: 'Korte zinnen lukken nog',
          doel: wed ? 'Het tempo van de 90 km leren voelen, in je wedstrijdhouding' : 'Langer een stevig tempo vasthouden', stevigMin: b.n * b.werk,
          opbouw: [b.voor + ' min infietsen', b.n + ' × ' + b.werk + ' min ' + (wed ? 'op wedstrijdtempo' : 'stevig') + ', met ' + b.rust + ' min rustig ertussen', b.na + ' min uitfietsen', 'Binnen op de trainer kan ook'],
          stappen: ['- Infietsen ' + b.voor + 'm Z1-Z2 HR'].concat(stapBlokken(wed ? 'Wedstrijdtempo' : 'Stevig', b.n, b.werk, b.rust, 'Z3 HR', 'Rustig'), ['- Uitfietsen ' + b.na + 'm Z1 HR']) };
      },
      test: function (m) {
        var inf = Math.max(10, m - 30);
        return { titel: 'Fietstest: 20 minuten', zwaarte: 'Alles', gevoel: 'Zo hard als je 20 minuten gelijkmatig volhoudt',
          doel: 'Het vermogen en de hartslag vinden die je lang kunt volhouden, voor je zones', stevigMin: 20,
          opbouw: [inf + ' min infietsen, met drie keer 1 minuut stevig', '20 min zo hard als je gelijkmatig volhoudt', '10 min uitfietsen',
            'Doe de test binnen op de Tacx, zodat je je vermogen ziet. Noteer het gemiddelde vermogen en de gemiddelde hartslag van de 20 minuten'],
          stappen: ['- Infietsen ' + inf + 'm Z1-Z2 HR', '- Test 20m Z4-Z5 HR', '- Uitfietsen 10m Z1 HR'] };
      },
      lang: function (m, fase, herstel, w) {
        var o = [m + ' min rustig doorfietsen, tempo waarbij je kunt blijven praten'], vorm = vormVan('rit', w, fase, herstel);
        if (m >= 150) o.push('Eet onderweg 60 gram koolhydraten per uur en werk in de loop van de weken toe naar 90. Drink elk kwartier. Zo oefen je de voeding van de wedstrijd');
        else if (m >= 90) o.push('Eet onderweg 30 tot 60 gram koolhydraten per uur en drink elk kwartier');
        if (fase === 'basis2' && vorm === 1 && m >= 60) o.push('Draai elk half uur 5 minuten vlot rond in een lichtere versnelling');
        if (fase === 'opbouw' && vorm === 1 && m >= 130) { // wedstrijdtempo in het tweede uur
          o.splice(1, 0, 'Rijd in het tweede uur 3 × 10 min op wedstrijdtempo in je wedstrijdhouding, met 10 min rustig ertussen');
          return { titel: 'Lange rit met wedstrijdtempo', zwaarte: 'Rustig, met stukken op wedstrijdtempo', gevoel: 'Je kunt blijven praten, in de blokken korte zinnen',
            doel: 'Wedstrijdtempo rijden als je al een uur onderweg bent', stevigMin: 30, rpe: 5, opbouw: o,
            stappen: ['- Lange rit 60m Z2 HR'].concat(stapBlokken('Wedstrijdtempo', 3, 10, 10, 'Z3 HR', 'Rustig').map(function (r) { return r.replace('Z1-Z2 HR', 'Z2 HR'); }), ['- Rustig verder ' + (m - 110) + 'm Z2 HR']) };
        }
        if (fase === 'opbouw' && vorm === 2 && m >= 90) { // stevig eindigen
          o.splice(1, 0, 'Rijd de laatste 20 minuten op wedstrijdtempo');
          return { titel: 'Lange rit met een stevig slot', zwaarte: 'Rustig, met een slot op wedstrijdtempo', gevoel: 'Je kunt blijven praten, in het slot korte zinnen',
            doel: 'Wedstrijdtempo rijden met vermoeide benen', stevigMin: 20, rpe: 5, opbouw: o,
            stappen: ['- Lange rit ' + (m - 20) + 'm Z2 HR', '- Wedstrijdtempo 20m Z3 HR'] };
        }
        if (fase === 'piek') o.push('Rijd het laatste halfuur op wedstrijdtempo, met het materiaal van de wedstrijd');
        return { titel: fase === 'piek' ? 'Generale repetitie op de fiets' : 'Lange fietsrit', zwaarte: 'Rustig', gevoel: 'Je kunt blijven praten',
          doel: 'Lang achter elkaar kunnen fietsen en leren eten onderweg', stevigMin: fase === 'piek' ? 30 : 0, opbouw: o,
          stappen: fase === 'piek'
            ? ['- Lange rit ' + (m - 30) + 'm Z2 HR', '- Wedstrijdtempo 30m Z3 HR']
            : ['- Lange rit ' + m + 'm Z2 HR'] };
      }
    },
    zwem: {
      // De oefeningen zijn gangbare trainerspraktijk; onderzoek naar welke oefening het best werkt bij volwassen triatleten is er nauwelijks.
      techniek: function (m, fase, herstel, w) {
        var series = Math.max(4, Math.round((m - 16) / 4)), paar = ZWEMPAREN[((w || 1) - 1) % ZWEMPAREN.length], a = ZWEMOEFENING[paar[0]], b = ZWEMOEFENING[paar[1]];
        return { titel: 'Techniek', zwaarte: 'Rustig', gevoel: 'Je komt nooit buiten adem', doel: 'Ligging en armhaal', stevigMin: 0,
          opbouw: ['200 m inzwemmen', '3 × 50 m ' + a[0] + ': ' + a[1] + '. 20 seconden rust', '3 × 50 m ' + b[0] + ': ' + b[1] + '. 20 seconden rust',
            series + ' × 100 m rustig borstcrawl, 20 seconden rust', '100 m uitzwemmen'], stappen: [] };
      },
      duur: function (m, fase, herstel, w) {
        var series = Math.max(3, Math.round((m - 14) / 9)), hoofd = series * 400, vorm = vormVan('zwem', w, fase, herstel);
        var basis = { zwaarte: 'Rustig tot stevig', gevoel: 'Gelijkmatig, je kunt het tempo volhouden', stevigMin: 0, stappen: [] };
        var pak = buitenwater(w) ? ['Kan het buiten, zwem dan in je wedstrijdpak'] : [];
        var maak = function (titel, doel, regels, extra) { basis.titel = titel; basis.doel = doel; basis.opbouw = ['300 m inzwemmen, waarvan 100 m techniek'].concat(regels, pak, [(100 + (extra || 0)) + ' m uitzwemmen']); return basis; };
        // In de piek altijd de afstand van de wedstrijd; in de opbouw als derde vorm zo ver als de training lang is.
        if (fase === 'piek' || (fase === 'opbouw' && vorm === 2)) {
          var aaneen = fase === 'piek' ? 1900 : Math.min(1900, hoofd);
          return maak(aaneen >= 1900 ? 'De wedstrijdafstand aaneen' : 'Lang aaneen zwemmen', 'De 1,9 km in één keer zwemmen, in een tempo dat je volhoudt',
            [aaneen + ' m aaneen, gelijkmatig. Begin rustiger dan je denkt: de tweede helft mag niet langzamer zijn dan de eerste'], Math.max(0, hoofd - aaneen));
        }
        if (vorm === 1) return maak('Duurzwemmen in lange stukken', 'Langer achter elkaar zwemmen zonder dat je tempo zakt', ['2 × ' + (hoofd / 2) + ' m gelijkmatig, 45 seconden rust']);
        if (vorm === 2) { basis.stevigMin = Math.round(hoofd / 400 * 2); return maak('Duurzwemmen met tempowissels', 'Versnellen en daarna weer in je ritme komen, zoals bij de start en rond de boeien',
          [(hoofd / 200) + ' × 200 m: 150 m rustig en de laatste 50 m vlot, 20 seconden rust']); }
        return { titel: 'Duurzwemmen', zwaarte: 'Rustig tot stevig', gevoel: 'Gelijkmatig, je kunt het tempo volhouden', doel: 'De 1,9 km aankunnen zonder dat het je sloopt', stevigMin: 0,
          opbouw: ['300 m inzwemmen, waarvan 100 m techniek', series + ' × 400 m gelijkmatig, 30 seconden rust'].concat(pak, ['100 m uitzwemmen']), stappen: [] };
      },
      vast: function (m) {
        if (m < 75) return { titel: 'Je vaste zwemtraining, een deel', zwaarte: 'Rustig', gevoel: 'Je komt nooit buiten adem', doel: 'In het water blijven zonder dat het veel kost', stevigMin: 0,
          opbouw: ['Zwem de eerste ' + m + ' minuten van je vaste training mee en sla de snelle stukken over.'], stappen: [] };
        return { titel: 'Je vaste zwemtraining', zwaarte: 'Rustig tot stevig', gevoel: 'Volg de training van de groep', doel: 'Meters maken en samen zwemmen', stevigMin: Math.round(m * 0.2),
          opbouw: ['Je vaste training op zondag. Is er geen programma, zwem dan 300 m in, ' + Math.max(3, Math.round((m - 14) / 9)) + ' × 400 m rustig met 30 seconden rust en 100 m uit.'], stappen: [] };
      }
    },
    kracht: {
      benen: function (m, fase, herstel, w, keuzes) {
        var zwaar = fase === 'basis2' && w >= BASIS2 + 2, onderhoud = fase === 'opbouw' || fase === 'piek' || fase === 'afbouw';
        return { titel: 'Kracht A: benen en romp', zwaarte: zwaar ? 'Zwaar' : 'Middel', gevoel: 'Twee of drie herhalingen over',
          doel: zwaar ? 'Sterker worden: dit geeft de winst bij lopen en fietsen' : onderhoud ? 'Vasthouden wat je hebt opgebouwd' : 'De oefeningen goed leren uitvoeren',
          moment: 'Minstens 6 uur na het lopen', stevigMin: 0, kracht: 'a',
          opbouw: ['Warm worden: 5 min rustig fietsen of roeien, daarna van de eerste oefening een lichte serie'].concat(krachtRegels(w, 'a', keuzes)), stappen: [] };
      },
      'benen-licht': function (m, fase, herstel, w) {
        return { titel: 'Kracht A, lichte versie', zwaarte: 'Licht', gevoel: 'Makkelijk, je houdt veel over', doel: 'In beweging blijven zonder je benen te belasten',
          moment: 'Wanneer het uitkomt', stevigMin: 0, kracht: 'a', licht: true,
          opbouw: ['Warm worden: 5 min rustig fietsen of roeien', 'De oefeningen van deze week zonder de sprongen, 1 of 2 series met de helft van het gewicht'], stappen: [] };
      },
      boven: function (m, fase, herstel, w, keuzes) {
        var kort = fase === 'opbouw' || fase === 'piek' || fase === 'afbouw';
        return { titel: kort ? 'Romp en schouders' : 'Kracht B: bovenlichaam, heupen en romp', zwaarte: 'Middel', gevoel: 'Twee of drie herhalingen over',
          doel: 'Sterke schouders voor het zwemmen, stabiele romp', moment: 'Na de duurtraining, of los ervan', stevigMin: 0, kracht: 'b',
          opbouw: ['5 min warm worden'].concat(krachtRegels(w, 'b', keuzes)), stappen: [] };
      }
    }
  };
  function krachtRegels(w, welke, keuzes) { return krachtVanWeek(w, welke, (keuzes || {})[welke]).map(function (o) { return o.naam + ', ' + o.reeks; }); }

  // ---------- weeksjablonen: welke training op welke dag, per fase ----------
  // basis = minuten in een gewone week van die fase; min/max = grenzen bij meeschalen; vast = schaalt niet mee
  var SJABLOON = {
    basis1: [
      { k: 'loop-di', dag: 1, sport: 'loop', soort: 'versnelling', basis: 40, min: 30, max: 60 },
      { k: 'kracht-a', dag: 1, sport: 'kracht', soort: 'benen', basis: 40, vast: true },
      { k: 'zwem-wo', dag: 2, sport: 'zwem', soort: 'techniek', basis: 40, min: 40, max: 60 },
      { k: 'fiets-do', dag: 3, sport: 'fiets', soort: 'stevig', basis: 60, min: 45, max: 90 },
      { k: 'loop-vr', dag: 4, sport: 'loop', soort: 'rustig', basis: 30, min: 20, max: 45 },
      { k: 'kracht-b', dag: 4, sport: 'kracht', soort: 'boven', basis: 30, vast: true },
      { k: 'zwem-zo', dag: 6, sport: 'zwem', soort: 'vast', basis: 90, vast: true },
      { k: 'loop-zo', dag: 6, sport: 'loop', soort: 'lang', basis: 50, min: 40, max: 90, sleutel: true }
    ],
    basis2: [
      { k: 'loop-di', dag: 1, sport: 'loop', soort: 'stevig', basis: 50, min: 40, max: 65 },
      { k: 'kracht-a', dag: 1, sport: 'kracht', soort: 'benen', basis: 40, vast: true },
      { k: 'zwem-wo', dag: 2, sport: 'zwem', soort: 'duur', basis: 50, min: 45, max: 60 },
      { k: 'loop-wo', dag: 2, sport: 'loop', soort: 'rustig', basis: 30, min: 25, max: 40 },
      { k: 'fiets-do', dag: 3, sport: 'fiets', soort: 'stevig', basis: 70, min: 60, max: 90 },
      { k: 'loop-vr', dag: 4, sport: 'loop', soort: 'lang', basis: 65, min: 55, max: 90, sleutel: true },
      { k: 'kracht-b', dag: 4, sport: 'kracht', soort: 'boven', basis: 25, vast: true },
      { k: 'zwem-zo', dag: 6, sport: 'zwem', soort: 'vast', basis: 90, vast: true },
      { k: 'fiets-zo', dag: 6, sport: 'fiets', soort: 'lang', basis: 100, min: 80, max: 150, sleutel: true }
    ],
    opbouw: [
      { k: 'loop-di', dag: 1, sport: 'loop', soort: 'stevig', basis: 55, min: 45, max: 70 },
      { k: 'kracht-a', dag: 1, sport: 'kracht', soort: 'benen', basis: 30, vast: true },
      { k: 'zwem-wo', dag: 2, sport: 'zwem', soort: 'duur', basis: 50, min: 45, max: 65 },
      { k: 'fiets-wo', dag: 2, sport: 'fiets', soort: 'rustig', basis: 60, min: 45, max: 75 },
      { k: 'fiets-do', dag: 3, sport: 'fiets', soort: 'stevig', basis: 75, min: 60, max: 100 },
      { k: 'loop-vr', dag: 4, sport: 'loop', soort: 'lang', basis: 85, min: 70, max: 110, sleutel: true },
      { k: 'kracht-b', dag: 4, sport: 'kracht', soort: 'boven', basis: 20, vast: true },
      { k: 'zwem-zo', dag: 6, sport: 'zwem', soort: 'vast', basis: 90, vast: true },
      { k: 'fiets-zo', dag: 6, sport: 'fiets', soort: 'lang', basis: 180, min: 140, max: 210, sleutel: true },
      // De koppelloop volgt op de stevige rit van donderdag. Op zondag staan al het zwemmen en de lange rit: nooit meer dan twee trainingen op een dag.
      { k: 'koppel-do', dag: 3, sport: 'loop', soort: 'koppel', basis: 15, min: 10, max: 25 }
    ]
  };
  SJABLOON.piek = SJABLOON.opbouw.filter(function (s) { return s.k !== 'kracht-b'; }).map(function (s) {
    var c = {}; for (var x in s) c[x] = s[x];
    if (c.k === 'kracht-a') c.basis = 25;
    if (c.k === 'koppel-do') { c.basis = 25; c.min = 20; c.max = 40; }
    return c;
  });
  SJABLOON.afbouw = SJABLOON.opbouw.filter(function (s) { return s.k !== 'kracht-b' && s.k !== 'fiets-wo'; }).map(function (s) {
    var c = {}; for (var x in s) c[x] = s[x];
    if (c.k === 'kracht-a') { c.basis = 20; c.soort = 'benen-licht'; }
    return c;
  });
  // De week van de wedstrijd: korte trainingen, maar wel bijna elke dag en met stukken op wedstrijdtempo. In onderzoek naar
  // afbouwen werkt minder omvang bij gelijke intensiteit en gelijk aantal trainingen het best.
  var WEDSTRIJDWEEK = [
    { k: 'loop-di', dag: 1, sport: 'loop', soort: 'stevig', minuten: 35 },
    { k: 'zwem-wo', dag: 2, sport: 'zwem', soort: 'techniek', minuten: 35 },
    { k: 'fiets-wo', dag: 2, sport: 'fiets', soort: 'rustig', minuten: 40 },
    { k: 'fiets-do', dag: 3, sport: 'fiets', soort: 'stevig', minuten: 45 },
    { k: 'loop-vr', dag: 4, sport: 'loop', soort: 'versnelling', minuten: 25 },
    { k: 'wedstrijd', dag: 6, sport: 'wedstrijd', soort: 'wedstrijd', minuten: 0 }
  ];

  // De eerste week van Basis 2: de looptraining van dinsdag blijft nog een week rustig met versnellingen.
  // De tempoloop begint een week later, zodat niet alles tegelijk nieuw is.
  var EERSTE_BASIS2 = SJABLOON.basis2.map(function (s) { if (s.k !== 'loop-di') return s; var c = {}; for (var x in s) c[x] = s[x]; c.soort = 'versnelling'; return c; });
  // In een testweek neemt de test de plek in van de dinsdagloop of de donderdagrit. Hij heeft een vaste duur en schaalt niet mee.
  var TESTPLEK = { loop: 'loop-di', fiets: 'fiets-do' }, TESTDUUR = { loop: 55, fiets: 50 };
  function metTests(lijst, w) {
    var looptest = SEIZOEN.tests.loop.indexOf(w) >= 0;
    return lijst.map(function (d) {
      // de looptest is een half uur voluit: de beenkracht van die dag wordt de lichte versie
      if (looptest && d.k === 'kracht-a' && d.soort === 'benen') { var licht = {}; for (var y in d) licht[y] = d[y]; licht.soort = 'benen-licht'; return licht; }
      for (var sp in SEIZOEN.tests) if (TESTPLEK[sp] === d.k && SEIZOEN.tests[sp].indexOf(w) >= 0) {
        var c = {}; for (var x in d) c[x] = d[x];
        c.soort = 'test'; c.basis = TESTDUUR[sp]; c.vast = true; delete c.min; delete c.max;
        return c;
      }
      return d;
    });
  }
  function sjabloonVan(w) { return metTests(w >= AANTAL_WEKEN ? WEDSTRIJDWEEK : w === BASIS2 ? EERSTE_BASIS2 : SJABLOON[faseVan(w).id], w); }
  function defVan(w, sleutel) {
    var lijst = sjabloonVan(w);
    for (var i = 0; i < lijst.length; i++) if (lijst[i].k === sleutel) return lijst[i];
    // een sleutel uit een andere fase (bijvoorbeeld na een verplaatsing over een fasegrens): zoek overal
    for (var f in SJABLOON) for (var j = 0; j < SJABLOON[f].length; j++) if (SJABLOON[f][j].k === sleutel) return SJABLOON[f][j];
    return null;
  }

  // ---------- vrije dagen: de week verdelen over de dagen waarop ze wel kan ----------
  /* Het sjabloon gebruikt vijf dagen: dinsdag (stevige loop en beenkracht), woensdag, donderdag (stevige fiets),
     vrijdag (lange loop vanaf Basis 2) en zondag (lange rit). Zijn er andere dagen vrij, dan schuiven die vijf dagen
     naar de dagen die overblijven: in dezelfde volgorde, zo dicht mogelijk bij hun eigen dag, en met zo veel mogelijk
     ruimte tussen de zware dagen. Geeft {dagen: {1: .., 2: .., 3: .., 4: .., 6: ..}, let: [waarschuwingen]}. */
  var TRAINDAGEN = [1, 2, 3, 4, 6], STANDAARD_VRIJ = [5], INDELING = {};
  function schoonVrij(vrij) {
    var uit = [];
    (Array.isArray(vrij) ? vrij : STANDAARD_VRIJ).forEach(function (d) { d = +d; if (d >= 0 && d <= 6 && d === Math.round(d) && uit.indexOf(d) < 0) uit.push(d); });
    uit.sort();
    return uit.length > 3 ? uit.slice(0, 3) : uit; // minstens vier dagen om te trainen
  }
  function dagIndeling(vrij) {
    vrij = schoonVrij(vrij);
    var naam = vrij.join('');
    if (INDELING[naam]) return INDELING[naam];
    var open = [0, 1, 2, 3, 4, 5, 6].filter(function (d) { return vrij.indexOf(d) < 0; });
    var beste = null, besteKost = Infinity;
    var weeg = function (d) {
      // twee dagen op één dag: de lichte woensdag erbij kost het minst, de twee lange trainingen samen het meest
      var kost = 0, SAMEN = [0, 5, 5, 9, 12];
      for (var i = 0; i < 5; i++) { kost += Math.abs(d[i] - TRAINDAGEN[i]); if (i && d[i] === d[i - 1]) kost += SAMEN[i]; }
      return kost + (d[2] - d[0] < 2 ? 5 : 0) + (d[3] - d[0] < 2 ? 5 : 0) + (d[4] - d[3] < 2 ? 5 : 0) + (d[0] + 7 - d[4] < 2 ? 4 : 0);
    };
    (function kies(d) {
      if (d.length === 5) { var k = weeg(d); if (k < besteKost) { besteKost = k; beste = d.slice(); } return; }
      open.forEach(function (x) { if (!d.length || x >= d[d.length - 1]) kies(d.concat(x)); });
    })([]);
    var dagen = {}, letOp = [];
    TRAINDAGEN.forEach(function (td, i) { dagen[td] = beste[i]; });
    for (var i = 1; i < 5; i++) if (beste[i] === beste[i - 1]) letOp.push('Op ' + DAGEN[beste[i]] + ' komen de trainingen van twee dagen samen. Dat wordt een volle dag.');
    if (beste[2] - beste[0] < 2 && beste[2] !== beste[0]) letOp.push('De stevige looptraining met beenkracht en de stevige fietstraining staan direct na elkaar.');
    if (beste[4] - beste[3] < 2 && beste[4] !== beste[3]) letOp.push('Vanaf week ' + BASIS2 + ' staan de lange loop en de lange rit direct na elkaar.');
    if (beste[0] + 7 - beste[4] < 2) letOp.push('Na de lange rit volgt de dag erna al de stevige looptraining.');
    return (INDELING[naam] = { dagen: dagen, let: letOp, vrij: vrij });
  }
  /* Op welke dag van de week (0 = maandag) een training uit het sjabloon komt. */
  function dagVoor(def, w, vrij) {
    if (vrij == null) return def.dag;
    vrij = schoonVrij(vrij);
    if (w >= AANTAL_WEKEN) { // de week van de wedstrijd: de wedstrijd ligt vast, de rest blijft voor zaterdag
      if (def.sport === 'wedstrijd' || vrij.indexOf(def.dag) < 0) return def.dag;
      var kan = [0, 1, 2, 3, 4].filter(function (d) { return vrij.indexOf(d) < 0; });
      kan.sort(function (a, b) { return Math.abs(a - def.dag) - Math.abs(b - def.dag); });
      return kan.length ? kan[0] : def.dag;
    }
    var d = dagIndeling(vrij).dagen[def.dag];
    return d == null ? def.dag : d;
  }

  /* Eén training opbouwen. sleutel = plek in het sjabloon (bv. 'loop-di'), w = weeknummer.
     keuzes: {minuten, soort, datum} wijken af van het sjabloon (na een goedgekeurd voorstel of een verplaatsing). */
  function bouwSessie(sleutel, w, keuzes) {
    keuzes = keuzes || {};
    var def = defVan(w, sleutel);
    if (!def) return null;
    var fase = faseVan(w).id, herstel = isHerstelweek(w);
    var datum = keuzes.datum || plusDagen(weekStart(w), dagVoor(def, w, keuzes.vrij));
    var id = 'so-w' + twee(w) + '-' + sleutel;
    if (def.sport === 'wedstrijd') {
      return { id: id, sleutel: sleutel, week: w, datum: datum, sport: 'wedstrijd', soort: 'wedstrijd', minuten: 0, titel: 'IRONMAN 70.3 Jönköping',
        zwaarte: 'Alles', gevoel: 'Geniet ervan', doel: '1,9 km zwemmen, 90 km fietsen, 21,1 km lopen', opbouw: ['Begin rustiger dan je denkt', 'Eet en drink zoals je het geoefend hebt'],
        stappen: [], stevigMin: 0, rpe: 8, zwaar: true, sleutelsessie: true, standaardSoort: 'wedstrijd' };
    }
    var soort = keuzes.soort || def.soort;
    var minuten = keuzes.minuten != null ? keuzes.minuten : (def.minuten != null ? def.minuten : def.basis);
    var bouwer = (BOUW[def.sport] || {})[soort] || (BOUW[def.sport] || {})[def.soort];
    var b = bouwer(minuten, fase, herstel, w, keuzes.kracht);
    return {
      id: id, sleutel: sleutel, week: w, datum: datum, sport: def.sport, soort: soort, minuten: minuten,
      titel: b.titel, zwaarte: b.zwaarte, gevoel: b.gevoel, doel: b.doel, moment: b.moment || '', opbouw: b.opbouw, stappen: b.stappen || [],
      stevigMin: Math.min(minuten, b.stevigMin || 0), rpe: b.rpe || VERWACHT_RPE[soort] || 4, zwaar: !!ZWAAR[soort],
      sleutelsessie: !!def.sleutel, standaardSoort: def.soort, aangepast: soort !== def.soort, kracht: b.kracht || '', licht: !!b.licht
    };
  }

  /* Een hele week maken. keuzes.minuten = ander weektotaal dan het seizoensplan (na een voorstel). */
  // Per sport mag een week niet veel zwaarder zijn dan de zwaarste van de drie weken ervoor (in het plan),
  // en de langste training van een sport niet veel langer dan de langste daarvoor. Zo komt een nieuwe fase er in stappen in.
  // Lopen heeft een eigen, strengere grens: één loop is hooguit 10 procent langer dan de langste loop van de afgelopen
  // 30 dagen. In een onderzoek onder ruim 5.000 lopers nam de kans op een blessure daarboven duidelijk toe, terwijl de groei
  // van het weektotaal niets zei. Twee maten gelden naast elkaar: de langste loop in het plan van de
  // vier weken ervoor, en, als de app het weet, wat ze echt liep (keuzes.langsteLoop, in minuten). Wie een maand niet liep begint op een half uur.
  var SPORT_STAP = 1.25, SPORT_VAST = 10, LANG_STAP = 1.2, LANG_VAST = 5, LOOP_STAP = 1.1, LOOP_VLOER = 30;
  var PLAN = {};
  function planVan(w) {
    if (w < 1 || w >= AANTAL_WEKEN) return null;
    if (!PLAN[w]) {
      var p = { zwem: 0, fiets: 0, loop: 0, lang: { zwem: 0, fiets: 0, loop: 0 } };
      maakWeek(w).forEach(function (s) { if (p[s.sport] != null && s.sport !== 'kracht') { p[s.sport] += s.minuten; p.lang[s.sport] = Math.max(p.lang[s.sport], s.minuten); } });
      PLAN[w] = p;
    }
    return PLAN[w];
  }
  function grenzenVoor(w) {
    var vorige = [planVan(w - 1), planVan(w - 2), planVan(w - 3)].filter(Boolean), maand = vorige.concat([planVan(w - 4)].filter(Boolean));
    if (!vorige.length) return null;
    var g = { som: {}, lang: {} };
    ['zwem', 'fiets', 'loop'].forEach(function (sp) {
      g.som[sp] = Math.max.apply(null, vorige.map(function (p) { return p[sp]; })) * SPORT_STAP + SPORT_VAST;
      g.lang[sp] = Math.max.apply(null, vorige.map(function (p) { return p.lang[sp]; })) * LANG_STAP + LANG_VAST;
    });
    g.lang.loop = Math.max.apply(null, maand.map(function (p) { return p.lang.loop; })) * LOOP_STAP;
    return g;
  }

  /* Een hele week maken. keuzes.minuten = ander weektotaal dan het seizoensplan (na een voorstel);
     keuzes.rustig = geen stevige trainingen en lichte kracht (de eerste week na een lange onderbreking). */
  function maakWeek(w, keuzes) {
    keuzes = keuzes || {};
    if (w < 1 || w > AANTAL_WEKEN) return [];
    var defs = sjabloonVan(w), herstel = isHerstelweek(w), fase = faseVan(w).id;
    if (w >= AANTAL_WEKEN) return defs.map(function (d) { return bouwSessie(d.k, w, { vrij: keuzes.vrij }); });
    var doel = keuzes.minuten != null ? keuzes.minuten : SEIZOEN.uren[w - 1] * 60;
    var licht = herstel || fase === 'afbouw' || keuzes.minuten != null;
    var kort = keuzes.minuten != null && keuzes.minuten < 0.8 * SEIZOEN.uren[w - 1] * 60; // duidelijk minder dan het plan: ook kracht korter
    var deel = keuzes.minuten != null ? keuzes.minuten / (SEIZOEN.uren[w - 1] * 60) : 1;
    var tel = function (lijst) {
      var vast = 0, rek = 0;
      lijst.forEach(function (d) { if (d.vast) vast += vasteMinuten(d, w, kort, deel); else rek += d.basis; });
      return { vast: vast, schaal: (doel - vast) / rek };
    };
    // Is de week veel korter dan normaal, dan vervallen er trainingen in plaats van dat ze allemaal heel kort worden.
    // Wat het eerst vervalt: kracht voor het bovenlichaam, extra rustige trainingen, beenkracht, stevige trainingen, de tweede zwemtraining.
    // De vaste zwemtraining en de lange training blijven altijd staan.
    var RANG = { boven: 1, rustig: 2, koppel: 2, benen: 3, 'benen-licht': 3, versnelling: 4, stevig: 4, test: 4, techniek: 5, duur: 5 };
    if (keuzes.minuten != null) {
      while (defs.length > 3 && tel(defs).schaal < 0.55) {
        var weg = null;
        defs.forEach(function (d) { if (!d.sleutel && d.soort !== 'vast' && RANG[d.soort] && (!weg || RANG[d.soort] < RANG[weg.soort])) weg = d; });
        if (!weg) break;
        defs = defs.filter(function (d) { return d !== weg; });
      }
    }
    var schaal = tel(defs).schaal;
    var onder = function (d) { return licht ? r5(d.min * 0.5) : d.min; };
    var min = defs.map(function (d) { return d.vast ? vasteMinuten(d, w, kort, deel) : klem(r5(d.basis * schaal), onder(d), d.max); });
    var g = grenzenVoor(w), langst = g ? { zwem: g.lang.zwem, fiets: g.lang.fiets, loop: g.lang.loop } : {};
    // beide grenzen gelden: het plan groeit in zijn eigen stappen, en wie minder liep dan gepland begint vanaf wat ze liep
    if (keuzes.langsteLoop != null) { var echt = Math.max(LOOP_VLOER, keuzes.langsteLoop * LOOP_STAP); langst.loop = langst.loop != null ? Math.min(langst.loop, echt) : echt; }
    ['zwem', 'fiets', 'loop'].forEach(function (sp) {
      var som = 0; defs.forEach(function (d, i) { if (d.sport === sp) som += min[i]; });
      if (g && som > g.som[sp]) { // de sport als geheel terugbrengen; vaste trainingen blijven staan
        var vast = 0, rek = 0; defs.forEach(function (d, i) { if (d.sport === sp) { if (d.vast) vast += min[i]; else rek += min[i]; } });
        var f = rek > 0 ? Math.max(0, (g.som[sp] - vast) / rek) : 1;
        defs.forEach(function (d, i) { if (d.sport === sp && !d.vast) min[i] = Math.max(r5(d.min * 0.5), Math.floor(min[i] * f / 5) * 5); });
      }
      defs.forEach(function (d, i) { // de langste training van de sport
        if (langst[sp] != null && d.sport === sp && !d.vast && min[i] > langst[sp]) min[i] = Math.max(sp === 'loop' ? 10 : r5(d.min * 0.5), Math.floor(langst[sp] / 5) * 5);
      });
    });
    var RUSTIGER = { stevig: 'rustig', versnelling: 'rustig', test: 'rustig', benen: 'benen-licht' };
    return defs.map(function (d, i) {
      return bouwSessie(d.k, w, { minuten: min[i], soort: keuzes.rustig && RUSTIGER[d.soort] ? RUSTIGER[d.soort] : undefined, vrij: keuzes.vrij });
    });
  }
  function planMinuten(w) { return weekTotaal(maakWeek(w)).alles; }
  function vasteMinuten(d, w, kort, deel) {
    // De zondagtraining ligt vast. Alleen in een week van minder dan zes tiende van het plan doet ze er een deel van mee, minstens drie kwartier.
    if (d.sport === 'zwem' && d.soort === 'vast' && deel != null && deel < 0.6) return klem(r5(d.basis * deel / 0.6), Math.min(45, d.basis), d.basis);
    if (d.sport !== 'kracht') return d.basis;
    var m = krachtDuur(w, d.soort === 'boven' ? 'b' : 'a'); // een herstelweek zit al in het aantal series
    return kort ? Math.max(15, r5(m * 0.6)) : m;
  }

  function weekTotaal(sessies) {
    var t = { zwem: 0, fiets: 0, loop: 0, kracht: 0, alles: 0, stevig: 0, aantal: 0 };
    sessies.forEach(function (s) {
      if (t[s.sport] == null) return;
      t[s.sport] += s.minuten; t.alles += s.minuten; t.stevig += s.stevigMin || 0; t.aantal++;
    });
    return t;
  }

  // ---------- uitleg per training: waarom deze, waarom nu ----------
  function plekInSchema(w) {
    var f = faseVan(w), nr = w - f.van + 1, van = f.tot - f.van + 1, weken = AANTAL_WEKEN - w;
    var zin;
    if (w >= AANTAL_WEKEN) zin = 'Dit is de week van de wedstrijd.';
    else if (isHerstelweek(w)) zin = 'Week ' + w + ' is een herstelweek: minder uren, zodat je lichaam het werk van de afgelopen drie weken kan verwerken.';
    else if (f.id === 'afbouw') zin = 'Je zit in de afbouw: de uren gaan omlaag, het tempo blijft erin.';
    else {
      var totHerstel = 4 - (w % 4);
      zin = 'Je zit in week ' + nr + ' van ' + van + ' van ' + f.naam + '. ' + f.doel +
        (w < SEIZOEN.herstelTot ? (totHerstel === 1 ? ' Volgende week is een herstelweek.' : ' Over ' + totHerstel + ' weken volgt een herstelweek.')
          : (w === AFBOUW - 1 ? ' Volgende week begint de afbouw.' : ' Over ' + (AFBOUW - w) + ' weken begint de afbouw.'));
    }
    return zin + (weken > 0 ? ' Nog ' + weken + (weken === 1 ? ' week' : ' weken') + ' tot de start.' : '');
  }
  function kortNoemen(s) {
    var n = { test: 'de ', rustig: 'een rustige ', versnelling: 'een rustige ', stevig: 'een stevige ', lang: 'de lange ', koppel: 'de ', techniek: '', duur: '', vast: 'je vaste ', benen: '', 'benen-licht': 'lichte ', boven: '' }[s.soort] || '';
    var wat = { loop: s.soort === 'test' ? 'looptest' : s.soort === 'koppel' ? 'koppelloop' : s.soort === 'lang' ? 'duurloop' : 'loop', fiets: s.soort === 'test' ? 'fietstest' : s.soort === 'lang' ? 'fietsrit' : 'fietstraining',
      zwem: s.soort === 'techniek' ? 'zwemtechniek' : s.soort === 'vast' ? 'zwemtraining' : 'zwemmen', kracht: s.soort === 'boven' ? 'kracht voor bovenlichaam en romp' : 'beenkracht' }[s.sport] || s.titel;
    return n + wat;
  }
  function opsomming(lijst) {
    if (lijst.length < 2) return lijst.join('');
    return lijst.slice(0, -1).join(', ') + ' en ' + lijst[lijst.length - 1];
  }
  var ROL = {
    'loop:rustig': 'Loop deze training bewust langzaam: het gaat om de kilometers. Vaker kort lopen is beter voor je pezen en botten dan een enkele keer lang.',
    'loop:versnelling': 'De korte versnellingen houden je pas vlot zonder dat het een zware training wordt.',
    'loop:stevig': 'Dit is je ene stevige looptraining van de week. Hier leer je een hoger tempo langer vast te houden.',
    'loop:test': 'Met deze test schat de app je drempelhartslag. Daarmee weet je bij elke looptraining hoe hard rustig en stevig voor jou is.',
    'fiets:test': 'Met deze test schat de app het vermogen en de hartslag die je lang kunt volhouden. Daarmee kloppen je zones op de fiets, binnen en buiten.',
    'loop:lang': 'De lange duurloop is je belangrijkste looptraining: hij bouwt het uithoudingsvermogen voor de 21 km op.',
    'loop:koppel': 'In de wedstrijd loop je met benen die net 90 km gefietst hebben. Dat gevoel oefen je hier in het klein.',
    'fiets:rustig': 'Een extra rit op laag tempo. Fietsen is het langste onderdeel van de wedstrijd, dus hier zit de meeste winst in uren.',
    'fiets:stevig': 'Dit is je stevige fietstraining. Hij maakt het tempo dat je 90 km moet volhouden makkelijker.',
    'fiets:lang': 'De lange rit is je belangrijkste training van de week: bijna de helft van de wedstrijd zit je op de fiets.',
    'zwem:techniek': 'Bij zwemmen win je meer met techniek dan met harder werken. Daarom is deze training rustig en precies.',
    'zwem:duur': 'Hier bouw je op naar de 1,9 km achter elkaar, in een gelijkmatig tempo.',
    'zwem:vast': 'Je vaste zwemtraining is het vaste punt in de week. De rest is eromheen gebouwd.',
    'kracht:benen': 'Sterkere benen maken je zuiniger bij het lopen en fietsen.',
    'kracht:benen-licht': 'Een lichte versie, zodat je de beweging houdt zonder je benen te vermoeien.',
    'kracht:boven': 'Sterke schouders en een stabiele romp helpen bij het zwemmen en houden je houding goed als je moe wordt.'
  };
  function heeft(lijst, sport) { return lijst.some(function (s) { return s.sport === sport; }); }
  var FASEROL = {
    loop: { basis1: 'In deze fase loop je bijna alles rustig. Tempo komt er vanaf week ' + BASIS2 + ' bij.', basis2: 'In deze fase komt er één stevige loop per week bij en groeit de lange loop naar anderhalf uur.',
      opbouw: 'In deze fase loop je op het tempo van de wedstrijd en oefen je lopen na het fietsen.', piek: 'Dit zijn de laatste zware weken. Daarna bouw je af.', afbouw: 'De trainingen zijn korter, het tempo blijft erin. Zo start je uitgerust en scherp.' },
    fiets: { basis1: 'In de winter fiets je één keer per week. Vanaf week ' + BASIS2 + ' komt de lange rit op zondag erbij.', basis2: 'In deze fase groeit vooral het fietsen: de lange rit gaat naar tweeënhalf uur.',
      opbouw: 'In deze fase rijd je lange ritten tot drieënhalf uur en oefen je eten en drinken onderweg.', piek: 'Dit zijn de laatste lange ritten, met het materiaal en de voeding van de wedstrijd.', afbouw: 'De ritten zijn korter, het tempo blijft erin.' },
    zwem: { basis1: 'In deze fase gaat het om techniek. De afstand komt later.', basis2: 'In deze fase zwem je langere stukken achter elkaar.',
      opbouw: 'In deze fase zwem je de afstand van de wedstrijd, en zodra het kan ook buiten.', piek: 'Je zwemt de afstand van de wedstrijd in je wedstrijdpak.', afbouw: 'Kort en rustig, om het gevoel voor het water te houden.' },
    kracht: { basis1: 'In deze fase leer je de oefeningen. Vanaf week ' + BASIS2 + ' werk je in stappen naar zwaar toe.', basis2: 'In deze fase werk je naar zwaar toe en word je sterker.',
      opbouw: 'Kracht staat nu op onderhoud, zodat je energie naar de duurtrainingen gaat.', piek: 'Kracht is nu licht: je wilt fris aan de lange trainingen beginnen.', afbouw: 'Alleen nog licht, om soepel te blijven.' }
  };
  /* Eén of twee zinnen over waar deze training staat in het seizoen. */
  function uitlegPlek(sessie) {
    var w = sessie.week, f = faseVan(w), weken = AANTAL_WEKEN - w;
    if (sessie.sport === 'wedstrijd') return 'Week ' + AANTAL_WEKEN + ' van ' + AANTAL_WEKEN + '.';
    var kop = 'Week ' + (w - f.van + 1) + ' van ' + (f.tot - f.van + 1) + ' van ' + f.naam + ', nog ' + weken + (weken === 1 ? ' week' : ' weken') + ' tot de start. ';
    if (isHerstelweek(w)) return kop + 'Dit is een herstelweek: alles is korter, zodat je lichaam het werk van de afgelopen drie weken kan verwerken.';
    return kop + ((FASEROL[sessie.sport] || {})[f.id] || '');
  }
  /* Korte uitleg bij één training, op basis van de rest van de week en de plek in het schema. */
  function uitleg(sessie, weekSessies) {
    if (sessie.sport === 'wedstrijd') return 'De wedstrijd. Houd je aan het tempo en aan het eten en drinken dat je in de piekweken hebt geoefend.';
    var zinnen = [ROL[sessie.sport + ':' + sessie.soort] || ''];
    var opDag = function (iso) { return weekSessies.filter(function (s) { return s.datum === iso && s.id !== sessie.id; }); };
    var zelfde = opDag(sessie.datum), gisteren = opDag(plusDagen(sessie.datum, -1)), morgen = opDag(plusDagen(sessie.datum, 1));
    var dv = dagVanWeek(sessie.datum);
    // dezelfde dag
    if (sessie.sport === 'kracht' && sessie.soort === 'benen' && zelfde.some(function (s) { return s.sport === 'loop' || s.sport === 'fiets'; }))
      zinnen.push('Hij staat op dezelfde dag als ' + opsomming(zelfde.map(kortNoemen)) + ', zodat je benen de dag erna kunnen herstellen.');
    else if (sessie.soort === 'koppel') zinnen.push('Je loopt meteen na het fietsen, niet later op de dag.');
    else if (zelfde.length && sessie.sport !== 'kracht')
      zinnen.push(heeft(zelfde.concat([sessie]), 'zwem') && heeft(zelfde.concat([sessie]), 'fiets')
        ? 'Je doet de trainingen van vandaag in de volgorde van de wedstrijd: eerst zwemmen, dan fietsen' + (zelfde.concat([sessie]).some(function (s) { return s.soort === 'koppel'; }) ? ', dan lopen.' : '.')
        : 'Op dezelfde dag ' + (zelfde.length > 1 ? 'staan' : 'staat') + ' ook ' + opsomming(zelfde.map(kortNoemen)) + (heeft(zelfde, 'kracht') ? '; doe de krachttraining als laatste.' : '.'));
    // gisteren
    if (!gisteren.length && dv > 0) zinnen.push('Na de rustdag van gisteren begin je uitgerust.');
    else if (dv === 0) { /* maandag: niets over gisteren */ }
    else if (gisteren.some(function (s) { return s.zwaar; }) && !sessie.zwaar)
      zinnen.push('Gisteren stond ' + opsomming(gisteren.filter(function (s) { return s.zwaar; }).map(kortNoemen)) + ' op het programma, daarom is dit een training die je benen weinig kost.');
    else if (gisteren.some(function (s) { return s.zwaar; }) && sessie.zwaar && sessie.soort === 'lang')
      zinnen.push('Gisteren was ' + opsomming(gisteren.filter(function (s) { return s.zwaar; }).map(kortNoemen)) + ' en dat voel je nog. Dat is de bedoeling: houd het tempo vandaag laag.');
    else if (gisteren.length && sessie.zwaar)
      zinnen.push('Gisteren was licht, dus je kunt hier goed aan beginnen.');
    // morgen
    if (!morgen.length && dv < 6) zinnen.push('Morgen is een rustdag, dus je hebt tijd om te herstellen.');
    else if (morgen.some(function (s) { return s.sleutelsessie; }) && sessie.zwaar)
      zinnen.push('Morgen staat ' + opsomming(morgen.filter(function (s) { return s.sleutelsessie; }).map(kortNoemen)) + ': houd vandaag iets over.');
    else if (morgen.some(function (s) { return s.zwaar; }) && !sessie.zwaar)
      zinnen.push('Morgen volgt ' + opsomming(morgen.filter(function (s) { return s.zwaar; }).map(kortNoemen)) + ', dus vandaag blijft het rustig.');
    // afwijking van het sjabloon
    if (sessie.aangepast) zinnen.push('Deze training is aangepast en wijkt af van het plan.');
    return zinnen.filter(Boolean).join(' ');
  }

  // ---------- beoordelen: hoe gaat het vandaag ----------
  function gemiddelde(lijst) { return lijst.length ? lijst.reduce(function (a, b) { return a + b; }, 0) / lijst.length : null; }
  function spreiding(lijst) {
    var g = gemiddelde(lijst); if (g == null || lijst.length < 2) return null;
    return Math.sqrt(gemiddelde(lijst.map(function (x) { return (x - g) * (x - g); })));
  }
  /* Vergelijk de laatste dagen met wat voor haar normaal is (de 28 dagen ervoor). */
  function tegenNormaal(welzijn, datum, veld, dagenKort) {
    var recent = [], basis = [];
    welzijn.forEach(function (d) {
      var v = d[veld]; if (v == null || !(v > 0)) return;
      var terug = dagenTussen(datum, d.datum);
      if (terug >= 0 && terug < dagenKort) recent.push(v);
      else if (terug >= dagenKort && terug < dagenKort + 28) basis.push(v);
    });
    if (recent.length < Math.min(2, dagenKort) || basis.length < 10) return null;
    return { nu: gemiddelde(recent), normaal: gemiddelde(basis), sd: spreiding(basis) };
  }

  /* invoer: {datum, sessies (van vandaag, nog te doen), checkin|null, welzijn:[{datum,hrv,rustHr,slaapUren}], logs:[{datum,rpe,verwacht}]}
     checkin: vermoeidheid/spierpijn/stemming/motivatie/slaap 1 (goed) t/m 4 (slecht); pijn 0 nee, 1 een beetje, 2 ja; ziek 0 nee, 1 verkouden, 2 ziek of koorts */
  function beoordeelDag(invoer) {
    var c = invoer.checkin, signalen = [], punten = 0, horloge = 0;
    var welzijn = invoer.welzijn || [], logs = invoer.logs || [];
    if (c) {
      if (c.vermoeidheid >= 4) { punten += 2; signalen.push({ bron: 'jij', tekst: 'Je voelt je uitgeput' }); }
      else if (c.vermoeidheid === 3) { punten += 1; signalen.push({ bron: 'jij', tekst: 'Je voelt je moe' }); }
      if (c.spierpijn >= 4) { punten += 2; signalen.push({ bron: 'jij', tekst: 'Je hebt veel spierpijn' }); }
      else if (c.spierpijn === 3) { punten += 1; signalen.push({ bron: 'jij', tekst: 'Je hebt flink spierpijn' }); }
      if (c.slaap >= 4) { punten += 1; signalen.push({ bron: 'jij', tekst: 'Je hebt slecht geslapen' }); }
      if (c.stemming >= 4) { punten += 0.5; signalen.push({ bron: 'jij', tekst: 'Je zit niet lekker in je vel' }); }
      if (c.motivatie >= 4) { punten += 0.5; signalen.push({ bron: 'jij', tekst: 'Je hebt geen zin om te trainen' }); }
      var g = invoer.checkinGisteren;
      if (g && c.vermoeidheid >= 3 && g.vermoeidheid >= 3) { punten += 0.5; signalen.push({ bron: 'jij', tekst: 'Je bent de tweede dag op rij moe' }); }
      if (g && c.spierpijn >= 3 && g.spierpijn >= 3) { punten += 0.5; signalen.push({ bron: 'jij', tekst: 'Je hebt de tweede dag op rij flink spierpijn' }); }
    }
    var hrv = tegenNormaal(welzijn, invoer.datum, 'hrv', 7);
    if (hrv && hrv.sd && hrv.nu < hrv.normaal - 0.5 * hrv.sd) { horloge += 1; signalen.push({ bron: 'horloge', tekst: 'Je hartslagvariatie is deze week lager dan normaal voor jou (' + Math.round(hrv.nu) + ' tegen ' + Math.round(hrv.normaal) + ')' }); }
    var rust = tegenNormaal(welzijn, invoer.datum, 'rustHr', 2);
    if (rust && rust.nu >= rust.normaal + 5) { horloge += 1; signalen.push({ bron: 'horloge', tekst: 'Je rusthartslag is twee dagen hoger dan normaal (' + Math.round(rust.nu) + ' tegen ' + Math.round(rust.normaal) + ')' }); }
    var vannacht = null;
    welzijn.forEach(function (d) { if (d.datum === invoer.datum && d.slaapUren > 0) vannacht = d.slaapUren; });
    if (vannacht != null && vannacht < 6 && !(c && c.slaap >= 4)) { horloge += 1; signalen.push({ bron: 'horloge', tekst: 'Je hebt volgens je horloge minder dan 6 uur geslapen' }); }
    // wat het horloge meet telt mee, maar weegt minder dan wat je zelf voelt
    punten += Math.min(1.5, horloge);
    var zwaarGevoeld = logs.filter(function (l) { var t = dagenTussen(invoer.datum, l.datum); return t >= 0 && t <= 7 && l.rpe && l.verwacht <= 4 && l.rpe >= 6; }).length;
    if (zwaarGevoeld >= 2) { punten += 1; signalen.push({ bron: 'jij', tekst: 'Rustige trainingen voelden deze week ' + zwaarGevoeld + ' keer zwaar' }); }

    var niveau = punten >= 2 ? 2 : punten >= 1 ? 1 : 0;
    // Eén licht signaal (moe, spierpijn of slecht geslapen, en verder niets) is in een opbouwweek normaal:
    // dan alleen opletten, nog geen voorstel om de training te veranderen.
    var alleenLetten = punten >= 1 && punten < 1.5;
    var advies = [];
    var ziek = c ? c.ziek || 0 : 0, pijn = c ? c.pijn || 0 : 0;
    if (ziek >= 1 || pijn >= 1) alleenLetten = false;
    if (ziek >= 2) { niveau = 3; signalen.unshift({ bron: 'jij', tekst: 'Je bent ziek' }); advies.push('Met koorts of klachten onder de nek (hoesten vanuit je borst, spierpijn door je hele lijf, buikgriep) train je niet. Begin pas weer als je een dag klachtenvrij bent, en dan rustig.'); }
    else if (ziek === 1) { niveau = Math.max(niveau, 1); signalen.unshift({ bron: 'jij', tekst: 'Je bent verkouden' }); advies.push('Alleen verkouden, zonder koorts: rustig trainen mag. Voel je je tijdens de training slechter worden, stop dan.'); }
    if (pijn >= 2) { niveau = Math.max(niveau, 2); signalen.unshift({ bron: 'jij', tekst: 'Je hebt ergens pijn' }); advies.push('Pijn die bij het lopen erger wordt of \'s nachts blijft: stoppen en ernaar laten kijken door een fysiotherapeut of sportarts.'); }
    else if (pijn === 1) { niveau = Math.max(niveau, 1); signalen.unshift({ bron: 'jij', tekst: 'Je voelt een pijntje' }); advies.push('Wordt het tijdens de training erger, stop dan. Blijft het drie dagen, laat er dan naar kijken.'); }

    var wijzigingen = [];
    (invoer.sessies || []).forEach(function (s) {
      if (s.sport === 'wedstrijd') return;
      var w = null;
      if (niveau === 3) w = { type: 'vervalt', tekst: s.titel + ' vervalt' };
      else if (pijn >= 2 && s.sport === 'loop') w = { type: 'vervalt', tekst: s.titel + ' vervalt: niet lopen met pijn' };
      else if (pijn >= 2 && s.sport === 'kracht' && s.soort === 'benen') w = { type: 'vervalt', tekst: s.titel + ' vervalt' };
      else if (niveau === 2) {
        if (s.soort === 'stevig' || s.soort === 'versnelling' || s.soort === 'test') w = { type: 'rustiger', soort: 'rustig', minuten: r5(s.minuten * 0.75), tekst: s.titel + ' wordt een rustige training van ' + duur(r5(s.minuten * 0.75)) };
        else if (s.soort === 'benen') w = { type: 'vervalt', tekst: s.titel + ' vervalt vandaag' };
        else if (s.soort === 'lang' || s.soort === 'koppel') w = { type: 'korter', minuten: r5(s.minuten * 0.65), tekst: s.titel + ' wordt korter: ' + duur(r5(s.minuten * 0.65)) + ' in plaats van ' + duur(s.minuten) };
        else if (s.soort === 'rustig' || s.soort === 'duur' || s.soort === 'techniek') w = { type: 'korter', minuten: r5(s.minuten * 0.75), tekst: s.titel + ' wordt korter: ' + duur(r5(s.minuten * 0.75)) };
      } else if (niveau === 1 && !alleenLetten) {
        if (s.soort === 'stevig' || s.soort === 'versnelling' || s.soort === 'test') w = { type: 'rustiger', soort: 'rustig', minuten: s.minuten, tekst: s.titel + ' wordt een rustige training, even lang' };
        else if (s.soort === 'benen') w = { type: 'rustiger', soort: 'benen-licht', minuten: r5(s.minuten * 0.75), tekst: s.titel + ' wordt de lichte versie' };
        else if (s.soort === 'lang' && niveau === 1) w = { type: 'korter', minuten: r5(s.minuten * 0.8), tekst: s.titel + ' wordt iets korter: ' + duur(r5(s.minuten * 0.8)) };
      }
      if (w) { w.sessieId = s.id; wijzigingen.push(w); }
      else if (niveau >= 1 && s.soort === 'vast') advies.push('Bij je vaste zwemtraining kun je de training van de groep rustig meedoen: sla de snelle stukken over.');
    });

    if (niveau >= 1 && niveau < 3 && (invoer.sessies || []).some(function (s) { return s.soort === 'test'; }))
      advies.push('Een test doe je alleen als je fris bent. Verplaats hem naar een andere dag deze week, of doe hem volgende week.');
    if (alleenLetten && niveau === 1 && (invoer.sessies || []).some(function (s) { return s.zwaar || s.soort === 'versnelling'; }))
      advies.push('Eén signaal is nog geen reden om de training te veranderen. Begin rustig. Voelt het na het inlopen niet goed, maak er dan een rustige training van.');
    if (niveau >= 1 && niveau < 3 && (invoer.sessies || []).length && !wijzigingen.length && !advies.length)
      advies.push('De training van vandaag is al rustig. Doe hem op gevoel en stop als het niet gaat.');
    var kop = niveau === 3 ? 'Vandaag niet trainen' : niveau === 2 ? 'Vandaag een stap terug' : niveau === 1 ? (alleenLetten ? 'Vandaag goed opletten' : 'Vandaag iets rustiger') : (c ? 'Je kunt trainen zoals gepland' : 'Vul in hoe je je voelt');
    if (niveau > 0 && !wijzigingen.length && !(invoer.sessies || []).length)
      advies.push(invoer.alGedaan ? 'Je training van vandaag zit erop. Gebruik de rest van de dag om te herstellen.' : 'Er staat vandaag geen training. Gebruik de dag om te herstellen.');
    return { niveau: niveau, kleur: niveau >= 2 ? 'stop' : niveau === 1 ? 'let' : 'goed', kop: kop, signalen: signalen, wijzigingen: wijzigingen, advies: advies, ingevuld: !!c, pijn: pijn, ziek: ziek };
  }

  /* Een goedgekeurde wijziging toepassen op de lijst trainingen. Geeft een nieuwe lijst terug. */
  function pasToe(sessies, wijzigingen, kracht) {
    var uit = [];
    sessies.forEach(function (s) {
      var w = null;
      wijzigingen.forEach(function (x) { if (x.sessieId === s.id) w = x; });
      if (!w) return uit.push(s);
      if (w.type === 'vervalt') return;
      var n = bouwSessie(s.sleutel, s.week, { datum: w.datum || s.datum, soort: w.soort || s.soort, minuten: w.minuten != null ? w.minuten : s.minuten, kracht: kracht });
      uit.push(n);
    });
    return uit;
  }

  // ---------- volgende week voorstellen ----------
  /* invoer: {w, vorige:[{w, gepland, gedaan}] (laatste weken, oudste eerst, minuten), vermoeidheid7 (gemiddelde 1-4 of null), zwaarGevoeld (aantal)} */
  function stelWeekVoor(invoer) {
    var w = invoer.w, plan = planMinuten(w), redenen = [], minuten = plan, soort = 'plan', rustig = false;
    // gedaan = null betekent: onbekend (geen gegevens). gedaan = 0 betekent: bekend dat er niet getraind is.
    var vorige = (invoer.vorige || []).filter(function (v) { return v.gedaan != null; });
    if (w >= AFBOUW) return { w: w, minuten: plan, plan: plan, soort: 'plan', redenen: ['De afbouw volgt altijd het plan: uitrusten gaat nu voor.'], sessies: maakWeek(w, { vrij: invoer.vrij, langsteLoop: invoer.langsteLoop }), rustig: false, langsteLoop: invoer.langsteLoop };
    var getraind = vorige.filter(function (v) { return v.gedaan >= 60; });
    var stil = 0; // weken achter elkaar, direct voor deze week, waarin ze niet of nauwelijks trainde
    for (var i = vorige.length - 1; i >= 0 && vorige[i].gedaan < 60; i--) stil++;
    if (stil >= 1) {
      // Terugkomen: beginnen op een deel van wat ze deed voor de onderbreking, en na twee weken of langer zonder stevige trainingen.
      var ervoor = getraind.length ? Math.max.apply(null, getraind.slice(-3).map(function (v) { return v.gedaan; })) : null;
      var deel = stil === 1 ? 0.7 : stil === 2 ? 0.5 : 0.4;
      minuten = Math.min(plan, r5((ervoor != null ? ervoor : plan) * deel)); soort = 'terugkomen'; rustig = stil >= 2;
      redenen.push('Je hebt ' + (stil === 1 ? 'een week' : stil + ' weken') + ' niet of nauwelijks getraind. Deze week begin je daarom op ' + duur(minuten) +
        (ervoor != null ? ', ongeveer ' + Math.round(deel * 100) + ' procent van wat je daarvoor deed' : '') + '.' +
        (rustig ? ' Alles is rustig; de stevige trainingen komen volgende week terug.' : '') + ' Daarna bouw je in stappen terug op.');
    } else {
      // Zat er kort geleden een onderbreking in, dan tellen alleen de weken daarna: de week voor de onderbreking is geen maatstaf meer.
      // Terugbouwen mag wel sneller dan gewoon opbouwen, want het is belasting die ze al aankon.
      var gat = -1; vorige.forEach(function (v, n) { if (v.gedaan < 60) gat = n; });
      var laatsteDrie = (gat >= 0 ? vorige.slice(gat + 1) : getraind).slice(-3), stap = gat >= 0 ? 1.3 : 1.15;
      if (laatsteDrie.length) {
        var hoogste = Math.max.apply(null, laatsteDrie.map(function (v) { return v.gedaan; }));
        var grens = r5(hoogste * stap + 15);
        if (plan > grens) {
          minuten = grens; soort = 'rustiger';
          redenen.push(gat >= 0
            ? 'Je bouwt nog terug op na je onderbreking. Vorige keer trainde je ' + duur(hoogste) + ', deze week wordt ' + duur(grens) + '. Het plan staat op ' + duur(plan) + '.'
            : 'In je zwaarste van de laatste ' + laatsteDrie.length + (laatsteDrie.length === 1 ? ' week' : ' weken') + ' trainde je ' + duur(hoogste) + '. Het plan vraagt ' + duur(plan) + '. Dat is een te grote stap, dus deze week wordt ' + duur(grens) + '.');
        }
      } else if (w > 1) {
        redenen.push('Er zijn nog geen trainingen van de afgelopen weken bekend. Deze week volgt daarom het plan; voelt het als te veel, geef dat dan aan.');
      }
      var laatste = vorige.length ? vorige[vorige.length - 1] : null;
      if (laatste && !isHerstelweek(laatste.w) && laatste.gepland > 0 && laatste.gedaan < 0.6 * laatste.gepland && laatste.gepland < minuten) {
        minuten = laatste.gepland; soort = 'herhaal';
        redenen.push('In week ' + laatste.w + ' lukte ' + duur(laatste.gedaan) + ' van de ' + duur(laatste.gepland) + '. In plaats van door te bouwen herhalen we die week.');
      }
    }
    var moe = invoer.vermoeidheid7 != null && invoer.vermoeidheid7 >= 3, zwaar = (invoer.zwaarGevoeld || 0) >= 3;
    if ((moe || zwaar) && !isHerstelweek(w)) {
      var licht = r5(plan * 0.75);
      if (licht < minuten) minuten = licht;
      if (soort !== 'terugkomen') soort = 'herstel';
      redenen.push((moe ? 'Je gaf de afgelopen week vaak aan dat je moe was. ' : 'Rustige trainingen voelden de afgelopen week vaak zwaar. ') + 'Daarom een lichtere week, zodat je kunt bijkomen.');
    }
    var laatsteTwee = vorige.filter(function (v) { return v.gepland > 0; }).slice(-2), teVeel = false;
    if (laatsteTwee.length === 2 && laatsteTwee.every(function (v) { return v.gedaan > v.gepland * 1.2 && v.gedaan - v.gepland >= 45; })) {
      teVeel = true;
      redenen.push('Je trainde de laatste twee weken duidelijk meer dan gepland: ' + duur(laatsteTwee[0].gedaan) + ' en ' + duur(laatsteTwee[1].gedaan) + ', tegen ' + duur(laatsteTwee[0].gepland) + ' en ' + duur(laatsteTwee[1].gepland) + '. Je wordt sterker in de rust tussen de trainingen, dus die rust heb je nodig. Houd je deze week aan het plan.');
    }
    var voorrang = [];
    ['fiets', 'loop'].forEach(function (sp) { if (((invoer.langGemist || {})[sp] || 0) >= 2) voorrang.push(sp); });
    if (voorrang.length) redenen.push('Je lange ' + opsomming(voorrang.map(function (sp) { return sp === 'fiets' ? 'rit' : 'duurloop'; })) + (voorrang.length > 1 ? ' gingen' : ' ging') + ' de laatste twee keer niet door. ' +
      (voorrang.length > 1 ? 'Dat zijn de trainingen die' : 'Dat is de training die') + ' het meest telt voor de wedstrijd: geef ' + (voorrang.length > 1 ? 'ze' : 'hem') + ' deze week voorrang, ook als er iets anders voor moet wijken.');
    if (!redenen.length) redenen.push(isHerstelweek(w) ? 'Een herstelweek volgens het plan.' : 'Deze week volgt het plan: je zit op schema.');
    if (vorige.some(function (v) { return v.loopt; })) redenen.push('De week die nu loopt is meegeteld alsof je de rest doet zoals gepland. Loopt het anders, dan verandert dit voorstel nog.');
    var k = { vrij: invoer.vrij }; if (minuten !== plan) k.minuten = minuten; if (rustig) k.rustig = true;
    var zonderGrens = maakWeek(w, k);
    if (invoer.langsteLoop != null) k.langsteLoop = invoer.langsteLoop;
    var sessies = maakWeek(w, k), gewoon = sjabloonVan(w).length, korter = null;
    sessies.forEach(function (s) {
      if (s.sport !== 'loop') return;
      zonderGrens.forEach(function (z) { if (z.sleutel === s.sleutel && z.minuten > s.minuten && (!korter || z.minuten - s.minuten > korter.was - korter.nu)) korter = { was: z.minuten, nu: s.minuten }; });
    });
    if (korter) redenen.push('Je langste loop van de afgelopen 30 dagen was ' + duur(invoer.langsteLoop) + '. Een loop wordt hooguit 10 procent langer dan dat, zodat je pezen en botten kunnen meegroeien. Daarom ' + duur(korter.nu) + ' in plaats van ' + duur(korter.was) + '.');
    if (sessies.length < gewoon) redenen.push('Er staan deze week ' + sessies.length + ' trainingen in plaats van ' + gewoon + ', zodat de trainingen die blijven een zinnige lengte houden.');
    return { w: w, minuten: minuten, plan: plan, soort: soort, redenen: redenen, sessies: sessies, teVeel: teVeel, rustig: rustig, langsteLoop: invoer.langsteLoop, voorrang: voorrang };
  }

  // ---------- verplaatsen controleren ----------
  /* Mag deze training naar een andere dag in dezelfde week? Geeft {mag, waarschuwingen}. */
  function controleerVerplaatsing(sessies, sessieId, nieuweDatum, vrij) {
    var s = null; sessies.forEach(function (x) { if (x.id === sessieId) s = x; });
    if (!s) return { mag: false, waarschuwingen: ['Deze training bestaat niet meer.'] };
    if (s.sport === 'wedstrijd') return { mag: false, waarschuwingen: ['De wedstrijd ligt vast.'] };
    if (schoonVrij(vrij).indexOf(dagVanWeek(nieuweDatum)) >= 0) { var dn = DAGEN[dagVanWeek(nieuweDatum)]; return { mag: false, waarschuwingen: [dn.charAt(0).toUpperCase() + dn.slice(1) + ' is een vrije dag.'] }; }
    if (maandag(nieuweDatum) !== weekStart(s.week)) return { mag: false, waarschuwingen: ['Verplaatsen kan alleen binnen dezelfde week.'] };
    var w = [], ander = sessies.filter(function (x) { return x.id !== sessieId; });
    var op = function (iso) { return ander.filter(function (x) { return x.datum === iso; }); };
    var zelfde = op(nieuweDatum), voor = op(plusDagen(nieuweDatum, -1)), na = op(plusDagen(nieuweDatum, 1)), voor2 = op(plusDagen(nieuweDatum, -2)), na2 = op(plusDagen(nieuweDatum, 2));
    var isStevig = function (x) { return x.soort === 'stevig' || x.soort === 'test'; }, isLang = function (x) { return x.soort === 'lang'; }, isBenen = function (x) { return x.soort === 'benen'; };
    if (s.soort === 'stevig') {
      if (voor.some(isStevig) || na.some(isStevig)) w.push('Er staat dan twee dagen achter elkaar een stevige training.');
      if (zelfde.some(isLang)) w.push('Op die dag staat al je lange training.');
      if (voor.some(isBenen) || voor2.some(isBenen)) w.push('Er zit dan minder dan 48 uur tussen de beenkracht en deze stevige training.');
    }
    if (s.soort === 'lang') {
      if (zelfde.some(isStevig)) w.push('Op die dag staat al een stevige training.');
      if (voor.some(isBenen) || voor2.some(isBenen)) w.push('Er zit dan minder dan 48 uur tussen de beenkracht en je lange training.');
    }
    if (s.soort === 'benen') {
      if (na.some(isLang) || na2.some(isLang) || na.some(isStevig) || na2.some(isStevig)) w.push('Binnen 48 uur na deze beenkracht staat een stevige of lange training. Je benen zijn dan nog niet hersteld.');
      if (!zelfde.some(function (x) { return x.zwaar; }) && zelfde.length) w.push('Beenkracht past het best op een dag waarop je al iets pittigs doet, zodat je rustige dagen rustig blijven.');
    }
    if (zelfde.length >= 2) w.push('Er staan dan drie trainingen op één dag.');
    return { mag: true, waarschuwingen: w };
  }

  // ---------- veldtests: uit de uitslag de drempel schatten ----------
  /* Lopen: de gemiddelde hartslag van de laatste 20 van de 30 minuten is de drempelhartslag, het gemiddelde tempo het
     drempeltempo. Fietsen: 90 procent van het vermogen over 20 minuten; de gebruikelijke 95 procent valt in onderzoek
     te hoog uit. Het zijn schattingen met een marge: een test in het lab vervangt ze.
     invoer lopen: {hartslag, km} · fietsen: {watt, hartslag}. Geeft null als de uitslag ontbreekt of niet kan kloppen. */
  function testUitslag(sport, i) {
    i = i || {};
    var hartslagKlopt = i.hartslag >= 100 && i.hartslag <= 230;
    if (sport === 'loop') {
      if (!hartslagKlopt) return null;
      var u = { drempelHartslag: Math.round(i.hartslag) };
      if (i.km >= 3 && i.km <= 12) { var sec = Math.round(30 * 60 / i.km); u.drempelTempo = Math.floor(sec / 60) + ':' + twee(sec % 60); }
      return u;
    }
    if (sport === 'fiets') {
      if (!(i.watt >= 50 && i.watt <= 600)) return null;
      var f = { drempelVermogen: Math.round(i.watt * 0.9) };
      if (hartslagKlopt) f.testHartslag = Math.round(i.hartslag);
      return f;
    }
    return null;
  }

  /* Hartslagzones in slagen. grenzen = de bovengrens van elke zone, zoals intervals.icu ze voor een sport bewaart
     ([138, 151, 160, ...]); zone = 'Z2' of 'Z1-Z2'. Geeft {van, tot} of null; van ontbreekt bij de laagste zone. */
  function zoneSlagen(grenzen, zone) {
    var m = String(zone || '').match(/^Z(\d)(?:-Z(\d))?$/);
    if (!m || !Array.isArray(grenzen) || !grenzen.length) return null;
    var laag = +m[1], hoog = +(m[2] || m[1]);
    if (laag < 1 || hoog < laag || !(grenzen[hoog - 1] > 0)) return null;
    var uit = { tot: Math.round(grenzen[hoog - 1]) };
    if (laag > 1 && grenzen[laag - 2] > 0) uit.van = Math.round(grenzen[laag - 2]) + 1;
    return uit;
  }

  // ---------- slaap ----------
  function uurMin(u) { var m = Math.round(u * 60); return Math.floor(m / 60) + ' u ' + twee(m % 60); }
  /* Oordeel over het gemiddelde van de laatste zeven nachten (in uren). Onder 7 uur is te kort: daar ligt in de
     consensus over slaap bij sporters de grens voor structureel te weinig. Daarboven geldt geen vaste norm; dan telt
     alleen of het duidelijk minder is dan ze zelf gewend is (drie kwartier of meer). Meer slapen is geen waarschuwing. */
  function slaapOordeel(gem, normaal) {
    if (!(gem > 0)) return null;
    if (gem < 6) return { tekst: 'Te weinig', kort: 'Te weinig', kleur: 'stop' };
    if (gem < 7) return { tekst: 'Aan de korte kant', kort: 'Iets kort', kleur: 'let' };
    if (normaal > 0 && gem <= normaal - 0.75) return { tekst: 'Minder dan je gewend bent (' + uurMin(normaal) + ')', kort: 'Onder je normaal', kleur: 'let' };
    return { tekst: 'Genoeg', kort: 'Genoeg', kleur: 'goed' };
  }

  // ---------- wat er in een week gedaan is ----------
  /* Minuten per sport. Per training telt de meting van het horloge; is die er niet, dan wat ze zelf afvinkte.
     Zo telt een krachttraining zonder horloge ook mee in een week waarin het horloge de rest wel mat.
     sessies: [{id, sport, datum, minuten}] · activiteiten: [{id, sport, datum, minuten, kaal}] van die week ·
     logs: {sessieId: {status: 'g' gedaan | 'i' ingekort | 'n' niet gedaan, minuten}} */
  function telWeek(sessies, activiteiten, logs) {
    var perSport = { zwem: 0, fiets: 0, loop: 0, kracht: 0 }, gedaan = 0, kaal = 0, gebruikt = {}, gemeten = {};
    logs = logs || {};
    var tel = function (sport, min) { if (perSport[sport] != null && min > 0) { perSport[sport] += min; gedaan += min; } };
    // alles wat het horloge mat telt, ook een training die niet in het schema stond
    (activiteiten || []).forEach(function (a) { if (a.kaal) kaal++; else tel(a.sport, a.minuten); });
    var meting = function (zelfdeDag) {
      return function (s) {
        if (gemeten[s.id]) return;
        var beste = null;
        (activiteiten || []).forEach(function (a) {
          if (a.kaal || !a.minuten || gebruikt[a.id] || a.sport !== s.sport || (zelfdeDag && a.datum !== s.datum)) return;
          if (!beste || a.minuten > beste.minuten) beste = a;
        });
        if (beste) { gebruikt[beste.id] = 1; gemeten[s.id] = 1; }
      };
    };
    // eerst de meting van dezelfde dag, daarna een meting van dezelfde sport elders in de week:
    // deed ze de training een dag later, dan telt hij niet dubbel
    (sessies || []).forEach(meting(true));
    (sessies || []).filter(function (s) { var l = logs[s.id]; return l && l.status !== 'n'; }).forEach(meting(false));
    (sessies || []).forEach(function (s) {
      var l = logs[s.id];
      if (gemeten[s.id] || !l || l.status === 'n') return;
      tel(s.sport, l.minuten || (l.status === 'i' ? Math.round(s.minuten * 0.6) : s.minuten));
    });
    return { perSport: perSport, gedaan: gedaan, kaal: kaal };
  }

  // ---------- belasting: minuten × zwaarte (session-RPE) ----------
  function belasting(minuten, rpe) { return Math.round((minuten || 0) * (rpe || 0)); }

  return {
    SEIZOEN: SEIZOEN, AANTAL_WEKEN: AANTAL_WEKEN, SPORT: SPORT, OEFENING: OEFENING, PLEKKEN: PLEKKEN, krachtVanWeek: krachtVanWeek, krachtDuur: krachtDuur, vormVan: vormVan, dagIndeling: dagIndeling, schoonVrij: schoonVrij, variantVan: variantVan, reeksVan: reeksVan, DAGEN: DAGEN, DAGKORT: DAGKORT, VERWACHT_RPE: VERWACHT_RPE,
    naarDatum: naarDatum, naarIso: naarIso, plusDagen: plusDagen, dagenTussen: dagenTussen, dagVanWeek: dagVanWeek, maandag: maandag, datumKort: datumKort,
    weekNummer: weekNummer, weekStart: weekStart, faseVan: faseVan, isHerstelweek: isHerstelweek, duur: duur, r5: r5,
    bouwSessie: bouwSessie, maakWeek: maakWeek, planMinuten: planMinuten, weekTotaal: weekTotaal, plekInSchema: plekInSchema, uitleg: uitleg, uitlegPlek: uitlegPlek,
    beoordeelDag: beoordeelDag, pasToe: pasToe, stelWeekVoor: stelWeekVoor, controleerVerplaatsing: controleerVerplaatsing, belasting: belasting, telWeek: telWeek, slaapOordeel: slaapOordeel, uurMin: uurMin, testUitslag: testUitslag, zoneSlagen: zoneSlagen,
    gemiddelde: gemiddelde, tegenNormaal: tegenNormaal
  };
});
