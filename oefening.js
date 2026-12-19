/* Oefening: eigen animaties van de krachtoefeningen. Geen filmpjes van buiten.
   Een oefening is een rij houdingen. Tussen twee houdingen schuiven heup, romp, handen en voeten geleidelijk mee;
   knieën en ellebogen worden steeds uitgerekend, zodat armen en benen even lang blijven.
   Het tempo en het versnellen en afremmen komen van GSAP (lib/gsap.min.js, in de app zelf).
   Tekenvlak 200 breed, de vloer ligt op y = 130, boven het hoofd is ruimte tot y = -14. Het figuur kijkt naar rechts. */
(function (root) {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';
  var MAAT = { dij: 30, scheen: 28, romp: 36, boven: 22, onder: 20, nek: 12, hoofd: 7.5 };
  var VLOER = 130, VLAK = '0 -14 200 154';
  var gsap = root.gsap;

  function el(tag, attrs) { var e = document.createElementNS(NS, tag); for (var k in attrs) e.setAttribute(k, attrs[k]); return e; }
  function meng(a, b, t) {
    if (typeof a === 'number') return a + (b - a) * t;
    if (Array.isArray(a)) return a.map(function (x, i) { return meng(x, b[i], t); });
    var uit = {}; for (var k in a) uit[k] = meng(a[k], b[k] != null ? b[k] : a[k], t); return uit;
  }
  /* Het gewricht tussen a en c (knie of elleboog). kant = welke van de twee oplossingen. Geeft ook het eindpunt terug dat haalbaar is. */
  function buig(a, c, l1, l2, kant) {
    var dx = c[0] - a[0], dy = c[1] - a[1], d = Math.sqrt(dx * dx + dy * dy) || 0.01;
    var dd = Math.max(Math.abs(l1 - l2) + 0.5, Math.min(l1 + l2, d));
    var basis = Math.atan2(dy, dx), hoek = Math.acos(Math.max(-1, Math.min(1, (l1 * l1 + dd * dd - l2 * l2) / (2 * l1 * dd))));
    var h = basis + kant * hoek;
    return { midden: [a[0] + l1 * Math.cos(h), a[1] + l1 * Math.sin(h)], eind: [a[0] + dd * Math.cos(basis), a[1] + dd * Math.sin(basis)] };
  }
  function punt(spec, schouder, heup) {
    if (Array.isArray(spec)) return spec;
    // arm of been als [hoek, lengte]: 0 = naar rechts, 90 = recht omlaag. Tussen twee houdingen draait het lid dan in een boog, zonder te knikken.
    if (spec.arm) return [schouder[0] + spec.arm[1] * Math.cos(spec.arm[0] * Math.PI / 180), schouder[1] + spec.arm[1] * Math.sin(spec.arm[0] * Math.PI / 180)];
    if (spec.been) return [heup[0] + spec.been[1] * Math.cos(spec.been[0] * Math.PI / 180), heup[1] + spec.been[1] * Math.sin(spec.been[0] * Math.PI / 180)];
    if (spec.s) return [schouder[0] + spec.s[0], schouder[1] + spec.s[1]];
    return [heup[0] + spec.h[0], heup[1] + spec.h[1]];
  }
  /* Van een houding naar alle punten van het lichaam. */
  function lichaam(o, h) {
    var r = h.romp * Math.PI / 180, heup = h.heup;
    var schouder = [heup[0] + MAAT.romp * Math.sin(r), heup[1] - MAAT.romp * Math.cos(r)];
    var rh = (h.romp + (h.hoofd || 0)) * Math.PI / 180;
    var hoofd = [schouder[0] + MAAT.nek * Math.sin(rh), schouder[1] - MAAT.nek * Math.cos(rh)];
    var knie = o.knie || [-1, -1], elleboog = o.elleboog || [1, 1];
    var beenN = buig(heup, punt(h.voetN, schouder, heup), MAAT.dij, MAAT.scheen, knie[0]);
    var beenV = buig(heup, punt(h.voetV, schouder, heup), MAAT.dij, MAAT.scheen, knie[1]);
    var armN = buig(schouder, punt(h.handN, schouder, heup), MAAT.boven, MAAT.onder, elleboog[0]);
    var armV = buig(schouder, punt(h.handV, schouder, heup), MAAT.boven, MAAT.onder, elleboog[1]);
    var tN = h.teenN || [9, 0], tV = h.teenV || [9, 0];
    return { heup: heup, schouder: schouder, hoofd: hoofd,
      knieN: h.knieN || beenN.midden, voetN: h.knieN ? punt(h.voetN, schouder, heup) : beenN.eind, teenN: [(h.knieN ? punt(h.voetN, schouder, heup) : beenN.eind)[0] + tN[0], (h.knieN ? punt(h.voetN, schouder, heup) : beenN.eind)[1] + tN[1]],
      knieV: h.knieV || beenV.midden, voetV: h.knieV ? punt(h.voetV, schouder, heup) : beenV.eind, teenV: [(h.knieV ? punt(h.voetV, schouder, heup) : beenV.eind)[0] + tV[0], (h.knieV ? punt(h.voetV, schouder, heup) : beenV.eind)[1] + tV[1]],
      // een elleboog die naar opzij wijst (naar de kijker toe) kan niet uitgerekend worden: dan staat hij in de houding zelf
      elleboogN: h.elleboogN ? punt(h.elleboogN, schouder, heup) : armN.midden, handN: armN.eind, elleboogV: h.elleboogV ? punt(h.elleboogV, schouder, heup) : armV.midden, handV: armV.eind };
  }

  // ---------- tekenen ----------
  /* Eén bot als lijn met ronde einden. Met rand = een donkere omlijning eronder, zodat een arm voor de romp zichtbaar blijft. */
  function bot(g, klasse, breed, rand) {
    var onder = rand ? el('line', { class: 'rand', 'stroke-width': breed + 4.5 }) : null, l = el('line', { class: klasse, 'stroke-width': breed });
    if (onder) g.appendChild(onder);
    g.appendChild(l);
    return function (a, b) {
      [onder, l].forEach(function (x) { if (x) { x.setAttribute('x1', a[0].toFixed(1)); x.setAttribute('y1', a[1].toFixed(1)); x.setAttribute('x2', b[0].toFixed(1)); x.setAttribute('y2', b[1].toFixed(1)); } });
    };
  }
  function bol(g, klasse, r) { var c = el('circle', { class: klasse, r: r }); g.appendChild(c); return function (p) { c.setAttribute('cx', p[0].toFixed(1)); c.setAttribute('cy', p[1].toFixed(1)); }; }
  function vloerlijn(g) { g.appendChild(el('line', { class: 'vloer', x1: 6, x2: 194, y1: VLOER + 4, y2: VLOER + 4 })); }

  /* Zijaanzicht met het gewone figuur. o.vast(g) tekent wat stilstaat, o.spul en o.spulAchter maken wat meebeweegt. */
  function zijaanzicht(o, svg) {
    var g = el('g', {}); svg.appendChild(g);
    var schaduw = el('ellipse', { class: 'schaduw', cy: VLOER + 4, ry: 2.6 });
    if (o.vloer !== false) { vloerlijn(g); g.appendChild(schaduw); }
    if (o.vast) o.vast(g);
    var achter = o.spulAchter ? o.spulAchter(g) : null;
    var ver = o.voor ? '' : ' ver'; // o.voor = van voren gezien: dan zijn beide kanten even dichtbij
    var dijV = bot(g, 'lid' + ver, 9), scheenV = bot(g, 'lid' + ver, 7.5), voetV = bot(g, 'lid' + ver, 6.5);
    var bovenV = bot(g, 'lid' + ver, 7), onderV = bot(g, 'lid' + ver, 6), handV = bol(g, 'vlak' + ver, 3.2);
    var nek = bot(g, 'lid', 6), romp = bot(g, 'lid', 13), hoofd = bol(g, 'vlak', MAAT.hoofd);
    var dijN = bot(g, 'lid', 10, true), scheenN = bot(g, 'lid', 8, true), voetN = bot(g, 'lid', 6.5, true);
    var tussen = o.spulTussen ? o.spulTussen(g) : null; // voor de romp langs, achter de arm
    var bovenN = bot(g, 'lid', 7.5, true), onderN = bot(g, 'lid', 6.5, true), handN = bol(g, 'vlak', 3.6);
    var voor = o.spul ? o.spul(g) : null;
    return function (h) {
      var j = lichaam(o, h);
      dijV(j.heup, j.knieV); scheenV(j.knieV, j.voetV); voetV(j.voetV, j.teenV);
      bovenV(j.schouder, j.elleboogV); onderV(j.elleboogV, j.handV); handV(j.handV);
      nek(j.schouder, j.hoofd); romp(j.heup, j.schouder); hoofd(j.hoofd);
      dijN(j.heup, j.knieN); scheenN(j.knieN, j.voetN); voetN(j.voetN, j.teenN);
      bovenN(j.schouder, j.elleboogN); onderN(j.elleboogN, j.handN); handN(j.handN);
      var xs = [j.heup[0], j.schouder[0], j.voetN[0], j.voetV[0], j.hoofd[0]], lo = Math.min.apply(null, xs), hi = Math.max.apply(null, xs);
      var hoog = VLOER - Math.max(j.voetN[1], j.voetV[1], j.heup[1]); // los van de grond: kleinere schaduw
      schaduw.setAttribute('cx', ((lo + hi) / 2).toFixed(1)); schaduw.setAttribute('rx', Math.max(8, (hi - lo) / 2 + 9 - Math.max(0, hoog) * 0.4).toFixed(1));
      if (achter) achter(j, h); if (tussen) tussen(j, h); if (voor) voor(j, h);
    };
  }

  /* Vooraanzicht: zittend aan de stang (lat pulldown), knielend met een band (o.band) of hangend aan een vaste stang (o.hangen).
     h = {stang: hoogte van de handen, uit: hoe ver de handen uit het midden staan, til: hoeveel het lijf omhoog komt} */
  function vooraanzicht(o, svg) {
    var g = el('g', {}); svg.appendChild(g);
    vloerlijn(g);
    if (!o.band && !o.hangen) {
      g.appendChild(el('rect', { class: 'ding', x: 70, y: 106, width: 60, height: 8, rx: 3 }));
      g.appendChild(el('line', { class: 'ding-lijn', x1: 100, x2: 100, y1: 114, y2: VLOER + 3 }));
    }
    if (o.hangen) g.appendChild(el('line', { class: 'ding-lijn dik', x1: 44, x2: 156, y1: 4, y2: 4 }));
    var kabel = el('line', { class: 'spul-dun' + (o.band ? ' dikker' : ''), x1: 100, x2: 100, y1: -14, y2: 20 }); if (!o.hangen) g.appendChild(kabel);
    var kabel2 = el('line', { class: 'spul-dun dikker', x1: 100, y1: -14 }); if (o.band) g.appendChild(kabel2);
    var lijf = el('g', {}); g.appendChild(lijf);
    bot(lijf, 'lid ver', 9)([90, 104], [86, 128]); bot(lijf, 'lid ver', 6.5)([86, 128], [79, 130]);
    bot(lijf, 'lid ver', 9)([110, 104], [114, 128]); bot(lijf, 'lid ver', 6.5)([114, 128], [121, 130]);
    lijf.appendChild(el('path', { class: 'vlak', d: 'M83 60 Q100 54 117 60 L110 106 Q100 110 90 106 Z' }));
    bot(lijf, 'lid', 6)([100, 60], [100, 50]); bol(lijf, 'vlak', 8)([100, 45]);
    var bL = bot(g, 'lid', 7.5, true), oL = bot(g, 'lid', 6.5, true), bR = bot(g, 'lid', 7.5, true), oR = bot(g, 'lid', 6.5, true);
    var stang = el('line', { class: 'spul', x1: 50, x2: 150 }); if (!o.band && !o.hangen) g.appendChild(stang);
    var hL = bol(g, o.band ? 'spul-vol' : 'vlak', 3.6), hR = bol(g, o.band ? 'spul-vol' : 'vlak', 3.6);
    return function (h) {
      var dy = h.til || 0, y = h.stang, uit = h.uit != null ? h.uit : 34, sL = [85, 63 + dy], sR = [115, 63 + dy];
      var l = buig(sL, [100 - uit, y], MAAT.boven, MAAT.onder, -1), r = buig(sR, [100 + uit, y], MAAT.boven, MAAT.onder, 1);
      lijf.setAttribute('transform', 'translate(0,' + dy.toFixed(1) + ')');
      bL(sL, l.midden); oL(l.midden, l.eind); bR(sR, r.midden); oR(r.midden, r.eind); hL(l.eind); hR(r.eind);
      var sy = ((l.eind[1] + r.eind[1]) / 2).toFixed(1);
      if (o.band) { kabel.setAttribute('x2', l.eind[0].toFixed(1)); kabel.setAttribute('y2', l.eind[1].toFixed(1)); kabel2.setAttribute('x2', r.eind[0].toFixed(1)); kabel2.setAttribute('y2', r.eind[1].toFixed(1)); }
      else if (!o.hangen) { stang.setAttribute('y1', sy); stang.setAttribute('y2', sy); kabel.setAttribute('y2', sy); }
    };
  }

  /* Staand van voren gezien, met diepte: voor lopen met een band om de enkels. Punten zijn [opzij, hoogte, naar voren] in de ruimte
     en worden daarna op het scherm gezet: wat dichterbij komt wordt groter en staat lager. Zo wijst een gebogen knie naar voren
     in plaats van naar buiten. h = {x, z: het midden van het lijf, L en R: de voeten} */
  function staandVanVoren(o, svg) {
    var g = el('g', {}); svg.appendChild(g);
    var AFSTAND = 200, OOG = 90, HEUPHOOGTE = 48;
    function maat(z) { return AFSTAND / (AFSTAND - z); }
    function scherm(p) { var s = maat(p[2]); return [100 + p[0] * s, 36 + (OOG - p[1]) * s]; }
    if (o.vast) o.vast(g, scherm, maat);
    var schaduw = ['L', 'R'].map(function () { var e = el('ellipse', { class: 'schaduw' }); g.appendChild(e); return e; });
    function lid(breed, rand) { var zet = bot(g, 'lid', breed, rand), l = g.lastChild, r = rand ? l.previousSibling : null;
      return function (a, b) { var s = maat((a[2] + b[2]) / 2); l.setAttribute('stroke-width', (breed * s).toFixed(1)); if (r) r.setAttribute('stroke-width', (breed * s + 4.5).toFixed(1)); zet(scherm(a), scherm(b)); }; }
    var been = ['L', 'R'].map(function () { return { scheen: lid(7.5), voet: lid(7), dij: lid(11) }; });
    var band = el('line', { class: 'spul-dun dikker' }); g.appendChild(band);
    var nek = lid(6), lijf = el('path', { class: 'vlak' }); g.appendChild(lijf);
    var hoofd = el('circle', { class: 'vlak' }); g.appendChild(hoofd);
    var arm = ['L', 'R'].map(function () {
      var boven = lid(7.5, true), bovenLijn = g.lastChild, onder = lid(6.5, true);
      g.insertBefore(g.lastChild.previousSibling, bovenLijn); // beide randen onder de arm, anders lijkt de elleboog doorgesneden
      return { boven: boven, onder: onder, hand: bol(g, 'vlak', 3.6) };
    });
    return function (h) {
      var enkel = [];
      ['L', 'R'].forEach(function (k, i) {
        var kant = i ? 1 : -1, v = h[k], heup = [h.x + kant * 7, HEUPHOOGTE, h.z - 3], dx = v[0] - heup[0], dy = v[1] - heup[1], dz = v[2] - heup[2];
        var d = Math.min(57.5, Math.sqrt(dx * dx + dy * dy + dz * dz)), u = [dx / d, dy / d, dz / d];
        var langs = (MAAT.dij * MAAT.dij + d * d - MAAT.scheen * MAAT.scheen) / (2 * d), uit = Math.sqrt(Math.max(0, MAAT.dij * MAAT.dij - langs * langs));
        // de knie buigt naar voren, in de richting van de tenen
        var n = [kant * 0.12, 0, 1], in1 = n[0] * u[0] + n[2] * u[2], w = [n[0] - in1 * u[0], -in1 * u[1], n[2] - in1 * u[2]], lw = Math.sqrt(w[0] * w[0] + w[1] * w[1] + w[2] * w[2]);
        var knie = [0, 1, 2].map(function (a) { return heup[a] + u[a] * langs + w[a] / lw * uit; });
        been[i].scheen(knie, v); been[i].dij(heup, knie); been[i].voet(v, [v[0] + kant * 2.5, v[1] - 1, v[2] + 9]);
        enkel.push(scherm([v[0] + kant * 3, v[1] + 5, v[2]]));
        var sch = scherm([v[0], -3, v[2] + 4]), m = maat(v[2]); schaduw[i].setAttribute('cx', sch[0].toFixed(1)); schaduw[i].setAttribute('cy', sch[1].toFixed(1)); schaduw[i].setAttribute('rx', (9 * m).toFixed(1)); schaduw[i].setAttribute('ry', (2.6 * m).toFixed(1));
      });
      band.setAttribute('x1', enkel[0][0].toFixed(1)); band.setAttribute('y1', enkel[0][1].toFixed(1)); band.setAttribute('x2', enkel[1][0].toFixed(1)); band.setAttribute('y2', enkel[1][1].toFixed(1));
      // het lijf leunt licht naar voren, de handen staan in de zij
      var zs = h.z + 5, ys = HEUPHOOGTE + 35, P = function (x, y, z) { return scherm([h.x + x, y, z]).map(function (c) { return c.toFixed(1); }).join(' '); };
      lijf.setAttribute('d', 'M' + P(-16, ys - 1, zs) + ' Q' + P(0, ys + 5, zs) + ' ' + P(16, ys - 1, zs) + ' L' + P(11, HEUPHOOGTE - 2, h.z) + ' Q' + P(0, HEUPHOOGTE - 7, h.z) + ' ' + P(-11, HEUPHOOGTE - 2, h.z) + ' Z');
      nek([h.x, ys, zs], [h.x, ys + 10, zs + 1]);
      var hp = scherm([h.x, ys + 15, zs + 2]); hoofd.setAttribute('cx', hp[0].toFixed(1)); hoofd.setAttribute('cy', hp[1].toFixed(1)); hoofd.setAttribute('r', (8 * maat(zs)).toFixed(1));
      [-1, 1].forEach(function (kant, i) {
        var s = [h.x + kant * 15.5, ys - 3, zs], hand = [h.x + kant * 11, HEUPHOOGTE + 5, h.z + 4], e = [h.x + kant * 27, ys - 20, h.z - 2];
        arm[i].boven(s, e); arm[i].onder(e, hand); arm[i].hand(scherm(hand));
      });
    };
  }
  /* Een rij stappen voor staandVanVoren: elke stap is optillen en neerzetten, en het lijf schuift mee naar het midden van de voeten.
     stappen = [[voet, opzij, naar voren], ...]; aan het eind staan de voeten weer waar ze begonnen. */
  function stappenreeks(begin, stappen, binnen) {
    var nu = { L: begin.L.slice(), R: begin.R.slice() }, uit = [];
    function houding() { return { x: (nu.L[0] + nu.R[0]) / 2, z: (nu.L[2] + nu.R[2]) / 2, L: nu.L.slice(), R: nu.R.slice() }; }
    uit.push(houding());
    stappen.forEach(function (st, i) {
      var k = st[0], van = nu[k], naar = [st[1], 0, st[2]], voor = houding();
      nu[k] = naar; var na = houding(), half = { x: (voor.x + na.x) / 2, z: (voor.z + na.z) / 2, L: nu.L.slice(), R: nu.R.slice() };
      half[k] = [(van[0] + naar[0]) / 2 + (k === 'L' ? 1 : -1) * (binnen || 0), 5, (van[2] + naar[2]) / 2];
      uit.push(half); if (i < stappen.length - 1) uit.push(na);
    });
    return uit;
  }

  /* Figuur in de ruimte, schuin bekeken: voor liggen op de zij en voor een band die van opzij komt. Punten zijn [opzij, hoogte, naar voren].
     o.draai = hoeveel graden we om het figuur heen staan, o.boven = hoeveel graden we van boven kijken, o.schaal, o.midden = waar het nulpunt op het scherm ligt.
     h = {heup, schouder: het midden; heupAs, schouderAs: van het midden naar de R-kant; hoofd; voet, knie, hand, elleboog: elk {L, R}}.
     knie en elleboog zijn richtingen waarheen het gewricht wijst; de plek zelf wordt uitgerekend, zodat armen en benen even lang blijven. */
  function plus(a, b, k) { return [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]; }
  function inw(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function buigRuimte(a, c, l1, l2, richting) {
    var v = plus(c, a, -1), d = Math.sqrt(inw(v, v)) || 0.01, u = plus([0, 0, 0], v, 1 / d), dd = Math.max(Math.abs(l1 - l2) + 0.5, Math.min(l1 + l2 - 0.05, d));
    var langs = (l1 * l1 + dd * dd - l2 * l2) / (2 * dd), uit = Math.sqrt(Math.max(0, l1 * l1 - langs * langs));
    var w = plus(richting, u, -inw(richting, u)), lw = Math.sqrt(inw(w, w)) || 0.01;
    return { midden: plus(plus(a, u, langs), w, uit / lw), eind: plus(a, u, dd), tekort: d - dd };
  }
  function ruimteLichaam(h) {
    var uit = { tekort: 0 };
    ['L', 'R'].forEach(function (k, i) {
      var kant = i ? 1 : -1, heup = plus(h.heup, h.heupAs, kant), schouder = plus(h.schouder, h.schouderAs, kant);
      var been = buigRuimte(heup, h.voet[k], MAAT.dij, MAAT.scheen, h.knie[k]), arm = buigRuimte(schouder, h.hand[k], MAAT.boven, MAAT.onder, h.elleboog[k]);
      uit[k] = { heup: heup, knie: been.midden, voet: been.eind, teen: plus(been.eind, h.teen[k], 1), schouder: schouder, elleboog: arm.midden, hand: arm.eind };
      uit.tekort = Math.max(uit.tekort, Math.abs(been.tekort), Math.abs(arm.tekort));
    });
    return uit;
  }
  function ruimtefiguur(o, svg) {
    var g = el('g', {}); svg.appendChild(g);
    var R = Math.PI / 180, cd = Math.cos((o.draai || 0) * R), sd = Math.sin((o.draai || 0) * R), cb = Math.cos((o.boven || 0) * R), sb = Math.sin((o.boven || 0) * R), m = o.schaal || 1, nul = o.midden || [100, VLOER + 4];
    function diep(p) { return (p[2] * cd - p[0] * sd) * cb + p[1] * sb; }
    function scherm(p) { return [nul[0] + (p[0] * cd + p[2] * sd) * m, nul[1] - (p[1] * cb - (p[2] * cd - p[0] * sd) * sb) * m]; }
    if (o.vast) o.vast(g, scherm);
    var schaduw = el('ellipse', { class: 'schaduw' }); g.appendChild(schaduw);
    var lagen = el('g', {}); g.appendChild(lagen);
    function lid(naam, breedtes) { // eerst alle donkere randen, dan de delen zelf: zo blijft een knie of elleboog heel
      var laag = el('g', {}), ver = (o.ver || []).indexOf(naam) >= 0 ? ' ver' : ''; lagen.appendChild(laag);
      var rand = breedtes.map(function (b) { return bot(laag, 'rand', b * m + 4.5); }), deel = breedtes.map(function (b) { return bot(laag, 'lid' + ver, b * m); });
      return { laag: laag, zet: function (ps) { var q = ps.map(scherm); for (var i = 0; i < breedtes.length; i++) { rand[i](q[i], q[i + 1]); deel[i](q[i], q[i + 1]); } } };
    }
    var delen = { beenL: lid('beenL', [10, 8, 6.5]), beenR: lid('beenR', [10, 8, 6.5]), armL: lid('armL', [7.5, 6.5]), armR: lid('armR', [7.5, 6.5]) };
    var romp = { laag: el('g', {}) }, lijf = el('path', { class: 'vlak lijf', 'stroke-width': (9 * m).toFixed(1) }), nek;
    lagen.appendChild(romp.laag); nek = bot(romp.laag, 'lid', 6 * m); romp.laag.appendChild(lijf);
    var kop = { laag: el('g', {}) }; lagen.appendChild(kop.laag); var hoofd = bol(kop.laag, 'vlak omlijnd', (MAAT.hoofd + 1) * m);
    var spul = o.spul ? o.spul(g, scherm, lagen) : null, volgorde = '';
    return function (h) {
      var j = ruimteLichaam(h), L = j.L, r = j.R;
      delen.beenL.zet([L.heup, L.knie, L.voet, L.teen]); delen.beenR.zet([r.heup, r.knie, r.voet, r.teen]);
      delen.armL.zet([L.schouder, L.elleboog, L.hand]); delen.armR.zet([r.schouder, r.elleboog, r.hand]);
      // het lijf: een vlak tussen schouders en heupen, met ronde hoeken door de dikke rand
      var hoek = [plus(h.schouder, h.schouderAs, -0.8), plus(h.schouder, h.schouderAs, 0.8), plus(h.heup, h.heupAs, 0.7), plus(h.heup, h.heupAs, -0.7)].map(scherm);
      lijf.setAttribute('d', 'M' + hoek.map(function (q) { return q[0].toFixed(1) + ' ' + q[1].toFixed(1); }).join(' L') + ' Z');
      nek(scherm(h.schouder), scherm(h.hoofd)); hoofd(scherm(h.hoofd));
      var d = { romp: (diep(h.schouder) + diep(h.heup)) / 2, kop: diep(h.hoofd),
        beenL: (diep(L.knie) + diep(L.voet)) / 2, beenR: (diep(r.knie) + diep(r.voet)) / 2, armL: (diep(L.elleboog) + diep(L.hand)) / 2, armR: (diep(r.elleboog) + diep(r.hand)) / 2 };
      var rij = (o.volgorde || Object.keys(d).sort(function (a, b) { return d[a] - d[b]; })), sleutel = rij.join();
      if (sleutel !== volgorde) { volgorde = sleutel; rij.forEach(function (n) { lagen.appendChild((n === 'romp' ? romp : n === 'kop' ? kop : delen[n]).laag); }); }
      var op = [L.voet, r.voet].concat(o.staand ? [] : [h.heup, h.schouder, h.hoofd]).map(function (p) { return scherm([p[0], 0, p[2]]); }), xs = op.map(function (p) { return p[0]; }), lo = Math.min.apply(null, xs), hi = Math.max.apply(null, xs);
      schaduw.setAttribute('cx', ((lo + hi) / 2).toFixed(1)); schaduw.setAttribute('cy', (op.reduce(function (t, p) { return t + p[1]; }, 0) / op.length).toFixed(1));
      schaduw.setAttribute('rx', ((hi - lo) / 2 + 9).toFixed(1)); schaduw.setAttribute('ry', (2.6 + 8 * sb).toFixed(1));
      if (spul) spul(j, h);
    };
  }

  /* Van boven gezien: voor oefeningen met een band of kabel die opzij trekt. Het figuur kijkt naar beneden in beeld. */
  function bovenaanzicht(o, svg) {
    var g = el('g', {}); svg.appendChild(g);
    var ax = o.ankerX || 12, band = el('line', { class: 'spul-dun' });
    var band2 = el('line', { class: 'spul-dun', x1: 100, y1: 122 });
    if (o.soort === 'facepull') {
      g.appendChild(el('line', { class: 'ding-lijn', x1: 66, x2: 134, y1: 124, y2: 124 }));
      g.appendChild(el('circle', { class: 'spul-vol', cx: 100, cy: 122, r: 3.5 }));
      band.setAttribute('x1', 100); band.setAttribute('y1', 122); g.appendChild(band2);
    } else if (o.soort !== 'spreiden') {
      g.appendChild(el('line', { class: 'ding-lijn', x1: ax, x2: ax, y1: 20, y2: 120 }));
      g.appendChild(el('circle', { class: 'spul-vol', cx: ax, cy: o.anker, r: 3.5 }));
      band.setAttribute('x1', ax); band.setAttribute('y1', o.anker);
    }
    g.appendChild(band);
    var bL = bot(g, 'lid', 7.5, true), oL = bot(g, 'lid', 6.5, true), bR = bot(g, 'lid', 7.5, true), oR = bot(g, 'lid', 6.5, true);
    g.appendChild(el('ellipse', { class: 'vlak', cx: 100, cy: 56, rx: 24, ry: 10 }));
    g.appendChild(el('circle', { class: 'vlak omlijnd', cx: 100, cy: 54, r: 9.5 }));
    g.appendChild(el('path', { class: 'vlak', d: 'M96.5 62 L100 68 L103.5 62 Z' }));
    var hL = bol(g, 'spul-vol', 4), hR = bol(g, 'spul-vol', 4);
    var tekst = el('text', { class: 'bijschrift', x: 100, y: 136, 'text-anchor': 'middle' }); tekst.textContent = 'VAN BOVEN GEZIEN'; g.appendChild(tekst);
    var SL = [80, 58], SR = [120, 58], LANG = [MAAT.boven + 6, MAAT.onder + 6];
    return function (h) {
      var pL, pR, l, r;
      if (o.soort === 'facepull') { // handen naast de oren trekken, ellebogen hoog en wijd
        pL = meng([94, 104], [74, 68], h.t); pR = [200 - pL[0], pL[1]];
        l = buig(SL, pL, LANG[0], LANG[1], 1); r = buig(SR, pR, LANG[0], LANG[1], -1);
        bL(SL, l.midden); oL(l.midden, l.eind); bR(SR, r.midden); oR(r.midden, r.eind); pL = l.eind; pR = r.eind;
        band.setAttribute('x2', pL[0].toFixed(1)); band.setAttribute('y2', pL[1].toFixed(1)); band2.setAttribute('x2', pR[0].toFixed(1)); band2.setAttribute('y2', pR[1].toFixed(1));
      } else if (o.soort === 'spreiden') { // band met gestrekte armen uit elkaar trekken
        var boog = meng(78, 176, h.wijd) * Math.PI / 180; pL = [SL[0] + 52 * Math.cos(boog), SL[1] + 52 * Math.sin(boog)]; pR = [200 - pL[0], pL[1]];
        l = buig(SL, pL, LANG[0], LANG[1], 1); r = buig(SR, pR, LANG[0], LANG[1], -1);
        bL(SL, l.midden); oL(l.midden, l.eind); bR(SR, r.midden); oR(r.midden, r.eind); pL = l.eind; pR = r.eind;
        band.setAttribute('x1', pL[0].toFixed(1)); band.setAttribute('y1', pL[1].toFixed(1)); band.setAttribute('x2', pR[0].toFixed(1)); band.setAttribute('y2', pR[1].toFixed(1));
      } else { // elleboog in de zij, onderarm draait naar buiten
        var hk = h.hoek * Math.PI / 180, elleboog = [79, 67];
        pL = [elleboog[0] + 30 * Math.cos(hk), elleboog[1] + 30 * Math.sin(hk)]; pR = [117, 94];
        bL(SL, elleboog); oL(elleboog, pL); bR(SR, [122, 70]); oR([122, 70], pR);
        band.setAttribute('x2', pL[0].toFixed(1)); band.setAttribute('y2', pL[1].toFixed(1));
      }
      hL(pL); hR(pR);
    };
  }

  // ---------- losse onderdelen ----------
  function met(basis, extra) { var o = {}, k; for (k in basis) o[k] = basis[k]; for (k in extra) o[k] = extra[k]; return o; }
  function blok(x, y, b, h) { return function (g) { g.appendChild(el('rect', { class: 'ding', x: x, y: y, width: b, height: h, rx: 3 })); }; }
  function bank(x, y, b) { return function (g) { g.appendChild(el('rect', { class: 'ding', x: x, y: y, width: b, height: 7, rx: 3 })); [x + 10, x + b - 10].forEach(function (p) { g.appendChild(el('line', { class: 'ding-lijn', x1: p, x2: p, y1: y + 7, y2: VLOER + 3 })); }); }; }
  function schijf(g, r) { return bol(g, 'spul-vol', r || 6); }
  function halter(g) { // dumbbell rechtop voor de borst
    var l = el('line', { class: 'spul' }); g.appendChild(l);
    return function (j) { var p = j.handN; l.setAttribute('x1', p[0] + 3); l.setAttribute('x2', p[0] + 3); l.setAttribute('y1', p[1] - 9); l.setAttribute('y2', p[1] + 9); };
  }
  function gewichtInHand(g) { var c = schijf(g); return function (j) { c([j.handN[0], j.handN[1] + 3]); }; }
  function gewichtOp(deel, dx, dy, r) { return function (g) { var c = schijf(g, r); return function (j) { c([j[deel][0] + dx, j[deel][1] + dy]); }; }; }
  function kabelNaar(x, y) { return function (g) { var l = el('line', { class: 'spul-dun', x1: x, y1: y }); g.appendChild(l); var c = schijf(g, 3.5); return function (j) { l.setAttribute('x2', j.handN[0].toFixed(1)); l.setAttribute('y2', j.handN[1].toFixed(1)); c(j.handN); }; }; }
  function bandTussenVoeten(g) { var l = el('line', { class: 'spul-dun dikker' }); g.appendChild(l); return function (j) { l.setAttribute('x1', j.voetV[0].toFixed(1)); l.setAttribute('y1', (j.voetV[1] - 3).toFixed(1)); l.setAttribute('x2', j.voetN[0].toFixed(1)); l.setAttribute('y2', (j.voetN[1] - 3).toFixed(1)); }; }
  function bandOmKnie(g) { // band net boven de knie, dwars op het bovenbeen
    var l = el('line', { class: 'spul' }); g.appendChild(l);
    return function (j) {
      var dx = j.knieN[0] - j.heup[0], dy = j.knieN[1] - j.heup[1], n = Math.sqrt(dx * dx + dy * dy), px = j.heup[0] + dx * 0.8, py = j.heup[1] + dy * 0.8;
      l.setAttribute('x1', (px - dy / n * 6.5).toFixed(1)); l.setAttribute('y1', (py + dx / n * 6.5).toFixed(1)); l.setAttribute('x2', (px + dy / n * 6.5).toFixed(1)); l.setAttribute('y2', (py - dx / n * 6.5).toFixed(1));
    };
  }
  function doekOnderHiel(g) { var r = el('rect', { class: 'spul-vol', width: 20, height: 3.5, rx: 1.5, y: VLOER + 0.5 }); g.appendChild(r); return function (j) { r.setAttribute('x', (j.voetN[0] - 9).toFixed(1)); }; }
  function loopvloer(g) { vloerlijn(g); }
  function loopbaan(g, scherm) { // een strook vloer die naar achteren smaller wordt, zodat je ziet dat het figuur naar voren loopt
    var p = function (x, z) { return scherm([x, -4, z]).map(function (c) { return c.toFixed(1); }).join(' '); };
    [-1, 1].forEach(function (k) { g.appendChild(el('path', { class: 'vloer', fill: 'none', d: 'M' + p(k * 46, 14) + ' L' + p(k * 46, -80) })); });
    [14, -10, -34, -58, -80].forEach(function (z) { g.appendChild(el('path', { class: 'vloer', fill: 'none', d: 'M' + p(-46, z) + ' L' + p(46, z) })); });
  }
  function vlakOp(g, scherm, klasse, hoeken) { g.appendChild(el('path', { class: klasse, d: 'M' + hoeken.map(function (p) { return scherm(p).map(function (c) { return c.toFixed(1); }).join(' '); }).join(' L') + ' Z' })); }
  function matje(x1, x2, z1, z2) { return function (g, scherm) { vlakOp(g, scherm, 'matje', [[x1, 0, z1], [x2, 0, z1], [x2, 0, z2], [x1, 0, z2]]); }; }
  function bankRuimte(g, scherm, x1, x2, z, hoog) { // bank met dikte en vier poten
    [[x1 + 3, -z + 2], [x2 - 3, -z + 2], [x1 + 3, z - 2], [x2 - 3, z - 2]].forEach(function (p) { var a = scherm([p[0], hoog - 4, p[1]]), b = scherm([p[0], 0, p[1]]); g.appendChild(el('line', { class: 'ding-lijn', x1: a[0], y1: a[1], x2: b[0], y2: b[1] })); });
    vlakOp(g, scherm, 'ding', [[x1, hoog, z], [x2, hoog, z], [x2, hoog - 6, z], [x1, hoog - 6, z]]);
    vlakOp(g, scherm, 'ding boven', [[x1, hoog, -z], [x2, hoog, -z], [x2, hoog, z], [x1, hoog, z]]);
  }
  function steun(x) { return function (g) { g.appendChild(el('line', { class: 'ding-lijn', x1: x, x2: x, y1: 40, y2: VLOER + 3 })); }; }
  function rechteLijn(g) { // hulplijn boven het lichaam: schouder, heup en hiel op één lijn
    var l = el('line', { class: 'hulplijn' }); g.appendChild(l);
    return function (j) {
      var a = j.schouder, b = j.voetN, dx = b[0] - a[0], dy = b[1] - a[1], n = Math.sqrt(dx * dx + dy * dy), ox = -dy / n * 14, oy = dx / n * 14;
      l.setAttribute('x1', a[0] + ox); l.setAttribute('y1', a[1] + oy); l.setAttribute('x2', b[0] + ox); l.setAttribute('y2', b[1] + oy);
    };
  }

  // ---------- de oefeningen ----------
  // soort bepaalt het tempo: kracht = rustig zakken en vlotter omhoog, trek = vlot trekken en rustig terug,
  // sprong = kort en veerkrachtig, houd = vasthouden, rond = een rij houdingen achter elkaar.
  var STAAN = { voetN: [102, VLOER], voetV: [97, VLOER] }, HEUP = { h: [7, -5] };
  // zwemtrek: de elleboog blijft hoog en wijst naar buiten, de hand gaat onder het lijf door naar de heup; punten vanaf de schouder
  function zwemarm(elleboog, hand) {
    return { heup: [82, 76], romp: 70, hoofd: 2, voetN: [102, VLOER], voetV: [97, VLOER], elleboogN: { s: elleboog }, handN: { s: hand }, elleboogV: { s: elleboog }, handV: { s: hand } }; }
  var ZIJ = { heupAs: [0, 7, 0], schouderAs: [0, 14, 0] }; // op de zij: de R-kant ligt boven
  var OP_RUG = { heup: [112, 121], romp: -90, teenN: [3, -8], teenV: [3, -8], handN: { arm: [-88, 42] }, handV: { arm: [-92, 42] }, voetN: [140, 92], voetV: [138, 92] };
  var OP_HANDEN = { heup: [86, 97], romp: 80, hoofd: 4, teenN: [-7, 3], teenV: [-7, 3], handN: { arm: [90.5, 39.3] }, handV: { arm: [93, 39.3] }, voetN: [58, 127], voetV: [56, 127] };
  var OEFENINGEN = {
    // sprongen
    'Enkelsprongen': { teken: zijaanzicht, soort: 'sprong',
      houdingen: [met(STAAN, { heup: [100, 73], romp: 3, voetN: [100, 128], voetV: [96, 128], teenN: [9, 2], teenV: [9, 2], handN: HEUP, handV: HEUP }),
        { heup: [100, 57], romp: 3, voetN: [100, 114], voetV: [96, 114], teenN: [7, 6], teenV: [7, 6], handN: HEUP, handV: HEUP }] },
    'Squatsprong': { teken: zijaanzicht, soort: 'sprong', tijden: [[0.34, 'power2.out'], [0.38, 'power2.in']], wacht: 0.3,
      houdingen: [met(STAAN, { heup: [86, 98], romp: 24, handN: { s: [-10, 30] }, handV: { s: [-10, 30] } }),
        { heup: [101, 52], romp: 2, voetN: [102, 110], voetV: [97, 110], teenN: [7, 6], teenV: [7, 6], handN: { s: [10, 30] }, handV: { s: [10, 30] } }] },
    'Sprong op een verhoging': { teken: zijaanzicht, soort: 'rond', vast: blok(118, 100, 46, 33),
      tijden: [[0.3, 'power2.out'], [0.3, 'power2.in'], [0.5, 'power1.inOut'], [0.6, 'power1.inOut'], [0.5, 'power1.inOut'], [0.45, 'power1.inOut']],
      wacht: [0, 0.15, 0.35, 0, 0.3, 0.25], // pauze na elke stap; in de lucht en halverwege het afstappen geen pauze
      houdingen: (function () {
        var beneden = { voetN: [98, VLOER], voetV: [93, VLOER] }, opBlok = { voetN: [128, 100], voetV: [123, 100] };
        var zak = met(beneden, { heup: [90, 88], romp: 22, handN: { s: [-10, 30] }, handV: { s: [-10, 30] } });
        var lucht = { heup: [112, 58], romp: 8, voetN: [120, 92], voetV: [115, 92], teenN: [8, 3], teenV: [8, 3], handN: { s: [12, 26] }, handV: { s: [12, 26] } };
        var land = met(opBlok, { heup: [118, 66], romp: 14, handN: { s: [8, 32] }, handV: { s: [8, 32] } });
        var staOp = met(opBlok, { heup: [126, 45], romp: 3, handN: { s: [2, 41] }, handV: { s: [2, 41] } });
        var stapAf = { heup: [110, 75], romp: 16, voetN: [128, 100], voetV: [93, VLOER], teenV: [8, 1], handN: { s: [4, 39] }, handV: { s: [4, 39] } };
        var sta = met(beneden, { heup: [96, 73], romp: 3, handN: { s: [2, 41] }, handV: { s: [2, 41] } });
        return [zak, lucht, land, staOp, stapAf, sta];
      })() },
    // kniebuiging
    'Goblet squat': { teken: zijaanzicht, soort: 'kracht', spul: halter,
      houdingen: [met(STAAN, { heup: [100, 73], romp: 3, handN: { s: [9, 13] }, handV: { s: [9, 13] } }),
        met(STAAN, { heup: [84, 103], romp: 24, handN: { s: [9, 13] }, handV: { s: [9, 13] } })] },
    'Squat met stang': { teken: zijaanzicht, soort: 'kracht', elleboog: [-1, -1], spulAchter: gewichtOp('schouder', -5, -2, 8),
      houdingen: [met(STAAN, { heup: [100, 73], romp: 4, handN: { s: [-4, 2] }, handV: { s: [-4, 2] } }),
        met(STAAN, { heup: [87, 95], romp: 30, handN: { s: [-4, 2] }, handV: { s: [-4, 2] } })] },
    'Leg press': { teken: zijaanzicht, soort: 'kracht', vloer: false,
      vast: function (g) { vloerlijn(g); var p = el('polyline', { class: 'ding-lijn dik', fill: 'none', points: '42,72 64,118 92,118' }); g.appendChild(p); g.appendChild(el('line', { class: 'ding-lijn', x1: 70, x2: 70, y1: 120, y2: VLOER + 3 })); },
      spul: function (g) { var l = el('line', { class: 'spul' }); g.appendChild(l); return function (j) { var p = j.voetN; l.setAttribute('x1', (p[0] + 12).toFixed(1)); l.setAttribute('y1', (p[1] - 20).toFixed(1)); l.setAttribute('x2', (p[0] + 1).toFixed(1)); l.setAttribute('y2', (p[1] + 12).toFixed(1)); }; },
      houdingen: [{ heup: [72, 108], romp: -32, hoofd: 14, voetN: [122, 82], voetV: [120, 84], teenN: [4, -9], teenV: [4, -9], handN: { h: [6, 4] }, handV: { h: [6, 4] } },
        { heup: [72, 108], romp: -32, hoofd: 14, voetN: [104, 92], voetV: [102, 94], teenN: [4, -9], teenV: [4, -9], handN: { h: [6, 4] }, handV: { h: [6, 4] } }] },
    'Squat met band om de knieën': { teken: zijaanzicht, soort: 'kracht', spul: bandOmKnie,
      houdingen: [met(STAAN, { heup: [100, 73], romp: 3, handN: { s: [26, 6] }, handV: { s: [26, 6] } }),
        met(STAAN, { heup: [84, 102], romp: 26, handN: { s: [34, 6] }, handV: { s: [34, 6] } })] },
    'Leg press op één been': { teken: zijaanzicht, soort: 'kracht', vloer: false,
      vast: function (g) { vloerlijn(g); var p = el('polyline', { class: 'ding-lijn dik', fill: 'none', points: '42,72 64,118 92,118' }); g.appendChild(p); g.appendChild(el('line', { class: 'ding-lijn', x1: 70, x2: 70, y1: 120, y2: VLOER + 3 })); },
      spul: function (g) { var l = el('line', { class: 'spul' }); g.appendChild(l); return function (j) { var p = j.voetN; l.setAttribute('x1', (p[0] + 12).toFixed(1)); l.setAttribute('y1', (p[1] - 20).toFixed(1)); l.setAttribute('x2', (p[0] + 1).toFixed(1)); l.setAttribute('y2', (p[1] + 12).toFixed(1)); }; },
      houdingen: [{ heup: [72, 108], romp: -32, hoofd: 14, voetN: [122, 82], voetV: [104, 126], teenN: [4, -9], teenV: [9, 2], handN: { h: [6, 4] }, handV: { h: [6, 4] } },
        { heup: [72, 108], romp: -32, hoofd: 14, voetN: [104, 92], voetV: [104, 126], teenN: [4, -9], teenV: [9, 2], handN: { h: [6, 4] }, handV: { h: [6, 4] } }] },
    'Muurzit': { teken: zijaanzicht, soort: 'houd', vast: function (g) { g.appendChild(el('line', { class: 'ding-lijn dik', x1: 66, x2: 66, y1: 30, y2: VLOER + 2 })); },
      houdingen: [{ heup: [78, 100], romp: 0, voetN: [109, VLOER], voetV: [105, VLOER], handN: { h: [17, -5] }, handV: { h: [17, -5] } },
        { heup: [78, 101.5], romp: 0, voetN: [109, VLOER], voetV: [105, VLOER], handN: { h: [17, -5] }, handV: { h: [17, -5] } }] },
    // heupscharnier
    'Roemeense deadlift': { teken: zijaanzicht, soort: 'kracht', spul: gewichtInHand,
      houdingen: [met(STAAN, { heup: [100, 73], romp: 3, handN: { s: [2, 41.7] }, handV: { s: [2, 41.7] } }),
        met(STAAN, { heup: [90, 76], romp: 68, handN: { s: [1, 41.7] }, handV: { s: [1, 41.7] } })] },
    'Deadlift op één been': { teken: zijaanzicht, soort: 'kracht', spul: gewichtInHand,
      houdingen: [{ heup: [100, 73], romp: 3, voetN: [101, VLOER], voetV: { been: [94, 55] }, teenV: [8, 2], handN: { s: [2, 41.7] }, handV: { s: [2, 41.7] } },
        { heup: [96, 76], romp: 76, voetN: [101, VLOER], voetV: { been: [166, 58] }, teenV: [-3, 8], handN: { s: [1, 41.7] }, handV: { s: [1, 41.7] } }] },
    // één been
    'Split squat': { teken: zijaanzicht, soort: 'kracht',
      houdingen: [{ heup: [95, 78], romp: 2, voetN: [118, VLOER], voetV: [64, 126], teenV: [4, 4], handN: HEUP, handV: HEUP },
        { heup: [94, 97], romp: 4, voetN: [118, VLOER], voetV: [64, 126], teenV: [4, 4], handN: HEUP, handV: HEUP }] },
    'Opstap': { teken: zijaanzicht, soort: 'kracht', vast: blok(98, 106, 58, 27), tijden: [[1.0, 'power2.out'], [1.3, 'power1.inOut']],
      houdingen: [{ heup: [86, 73], romp: 10, voetN: [114, 106], voetV: [80, VLOER], handN: HEUP, handV: HEUP },
        { heup: [114, 49], romp: 3, voetN: [114, 106], voetV: [106, 100], teenV: [8, 3], handN: HEUP, handV: HEUP }] },
    'Uitvalspas achteruit': { teken: zijaanzicht, soort: 'kracht',
      houdingen: [met(STAAN, { heup: [100, 73], romp: 3, handN: HEUP, handV: HEUP }),
        { heup: [76, 99], romp: 6, voetN: [102, VLOER], voetV: [44, 126], teenV: [4, 4], handN: HEUP, handV: HEUP }] },
    'Afstap van een trede': { teken: zijaanzicht, soort: 'kracht', vast: blok(96, 112, 54, 21), tijden: [[1.5, 'power1.inOut'], [0.95, 'power2.out']],
      houdingen: [{ heup: [142, 55], romp: 3, voetN: [142, 112], voetV: [152, 106], teenV: [8, 2], handN: HEUP, handV: HEUP },
        { heup: [138, 74], romp: 14, voetN: [142, 112], voetV: [160, 128], teenV: [8, 1], handN: HEUP, handV: HEUP }] },
    'Bulgaarse split squat': { teken: zijaanzicht, soort: 'kracht', vast: bank(26, 100, 50),
      houdingen: [{ heup: [98, 77], romp: 4, voetN: [118, VLOER], voetV: [62, 97], teenV: [-7, 2], handN: HEUP, handV: HEUP },
        { heup: [92, 96], romp: 12, voetN: [118, VLOER], voetV: [62, 97], teenV: [-7, 2], handN: HEUP, handV: HEUP }] },
    // kuit
    'Kuitheffen op één been': { teken: zijaanzicht, soort: 'kracht', knie: [-1, 1], tijden: [[0.8, 'power2.out'], [1.4, 'power1.inOut']],
      vast: function (g) { blok(104, 124, 54, 9)(g); g.appendChild(el('line', { class: 'ding-lijn', x1: 126, x2: 126, y1: 30, y2: 124 })); },
      // het vrije been hangt gebogen achter het standbeen: de knie wijst omlaag en iets naar voren, de voet is achter opgetild
      houdingen: [{ heup: [99, 69], romp: 2, voetN: [98, 127], teenN: [12, -3], knieV: [103, 98], voetV: [80, 114], teenV: [-3, 8], handN: [124, 52], handV: [124, 52] },
        { heup: [101, 57], romp: 2, voetN: [100, 115], teenN: [10, 9], knieV: [105, 86], voetV: [82, 102], teenV: [-3, 8], handN: [124, 52], handV: [124, 52] }] },
    'Kuitheffen zittend': { teken: zijaanzicht, soort: 'kracht', tijden: [[0.8, 'power2.out'], [1.4, 'power1.inOut']],
      vast: function (g) { bank(48, 100, 50)(g); blok(113, 122, 24, 11)(g); }, spul: gewichtOp('knieN', 0, -9, 6),
      houdingen: [{ heup: [78, 96], romp: 3, voetN: [108, 125], voetV: [105, 125], teenN: [11, -3], teenV: [11, -3], handN: { h: [27, -9] }, handV: { h: [27, -9] } },
        { heup: [78, 96], romp: 3, voetN: [110, 113], voetV: [107, 113], teenN: [9, 9], teenV: [9, 9], handN: { h: [27, -20] }, handV: { h: [27, -20] } }] },
    // romp
    'Plank': { teken: zijaanzicht, soort: 'houd', spul: rechteLijn,
      houdingen: [{ heup: [100.5, 110.5], romp: 78, voetN: [44, 123], voetV: [44, 123], teenN: [2, 7], teenV: [2, 7], handN: [154, 127], handV: [154, 127] },
        { heup: [100.5, 112], romp: 79, voetN: [44, 123], voetV: [44, 123], teenN: [2, 7], teenV: [2, 7], handN: [154, 127], handV: [154, 127] }] },
    'Bird dog': { teken: zijaanzicht, soort: 'rond', wacht: 0.5,
      houdingen: [OP_HANDEN, met(OP_HANDEN, { handN: { arm: [-4, 42] }, voetV: [29, 96], teenV: [-3, 8] }), OP_HANDEN, met(OP_HANDEN, { handV: { arm: [-4, 42] }, voetN: [29, 96], teenN: [-3, 8] })] },
    'Dead bug': { teken: zijaanzicht, soort: 'rond', elleboog: [-1, -1], wacht: 0.4,
      houdingen: [OP_RUG, met(OP_RUG, { handN: { arm: [-171, 42] }, voetV: [167, 115] }), OP_RUG, met(OP_RUG, { handV: { arm: [-171, 42] }, voetN: [167, 115] })] },
    'Superman': { teken: zijaanzicht, soort: 'trek', elleboog: [-1, -1], wacht: 0.6,
      houdingen: [{ heup: [108, 123], romp: -90, hoofd: 2, voetN: [165.6, 125], voetV: [165.6, 125], teenN: [3, 6], teenV: [3, 6], handN: [30, 124], handV: [30, 124] },
        { heup: [108, 123], romp: -84, hoofd: 14, voetN: [164.5, 111.5], voetV: [164.5, 111.5], teenN: [4, 5], teenV: [4, 5], handN: [32, 104], handV: [32, 104] }] },
    'Benen heffen liggend': { teken: zijaanzicht, soort: 'kracht', elleboog: [-1, -1], tijden: [[1.5, 'power1.inOut'], [1.0, 'power2.out']],
      houdingen: [{ heup: [100, 122], romp: -90, voetN: { been: [-82, 58] }, voetV: { been: [-85, 58] }, teenN: [-8, -2], teenV: [-8, -2], handN: [105, 127], handV: [103, 127] },
        { heup: [100, 122], romp: -90, voetN: { been: [-10, 58] }, voetV: { been: [-8, 58] }, teenN: [3, -8], teenV: [3, -8], handN: [105, 127], handV: [103, 127] }] },
    'Holle houding': { teken: zijaanzicht, soort: 'houd', elleboog: [-1, -1],
      houdingen: [{ heup: [104, 124], romp: -76, hoofd: 12, voetN: [158, 105], voetV: [156, 107], teenN: [4, -7], teenV: [4, -7], handN: [30, 103], handV: [32, 105] },
        { heup: [104, 124], romp: -74, hoofd: 12, voetN: [158, 102], voetV: [156, 104], teenN: [4, -7], teenV: [4, -7], handN: [30, 100], handV: [32, 102] }] },
    'Bergbeklimmer': { teken: zijaanzicht, soort: 'rond', tijden: [[0.42, 'power1.inOut']], wacht: 0.04,
      houdingen: [{ heup: [96.5, 102], romp: 70, voetN: [90, 121], voetV: [42, 122], teenN: [3, 8], teenV: [2, 8], handN: [122, VLOER], handV: [122, VLOER] },
        { heup: [96.5, 102], romp: 70, voetN: [42, 122], voetV: [90, 121], teenN: [2, 8], teenV: [3, 8], handN: [122, VLOER], handV: [122, VLOER] }] },
    // heup en zij
    'Zijplank': { teken: zijaanzicht, soort: 'kracht', spul: rechteLijn, elleboog: [1, -1], knie: [1, 1], tijden: [[1.0, 'power2.out'], [1.2, 'power1.inOut']], wacht: 0.6,
      houdingen: [{ heup: [102, 123], romp: 62, voetN: [45, 128], voetV: [45, 124], teenN: [3, -7], teenV: [3, -7], handN: [156, 127], handV: { s: [-6, -40] } },
        { heup: [101.5, 115], romp: 76, voetN: [45, 128], voetV: [45, 124], teenN: [3, -7], teenV: [3, -7], handN: [156, 127], handV: { s: [-6, -40] } }] },
    // op de zij, schuin van boven bekeken (net als de schelp): beide benen gestrekt, alleen het bovenste been gaat omhoog en het bekken blijft stil
    'Zijwaarts been heffen': { teken: ruimtefiguur, soort: 'kracht', boven: 28, schaal: 1.1, midden: [105, 118], ver: ['beenL', 'armL'], vast: matje(-74, 66, -20, 34),
      volgorde: ['armL', 'beenL', 'romp', 'kop', 'beenR', 'armR'], tijden: [[0.9, 'power2.out'], [1.3, 'power1.inOut']],
      houdingen: [[57, 14], [47, 51]].map(function (voet) {
        return met(ZIJ, { heup: [0, 12, 0], schouder: [-36, 18, 0], hoofd: [-54, 14, 2], voet: { L: [57, 5, 0], R: [voet[0], voet[1], 0] }, teen: { L: [1, 0, 8], R: [1, 0, 8] },
          knie: { L: [0, 0, 1], R: [0, 0, 1] }, hand: { L: [-68, 4, 4], R: [-20, 3, 22] }, elleboog: { L: [0, 0, 1], R: [0.2, 0.6, 1] } });
      }) },
    'Kopenhagen-plank': { teken: ruimtefiguur, soort: 'kracht', boven: 16, schaal: 1.12, midden: [98, 124], ver: ['beenL'], tijden: [[1.0, 'power2.out'], [1.2, 'power1.inOut']], wacht: [1.3, 0.3],
      vast: function (g, scherm) { matje(-74, 74, -26, 30)(g, scherm); bankRuimte(g, scherm, -70, -40, 15, 34); },
      houdingen: [met(ZIJ, { schouder: [40, 39, 0], heup: [9, 21, 0], hoofd: [59, 42, 2], voet: { L: [-46, 5, 0], R: [-48, 38, 0] }, teen: { L: [-1, 0, 8], R: [-1, 0, 8] }, knie: { L: [0, 0, 1], R: [0, 0, 1] },
          hand: { L: [50, 4, 19], R: [12, 31, 5] }, elleboog: { L: [0, -1, -0.2], R: [0, 1, 0.3] } }),
        met(ZIJ, { schouder: [44, 40, 0], heup: [8, 38, 0], hoofd: [63, 41, 2], voet: { L: [-47, 25, 0], R: [-48, 38, 0] }, teen: { L: [-1, 0, 8], R: [-1, 0, 8] }, knie: { L: [0, 0, 1], R: [0, 0, 1] },
          hand: { L: [50, 4, 19], R: [11, 48, 5] }, elleboog: { L: [0, -1, -0.2], R: [0, 1, 0.3] } })] },
    'Schelp': { teken: ruimtefiguur, soort: 'trek', boven: 28, schaal: 1.25, midden: [106, 112], ver: ['beenL', 'armL'], vast: matje(-72, 62, -20, 34), volgorde: ['armL', 'beenL', 'romp', 'kop', 'beenR', 'armR'],
      houdingen: [0, 1].map(function (open) { // de voeten blijven op elkaar, alleen de bovenste knie draait open; heupen en lijf blijven stil
        return met(ZIJ, { heup: [0, 12, 0], schouder: [-36, 18, 0], hoofd: [-54, 14, 2], voet: { L: [40, 5, 0], R: [40, 12, 0] }, teen: { L: [5, 0, 7], R: [5, 0, 7] },
          knie: { L: [0, 0, 1], R: open ? [0, 1, 0.3] : [0, 0, 1] }, hand: { L: [-68, 4, 4], R: [-20, 3, 22] }, elleboog: { L: [0, 0, 1], R: [0.2, 0.6, 1] } });
      }) },
    // schuin naar voren, met de voeten steeds breed; daarna net zo terug
    'Monsterloop met band': { teken: staandVanVoren, soort: 'rond', vast: loopbaan, tijden: [[0.32, 'power1.in'], [0.32, 'power1.out']], wacht: [0, 0.12],
      houdingen: stappenreeks({ L: [-19, 0, -62], R: [19, 0, -62] },
        [['R', 22, -40], ['L', -22, -18], ['R', 22, 4], ['L', -19, 4], ['R', 22, -18], ['L', -22, -40], ['R', 19, -62], ['L', -19, -62]], 7) },
    // opzij: de voorste voet stapt uit, de andere sluit half aan zodat de band strak blijft; twee stappen heen en twee terug
    'Zijwaarts lopen met band': { teken: staandVanVoren, soort: 'rond', vast: loopvloer, tijden: [[0.3, 'power1.in'], [0.3, 'power1.out']], wacht: [0, 0.1],
      houdingen: stappenreeks({ L: [-45, 0, 0], R: [-21, 0, 0] },
        [['R', 0, 0], ['L', -23, 0], ['R', 22, 0], ['L', -1, 0], ['L', -23, 0], ['R', 0, 0], ['L', -45, 0], ['R', -21, 0]]) },
    'Been naar achteren met band': { teken: zijaanzicht, soort: 'trek', spul: bandTussenVoeten, vast: steun(140),
      houdingen: [{ heup: [100, 73], romp: 6, voetN: [102, VLOER], voetV: { been: [94, 55] }, teenV: [8, 2], handN: [138, 60], handV: [138, 60] },
        { heup: [100, 73], romp: 12, voetN: [102, VLOER], voetV: { been: [131, 57] }, teenV: [6, 6], handN: [138, 60], handV: [138, 60] }] },
    'Knie heffen met band': { teken: zijaanzicht, soort: 'trek', spul: bandTussenVoeten, vast: steun(140), elleboog: [-1, 1],
      houdingen: [{ heup: [98, 73], romp: 2, voetN: [101, 128], voetV: [96, VLOER], teenN: [9, 2], handN: HEUP, handV: [138, 52] },
        { heup: [98, 73], romp: 2, voetN: [124, 101], voetV: [96, VLOER], teenN: [8, 4], handN: HEUP, handV: [138, 52] }] },
    // trekken
    'Lat pulldown': { teken: vooraanzicht, soort: 'trek', houdingen: [{ stang: 24 }, { stang: 61 }] },
    'Optrekken': { teken: vooraanzicht, soort: 'trek', hangen: true, houdingen: [{ stang: 4, uit: 28, til: -19 }, { stang: 4, uit: 28, til: -47 }] },
    'Lat pulldown met band': { teken: vooraanzicht, soort: 'trek', band: true, houdingen: [{ stang: 24, uit: 20 }, { stang: 62, uit: 36 }] },
    'Pulldown met gestrekte armen': { teken: zijaanzicht, soort: 'trek', spul: kabelNaar(168, -14),
      houdingen: [met(STAAN, { heup: [94, 74], romp: 16, handN: { arm: [-23, 42] }, handV: { arm: [-23, 42] } }),
        met(STAAN, { heup: [94, 74], romp: 12, handN: { arm: [82, 42] }, handV: { arm: [82, 42] } })] },
    'Zwemtrek met band': { teken: zijaanzicht, soort: 'rond', spul: kabelNaar(198, 60), tijden: [[0.5, 'power1.in'], [0.4, 'none'], [0.5, 'power2.out'], [0.75, 'power1.in'], [0.75, 'power1.out']], wacht: [0, 0, 0.35, 0, 0.35],
      houdingen: [zwemarm([21.9, 0], [41.5, 1]), zwemarm([21, 5], [19, 25]), zwemarm([6, 15], [-3, 32]), zwemarm([-19, 4], [-37, 12]), zwemarm([5, 20], [7, 39])] },
    // roeien
    'Roeien met dumbbell': { teken: zijaanzicht, soort: 'trek', spul: gewichtInHand, vast: bank(40, 102, 84),
      houdingen: [{ heup: [70, 72], romp: 80, voetN: [80, VLOER], voetV: [48, 98], teenV: [-8, 2], handN: [112, 104], handV: [106, 100] },
        { heup: [70, 72], romp: 80, voetN: [80, VLOER], voetV: [48, 98], teenV: [-8, 2], handN: [96, 80], handV: [106, 100] }] },
    'Zittend roeien': { teken: zijaanzicht, soort: 'trek', elleboog: [1, 1], spul: kabelNaar(190, 92),
      vast: function (g) { bank(46, 113, 50)(g); g.appendChild(el('line', { class: 'ding-lijn dik', x1: 134, x2: 140, y1: 100, y2: VLOER + 2 })); },
      houdingen: [{ heup: [72, 109], romp: 10, voetN: [128, 114], voetV: [126, 116], teenN: [3, -9], teenV: [3, -9], handN: [116, 90], handV: [116, 90] },
        { heup: [72, 109], romp: -6, voetN: [128, 114], voetV: [126, 116], teenN: [3, -9], teenV: [3, -9], handN: [82, 94], handV: [82, 94] }] },
    'Roeien met band': { teken: zijaanzicht, soort: 'trek', spul: kabelNaar(198, 56),
      houdingen: [{ heup: [92, 73], romp: 2, voetN: [100, VLOER], voetV: [86, VLOER], handN: [132, 54], handV: [132, 54] },
        { heup: [92, 73], romp: -2, voetN: [100, VLOER], voetV: [86, VLOER], handN: [100, 62], handV: [100, 62] }] },
    // duwen
    'Push-up': { teken: zijaanzicht, soort: 'kracht', spul: rechteLijn,
      houdingen: [{ heup: [96.5, 102], romp: 70, voetN: [42, 122], voetV: [42, 122], teenN: [2, 8], teenV: [2, 8], handN: [122, VLOER], handV: [122, VLOER] },
        { heup: [100, 120.5], romp: 89, voetN: [42, 122], voetV: [42, 122], teenN: [2, 8], teenV: [2, 8], handN: [122, VLOER], handV: [122, VLOER] }] },
    'Drukken boven je hoofd': { teken: zijaanzicht, soort: 'trek', spul: gewichtInHand,
      houdingen: [met(STAAN, { heup: [100, 73], romp: 2, handN: { s: [7, -3] }, handV: { s: [7, -3] } }),
        met(STAAN, { heup: [100, 73], romp: 2, handN: { s: [2, -41.5] }, handV: { s: [2, -41.5] } })] },
    'Borstpers met band': { teken: zijaanzicht, soort: 'trek', spulTussen: kabelNaar(2, 54),
      houdingen: [{ heup: [94, 77], romp: 6, voetN: [116, VLOER], voetV: [72, 126], teenV: [5, 4], elleboogN: { s: [-14, 15] }, elleboogV: { s: [-14, 15] }, handN: { s: [6, 13] }, handV: { s: [6, 13] } },
        { heup: [95, 77], romp: 8, voetN: [116, VLOER], voetV: [72, 126], teenV: [5, 4], elleboogN: { s: [21, 6] }, elleboogV: { s: [21, 6] }, handN: { s: [40.5, 9] }, handV: { s: [40.5, 9] } }] },
    // bil
    'Hip thrust': { teken: zijaanzicht, soort: 'trek', elleboog: [-1, -1], vast: blok(28, 108, 38, 25), spul: gewichtOp('heup', 2, -10, 6),
      houdingen: [{ heup: [88, 121], romp: -56, hoofd: 30, voetN: [124, VLOER], voetV: [120, VLOER], handN: { h: [4, -9] }, handV: { h: [4, -9] } },
        { heup: [94, 102], romp: -90, hoofd: 40, voetN: [124, VLOER], voetV: [120, VLOER], handN: { h: [4, -9] }, handV: { h: [4, -9] } }] },
    'Brug op één been': { teken: zijaanzicht, soort: 'trek', elleboog: [-1, -1],
      houdingen: [{ heup: [104, 122], romp: -90, hoofd: 0, voetN: [132, VLOER], voetV: [148, 86], teenV: [4, -8], handN: [110, 128], handV: [108, 128] },
        { heup: [101, 104], romp: -118, hoofd: 28, voetN: [132, VLOER], voetV: [151, 78], teenV: [4, -8], handN: [110, 128], handV: [108, 128] }] },
    'Brug met band': { teken: zijaanzicht, soort: 'trek', elleboog: [-1, -1], spul: bandOmKnie,
      houdingen: [{ heup: [104, 122], romp: -90, hoofd: 0, voetN: [132, VLOER], voetV: [128, VLOER], handN: [110, 128], handV: [108, 128] },
        { heup: [101, 104], romp: -118, hoofd: 28, voetN: [132, VLOER], voetV: [128, VLOER], handN: [110, 128], handV: [108, 128] }] },
    'Hamstringcurl op een handdoek': { teken: zijaanzicht, soort: 'kracht', elleboog: [-1, -1], spulAchter: doekOnderHiel, tijden: [[1.4, 'power1.inOut'], [1.0, 'power2.out']],
      houdingen: [{ heup: [100, 106], romp: -115, hoofd: 25, voetN: [128, 127], voetV: [126, 127], teenN: [3, -8], teenV: [3, -8], handN: [108, 128], handV: [106, 128] },
        { heup: [102, 114], romp: -103, hoofd: 13, voetN: [156, 127], voetV: [154, 127], teenN: [3, -8], teenV: [3, -8], handN: [108, 128], handV: [106, 128] }] },
    // romp die niet meedraait
    'Pallof press': { teken: ruimtefiguur, soort: 'trek', draai: 52, boven: 27, staand: true, midden: [74, 113], wacht: [0.9, 0.3],
      vast: function (g, scherm) { matje(-24, 84, -18, 44)(g, scherm); var a = scherm([80, 0, 24]), b = scherm([80, 102, 24]); g.appendChild(el('line', { class: 'ding-lijn dik', x1: a[0], y1: a[1], x2: b[0], y2: b[1] })); },
      spul: function (g, scherm) { var l = el('line', { class: 'spul-dun dikker' }), a = scherm([80, 85, 24]); l.setAttribute('x1', a[0]); l.setAttribute('y1', a[1]); g.appendChild(l); var c = bol(g, 'spul-vol', 4.5); bol(g, 'spul-vol', 3.5)(a);
        return function (j) { var p = scherm(plus(j.L.hand, j.R.hand, 1).map(function (x) { return x / 2; })); l.setAttribute('x2', p[0].toFixed(1)); l.setAttribute('y2', p[1].toFixed(1)); c(p); }; },
      houdingen: [15, 41].map(function (ver) {
        return { heup: [0, 60, 0], heupAs: [7, 0, 0], schouder: [0, 95, 3], schouderAs: [14, 0, 0], hoofd: [0, 112, 4], voet: { L: [-13, 4, 2], R: [13, 4, 2] }, teen: { L: [-2, -1, 9], R: [2, -1, 9] }, knie: { L: [-0.2, 0, 1], R: [0.2, 0, 1] },
          hand: { L: [-1.5, 85, ver], R: [1.5, 85, ver] }, elleboog: { L: [-0.8, -1, 0], R: [0.8, -1, 0] } };
      }) },
    // schouder
    'Naar buiten draaien met band': { teken: bovenaanzicht, soort: 'draaien', anker: 92, ankerX: 188, houdingen: [{ hoek: 55 }, { hoek: 150 }] },
    'Face pull': { teken: bovenaanzicht, soort: 'facepull', houdingen: [{ t: 0 }, { t: 1 }] },
    'Band uit elkaar trekken': { teken: bovenaanzicht, soort: 'spreiden', houdingen: [{ wijd: 0 }, { wijd: 1 }] },
    'Y heffen': { teken: zijaanzicht, soort: 'trek', elleboog: [-1, -1], spul: gewichtInHand,
      houdingen: [{ heup: [112, 122], romp: -90, hoofd: 2, voetN: [169.6, 124], voetV: [169.6, 124], teenN: [3, 6], teenV: [3, 6], handN: [37, 122], handV: [37, 122] },
        { heup: [112, 122], romp: -90, hoofd: 12, voetN: [169.6, 124], voetV: [169.6, 124], teenN: [3, 6], teenV: [3, 6], handN: [40, 101], handV: [40, 101] }] }
  };

  // ---------- tempo ----------
  var TREK = { tijden: [[0.95, 'power2.out'], [1.3, 'power1.inOut']], wacht: 0.25 };
  var TEMPO = {
    kracht: { tijden: [[1.3, 'power1.inOut'], [0.95, 'power2.out']], wacht: 0.25 },
    trek: TREK, spreiden: TREK, draaien: TREK, facepull: TREK,
    sprong: { tijden: [[0.24, 'power2.out'], [0.26, 'power2.in']], wacht: 0.06 },
    houd: { tijden: [[1.7, 'sine.inOut'], [1.7, 'sine.inOut']], wacht: 0 },
    rond: { tijden: [[1.0, 'power2.inOut']], wacht: 0.3 }
  };
  function tempoVan(o) { var t = TEMPO[o.soort] || TEMPO.kracht; return { tijden: o.tijden || t.tijden, wacht: o.wacht != null ? o.wacht : t.wacht }; }
  /* Houding op stand p: 0 = eerste houding, 1 = tweede, enzovoort; na de laatste terug naar de eerste. */
  function houdingOp(o, p) {
    var hs = o.houdingen, n = hs.length, i = Math.floor(p) % n;
    return meng(hs[i], hs[(i + 1) % n], p - Math.floor(p));
  }

  // ---------- afspelen ----------
  var lopend = [], rustig = false;
  function werkBij(a) { if (a.speelt && a.zichtbaar && !rustig) a.lijn.play(); else a.lijn.pause(); }
  var kijker = root.IntersectionObserver ? new root.IntersectionObserver(function (lijst) {
    lijst.forEach(function (e) { lopend.forEach(function (a) { if (a.svg === e.target) { a.zichtbaar = e.isIntersecting; if (!a.eigenKeuze) werkBij(a); else if (!a.zichtbaar) a.lijn.pause(); else if (a.speelt) a.lijn.play(); } }); });
  }) : null;
  if (gsap) {
    // wie in het systeem minder beweging heeft ingesteld, ziet stilstaande beelden tot hij zelf op afspelen tikt
    gsap.matchMedia().add('(prefers-reduced-motion: reduce)', function () {
      rustig = true; lopend.forEach(function (a) { a.speelt = false; a.lijn.pause(); a.label(); });
      return function () { rustig = false; lopend.forEach(function (a) { a.speelt = true; a.eigenKeuze = false; werkBij(a); a.label(); }); };
    });
  }

  /* Maak de animatie van één oefening. Geeft een knop terug: tikken zet hem stil of weer aan. */
  function maak(naam) {
    var o = OEFENINGEN[naam];
    if (!o || !gsap) return null;
    var svg = el('svg', { viewBox: VLAK, class: 'figuur', 'aria-hidden': 'true', focusable: 'false' });
    var zet = o.teken(o, svg), stand = { p: 0 }, t = tempoVan(o), n = o.houdingen.length;
    var lijn = gsap.timeline({ repeat: -1, paused: true, onUpdate: function () { zet(houdingOp(o, stand.p)); } });
    var pauze = function (k) { return Array.isArray(t.wacht) ? t.wacht[k % t.wacht.length] : t.wacht; }; // de pauze na stap k
    for (var i = 0; i < n; i++) {
      var deel = t.tijden[i % t.tijden.length];
      lijn.to(stand, { p: i + 1, duration: deel[0], ease: deel[1] }, i === 0 ? 0 : '+=' + pauze(i - 1));
    }
    lijn.to({}, { duration: pauze(n - 1) });
    var knop = document.createElement('button'), label = document.createElement('span');
    knop.type = 'button'; knop.className = 'figuurknop'; label.className = 'figuurlabel';
    var a = { o: o, svg: svg, lijn: lijn, speelt: !rustig, zichtbaar: !kijker, eigenKeuze: false };
    a.label = function () {
      knop.setAttribute('aria-label', (a.speelt ? 'Zet de animatie van ' : 'Speel de animatie van ') + naam + (a.speelt ? ' stil' : ' af'));
      label.textContent = a.speelt ? 'Tik om stil te zetten' : 'Tik om af te spelen'; knop.classList.toggle('stil', !a.speelt);
    };
    zet(houdingOp(o, rustig ? 1 : 0));
    lopend.push(a);
    if (kijker) kijker.observe(svg);
    knop.addEventListener('click', function () { a.speelt = !a.speelt; a.eigenKeuze = true; if (a.speelt) lijn.play(); else lijn.pause(); a.label(); });
    knop.appendChild(svg); knop.appendChild(label); a.label(); werkBij(a);
    return knop;
  }
  /* Voor het nakijken: een stilstaand beeld op een deel (0 tot 1) van de beweging. */
  function stilstaand(naam, deel) {
    var o = OEFENINGEN[naam], svg = el('svg', { viewBox: VLAK, class: 'figuur' }), n = o.houdingen.length;
    o.teken(o, svg)(houdingOp(o, Math.min(deel * (n === 2 ? 1 : n), n - 0.001)));
    return svg;
  }

  /* Animaties van figuren die uit de pagina zijn gehaald stoppen en vergeten. */
  function ruimOp() {
    lopend = lopend.filter(function (a) {
      if (a.svg.isConnected) return true;
      a.lijn.kill(); if (kijker) kijker.unobserve(a.svg);
      return false;
    });
  }

  root.Oefening = { _rek: function (naam, p) { var o = OEFENINGEN[naam]; return o.teken === ruimtefiguur ? ruimteLichaam(houdingOp(o, p)).tekort : null; }, ruimOp: ruimOp, maak: maak, stilstaand: stilstaand, _meet: function (naam, p) { var o = OEFENINGEN[naam]; if (o.teken !== zijaanzicht) return null; var h = houdingOp(o, p), j = lichaam(o, h); j.doel = { voetN: punt(h.voetN, j.schouder, j.heup), voetV: punt(h.voetV, j.schouder, j.heup), handN: punt(h.handN, j.schouder, j.heup), handV: punt(h.handV, j.schouder, j.heup) }; j.n = o.houdingen.length; return j; }, namen: Object.keys(OEFENINGEN), heeft: function (n) { return !!OEFENINGEN[n]; } };
})(window);
