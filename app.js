/* Meal app behavior. All words and numbers come from content.js. */
(function () {
  'use strict';
  var C = window.CONTENT;
  var appEl = document.getElementById('app');
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var KEEP_DAYS = 30;
  var openMeal = null; /* the meal row that is open on the current screen */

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

  /* ---------- dates and plan weeks ---------- */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function isoOf(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseIso(s) { var a = s.split('-'); return new Date(+a[0], +a[1] - 1, +a[2]); }
  function dayNumber(d) {
    var a = C.plan.start.split('-');
    return Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(+a[0], +a[1] - 1, +a[2])) / 86400000);
  }
  /* week 0 = before the plan starts; the menu keeps alternating after week 4 */
  function weekOf(d) { var n = dayNumber(d); return n < 0 ? 0 : Math.floor(n / 7) + 1; }
  function menuOf(d) { var w = weekOf(d); return w === 0 ? 0 : ((w % 2 === 1) ? 0 : 1); }
  function shortDate(d, withYear) { return MON[d.getMonth()] + ' ' + d.getDate() + (withYear ? ', ' + d.getFullYear() : ''); }

  /* ---------- saved picks (on this phone only) ---------- */
  function allPicks() { var p = store.get('picks', {}); return (p && typeof p === 'object' && !Array.isArray(p)) ? p : {}; }
  function prune(p) {
    var keys = Object.keys(p).filter(function (k) {
      var x = p[k]; return x && ((x.his && Object.keys(x.his).length) || (x.her && Object.keys(x.her).length));
    }).sort().reverse();
    var out = {};
    keys.slice(0, KEEP_DAYS).forEach(function (k) { out[k] = p[k]; });
    return out;
  }
  function setPick(iso, who, meal, opt) {
    var p = allPicks();
    if (!p[iso]) p[iso] = { his: {}, her: {} };
    if (!p[iso][who]) p[iso][who] = {};
    if (p[iso][who][meal] === opt) delete p[iso][who][meal]; else p[iso][who][meal] = opt;
    store.set('picks', prune(p));
  }
  function getPick(iso, who, meal) {
    var p = allPicks(); return p[iso] && p[iso][who] ? p[iso][who][meal] : undefined;
  }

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
  function thisWeeksMenu(idx) { var now = new Date(); return weekOf(now) > 0 && menuOf(now) === idx; }
  function optionCard(menuIdx, row, view) {
    if (view === 'his' && row.seafood) return null;
    var cls = 'opt ' + (row.seafood ? 'sea' : 'menu' + (menuIdx + 1));
    var parts = [h('p', { class: 'ol' }, row.opt)];
    if (!row.seafood && view !== 'her') parts.push(h('div', { class: 'pl' }, h('span', { class: 'who' }, 'His portion'), row.his));
    if (view !== 'his') parts.push(h('div', { class: 'pl' }, h('span', { class: 'who' }, 'Her portion'), row.her));
    return h('div', { class: cls }, parts);
  }
  /* a pick of one of your own saved meals is stored as own:<id>:<name> */
  function isOwnPick(p) { return typeof p === 'string' && p.indexOf('own:') === 0; }
  function ownPickName(p) { return p.slice(p.indexOf(':', 4) + 1); }
  function pickWord(meal, p) {
    if (p === undefined) return 'no pick';
    if (isOwnPick(p)) return ownPickName(p);
    var sea = meal.rows.filter(function (r) { return r.seafood; })[0];
    return (sea && p === sea.opt) ? 'Seafood' : p;
  }
  function pickSummary(iso, meal, view) {
    var bits = [];
    if (view !== 'her') bits.push('His: ' + pickWord(meal, getPick(iso, 'his', meal.name)));
    if (view !== 'his') bits.push('Her: ' + pickWord(meal, getPick(iso, 'her', meal.name)));
    return bits.join(' · ');
  }
  /* one meal as a tap-to-open row */
  function mealRow(menuIdx, meal, iso, view, open, onHead) {
    var sub = iso ? h('span', { class: 'acc-sub' }, pickSummary(iso, meal, view)) : null;
    var arrow = h('span', { class: 'acc-arrow', 'aria-hidden': 'true' }, open ? '▾' : '▸');
    var head = h('button', { class: 'acc-head', type: 'button', 'aria-expanded': open ? 'true' : 'false' },
      h('span', { class: 'acc-name' }, meal.name), arrow, sub);
    var body = h('div', { class: 'acc-body' });
    if (iso) {
      body.appendChild(helpLine(C.help.openLine));
      if (view !== 'his' && meal.rows.some(function (r) { return r.seafood; })) body.appendChild(helpLine(C.help.seafoodLine));
      var OWN = ownData();
      if (['his', 'her'].some(function (w) {
        return (w === 'his' ? view !== 'her' : view !== 'his') && OWN[w].meals.some(function (m) { return m.menu === menuIdx && m.meal === meal.name; });
      })) body.appendChild(helpLine(C.help.savedMealsLine));
    }
    meal.rows.forEach(function (r) { var c = optionCard(menuIdx, r, view); if (c) body.appendChild(c); });
    if (iso) {
      var picks = h('div', { class: 'picks' });
      ['his', 'her'].forEach(function (who) {
        if ((who === 'his' && view === 'her') || (who === 'her' && view === 'his')) return;
        var seg = h('div', { class: 'seg' });
        meal.rows.filter(function (r) { return who === 'her' || !r.seafood; }).forEach(function (r) {
          var b = h('button', { class: 'btn', type: 'button' }, r.seafood ? 'Seafood' : r.opt);
          function paint() {
            var on = getPick(iso, who, meal.name) === r.opt;
            b.className = 'btn ' + (on ? 'on' : 'off');
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
          }
          b.onclick = function () {
            setPick(iso, who, meal.name, r.opt); repaint();
            sub.textContent = pickSummary(iso, meal, view);
          };
          b._paint = paint; paint();
          seg.appendChild(b);
        });
        ownData()[who].meals.filter(function (m) { return m.menu === menuIdx && m.meal === meal.name; }).forEach(function (m) {
          var ob = h('button', { class: 'btn', type: 'button' }, m.name);
          function opaint() {
            var cur = getPick(iso, who, meal.name), on = isOwnPick(cur) && cur.indexOf('own:' + m.id + ':') === 0;
            ob.className = 'btn ' + (on ? 'on' : 'off');
            ob.setAttribute('aria-pressed', on ? 'true' : 'false');
          }
          ob.onclick = function () {
            var cur = getPick(iso, who, meal.name);
            setPick(iso, who, meal.name, (isOwnPick(cur) && cur.indexOf('own:' + m.id + ':') === 0) ? cur : 'own:' + m.id + ':' + m.name);
            repaint(); sub.textContent = pickSummary(iso, meal, view);
          };
          ob._paint = opaint; opaint();
          seg.appendChild(ob);
        });
        picks.appendChild(h('div', { class: 'lab' }, who === 'his' ? 'His pick' : 'Her pick'));
        picks.appendChild(seg);
      });
      function repaint() { Array.prototype.forEach.call(picks.querySelectorAll('button'), function (b) { b._paint(); }); }
      body.appendChild(picks);
    }
    body.hidden = !open;
    var box = h('div', { class: 'acc menu' + (menuIdx + 1) }, head, body);
    box._open = function (on) {
      body.hidden = !on; arrow.textContent = on ? '▾' : '▸'; head.setAttribute('aria-expanded', on ? 'true' : 'false');
    };
    head.onclick = function () { onHead(box, meal.name, head); };
    return box;
  }
  /* all meals of a menu; opening one closes the others */
  function mealsList(menuIdx, iso) {
    var view = getView(), list = h('div', { class: 'acclist' }), rows = [];
    C.menus[menuIdx].meals.forEach(function (meal) {
      var row = mealRow(menuIdx, meal, iso, view, openMeal === meal.name, function (box, name, head) {
        var willOpen = openMeal !== name;
        rows.forEach(function (r) { r._open(false); });
        openMeal = willOpen ? name : null;
        if (willOpen) { box._open(true); head.scrollIntoView({ block: 'start' }); }
      });
      rows.push(row); list.appendChild(row);
    });
    return list;
  }

  /* ---------- screens ---------- */
  function renderToday(keepOpen) {
    keepOpen = keepOpen === true;
    var y = keepOpen ? window.scrollY : 0;
    if (!keepOpen) openMeal = null;
    var now = new Date(), iso = isoOf(now), w = weekOf(now), m = menuOf(now);
    appEl.textContent = '';
    var top = h('div', { class: 'today-top' },
      h('div', { class: 'd' }, DAYS[now.getDay()] + ', ' + shortDate(now, false)),
      h('div', { class: 'w' }, w === 0 ? 'Plan starts Monday, Oct 26 \u00b7 Menu 1' : 'Week ' + w + ' \u00b7 Menu ' + (m + 1)));
    var scr = h('div', { class: 'screen' }, h('h1', {}, 'Meals'), top,
      viewSwitch(function () { renderToday(true); }), helpLine(C.help.switchLine), helpLine(C.help.rowsLine), mealsList(m, iso));
    var nav = h('div', { class: 'nav' });
    function go(label, fn) { nav.appendChild(h('button', { class: 'btn alt', type: 'button', onclick: fn }, label)); }
    function goMenu(idx) {
      nav.appendChild(h('button', { class: 'btn alt', type: 'button', onclick: function () { renderMenu(idx); } },
        h('span', {}, C.menus[idx].name),
        h('span', { class: 'navsub' }, C.help.menuUse[idx]),
        thisWeeksMenu(idx) ? h('span', { class: 'tag' }, C.help.thisWeek) : null));
    }
    goMenu(0);
    goMenu(1);
    go(C.how.title, renderHow);
    go(C.dairy.title, renderDairy);
    go(C.rules.title, renderRules);
    go(C.flavors.title, renderFlavors);
    go(C.own.title, renderOwn);
    go(C.numbers.title, renderNumbers);
    go('Past days', renderHistory);
    go('Theme', renderTheme);
    scr.appendChild(nav);
    appEl.appendChild(scr);
    window.scrollTo(0, y);
  }
  function renderMenu(idx, keepOpen) {
    keepOpen = keepOpen === true;
    var y = keepOpen ? window.scrollY : 0;
    if (!keepOpen) openMeal = null;
    appEl.textContent = '';
    var scr = h('div', { class: 'screen' }, backBtn(), h('h1', {}, C.menus[idx].name),
      thisWeeksMenu(idx) ? h('span', { class: 'tag' }, C.help.thisWeek) : null,
      helpLine(C.help.menuUse[idx]), helpLine(C.help.menuBrowse),
      viewSwitch(function () { renderMenu(idx, true); }), mealsList(idx, null));
    scr.appendChild(backBtn());
    appEl.appendChild(scr); window.scrollTo(0, y);
  }
  function renderHow() {
    appEl.textContent = '';
    var H = C.how;
    appEl.appendChild(h('div', { class: 'screen' }, backBtn(), heading(H.title, H.purpose),
      bulletList(H.bullets),
      h('p', { class: 'sublabel' }, H.seafoodHead), bulletList(H.seafoodBullets), backBtn()));
    window.scrollTo(0, 0);
  }
  function renderDairy() {
    appEl.textContent = '';
    var D = C.dairy;
    appEl.appendChild(h('div', { class: 'screen' }, backBtn(), heading(D.title, D.purpose),
      h('p', {}, D.intro),
      D.rows.map(function (r) { return h('div', { class: 'kv' }, h('b', {}, r[0]), h('span', { class: 'k' }, 'Adds'), r[1]); }),
      h('p', {}, D.note), backBtn()));
    window.scrollTo(0, 0);
  }
  function renderRules() {
    appEl.textContent = '';
    var R = C.rules;
    appEl.appendChild(h('div', { class: 'screen' }, backBtn(), heading(R.title, R.purpose), bulletList(R.items), backBtn()));
    window.scrollTo(0, 0);
  }
  function renderFlavors() {
    appEl.textContent = '';
    var F = C.flavors;
    appEl.appendChild(h('div', { class: 'screen' }, backBtn(), heading(F.title, F.purpose),
      h('p', {}, F.intro),
      F.rows.map(function (r) {
        return h('div', { class: 'kv' }, h('b', {}, r[0]),
          h('span', { class: 'k' }, 'What to use'), r[1], h('span', { class: 'k' }, 'Try it on'), r[2]);
      }),
      bulletList(F.bullets), backBtn()));
    window.scrollTo(0, 0);
  }
  function renderNumbers() {
    appEl.textContent = '';
    var N = C.numbers;
    appEl.appendChild(h('div', { class: 'screen' }, backBtn(), heading(N.title, N.purpose), h('p', {}, N.text), backBtn()));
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
  function pickLine(day, who) {
    var picks = day[who] || {}, bits = [];
    C.menus[0].meals.forEach(function (meal) {
      if (picks[meal.name]) bits.push(meal.name + ': ' + (isOwnPick(picks[meal.name]) ? ownPickName(picks[meal.name]) : picks[meal.name]));
    });
    return bits.length ? h('p', {}, (who === 'his' ? 'His: ' : 'Her: ') + bits.join(' · ')) : null;
  }
  function renderHistory() {
    appEl.textContent = '';
    var p = prune(allPicks()), keys = Object.keys(p).sort().reverse(), armed = false, tm = null;
    var list = h('div', {});
    if (!keys.length) list.appendChild(h('p', { class: 'sub' }, C.help.historyEmpty));
    keys.forEach(function (k) {
      var d = parseIso(k), mi = menuOf(d);
      list.appendChild(h('div', { class: 'hday' },
        h('b', {}, shortDate(d, true) + ' · Menu ' + (mi + 1)), pickLine(p[k], 'his'), pickLine(p[k], 'her')));
    });
    var clr = h('button', { class: 'btn alt', type: 'button' }, 'Clear history');
    clr.onclick = function () {
      if (!armed) {
        armed = true; clr.textContent = 'Tap again to clear';
        tm = setTimeout(function () { armed = false; clr.textContent = 'Clear history'; }, 4000);
        return;
      }
      clearTimeout(tm); store.set('picks', {}); renderHistory();
    };
    appEl.appendChild(h('div', { class: 'screen' },
      h('h1', {}, 'Past days'), h('p', { class: 'sub' }, 'Your last 30 days, on this phone only.'), helpLine(C.help.historyLine), list,
      h('div', { class: 'hbtns' }, h('button', { class: 'btn', type: 'button', onclick: renderToday }, 'Back'), keys.length ? clr : null)));
    window.scrollTo(0, 0);
  }

  /* ---------- My Own Foods (kept on this phone only) ---------- */
  var PROTEIN_MEALS = ['Breakfast', 'Lunch', 'Dinner'];
  /* Add-ons the app can suggest. All are foods already on the menus; values from USDA FoodData Central. */
  var ADDONS = [
    { n: 'Part-skim string cheese', per: 1, u: 'oz', k: 84, p: 6.7 },
    { n: 'Plain nonfat Greek yogurt', per: 4, u: 'oz', k: 67, p: 11.7 },
    { n: 'Hard-boiled egg', per: 1, u: 'hard-boiled egg', pl: 'hard-boiled eggs', self: true, k: 72, p: 6.2 },
    { n: '1% milk', per: 1, u: 'cup', pl: 'cups', k: 105, p: 8.2 },
    { n: 'Baked chicken breast', per: 1, u: 'oz', k: 46, p: 8.6 },
    { n: 'Shelled edamame', per: 0.5, u: 'cup', pl: 'cups', k: 112, p: 9.2 },
    { n: 'Banana', per: 0.5, u: 'banana', pl: 'bananas', self: true, k: 61, p: 0.5 },
    { n: 'Blueberries', per: 0.5, u: 'cup', pl: 'cups', k: 48, p: 0.5 },
    { n: 'Apple', per: 1, u: 'small apple', pl: 'small apples', self: true, k: 101, p: 0.3 }
  ];
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function clone(x) { return JSON.parse(JSON.stringify(x)); }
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
  function swapMeals() { return C.menus[0].meals.filter(function (m) { return m.name !== 'Drink'; }).map(function (m) { return m.name; }); }
  function optRow(menuIdx, mealName, opt) {
    var ms = C.menus[menuIdx].meals.filter(function (m) { return m.name === mealName; })[0];
    return ms ? ms.rows.filter(function (r) { return r.opt === opt; })[0] : null;
  }
  function optNums(m, who) {
    var r = optRow(m.menu, m.meal, m.opt); if (!r) return null;
    var x = r[who] && r[who].match(/\((\d+) kcal, (\d+) g\)\s*$/);
    return x ? { k: +x[1], p: +x[2] } : null;
  }
  /* the swap rule: no more calories than the option, no more than about 100 fewer, and 20 g protein for breakfast, lunch, dinner */
  function checkSwap(m, who) {
    var T = totalsOf(m.foods), N = optNums(m, who), msgs = [], res = { T: T, N: N, msgs: msgs, over: false, under: false, lowP: false, ok: false };
    if (!N || !m.foods.length) return res;
    if (T.k > N.k) { res.over = true; msgs.push('Too many calories: ' + (T.k - N.k) + ' over ' + m.opt + ' (' + N.k + ' kcal).'); }
    else if (T.k < N.k - 100) { res.under = true; msgs.push('Too few calories: ' + (N.k - T.k) + ' under. Stay within about 100 under (' + (N.k - 100) + ' kcal).'); }
    if (PROTEIN_MEALS.indexOf(m.meal) >= 0 && T.p < 20) { res.lowP = true; msgs.push('Too little protein: needs at least 20 g (has ' + T.p + ' g).'); }
    res.ok = !msgs.length;
    return res;
  }
  function addonFood(a, n) {
    return { name: a.n, qty: n * a.per, unit: a.u, unitPl: a.pl, kpu: a.k / a.per, ppu: a.p / a.per, src: 'addon' };
  }
  function addonText(a, n) {
    var f = addonFood(a, n), amt = fAmt(f);
    return a.self ? amt : amt + ' ' + a.n.charAt(0).toLowerCase() + a.n.slice(1);
  }
  /* up to 3 add-ons that fix too few calories or too little protein without going over the option */
  function suggestAdds(S, c) {
    var maxAdd = c.N.k - c.T.k, minAdd = c.under ? (c.N.k - 100 - c.T.k) : 0, needP = c.lowP ? (20 - c.T.p) : 0;
    var mid = (minAdd + maxAdd) / 2, strict = [], loose = [];
    ADDONS.forEach(function (a) {
      var bs = null, bl = null;
      for (var n = 1; n <= 3; n++) {
        var k = Math.round(n * a.k), p = Math.round(n * a.p);
        if (k > maxAdd) continue;
        var cand = { a: a, n: n, k: k, p: p };
        if (k >= minAdd && p >= needP) {
          if (!bs || Math.abs(k - mid) < Math.abs(bs.k - mid)) bs = cand;
        }
        if (!bl || (needP ? p > bl.p : k > bl.k)) bl = cand;
      }
      if (bs) strict.push(bs); else if (bl) loose.push(bl);
    });
    function byP(x, y) { return y.p - x.p; }
    function byMid(x, y) { return Math.abs(x.k - mid) - Math.abs(y.k - mid); }
    var list = strict.length ? strict : loose;
    list.sort(needP ? byP : (strict.length ? byMid : function (x, y) { return y.k - x.k; }));
    return list.slice(0, 3);
  }
  /* too many calories: how much of the highest-calorie food fits */
  function fitFix(S, c) {
    var over = c.T.k - c.N.k, top = null;
    S.foods.forEach(function (f, i) { if (!top || fK(f) > fK(S.foods[top.i])) top = { f: f, i: i }; });
    if (!top) return null;
    var f = top.f, target = fK(f) - over;
    if (target <= 0) return { f: f, remove: true };
    var newQ = target / f.kpu, q, others = c.T.k - fK(f);
    if (f.typed) {
      q = Math.floor(newQ * 100) / 100; if (q <= 0) return { f: f, remove: true };
      return { f: f, q: q, text: Math.floor(q * 100) + '%', typed: true };
    }
    var step = f.unit === 'g' ? 1 : 0.25;
    q = Math.round(newQ / step) * step;
    while (q > 0 && others + Math.round(q * f.kpu) > c.N.k) q -= step;
    if (q <= 0) return { f: f, remove: true };
    return { f: f, q: q, text: fAmt(f, q) };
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

  function ownSection(who, label, D) {
    var sec = h('div', { class: 'own-sec' }, h('h2', { class: 'part' }, label));
    sec.appendChild(h('p', { class: 'sublabel' }, 'Saved meals'));
    if (!D.meals.length) sec.appendChild(h('p', { class: 'sub' }, 'None yet.'));
    D.meals.forEach(function (m) {
      var c = checkSwap(m, who);
      sec.appendChild(h('button', { class: 'own-item', type: 'button', onclick: function () { renderBuilder(who, m.id); } },
        h('b', {}, m.name),
        h('span', { class: 'fa' }, 'Menu ' + (m.menu + 1) + ' · ' + m.meal + ' · ' + m.opt),
        h('span', { class: 'fn' }, c.T.k + ' kcal · ' + c.T.p + ' g protein'),
        c.msgs.map(function (x) { return h('span', { class: 'warn-t' }, x); })));
    });
    sec.appendChild(h('p', { class: 'sublabel' }, 'Saved foods'));
    if (!D.foods.length) sec.appendChild(h('p', { class: 'sub' }, 'None yet.'));
    D.foods.forEach(function (f) {
      sec.appendChild(h('button', { class: 'own-item', type: 'button', onclick: function () { renderFoodEdit(who, f.id); } }, foodLine(f)));
    });
    sec.appendChild(h('button', { class: 'btn', type: 'button', onclick: function () { renderBuilder(who, null); } }, 'Add a swap'));
    return sec;
  }
  function renderOwn(keep) {
    keep = keep === true;
    var y = keep ? window.scrollY : 0, O = ownData(), view = getView(), W = C.own;
    appEl.textContent = '';
    var scr = h('div', { class: 'screen' }, backBtn(), heading(W.title, W.purpose), bulletList(W.bullets),
      helpLine(C.help.ownLine1), helpLine(C.help.ownLine2), viewSwitch(function () { renderOwn(true); }));
    [['his', 'His'], ['her', 'Hers']].forEach(function (w) {
      if ((w[0] === 'his' && view === 'her') || (w[0] === 'her' && view === 'his')) return;
      scr.appendChild(ownSection(w[0], w[1], O[w[0]]));
    });
    scr.appendChild(backBtn());
    appEl.appendChild(scr); window.scrollTo(0, y);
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

  /* the swap builder */
  function renderBuilder(who, id) {
    var D = ownData()[who], ex = null, now = new Date();
    D.meals.forEach(function (m) { if (m.id === id) ex = m; });
    var S = ex ? clone(ex) : { id: null, menu: weekOf(now) > 0 ? menuOf(now) : 0, meal: swapMeals()[0], opt: null, name: '', foods: [] };
    var nameEdited = !!ex && !!S.name, mode = 'search';
    function curD() { return ownData()[who]; }
    function opts() {
      var ms = C.menus[S.menu].meals.filter(function (m) { return m.name === S.meal; })[0];
      return ms.rows.filter(function (r) { return who === 'her' || !r.seafood; });
    }
    function fixOpt() { var o = opts(); if (!o.some(function (r) { return r.opt === S.opt; })) S.opt = o[0].opt; }
    fixOpt();

    var menuSel = h('select', {}, C.menus.map(function (mn, i) { return h('option', { value: String(i) }, mn.name); }));
    var mealSel = h('select', {}, swapMeals().map(function (n) { return h('option', { value: n }, n); }));
    var optSel = h('select', {});
    function fillOpt() {
      optSel.textContent = '';
      opts().forEach(function (r) { optSel.appendChild(h('option', { value: r.opt }, r.opt)); });
      optSel.value = S.opt;
    }
    menuSel.value = String(S.menu); mealSel.value = S.meal; fillOpt();
    menuSel.onchange = function () { S.menu = +menuSel.value; fixOpt(); fillOpt(); refresh(); };
    mealSel.onchange = function () { S.meal = mealSel.value; fixOpt(); fillOpt(); refresh(); };
    optSel.onchange = function () { S.opt = optSel.value; refresh(); };

    var info = h('p', { class: 'optinfo' }), addBox = h('div', {}), foodsBox = h('div', {}), totBox = h('div', {}), sugBox = h('div', {});
    var nameF = field('Meal name', { type: 'text', autocomplete: 'off' });
    nameF.input.oninput = function () { nameEdited = true; S.name = nameF.input.value; };
    var saveBtn = h('button', { class: 'btn', type: 'button' }, 'Save meal');
    saveBtn.onclick = function () {
      if (!S.foods.length) return;
      var O2 = ownData(), rec = { id: S.id || uid(), name: (S.name || '').trim() || S.foods[0].name, menu: S.menu, meal: S.meal, opt: S.opt, foods: clone(S.foods) };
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
    function addFood(f) { S.foods.push(f); refresh(); }

    /* ----- ways to add a food ----- */
    var lc = null;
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
        var add = h('button', { class: 'btn', type: 'button' }, 'Add to swap');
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
      var add = h('button', { class: 'btn', type: 'button' }, 'Add to swap');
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
      var add = h('button', { class: 'btn', type: 'button' }, 'Add to swap');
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
      if (!L.length) box.appendChild(h('p', { class: 'sub' }, 'No saved foods yet. Tap ♡ on a food in your swap to save it.'));
      L.forEach(function (f) {
        box.appendChild(h('button', { class: 'own-item', type: 'button', onclick: function () { var c = clone(f); delete c.id; addFood(c); } }, foodLine(f)));
      });
      return box;
    }
    var modes = [['search', 'Search USDA', searchPanel], ['label', 'Package label', labelPanel], ['typed', 'Type it in', typedPanel], ['saved', 'Saved foods', savedPanel]];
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
      var N = optNums(S, who);
      info.textContent = N ? 'Option: ' + N.k + ' kcal, ' + N.p + ' g' : '';
      foodsBox.textContent = '';
      S.foods.forEach(function (f, i) {
        var sv = isSaved(f);
        var heart = h('button', { class: 'icon-btn', type: 'button', 'aria-label': sv ? 'Saved to your foods' : 'Save this food' }, sv ? '♥' : '♡');
        heart.onclick = function () {
          if (isSaved(f)) return;
          var O2 = ownData(), c = clone(f); c.id = uid(); O2[who].foods.push(c); saveOwn(O2); refresh(); if (mode === 'saved') paintAdd();
        };
        var rm = h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Remove ' + f.name, onclick: function () { S.foods.splice(i, 1); refresh(); } }, '✕');
        foodsBox.appendChild(h('div', { class: 'fline' }, h('div', { class: 'ft' }, foodLine(f)), heart, rm));
      });
      totBox.textContent = ''; sugBox.textContent = '';
      var c = checkSwap(S, who);
      saveBtn.disabled = !S.foods.length;
      if (!S.foods.length) { totBox.appendChild(h('p', { class: 'sub' }, 'Add a food to check the swap rule.')); return; }
      totBox.appendChild(h('p', { class: 'total' }, 'Swap total: ' + c.T.k + ' kcal, ' + c.T.p + ' g protein'));
      if (c.ok) totBox.appendChild(h('p', { class: 'ok-t' }, 'Fits the swap rule'));
      c.msgs.forEach(function (m) { totBox.appendChild(h('p', { class: 'warn-t' }, m)); });
      if (c.over) {
        var fx = fitFix(S, c);
        if (fx && fx.remove) {
          sugBox.appendChild(h('div', { class: 'sugg' }, h('span', {}, 'To fit, take out ' + fx.f.name + ' or use a smaller amount.')));
        } else if (fx) {
          var useB = h('button', { class: 'btn small', type: 'button', onclick: function () { fx.f.qty = fx.q; refresh(); } }, 'Use this amount');
          sugBox.appendChild(h('div', { class: 'sugg' }, h('span', {}, 'To fit, use about ' + fx.text + ' of ' + fx.f.name + (fx.typed && fx.f.amount ? ' (' + fx.f.amount + ')' : '') + ' instead.'), useB));
        }
      } else if (c.under || c.lowP) {
        var L = suggestAdds(S, c);
        if (L.length) sugBox.appendChild(h('p', { class: 'sublabel' }, 'Ways to fix it'));
        L.forEach(function (s) {
          sugBox.appendChild(h('div', { class: 'sugg' },
            h('span', {}, 'Add ' + addonText(s.a, s.n) + ' (+' + s.k + ' kcal, +' + s.p + ' g)'),
            h('button', { class: 'btn small', type: 'button', onclick: function () { addFood(addonFood(s.a, s.n)); } }, 'Add')));
        });
        if (!L.length) sugBox.appendChild(h('p', { class: 'sub' }, 'No single add-on fits. Try a larger food or a different amount.'));
      }
    }

    appEl.textContent = '';
    appEl.appendChild(h('div', { class: 'screen' }, h('h1', {}, who === 'his' ? 'His swap' : 'Her swap'), helpLine(C.help.builderLine),
      h('h2', { class: 'part' }, 'Swaps for'),
      h('label', { class: 'field' }, h('span', { class: 'fl' }, 'Menu'), menuSel),
      h('label', { class: 'field' }, h('span', { class: 'fl' }, 'Meal'), mealSel),
      h('label', { class: 'field' }, h('span', { class: 'fl' }, 'Option'), optSel), info,
      h('h2', { class: 'part' }, 'Add a food'), modeSeg, addBox,
      h('h2', { class: 'part' }, 'Your swap'), foodsBox, totBox, sugBox, nameF.el,
      h('div', { class: 'hbtns' }, saveBtn, cancelBtn),
      delBtn ? h('div', { class: 'delzone' }, delBtn) : null));
    paintAdd(); refresh();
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
