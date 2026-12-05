/* Meal app behavior. All words and numbers come from content.js. */
(function () {
  'use strict';
  var C = window.CONTENT;
  var appEl = document.getElementById('app');

  var KEEP_DAYS = 30;
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];


  /* ---------- small helpers ---------- */
  function h(tag, props) {
    var e = document.createElement(tag);
    props = props || {};
    Object.keys(props).forEach(function (k) {
      var v = props[k];
      if (k === 'class') e.className = v;
      else if (k.indexOf('on') === 0) e[k] = v;
      else if (v !== false && v != null) e.setAttribute(k, v);
    });
    var kids = Array.prototype.slice.call(arguments, 2);
    (function add(list) {
      list.forEach(function (c) {
        if (c == null || c === false) return;
        if (Array.isArray(c)) { add(c); return; }
        e.appendChild(c.nodeType ? c : document.createTextNode(String(c)));
      });
    })(kids);
    return e;
  }
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignore */ } }
  };

  /* ---------- the look: same themes as the workout app ---------- */
  var THEMES = [{ t: 'Match phone', v: 'match' }, { t: 'Soft glow', v: 'glow' }, { t: 'Dark athletic', v: 'dark' }, { t: 'Sunrise', v: 'sun' }];
  var BARCOLOR = { glow: '#9DC3E6', dark: '#0e1117', sun: '#ffe9c9' };
  var themePick = store.get('theme', 'match');
  if (['match', 'glow', 'dark', 'sun'].indexOf(themePick) < 0) themePick = 'match';
  var darkMq = null;
  try { darkMq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null; } catch (e) { darkMq = null; }
  function applyTheme() {
    var t = themePick === 'match' ? ((darkMq && darkMq.matches) ? 'dark' : 'glow') : themePick;
    document.documentElement.setAttribute('data-theme', t);
    try { var m = document.querySelector('meta[name=theme-color]'); if (m) m.setAttribute('content', BARCOLOR[t]); } catch (e) { /* ignore */ }
  }
  applyTheme();
  try { if (darkMq) { if (darkMq.addEventListener) darkMq.addEventListener('change', applyTheme); else if (darkMq.addListener) darkMq.addListener(applyTheme); } } catch (e) { /* ignore */ }

  /* ---------- dates ---------- */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function isoOf(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseIso(s) { var a = s.split('-'); return new Date(+a[0], +a[1] - 1, +a[2]); }
  function shortDate(d, withYear) { return MON[d.getMonth()] + ' ' + d.getDate() + (withYear ? ', ' + d.getFullYear() : ''); }

  /* ---------- shared pieces ---------- */
  function backBtn(fn) { return h('button', { class: 'btn alt back', type: 'button', onclick: fn || renderToday }, 'Back'); }
  function heading(title, purpose) {
    return [h('h1', {}, title), purpose ? h('p', { class: 'purpose' }, purpose) : null];
  }
  function bulletList(items) {
    return h('ul', { class: 'pl-list' }, items.map(function (it) {
      if (typeof it === 'string') return h('li', {}, it);
      return h('li', {}, it.t, it.sub && it.sub.length ? h('ul', {}, it.sub.map(function (s) { return h('li', {}, s); })) : null);
    }));
  }
  /* ---------- His | Her | Both ---------- */
  function getView() { var v = store.get('view', 'both'); return (v === 'his' || v === 'her') ? v : 'both'; }
  function viewSwitch(onChange) {
    var seg = h('div', { class: 'seg viewsw' });
    [['his', 'His'], ['her', 'Her'], ['both', 'Both']].forEach(function (x) {
      var on = getView() === x[0];
      seg.appendChild(h('button', { class: 'btn ' + (on ? 'on' : 'off'), type: 'button', 'aria-pressed': on ? 'true' : 'false',
        onclick: function () { store.set('view', x[0]); onChange(); } }, x[1]));
    });
    return seg;
  }
  function helpLine(text) { return h('p', { class: 'help' }, text); }

  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function clone(x) { return JSON.parse(JSON.stringify(x)); }
  function num(s) {
    var t = String(s == null ? '' : s).replace(',', '.').trim();
    if (t === '') return NaN;
    var n = Number(t); return (isFinite(n) && n >= 0) ? n : NaN;
  }
  function qtyNum(s) {
    var t = String(s || '').trim(), m = t.match(/^(\d+)\s+(\d+)\/(\d+)$/), r;
    if (m) r = +m[1] + (+m[2]) / (+m[3]);
    else if ((m = t.match(/^(\d+)\/(\d+)$/))) r = (+m[1]) / (+m[2]);
    else r = num(t);
    return (isFinite(r) && r > 0) ? r : NaN;
  }
  function fmtQty(q) {
    var w = Math.floor(q + 1e-9), fr = q - w, r = Math.round(fr * 4) / 4, names = { 0.25: '1/4', 0.5: '1/2', 0.75: '3/4' };
    if (Math.abs(fr - r) < 0.01) {
      if (r === 1) { w += 1; r = 0; }
      return (w ? w + (r ? ' ' : '') : '') + (r ? names[r] : (w ? '' : '0'));
    }
    return String(Math.round(q * 100) / 100);
  }
  /* a food = { name, qty, unit, kpu, ppu }: calories and protein are qty x kpu and qty x ppu */
  function fK(f) { return Math.round(f.qty * f.kpu); }
  function fP(f) { return Math.round(f.qty * f.ppu); }
  function fAmt(f, q) {
    q = q == null ? f.qty : q;
    if (f.typed) return q === 1 ? f.amount : Math.round(q * 100) + '% of ' + f.amount;
    if (f.fmt === 'p') return q === 1 ? f.unit : fmtQty(q) + ' × ' + f.unit;
    return fmtQty(q) + ' ' + ((q === 1 || !f.unitPl) ? f.unit : f.unitPl);
  }
  function totalsOf(foods) {
    var k = 0, p = 0; foods.forEach(function (f) { k += fK(f); p += fP(f); }); return { k: k, p: p };
  }

  /* a message box that must be answered: Cancel or Delete */
  function confirmDelete(name, onYes) {
    var ready = false, t = null;
    var cancel = h('button', { class: 'btn alt', type: 'button' }, 'Cancel');
    var del = h('button', { class: 'btn danger', type: 'button' }, 'Delete');
    var ov = h('div', { class: 'modal', role: 'alertdialog', 'aria-modal': 'true', 'aria-label': 'Delete warning' },
      h('div', { class: 'modal-box' },
        h('div', { class: 'warn-sign', 'aria-hidden': 'true' }, '⚠'),
        h('p', { class: 'mmsg' }, h('b', {}, name), ' is about to be deleted.'),
        h('div', { class: 'mbtns' }, cancel, del)));
    function close() { clearTimeout(t); if (ov.parentNode) ov.parentNode.removeChild(ov); }
    cancel.onclick = function () { if (ready) close(); };
    del.onclick = function () { if (ready) { close(); onYes(); } };
    t = setTimeout(function () { ready = true; ov.className = 'modal ready'; }, 500);
    document.body.appendChild(ov);
    cancel.focus();
  }

  function field(label, attrs, kind) {
    var inp = h(kind || 'input', attrs || {});
    return { el: h('label', { class: 'field' }, h('span', { class: 'fl' }, label), inp), input: inp };
  }
  function numField(label) { return field(label, { type: 'text', inputmode: 'decimal', autocomplete: 'off' }); }
  function foodLine(f) {
    return [h('b', {}, f.name), h('span', { class: 'fa' }, fAmt(f)), h('span', { class: 'fn' }, fK(f) + ' kcal · ' + fP(f) + ' g protein')];
  }


  /* ---------- the day: what you ate (saved on this phone only) ---------- */
  var MEALS = [
    { name: 'Breakfast', cls: 'mb', groups: ['Protein (breakfast)', 'Carb', 'Fruit', 'Fat'] },
    { name: 'Lunch', cls: 'ml', groups: ['Protein (lunch and dinner)', 'Carb', 'Vegetables', 'Fat'] },
    { name: 'Dinner', cls: 'md', groups: ['Protein (lunch and dinner)', 'Carb', 'Vegetables', 'Fat'] },
    { name: 'Snacks', cls: 'ms', groups: ['Snacks', 'Fruit'] }
  ];
  var PRO_MEALS = ['Breakfast', 'Lunch', 'Dinner'];
  var openMeal = null, openGroups = {};
  function fmt(n) { return Number(n).toLocaleString('en-US'); }
  function chartGroup(name) { return C.chart.groups.filter(function (g) { return g.name === name; })[0]; }
  function allDays() { var d = store.get('days', {}); return (d && typeof d === 'object' && !Array.isArray(d)) ? d : {}; }
  function listOf(day, who, meal) { return (day[who] && Array.isArray(day[who][meal])) ? day[who][meal] : []; }
  function hasFoods(x) { return ['his', 'her'].some(function (w) { return MEALS.some(function (m) { return listOf(x, w, m.name).length; }); }); }
  function pruneDays(d) {
    var keys = Object.keys(d).filter(function (k) { return d[k] && hasFoods(d[k]); }).sort().reverse(), out = {};
    keys.slice(0, KEEP_DAYS).forEach(function (k) { out[k] = d[k]; });
    return out;
  }
  function getDay(iso) { var d = allDays()[iso]; return d && typeof d === 'object' ? d : { his: {}, her: {} }; }
  function putDay(iso, day) { var d = allDays(); d[iso] = day; store.set('days', pruneDays(d)); }
  function addEntry(iso, who, meal, e) {
    var day = getDay(iso);
    if (!day[who]) day[who] = {};
    if (!Array.isArray(day[who][meal])) day[who][meal] = [];
    day[who][meal].push(e); putDay(iso, day);
  }
  function removeEntry(iso, who, meal, i) {
    var day = getDay(iso);
    if (day[who] && Array.isArray(day[who][meal])) { day[who][meal].splice(i, 1); putDay(iso, day); }
  }
  function sumList(list) { var k = 0, p = 0; list.forEach(function (e) { k += e.k; p += e.p; }); return { k: k, p: p }; }
  function dayCheck(day, who) {
    var N = C.numbers_t[who], T = { k: 0, p: 0 }, msgs = [];
    MEALS.forEach(function (m) {
      var l = listOf(day, who, m.name), s = sumList(l); T.k += s.k; T.p += s.p;
      if (PRO_MEALS.indexOf(m.name) >= 0 && l.length && s.p < C.numbers_t.mealPro) msgs.push(m.name + ' needs at least ' + C.numbers_t.mealPro + ' g of protein (has ' + s.p + ' g).');
    });
    if (T.k > N.cal[1]) msgs.unshift('Over your calorie range by ' + fmt(T.k - N.cal[1]) + ' calories.');
    return { T: T, N: N, msgs: msgs, ok: T.k >= N.cal[0] && T.k <= N.cal[1] && T.p >= N.pro[0] };
  }
  function whoName(who) { return who === 'his' ? 'His' : 'Her'; }
  function totalsBox(day, who) {
    var c = dayCheck(day, who), N = c.N;
    return h('div', { class: 'kv totals' }, h('b', {}, whoName(who) + ' day'),
      h('span', { class: 'k' }, 'Calories:'), ' ' + fmt(c.T.k) + ' (range ' + fmt(N.cal[0]) + '–' + fmt(N.cal[1]) + ')', h('br'),
      h('span', { class: 'k' }, 'Protein:'), ' ' + c.T.p + ' g (at least ' + N.pro[0] + ' g)',
      c.msgs.map(function (m) { return h('p', { class: 'warn-t' }, m); }),
      c.ok && !c.msgs.length ? h('p', { class: 'ok-t' }, 'On target') : null);
  }
  function portionText(x) { return x.t + ' (' + x.k + ' kcal, ' + x.p + ' g)'; }
  function entryOfMeal(m) {
    var t = totalsOf(m.foods);
    return { n: m.name, a: m.foods.map(function (f) { return f.name; }).join(', '), k: t.k, p: t.p };
  }
  function visibleWho(view) { return ['his', 'her'].filter(function (w) { return !((w === 'his' && view === 'her') || (w === 'her' && view === 'his')); }); }

  /* a tap-to-open group of foods inside a meal */
  function groupBox(key, label, buttons) {
    var open = !!openGroups[key], body = h('div', { class: 'grp-body' }, buttons);
    body.hidden = !open;
    var arrow = h('span', { class: 'acc-arrow', 'aria-hidden': 'true' }, open ? '▾' : '▸');
    var head = h('button', { class: 'grp-head', type: 'button', 'aria-expanded': open ? 'true' : 'false' }, h('span', {}, label), arrow);
    head.onclick = function () {
      openGroups[key] = !openGroups[key];
      var o = openGroups[key]; body.hidden = !o; arrow.textContent = o ? '▾' : '▸'; head.setAttribute('aria-expanded', o ? 'true' : 'false');
    };
    return h('div', { class: 'grp' }, head, body);
  }
  /* ---------- the meal flow: search, add, Done, save ---------- */
  var ui = { who: {}, mode: {}, edit: null };
  var usdaLc = null;
  function words(text) { return text.toLowerCase().split(/[^a-z0-9%]+/).filter(Boolean); }
  function hasWords(name, ws) { var n = name.toLowerCase(); return ws.every(function (w) { return n.indexOf(w) >= 0; }); }
  function usdaSearch(ws) {
    var out = [], F = window.FOODS;
    if (!F || !ws.length) return out;
    if (!usdaLc) usdaLc = F.map(function (x) { return x[0].toLowerCase(); });
    for (var i = 0; i < F.length; i++) {
      var ok = true;
      for (var j = 0; j < ws.length; j++) if (usdaLc[i].indexOf(ws[j]) < 0) { ok = false; break; }
      if (ok) out.push(i);
    }
    out.sort(function (a, b) { return F[a][0].length - F[b][0].length; });
    return out.slice(0, 30);
  }
  function foodKey(f) { return f.name + '|' + fAmt(f) + '|' + fK(f); }
  function saveOwnFood(who, f) {
    var O = ownData();
    if (O[who].foods.some(function (x) { return foodKey(x) === foodKey(f); })) return;
    var c = clone(f); c.id = uid(); O[who].foods.push(c); saveOwn(O);
  }
  function chartFood(f, x, q) { return { name: f.name, qty: q == null ? 1 : q, unit: x.t, kpu: x.k, ppu: x.p, fmt: 'p' }; }
  function entryOfFood(f) { var c = clone(f); delete c.id; return { n: f.name, a: fAmt(f), k: fK(f), p: fP(f), f: c }; }
  function foodOfEntry(e) { return e.f ? clone(e.f) : { name: e.n, amount: e.a || '', qty: 1, kpu: e.k, ppu: e.p, typed: true }; }
  function resizeEntry(iso, who, meal, i, q) {
    var day = getDay(iso), e = day[who] && day[who][meal] && day[who][meal][i];
    if (!e || !e.f) return;
    e.f.qty = q; e.a = fAmt(e.f); e.k = fK(e.f); e.p = fP(e.f); putDay(iso, day);
  }
  function foodButton(name, line1, line2, onclick) {
    return h('button', { class: 'own-item', type: 'button', onclick: onclick }, h('b', {}, name), line1 ? h('span', { class: 'fa' }, line1) : null, h('span', { class: 'fn' }, line2));
  }

  /* the search box with the ♥ list; foods picked here go into this meal */
  function searchPanel(meal, iso, who, canCancel) {
    var box = h('div', { class: 'srch' }), res = h('div', {}), pick = h('div', {}), showSaved = false;
    var q = field('Search or type a food', { type: 'search', autocomplete: 'off' });
    var heart = h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Show everything you saved', 'aria-pressed': 'false' }, '♡');
    box.appendChild(h('div', { class: 'srow' }, q.el, heart));
    box.appendChild(pick); box.appendChild(res);
    if (canCancel) box.appendChild(h('button', { class: 'btn alt small', type: 'button', onclick: function () { ui.mode[meal.name] = 'idle'; renderToday(true); } }, 'Cancel'));
    function finish(foods) {
      foods.forEach(function (f) { addEntry(iso, who, meal.name, entryOfFood(f)); });
      ui.mode[meal.name] = 'idle'; renderToday(true);
    }
    function paintHeart() { heart.textContent = showSaved ? '♥' : '♡'; heart.setAttribute('aria-pressed', showSaved ? 'true' : 'false'); }
    function savedButtons(O, ws) {
      var n = 0;
      O.meals.forEach(function (m) {
        if (ws && !hasWords(m.name, ws)) return;
        if (!n) res.appendChild(h('p', { class: 'sublabel' }, 'Saved meals'));
        n++; var e = entryOfMeal(m);
        res.appendChild(foodButton(m.name, e.a, e.k + ' kcal · ' + e.p + ' g protein', function () { finish(m.foods.map(function (f) { return clone(f); })); }));
      });
      var m2 = 0;
      O.foods.forEach(function (f) {
        if (ws && !hasWords(f.name, ws)) return;
        if (!m2) res.appendChild(h('p', { class: 'sublabel' }, 'Saved foods'));
        m2++; n++;
        res.appendChild(foodButton(f.name, fAmt(f), fK(f) + ' kcal · ' + fP(f) + ' g protein', function () { finish([clone(f)]); }));
      });
      return n;
    }
    function preview(pv, f) { pv.textContent = f ? fK(f) + ' kcal · ' + fP(f) + ' g protein' : ''; }
    function choosePlan(f, x) {
      var qf = field('Amount (1 = ' + x.t + ')', { type: 'text', inputmode: 'decimal', autocomplete: 'off', value: '1' });
      var pv = h('p', { class: 'optinfo' }), er = h('p', { class: 'warn-t' }), add = h('button', { class: 'btn', type: 'button' }, 'Add to meal');
      function calc() { var n = qtyNum(qf.input.value); var r = isNaN(n) ? null : chartFood(f, x, n); preview(pv, r); return r; }
      qf.input.oninput = calc;
      add.onclick = function () { var r = calc(); if (!r) { er.textContent = 'Enter the amount as a number, like 1, 1.5 or 1/2.'; return; } finish([r]); };
      pick.textContent = '';
      pick.appendChild(h('div', { class: 'picked' }, h('b', {}, f.name), h('span', { class: 'fa' }, 'Plan portion: ' + x.t), qf.el, pv, er, add));
      calc();
    }
    function chooseUsda(idx) {
      var F = window.FOODS[idx], units = usdaUnits(F);
      var qf = field('Amount', { type: 'text', inputmode: 'decimal', autocomplete: 'off', value: '1' });
      var us = h('select', {}, units.map(function (u, i) { return h('option', { value: String(i) }, u.t); }));
      var pv = h('p', { class: 'optinfo' }), er = h('p', { class: 'warn-t' }), add = h('button', { class: 'btn', type: 'button' }, 'Add to meal');
      function calc() {
        var n = qtyNum(qf.input.value), u = units[+us.value];
        var r = isNaN(n) ? null : { name: F[0], qty: n, unit: u.unit || u.t, kpu: u.kpu, ppu: u.ppu, fmt: u.fmt, src: 'usda', fi: idx };
        preview(pv, r); return r;
      }
      qf.input.oninput = calc; us.onchange = calc;
      add.onclick = function () { var r = calc(); if (!r) { er.textContent = 'Enter the amount as a number, like 1, 1.5 or 1/2.'; return; } finish([r]); };
      pick.textContent = '';
      pick.appendChild(h('div', { class: 'picked' }, h('b', {}, F[0]), qf.el, h('label', { class: 'field' }, h('span', { class: 'fl' }, 'Portion'), us), pv, er, add));
      calc();
    }
    /* the food is not in the lists: add it here, and it is saved to your foods */
    function newFood(text) {
      var kind = 'typed', form = h('div', {}), seg = h('div', { class: 'seg wrap' });
      function paint() {
        seg.textContent = ''; form.textContent = '';
        [['typed', 'Type it in'], ['label', 'Package label']].forEach(function (m) {
          seg.appendChild(h('button', { class: 'btn ' + (kind === m[0] ? 'on' : 'off'), type: 'button', 'aria-pressed': kind === m[0] ? 'true' : 'false',
            onclick: function () { kind = m[0]; paint(); } }, m[1]));
        });
        var fn = field('Food', { type: 'text', autocomplete: 'off', value: text }), er = h('p', { class: 'warn-t' }), add = h('button', { class: 'btn', type: 'button' }, 'Add to meal');
        if (kind === 'typed') {
          var fa = field('Amount', { type: 'text', autocomplete: 'off' }), fk = numField('Calories'), fp = numField('Protein (g)');
          add.onclick = function () {
            var k = num(fk.input.value), p = num(fp.input.value), nm = fn.input.value.trim();
            if (!nm || isNaN(k) || isNaN(p)) { er.textContent = 'Enter the food name, and calories and protein as numbers.'; return; }
            var f = { name: nm, amount: fa.input.value.trim(), qty: 1, kpu: k, ppu: p, typed: true };
            saveOwnFood(who, f); finish([f]);
          };
          [fn.el, fa.el, fk.el, fp.el, er, add].forEach(function (e) { form.appendChild(e); });
        } else {
          var br = field('Brand (optional)', { type: 'text', autocomplete: 'off' }), lk = numField('Calories per serving'), lp = numField('Protein per serving (g)'), ls = numField('Servings');
          ls.input.value = '1';
          add.onclick = function () {
            var k = num(lk.input.value), p = num(lp.input.value), s = qtyNum(ls.input.value), nm = fn.input.value.trim(), b = br.input.value.trim();
            if (!nm || isNaN(k) || isNaN(p) || isNaN(s)) { er.textContent = 'Enter the food name, and calories, protein and servings as numbers.'; return; }
            var f = { name: b ? nm + ' (' + b + ')' : nm, qty: s, unit: 'serving', unitPl: 'servings', kpu: k, ppu: p, src: 'label' };
            saveOwnFood(who, f); finish([f]);
          };
          [helpLine(C.help.labelLine), fn.el, br.el, lk.el, lp.el, ls.el, er, add].forEach(function (e) { form.appendChild(e); });
        }
      }
      pick.textContent = '';
      pick.appendChild(h('div', { class: 'picked' }, seg, form));
      paint();
    }
    function run() {
      res.textContent = ''; pick.textContent = '';
      var O = ownData()[who], t = q.input.value.trim(), ws = words(t);
      if (showSaved) {
        if (!savedButtons(O, null)) res.appendChild(h('p', { class: 'sub' }, 'Nothing saved yet.'));
        return;
      }
      if (!ws.length) { res.appendChild(helpLine(C.help.searchHint)); return; }
      savedButtons(O, ws);
      var shown = 0;
      C.chart.groups.forEach(function (g) {
        g.foods.forEach(function (f) {
          var x = f[who]; if (!x || shown >= 12 || !hasWords(f.name, ws)) return;
          if (!shown) res.appendChild(h('p', { class: 'sublabel' }, 'Portion Chart'));
          shown++;
          res.appendChild(foodButton(f.name, x.t, x.k + ' kcal · ' + x.p + ' g protein', function () { choosePlan(f, x); }));
        });
      });
      var ix = usdaSearch(ws);
      if (ix.length) res.appendChild(h('p', { class: 'sublabel' }, 'USDA list'));
      ix.forEach(function (i) { res.appendChild(foodButton(window.FOODS[i][0], '', '', function () { chooseUsda(i); })); });
      res.appendChild(h('button', { class: 'own-item addnew', type: 'button', onclick: function () { newFood(t); } }, h('b', {}, 'Add "' + t + '"'), h('span', { class: 'fa' }, 'Not in the list? Add it here.')));
    }
    q.input.oninput = function () { showSaved = false; paintHeart(); run(); };
    heart.onclick = function () { showSaved = !showSaved; paintHeart(); run(); };
    run();
    setTimeout(function () { try { q.input.focus(); } catch (e) { /* ignore */ } }, 0);
    return box;
  }

  /* after Done: what the meal adds up to, what it does to the day, and ways to fix it */
  function donePanel(meal, iso, day, who) {
    var list = listOf(day, who, meal.name), s = sumList(list), c = dayCheck(day, who), N = c.N, MP = C.numbers_t.mealPro;
    var box = h('div', { class: 'donebox' }), proMeal = PRO_MEALS.indexOf(meal.name) >= 0;
    var needP = (proMeal && s.p < MP) ? MP - s.p : 0, over = c.T.k - N.cal[1], fixes = [];
    box.appendChild(h('p', { class: 'total' }, meal.name + ': ' + s.k + ' kcal, ' + s.p + ' g protein'));
    if (needP) box.appendChild(h('p', { class: 'warn-t' }, 'Protein: needs at least ' + MP + ' g (has ' + s.p + ' g).'));
    else if (proMeal) box.appendChild(h('p', { class: 'ok-t' }, 'Protein: at least ' + MP + ' g'));
    if (over > 0) box.appendChild(h('p', { class: 'warn-t' }, 'This puts you ' + fmt(over) + ' calories over your day (range ' + fmt(N.cal[0]) + '–' + fmt(N.cal[1]) + ').'));
    else box.appendChild(h('p', { class: 'sub' }, 'Your day so far: ' + fmt(c.T.k) + ' kcal (range ' + fmt(N.cal[0]) + '–' + fmt(N.cal[1]) + ').'));
    if (needP) {
      var g = chartGroup(meal.name === 'Breakfast' ? 'Protein (breakfast)' : 'Protein (lunch and dinner)');
      var cand = g.foods.filter(function (f) { return f[who]; });
      var enough = cand.filter(function (f) { return f[who].p >= needP; }).sort(function (a, b) { return a[who].k - b[who].k; });
      var L = (enough.length ? enough : cand.slice().sort(function (a, b) { return b[who].p - a[who].p; })).slice(0, 3);
      L.forEach(function (f) {
        var x = f[who];
        fixes.push(h('div', { class: 'sugg' }, h('span', {}, 'Add ' + x.t + ' ' + f.name + ' (+' + x.k + ' kcal, +' + x.p + ' g)'),
          h('button', { class: 'btn small', type: 'button', onclick: function () { addEntry(iso, who, meal.name, entryOfFood(chartFood(f, x))); renderToday(true); } }, 'Add')));
      });
    }
    if (over > 0 && list.length) {
      var ti = 0; list.forEach(function (e, i) { if (e.k > list[ti].k) ti = i; });
      var top = list[ti], allowed = N.cal[1] - (c.T.k - top.k);
      if (top.f && allowed > 0 && top.f.kpu > 0) {
        var f = top.f, step = f.unit === 'g' ? 1 : 0.25, q = Math.floor(allowed / f.kpu / step) * step;
        while (q > 0 && Math.round(q * f.kpu) > allowed) q -= step;
        if (q > 0 && q < f.qty) {
          fixes.push(h('div', { class: 'sugg' }, h('span', {}, 'Use about ' + fAmt(f, q) + ' of ' + top.n + ' instead of ' + fAmt(f) + '.'),
            h('button', { class: 'btn small', type: 'button', onclick: function () { resizeEntry(iso, who, meal.name, ti, q); renderToday(true); } }, 'Use this amount')));
        }
      }
      fixes.push(h('div', { class: 'sugg' }, h('span', {}, 'Or take out ' + top.n + ' (' + top.k + ' kcal).'),
        h('button', { class: 'btn small', type: 'button', onclick: function () { removeEntry(iso, who, meal.name, ti); renderToday(true); } }, 'Remove')));
    }
    if (fixes.length) { box.appendChild(h('p', { class: 'sublabel' }, 'Ways to fix it')); fixes.forEach(function (x) { box.appendChild(x); }); }
    var nm = field('Meal name', { type: 'text', autocomplete: 'off', value: list.length ? list[0].n : '' }), msg = h('p', { class: 'ok-t' });
    var save = h('button', { class: 'btn', type: 'button' }, 'Save this meal');
    save.onclick = function () {
      if (!list.length) return;
      var name = nm.input.value.trim() || list[0].n, O = ownData();
      O[who].meals.push({ id: uid(), name: name, foods: list.map(foodOfEntry) });
      saveOwn(O); msg.textContent = 'Saved as ' + name + '. Find it under the ♡ button.';
    };
    box.appendChild(h('p', { class: 'help' }, C.help.saveLine));
    box.appendChild(nm.el); box.appendChild(save); box.appendChild(msg);
    return box;
  }

  /* the amount box under a food that is already in a meal */
  function usdaUnits(F) {
    var units = F[3].map(function (p) { return { t: p[0], kpu: F[1] * p[1] / 100, ppu: F[2] * p[1] / 100, fmt: 'p' }; });
    units.push({ t: 'grams', unit: 'g', kpu: F[1] / 100, ppu: F[2] / 100 });
    units.push({ t: 'ounces', unit: 'oz', kpu: F[1] * 0.283495, ppu: F[2] * 0.283495 });
    return units;
  }
  function putEntryFood(iso, who, meal, i, f) {
    var day = getDay(iso), e = day[who] && day[who][meal] && day[who][meal][i];
    if (!e) return;
    e.f = f; e.a = fAmt(f); e.k = fK(f); e.p = fP(f); putDay(iso, day);
  }
  function editPanel(iso, who, meal, i, e) {
    var box = h('div', { class: 'picked editbox' });
    if (!e.f) {
      box.appendChild(h('p', { class: 'sub' }, C.help.editOld));
      box.appendChild(h('button', { class: 'btn alt small', type: 'button', onclick: function () { ui.edit = null; renderToday(true); } }, 'Close'));
      return box;
    }
    var f = clone(e.f), units = null, us = null, label;
    if (f.typed) label = 'Amount (1 = the full amount)';
    else if (f.src === 'label') label = 'Servings';
    else if (f.src === 'usda') label = 'Amount';
    else label = 'Amount (1 = ' + f.unit + ')';
    var qf = field(label, { type: 'text', inputmode: 'decimal', autocomplete: 'off', value: fmtQty(f.qty) });
    var pv = h('p', { class: 'optinfo' }), er = h('p', { class: 'warn-t' });
    box.appendChild(h('b', {}, e.n)); box.appendChild(qf.el);
    if (f.src === 'usda' && typeof f.fi === 'number' && window.FOODS && window.FOODS[f.fi]) {
      units = usdaUnits(window.FOODS[f.fi]);
      us = h('select', {}, units.map(function (u, k) { return h('option', { value: String(k) }, u.t); }));
      var cur = 0; units.forEach(function (u, k) { if ((u.unit || u.t) === f.unit) cur = k; });
      us.value = String(cur);
      box.appendChild(h('label', { class: 'field' }, h('span', { class: 'fl' }, 'Portion'), us));
    }
    function calc() {
      var n = qtyNum(qf.input.value);
      if (isNaN(n)) { pv.textContent = ''; return null; }
      var g = clone(f); g.qty = n;
      if (us) { var u = units[+us.value]; g.unit = u.unit || u.t; g.kpu = u.kpu; g.ppu = u.ppu; if (u.fmt) g.fmt = u.fmt; else delete g.fmt; }
      pv.textContent = fK(g) + ' kcal · ' + fP(g) + ' g protein';
      return g;
    }
    qf.input.oninput = calc; if (us) us.onchange = calc;
    var save = h('button', { class: 'btn', type: 'button' }, 'Save');
    save.onclick = function () {
      var g = calc(); if (!g) { er.textContent = 'Enter the amount as a number, like 1, 1.5 or 1/2.'; return; }
      putEntryFood(iso, who, meal, i, g); ui.edit = null; renderToday(true);
    };
    box.appendChild(pv); box.appendChild(er);
    box.appendChild(h('div', { class: 'hbtns' }, save, h('button', { class: 'btn alt', type: 'button', onclick: function () { ui.edit = null; renderToday(true); } }, 'Cancel')));
    calc();
    return box;
  }

  function personBlock(meal, iso, day, who) {
    var key = meal.name, list = listOf(day, who, key), mode = ui.mode[key] || (list.length ? 'idle' : 'search');
    if (!list.length) mode = 'search';
    var box = h('div', { class: 'person' }, h('div', { class: 'lab' }, whoName(who)));
    list.forEach(function (e, i) {
      var ek = who + '|' + key + '|' + i, editing = ui.edit === ek;
      var ft = h('button', { class: 'ft ftbtn', type: 'button', 'aria-expanded': editing ? 'true' : 'false', 'aria-label': 'Change the amount of ' + e.n,
        onclick: function () { ui.edit = editing ? null : ek; renderToday(true); } },
        h('b', {}, e.n), e.a ? h('span', { class: 'fa' }, e.a) : null, h('span', { class: 'fn' }, e.k + ' kcal \u00b7 ' + e.p + ' g protein'));
      box.appendChild(h('div', { class: 'fline' }, ft,
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Remove ' + e.n, onclick: function () { ui.edit = null; removeEntry(iso, who, key, i); renderToday(true); } }, '\u2715')));
      if (editing) box.appendChild(editPanel(iso, who, key, i, e));
    });
    if (mode === 'search') {
      box.appendChild(searchPanel(meal, iso, who, list.length > 0));
    } else {
      box.appendChild(h('button', { class: 'btn plus', type: 'button', onclick: function () { ui.mode[key] = 'search'; renderToday(true); } }, '+ Add another food'));
      if (mode === 'idle') box.appendChild(h('button', { class: 'btn', type: 'button', onclick: function () { ui.mode[key] = 'done'; renderToday(true); } }, 'Done'));
      else box.appendChild(donePanel(meal, iso, day, who));
    }
    return box;
  }
  function mealRow(meal, iso, day, view) {
    var open = openMeal === meal.name, who = visibleWho(view);
    var sub = who.map(function (w) {
      var l = listOf(day, w, meal.name), s = sumList(l);
      return whoName(w) + ': ' + (l.length ? l.length + (l.length === 1 ? ' food' : ' foods') + ' · ' + s.k + ' kcal · ' + s.p + ' g' : 'nothing yet');
    }).join(' | ');
    var arrow = h('span', { class: 'acc-arrow', 'aria-hidden': 'true' }, open ? '▾' : '▸');
    var head = h('button', { class: 'acc-head', type: 'button', 'aria-expanded': open ? 'true' : 'false' },
      h('span', { class: 'acc-name' }, meal.name), arrow, h('span', { class: 'acc-sub' }, sub));
    var body = h('div', { class: 'acc-body' });
    body.hidden = !open;
    if (open) {
      body.appendChild(helpLine(C.help.addLine));
      var pick = who[0];
      if (view === 'both') {
        pick = ui.who[meal.name] || null;
        var sw = h('div', { class: 'seg viewsw' });
        [['his', 'His'], ['her', 'Her']].forEach(function (x) {
          var on = pick === x[0];
          sw.appendChild(h('button', { class: 'btn ' + (on ? 'on' : 'off'), type: 'button', 'aria-pressed': on ? 'true' : 'false',
            onclick: function () { ui.who[meal.name] = x[0]; renderToday(true); } }, x[1]));
        });
        body.appendChild(h('p', { class: 'sublabel' }, 'Who is this meal for?'));
        body.appendChild(sw);
      }
      if (pick) body.appendChild(personBlock(meal, iso, day, pick));
    }
    head.onclick = function () { openMeal = (openMeal === meal.name) ? null : meal.name; renderToday(true); };
    return h('div', { class: 'acc ' + meal.cls }, head, body);
  }

  /* the version that actually loaded (read from the app.js address in index.html) */
  function versionLine() {
    var s = document.querySelector('script[src*="app.js"]'), m = s && String(s.getAttribute('src')).match(/v=(\d+)/);
    return h('p', { class: 'ver' }, 'Version ' + (m ? m[1] : 'unknown'));
  }

  /* ---------- Backup: save everything to a file, and restore from one ---------- */
  function validFood(f) {
    return f && typeof f === 'object' && typeof f.name === 'string' && f.name && typeof f.qty === 'number' && typeof f.kpu === 'number' && typeof f.ppu === 'number' && f.qty > 0 && f.kpu >= 0 && f.ppu >= 0;
  }
  function entryKey(e) { return e.n + '|' + (e.a || '') + '|' + e.k + '|' + e.p; }
  function validEntry(e) { return e && typeof e === 'object' && typeof e.n === 'string' && typeof e.k === 'number' && typeof e.p === 'number'; }
  function backupData() {
    return { app: 'meals-backup', version: 1, saved: isoOf(new Date()), own: ownData(), days: pruneDays(allDays()), view: getView(), theme: themePick };
  }
  /* add what is in the file to what is on the phone; nothing is deleted */
  function mergeBackup(b) {
    var res = { foods: 0, meals: 0, days: 0 };
    var O = ownData();
    ['his', 'her'].forEach(function (w) {
      var src = b.own && b.own[w]; if (!src) return;
      var used = {};
      O[w].foods.forEach(function (f) { used[f.id] = true; }); O[w].meals.forEach(function (m) { used[m.id] = true; });
      (Array.isArray(src.foods) ? src.foods : []).forEach(function (f) {
        if (!validFood(f) || O[w].foods.some(function (x) { return foodKey(x) === foodKey(f); })) return;
        var c = clone(f); if (!c.id || used[c.id]) c.id = uid(); used[c.id] = true; O[w].foods.push(c); res.foods++;
      });
      (Array.isArray(src.meals) ? src.meals : []).forEach(function (m) {
        if (!m || typeof m.name !== 'string' || !Array.isArray(m.foods) || !m.foods.length || !m.foods.every(validFood)) return;
        var sig = m.name + '#' + m.foods.map(foodKey).join('~');
        if (O[w].meals.some(function (x) { return x.name + '#' + x.foods.map(foodKey).join('~') === sig; })) return;
        var c = clone(m); if (!c.id || used[c.id]) c.id = uid(); used[c.id] = true; O[w].meals.push(c); res.meals++;
      });
    });
    saveOwn(O);
    var all = allDays();
    Object.keys(b.days && typeof b.days === 'object' ? b.days : {}).forEach(function (iso) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return;
      var src = b.days[iso], day = all[iso] && typeof all[iso] === 'object' ? all[iso] : { his: {}, her: {} }, added = 0;
      ['his', 'her'].forEach(function (w) {
        if (!src || !src[w]) return;
        if (!day[w]) day[w] = {};
        MEALS.forEach(function (m) {
          var fl = Array.isArray(src[w][m.name]) ? src[w][m.name] : [];
          if (!fl.length) return;
          if (!Array.isArray(day[w][m.name])) day[w][m.name] = [];
          var cnt = {}; day[w][m.name].forEach(function (e) { var k = entryKey(e); cnt[k] = (cnt[k] || 0) + 1; });
          fl.forEach(function (e) {
            if (!validEntry(e)) return;
            var k = entryKey(e);
            if (cnt[k] > 0) { cnt[k]--; return; }
            day[w][m.name].push(clone(e)); added++;
          });
        });
      });
      if (added) { all[iso] = day; res.days++; }
    });
    store.set('days', pruneDays(all));
    return res;
  }
  function renderBackup() {
    appEl.textContent = '';
    var msg = h('p', { class: 'ok-t' }), err = h('p', { class: 'warn-t' });
    var file = h('input', { type: 'file', accept: '.json,application/json', class: 'filepick' });
    file.hidden = true;
    var saveB = h('button', { class: 'btn full', type: 'button' }, 'Save a backup file');
    saveB.onclick = function () {
      err.textContent = ''; msg.textContent = '';
      try {
        var blob = new Blob([JSON.stringify(backupData())], { type: 'application/json' });
        var url = URL.createObjectURL(blob), a = document.createElement('a');
        a.href = url; a.download = 'meals-backup-' + isoOf(new Date()) + '.json';
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
        msg.textContent = 'Backup file saved. Look in Downloads or Files.';
      } catch (e) { err.textContent = 'The backup file could not be saved.'; }
    };
    var restB = h('button', { class: 'btn full', type: 'button', onclick: function () { file.value = ''; file.click(); } }, 'Restore from a file');
    file.onchange = function () {
      err.textContent = ''; msg.textContent = '';
      var f = file.files && file.files[0]; if (!f) return;
      var rd = new FileReader();
      rd.onload = function () {
        var b = null;
        try { b = JSON.parse(String(rd.result)); } catch (e) { b = null; }
        if (!b || typeof b !== 'object' || b.app !== 'meals-backup' || typeof b.own !== 'object' || b.own === null || typeof b.days !== 'object' || b.days === null) { err.textContent = C.help.backupBad; return; }
        var r = mergeBackup(b);
        msg.textContent = (r.foods || r.meals || r.days) ? 'Added ' + r.foods + ' saved foods, ' + r.meals + ' saved meals and ' + r.days + ' days.' : 'Nothing new to add. Everything in the file is already on this phone.';
      };
      rd.onerror = function () { err.textContent = C.help.backupBad; };
      rd.readAsText(f);
    };
    appEl.appendChild(h('div', { class: 'screen' }, backBtn(), h('h1', {}, 'Backup'), helpLine(C.help.backupLine),
      saveB, restB, file, msg, err, backBtn(), versionLine()));
    window.scrollTo(0, 0);
  }

  /* ---------- screens ---------- */
  var DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  function renderToday(keepOpen) {
    keepOpen = keepOpen === true;
    var y = keepOpen ? window.scrollY : 0;
    if (!keepOpen) { openMeal = null; openGroups = {}; ui.who = {}; ui.mode = {}; ui.edit = null; }
    var now = new Date(), iso = isoOf(now), day = getDay(iso), view = getView();
    appEl.textContent = '';
    var scr = h('div', { class: 'screen' }, h('h1', {}, 'Meals'),
      h('div', { class: 'today-top' }, h('div', { class: 'd' }, DAYS[now.getDay()] + ', ' + shortDate(now, false))),
      viewSwitch(function () { renderToday(true); }), helpLine(C.help.switchLine), helpLine(C.help.rowsLine));
    visibleWho(view).forEach(function (w) { scr.appendChild(totalsBox(day, w)); });
    var list = h('div', { class: 'acclist' });
    MEALS.forEach(function (m) { list.appendChild(mealRow(m, iso, day, view)); });
    scr.appendChild(list);
    var nav = h('div', { class: 'nav' });
    function go(label, fn) { nav.appendChild(h('button', { class: 'btn alt', type: 'button', onclick: function () { fn(); } }, label)); }
    go(C.targets.title, function () { renderSection('targets'); });
    go(C.plate.title, function () { renderSection('plate'); });
    go(C.chart.title, function () { renderChart(); });
    go(C.checkin.title, function () { renderSection('checkin'); });
    go(C.cardio.title, function () { renderSection('cardio'); });
    go(C.rules.title, function () { renderSection('rules'); });
    go(C.flavors.title, function () { renderSection('flavors'); });
    go(C.samples.title, function () { renderSection('samples'); });
    go(C.own.title, function () { renderOwn(); });
    go(C.about.title, function () { renderSection('about'); });
    go('Past days', function () { renderHistory(); });
    go('Backup', function () { renderBackup(); });
    go('Theme', function () { renderTheme(); });
    scr.appendChild(nav);
    scr.appendChild(versionLine());
    appEl.appendChild(scr);
    window.scrollTo(0, y);
  }
  /* cards for a table: the first column is the title; the His / Hers columns follow the switch */
  function tableCards(tb, view) {
    var hi = tb.head.indexOf('His'), he = tb.head.indexOf('Hers');
    return tb.rows.map(function (r) {
      return h('div', { class: 'kv' }, h('b', {}, r[0]), tb.head.slice(1).map(function (c, i) {
        var idx = i + 1;
        if ((idx === hi && view === 'her') || (idx === he && view === 'his') || !r[idx]) return null;
        return [h('span', { class: 'k' }, c), r[idx]];
      }));
    });
  }
  function blocksView(blocks, view) {
    return blocks.map(function (b) {
      if (b.p) return h('p', {}, b.p);
      if (b.ul) return bulletList(b.ul);
      if (b.h3) return h('p', { class: 'sublabel' }, b.h3);
      if (b.table) return tableCards(b.table, view);
      return null;
    });
  }
  function renderSection(key, keep) {
    keep = keep === true;
    var y = keep ? window.scrollY : 0, S = C[key], view = getView();
    var hasSides = S.blocks.some(function (b) { return b.table && (b.table.head.indexOf('His') >= 0); });
    appEl.textContent = '';
    appEl.appendChild(h('div', { class: 'screen' }, backBtn(), heading(S.title, S.purpose),
      hasSides ? viewSwitch(function () { renderSection(key, true); }) : null, blocksView(S.blocks, view), backBtn()));
    window.scrollTo(0, y);
  }
  function renderChart(keep) {
    keep = keep === true;
    var y = keep ? window.scrollY : 0, S = C.chart, view = getView();
    appEl.textContent = '';
    var scr = h('div', { class: 'screen' }, backBtn(), heading(S.title, S.purpose), viewSwitch(function () { renderChart(true); }), helpLine(C.help.chartLine));
    S.groups.forEach(function (g) {
      var cards = g.foods.map(function (f) {
        var parts = [];
        visibleWho(view).forEach(function (w) { if (f[w]) parts.push([h('span', { class: 'k' }, w === 'his' ? 'His portion' : 'Her portion'), portionText(f[w])]); });
        return h('div', { class: 'kv' }, h('b', {}, f.name), parts);
      });
      scr.appendChild(groupBox('chart|' + g.name, g.name, cards));
    });
    scr.appendChild(backBtn());
    appEl.appendChild(scr); window.scrollTo(0, y);
  }
  function renderHistory() {
    appEl.textContent = '';
    var days = pruneDays(allDays()), keys = Object.keys(days).sort().reverse(), armed = false, tm = null, list = h('div', {});
    if (!keys.length) list.appendChild(h('p', { class: 'sub' }, C.help.historyEmpty));
    keys.forEach(function (k) {
      var d = parseIso(k), card = h('div', { class: 'hday' }, h('b', {}, shortDate(d, true)));
      ['his', 'her'].forEach(function (w) {
        var tot = sumList([].concat.apply([], MEALS.map(function (m) { return listOf(days[k], w, m.name); })));
        if (!tot.k && !tot.p && !MEALS.some(function (m) { return listOf(days[k], w, m.name).length; })) return;
        card.appendChild(h('p', { class: 'sublabel' }, whoName(w) + ': ' + fmt(tot.k) + ' kcal, ' + tot.p + ' g protein'));
        MEALS.forEach(function (m) {
          var l = listOf(days[k], w, m.name);
          if (l.length) card.appendChild(h('p', {}, m.name + ': ' + l.map(function (e) { return e.n; }).join(', ')));
        });
      });
      list.appendChild(card);
    });
    var clr = h('button', { class: 'btn alt', type: 'button' }, 'Clear history');
    clr.onclick = function () {
      if (!armed) {
        armed = true; clr.textContent = 'Tap again to clear';
        tm = setTimeout(function () { armed = false; clr.textContent = 'Clear history'; }, 4000);
        return;
      }
      clearTimeout(tm); store.set('days', {}); renderHistory();
    };
    appEl.appendChild(h('div', { class: 'screen' },
      h('h1', {}, 'Past days'), h('p', { class: 'sub' }, 'Your last 30 days, on this phone only.'), helpLine(C.help.historyLine), list,
      h('div', { class: 'hbtns' }, h('button', { class: 'btn', type: 'button', onclick: function () { renderToday(); } }, 'Back'), keys.length ? clr : null)));
    window.scrollTo(0, 0);
  }
  function renderTheme() {
    appEl.textContent = '';
    var seg = h('div', { class: 'seg wrap' }), btns = [];
    function paint() {
      btns.forEach(function (x) {
        var on = themePick === x.v;
        x.b.className = 'btn small ' + (on ? 'on' : 'off');
        x.b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }
    THEMES.forEach(function (o) {
      var b = h('button', { class: 'btn small', type: 'button', onclick: function () { themePick = o.v; store.set('theme', o.v); applyTheme(); paint(); } }, o.t);
      btns.push({ b: b, v: o.v }); seg.appendChild(b);
    });
    paint();
    appEl.appendChild(h('div', { class: 'screen' }, backBtn(), h('h1', {}, 'Theme'),
      helpLine("Look of the app (Match phone follows your phone's light or dark setting)"), seg, backBtn()));
    window.scrollTo(0, 0);
  }

  /* ---------- My Own Foods (kept on this phone only) ---------- */
  function ownData() {
    var o = store.get('own', {});
    if (!o || typeof o !== 'object' || Array.isArray(o)) o = {};
    ['his', 'her'].forEach(function (w) {
      var x = o[w];
      if (!x || typeof x !== 'object') x = o[w] = {};
      if (!Array.isArray(x.foods)) x.foods = [];
      if (!Array.isArray(x.meals)) x.meals = [];
    });
    return o;
  }
  function saveOwn(o) { store.set('own', o); }
  function ownSection(who, label, D) {
    var sec = h('div', { class: 'own-sec' }, h('h2', { class: 'part' }, label));
    sec.appendChild(h('p', { class: 'sublabel' }, 'Saved meals'));
    if (!D.meals.length) sec.appendChild(h('p', { class: 'sub' }, 'None yet.'));
    D.meals.forEach(function (m) {
      var e = entryOfMeal(m);
      sec.appendChild(h('button', { class: 'own-item', type: 'button', onclick: function () { renderBuilder(who, m.id, 'meal'); } },
        h('b', {}, m.name), h('span', { class: 'fa' }, e.a), h('span', { class: 'fn' }, e.k + ' kcal · ' + e.p + ' g protein')));
    });
    sec.appendChild(h('p', { class: 'sublabel' }, 'Saved foods'));
    if (!D.foods.length) sec.appendChild(h('p', { class: 'sub' }, 'None yet.'));
    D.foods.forEach(function (f) {
      sec.appendChild(h('button', { class: 'own-item', type: 'button', onclick: function () { renderFoodEdit(who, f.id); } }, foodLine(f)));
    });
    sec.appendChild(h('div', { class: 'hbtns' },
      h('button', { class: 'btn', type: 'button', onclick: function () { renderBuilder(who, null, 'meal'); } }, 'Add a meal'),
      h('button', { class: 'btn', type: 'button', onclick: function () { renderBuilder(who, null, 'food'); } }, 'Add a food')));
    return sec;
  }
  function renderOwn(keep) {
    keep = keep === true;
    var y = keep ? window.scrollY : 0, O = ownData(), view = getView(), W = C.own;
    appEl.textContent = '';
    var scr = h('div', { class: 'screen' }, backBtn(), heading(W.title, W.purpose), bulletList(W.bullets),
      helpLine(C.help.ownLine1), helpLine(C.help.ownLine2), viewSwitch(function () { renderOwn(true); }));
    visibleWho(view).forEach(function (w) { scr.appendChild(ownSection(w, w === 'his' ? 'His' : 'Hers', O[w])); });
    scr.appendChild(backBtn());
    appEl.appendChild(scr); window.scrollTo(0, y);
  }

  /* add a meal (several foods) or a single food to save */
  function renderBuilder(who, id, kind) {
    var D0 = ownData()[who], ex = null, single = kind === 'food';
    D0.meals.forEach(function (m) { if (m.id === id) ex = m; });
    var S = ex ? { id: ex.id, name: ex.name, foods: clone(ex.foods) } : { id: null, name: '', foods: [] };
    var nameEdited = !!ex && !!S.name, mode = 'search';
    function curD() { return ownData()[who]; }
    var addBox = h('div', {}), foodsBox = h('div', {}), totBox = h('div', {});
    var nameF = field('Meal name', { type: 'text', autocomplete: 'off' });
    nameF.input.oninput = function () { nameEdited = true; S.name = nameF.input.value; };
    var saveBtn = h('button', { class: 'btn', type: 'button' }, 'Save meal');
    saveBtn.onclick = function () {
      if (!S.foods.length) return;
      var O2 = ownData(), rec = { id: S.id || uid(), name: (S.name || '').trim() || S.foods[0].name, foods: clone(S.foods) };
      if (ex) O2[who].meals = O2[who].meals.map(function (m) { return m.id === ex.id ? rec : m; });
      else O2[who].meals.push(rec);
      saveOwn(O2); renderOwn();
    };
    var cancelBtn = h('button', { class: 'btn alt', type: 'button', onclick: function () { renderOwn(); } }, 'Cancel');
    var delBtn = ex ? h('button', { class: 'btn alt', type: 'button' }, 'Delete') : null;
    if (delBtn) delBtn.onclick = function () {
      confirmDelete(ex.name, function () {
        var O2 = ownData();
        O2[who].meals = O2[who].meals.filter(function (m) { return m.id !== ex.id; });
        saveOwn(O2); renderOwn();
      });
    };
    function foodKey(f) { return f.name + '|' + fAmt(f) + '|' + fK(f); }
    function isSaved(f) { return curD().foods.some(function (x) { return foodKey(x) === foodKey(f); }); }
    function saveFood(f) {
      if (isSaved(f)) return;
      var O2 = ownData(), c = clone(f); c.id = uid(); O2[who].foods.push(c); saveOwn(O2);
    }
    function addFood(f) {
      if (single) { saveFood(f); renderOwn(); return; }
      S.foods.push(f); refresh();
    }
  /* edit one saved food */
  function renderFoodEdit(who, id) {
    var O = ownData(), f = null;
    O[who].foods.forEach(function (x) { if (x.id === id) f = x; });
    if (!f) { renderOwn(); return; }
    var fn = field('Food', { type: 'text', autocomplete: 'off' }), fa = field('Amount', { type: 'text', autocomplete: 'off' }),
      fc = numField('Calories'), fp = numField('Protein (g)'), msg = h('p', { class: 'warn-t' });
    fn.input.value = f.name; fa.input.value = fAmt(f); fc.input.value = String(fK(f)); fp.input.value = String(fP(f));
    var save = h('button', { class: 'btn', type: 'button' }, 'Save');
    save.onclick = function () {
      var k = num(fc.input.value), p = num(fp.input.value), nm = fn.input.value.trim();
      if (!nm || isNaN(k) || isNaN(p)) { msg.textContent = 'Enter the food name, and calories and protein as numbers.'; return; }
      var O2 = ownData();
      O2[who].foods = O2[who].foods.map(function (x) {
        return x.id === id ? { id: id, name: nm, amount: fa.input.value.trim(), qty: 1, kpu: k, ppu: p, typed: true } : x;
      });
      saveOwn(O2); renderOwn();
    };
    var del = h('button', { class: 'btn alt', type: 'button' }, 'Delete');
    del.onclick = function () {
      confirmDelete(f.name, function () {
        var O2 = ownData();
        O2[who].foods = O2[who].foods.filter(function (x) { return x.id !== id; });
        saveOwn(O2); renderOwn();
      });
    };
    appEl.textContent = '';
    appEl.appendChild(h('div', { class: 'screen' }, h('h1', {}, who === 'his' ? 'His saved food' : 'Her saved food'),
      fn.el, fa.el, fc.el, fp.el, msg,
      h('div', { class: 'hbtns' }, save, h('button', { class: 'btn alt', type: 'button', onclick: function () { renderOwn(); } }, 'Cancel')),
      h('div', { class: 'delzone' }, del)));
    window.scrollTo(0, 0);
  }


    /* ----- ways to add a food ----- */
    var lc = null, addLabel = single ? 'Save food' : 'Add to meal';
    function searchFoods(text) {
      var ws = text.toLowerCase().split(/[^a-z0-9%]+/).filter(Boolean), out = [], F = window.FOODS;
      if (!ws.length) return out;
      if (!lc) lc = F.map(function (x) { return x[0].toLowerCase(); });
      for (var i = 0; i < F.length; i++) {
        var ok = true;
        for (var j = 0; j < ws.length; j++) if (lc[i].indexOf(ws[j]) < 0) { ok = false; break; }
        if (ok) out.push(i);
      }
      out.sort(function (a, b) { return F[a][0].length - F[b][0].length; });
      return out.slice(0, 30);
    }
    function searchPanel() {
      var box = h('div', {});
      if (!window.FOODS) { box.appendChild(h('p', { class: 'warn-t' }, 'The USDA list did not load. Use Package label or Type it in.')); return box; }
      var q = field('Search foods', { type: 'search', autocomplete: 'off' }), res = h('div', {}), pick = h('div', {});
      box.appendChild(helpLine(C.help.searchLine)); box.appendChild(q.el); box.appendChild(res); box.appendChild(pick);
      function choose(idx) {
        var F = window.FOODS[idx], units = F[3].map(function (p) { return { t: p[0], kpu: F[1] * p[1] / 100, ppu: F[2] * p[1] / 100, fmt: 'p' }; });
        units.push({ t: 'grams', unit: 'g', kpu: F[1] / 100, ppu: F[2] / 100 });
        units.push({ t: 'ounces', unit: 'oz', kpu: F[1] * 0.283495, ppu: F[2] * 0.283495 });
        var qf = field('Amount', { type: 'text', inputmode: 'decimal', autocomplete: 'off', value: '1' });
        var us = h('select', {}, units.map(function (u, i) { return h('option', { value: String(i) }, u.t); }));
        var pv = h('p', { class: 'optinfo' }), er = h('p', { class: 'warn-t' });
        var add = h('button', { class: 'btn', type: 'button' }, addLabel);
        function calc() {
          var n = qtyNum(qf.input.value), u = units[+us.value];
          if (isNaN(n)) { pv.textContent = ''; return null; }
          pv.textContent = Math.round(n * u.kpu) + ' kcal · ' + Math.round(n * u.ppu) + ' g protein';
          return { name: F[0], qty: n, unit: u.unit || u.t, kpu: u.kpu, ppu: u.ppu, fmt: u.fmt, src: 'usda' };
        }
        qf.input.oninput = calc; us.onchange = calc;
        add.onclick = function () {
          var f = calc();
          if (!f) { er.textContent = 'Enter the amount as a number, like 1, 1.5 or 1/2.'; return; }
          addFood(f);
        };
        pick.textContent = '';
        pick.appendChild(h('div', { class: 'picked' }, h('b', {}, F[0]), qf.el,
          h('label', { class: 'field' }, h('span', { class: 'fl' }, 'Portion'), us), pv, er, add));
        calc();
      }
      function run() {
        res.textContent = ''; pick.textContent = '';
        var ix = searchFoods(q.input.value);
        if (q.input.value.trim() && !ix.length) res.appendChild(h('p', { class: 'sub' }, 'No matches. Try fewer words.'));
        ix.forEach(function (i) {
          res.appendChild(h('button', { class: 'own-item', type: 'button', onclick: function () { choose(i); } }, window.FOODS[i][0]));
        });
      }
      q.input.oninput = run;
      return box;
    }
    function labelPanel() {
      var box = h('div', {}), fn = field('Food', { type: 'text', autocomplete: 'off' }), br = field('Brand (optional)', { type: 'text', autocomplete: 'off' }),
        fk = numField('Calories per serving'), fp = numField('Protein per serving (g)'), fs = numField('Servings'), er = h('p', { class: 'warn-t' });
      fs.input.value = '1';
      var add = h('button', { class: 'btn', type: 'button' }, addLabel);
      add.onclick = function () {
        var k = num(fk.input.value), p = num(fp.input.value), s = qtyNum(fs.input.value), nm = fn.input.value.trim(), b = br.input.value.trim();
        if (!nm || isNaN(k) || isNaN(p) || isNaN(s)) { er.textContent = 'Enter the food name, and calories, protein and servings as numbers.'; return; }
        addFood({ name: b ? nm + ' (' + b + ')' : nm, qty: s, unit: 'serving', unitPl: 'servings', kpu: k, ppu: p, src: 'label' });
      };
      [helpLine(C.help.labelLine), fn.el, br.el, fk.el, fp.el, fs.el, er, add].forEach(function (e) { box.appendChild(e); });
      return box;
    }
    function typedPanel() {
      var box = h('div', {}), fn = field('Food', { type: 'text', autocomplete: 'off' }), fa = field('Amount', { type: 'text', autocomplete: 'off' }),
        fk = numField('Calories'), fp = numField('Protein (g)'), er = h('p', { class: 'warn-t' });
      var add = h('button', { class: 'btn', type: 'button' }, addLabel);
      add.onclick = function () {
        var k = num(fk.input.value), p = num(fp.input.value), nm = fn.input.value.trim();
        if (!nm || isNaN(k) || isNaN(p)) { er.textContent = 'Enter the food name, and calories and protein as numbers.'; return; }
        addFood({ name: nm, amount: fa.input.value.trim(), qty: 1, kpu: k, ppu: p, typed: true });
      };
      [fn.el, fa.el, fk.el, fp.el, er, add].forEach(function (e) { box.appendChild(e); });
      return box;
    }
    function savedPanel() {
      var box = h('div', {}), L = curD().foods;
      if (!L.length) box.appendChild(h('p', { class: 'sub' }, 'No saved foods yet. Tap ♡ on a food in your meal to save it.'));
      L.forEach(function (f) {
        box.appendChild(h('button', { class: 'own-item', type: 'button', onclick: function () { var c = clone(f); delete c.id; addFood(c); } }, foodLine(f)));
      });
      return box;
    }
    var modes = [['search', 'Search USDA', searchPanel], ['label', 'Package label', labelPanel], ['typed', 'Type it in', typedPanel]];
    if (!single) modes.push(['saved', 'Saved foods', savedPanel]);
    var modeSeg = h('div', { class: 'seg wrap' });
    function paintAdd() {
      modeSeg.textContent = '';
      modes.forEach(function (m) {
        modeSeg.appendChild(h('button', { class: 'btn ' + (mode === m[0] ? 'on' : 'off'), type: 'button', 'aria-pressed': mode === m[0] ? 'true' : 'false',
          onclick: function () { mode = m[0]; paintAdd(); } }, m[1]));
      });
      addBox.textContent = '';
      addBox.appendChild(modes.filter(function (m) { return m[0] === mode; })[0][2]());
    }

    /* ----- the part that updates as foods change ----- */
    function refresh() {
      if (!nameEdited) S.name = S.foods.length ? S.foods[0].name : '';
      nameF.input.value = S.name;
      foodsBox.textContent = '';
      S.foods.forEach(function (f, i) {
        var sv = isSaved(f);
        var heart = h('button', { class: 'icon-btn', type: 'button', 'aria-label': sv ? 'Saved to your foods' : 'Save this food' }, sv ? '♥' : '♡');
        heart.onclick = function () { if (isSaved(f)) return; saveFood(f); refresh(); if (mode === 'saved') paintAdd(); };
        var rm = h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Remove ' + f.name, onclick: function () { S.foods.splice(i, 1); refresh(); } }, '✕');
        foodsBox.appendChild(h('div', { class: 'fline' }, h('div', { class: 'ft' }, foodLine(f)), heart, rm));
      });
      totBox.textContent = '';
      saveBtn.disabled = !S.foods.length;
      if (!S.foods.length) { totBox.appendChild(h('p', { class: 'sub' }, 'Add a food to start your meal.')); return; }
      var T = totalsOf(S.foods);
      totBox.appendChild(h('p', { class: 'total' }, 'Meal total: ' + T.k + ' kcal, ' + T.p + ' g protein'));
    }

    appEl.textContent = '';
    if (single) {
      appEl.appendChild(h('div', { class: 'screen' }, h('h1', {}, who === 'his' ? 'Add a food (His)' : 'Add a food (Hers)'), helpLine(C.help.foodAddLine),
        modeSeg, addBox, h('div', { class: 'hbtns' }, cancelBtn)));
      paintAdd();
    } else {
      appEl.appendChild(h('div', { class: 'screen' }, h('h1', {}, who === 'his' ? 'His saved meal' : 'Her saved meal'), helpLine(C.help.builderLine),
        h('h2', { class: 'part' }, 'Add a food'), modeSeg, addBox,
        h('h2', { class: 'part' }, 'Your meal'), foodsBox, totBox, nameF.el,
        h('div', { class: 'hbtns' }, saveBtn, cancelBtn),
        delBtn ? h('div', { class: 'delzone' }, delBtn) : null));
      paintAdd(); refresh();
    }
    window.scrollTo(0, 0);
  }

  /* ---------- start, and offline copy ---------- */
  renderToday();
  document.addEventListener('visibilitychange', function () {
    /* a new day while the app was open in the background */
    if (document.visibilityState === 'visible' && document.querySelector('.today-top')) {
      var d = document.querySelector('.today-top .d');
      var now = new Date(); var want = DAYS[now.getDay()] + ', ' + shortDate(now, false);
      if (d && d.textContent !== want) renderToday();
    }
  });
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () { /* ignore */ }); });
  }
})();
