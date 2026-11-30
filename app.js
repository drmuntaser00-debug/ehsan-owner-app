(function () {
'use strict';

var S = window.STRINGS, C = window.CONFIG;
var tg = window.Telegram && window.Telegram.WebApp;
var $app = document.getElementById('app');
var $tabs = document.getElementById('tabs');
var $toast = document.getElementById('toast');
var ACCENT = '#1f6b4f';

/* ------------------------------------------------------------------ */
/* small helpers                                                       */
/* ------------------------------------------------------------------ */

function h(tag, attrs) {
  var e = document.createElement(tag);
  if (attrs) {
    Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k === 'value') e.value = v;
      else if (k === 'checked') e.checked = true;
      else if (k === 'disabled') e.disabled = true;
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    });
  }
  for (var i = 2; i < arguments.length; i++) add(e, arguments[i]);
  return e;
}
function add(e, c) {
  if (c == null || c === false) return;
  if (c === 'null' || c === 'undefined') return;
  if (Array.isArray(c)) { c.forEach(function (x) { add(e, x); }); return; }
  e.append(c.nodeType ? c : document.createTextNode(String(c)));
}

var ICONS = {
  plus: 'M12 5v14M5 12h14',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16.5 16.5L21 21',
  edit: 'M4 20l1-4L16 5l3 3L8 19l-4 1zM14 7l3 3',
  trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10 11v6M14 11v6',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9.5h.01',
  check: 'M5 12.5l4.5 4.5L19 7.5'
};
function icon(name) {
  var ns = 'http://www.w3.org/2000/svg';
  var s = document.createElementNS(ns, 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('class', 'i');
  s.setAttribute('aria-hidden', 'true');
  var p = document.createElementNS(ns, 'path');
  p.setAttribute('d', ICONS[name]);
  s.appendChild(p);
  return s;
}

function toWestern(s) {
  return String(s == null ? '' : s)
    .replace(/[٠-٩]/g, function (d) { return d.charCodeAt(0) - 0x660; })
    .replace(/[۰-۹]/g, function (d) { return d.charCodeAt(0) - 0x6F0; })
    .replace(/٫/g, '.').replace(/٬/g, ',');
}
// "95", "٩٥", "1,234.50", "95 جنيه" -> number; anything else -> NaN
function parseNum(raw) {
  var s = toWestern(raw).trim();
  if (!s || /[-−–]/.test(s)) return NaN;
  var m = s.match(/^\D*?(\d[\d.,]*)\D*$/);
  if (!m) return NaN;
  s = m[1].replace(/[.,]+$/, '');
  if (s.indexOf(',') > -1 && s.indexOf('.') > -1) s = s.replace(/,/g, '');
  else if (s.indexOf(',') > -1) s = /^\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.');
  if ((s.match(/\./g) || []).length > 1) return NaN;
  var n = Number(s);
  return isFinite(n) ? n : NaN;
}
function parseStock(raw) {
  var s = toWestern(raw).replace(/[\s,]/g, '');
  if (s === '') return 0;
  return /^\d{1,9}$/.test(s) ? Number(s) : NaN;
}
function norm(s) {
  return toWestern(s).toLowerCase()
    .replace(/[ً-ٰٟـ]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .trim();
}
function debounce(fn, ms) { var t; return function () { var a = arguments; clearTimeout(t); t = setTimeout(function () { fn.apply(null, a); }, ms); }; }

function cur() { return (ME && ME.store && ME.store.currency) || 'EGP'; }
function money(n) {
  var v = Number(n);
  var s = isFinite(v) ? v.toLocaleString('en-US', { maximumFractionDigits: 3 }) : '0';
  return s + ' ' + (S.currencyShort[cur()] || cur());
}
function pad(n) { return String(n).padStart(2, '0'); }
function fmtTime(v) {
  if (!v) return '';
  var d = new Date(v);
  if (isNaN(d)) return '';
  var now = new Date();
  var t = pad(d.getHours()) + ':' + pad(d.getMinutes());
  var day = function (x) { return new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(); };
  var diff = Math.round((day(now) - day(d)) / 864e5);
  if (diff === 0) return S.time.today + ' ' + t;
  if (diff === 1) return S.time.yesterday + ' ' + t;
  return d.toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'long' }) + ' ' + t;
}
function fmtDate(v) {
  if (!v) return '';
  var d = new Date(String(v).slice(0, 10) + 'T00:00:00');
  return isNaN(d) ? '' : d.toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'long' });
}

/* ------------------------------------------------------------------ */
/* telegram ui                                                         */
/* ------------------------------------------------------------------ */

var toastTimer;
function toast(msg, bad) {
  $toast.textContent = msg;
  $toast.classList.toggle('bad', !!bad);
  $toast.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { $toast.classList.remove('on'); }, 2400);
}
function buzz(kind) { try { tg.HapticFeedback.notificationOccurred(kind); } catch (e) { /* older client */ } }
function fail(e) {
  buzz('error');
  toast(e instanceof ApiError ? e.message : S.err.generic, true);
  if (!(e instanceof ApiError)) console.error(e);
}
function ask(msg) {
  return new Promise(function (res) {
    try {
      if (tg.isVersionAtLeast('6.2')) tg.showConfirm(msg, function (ok) { res(!!ok); });
      else res(window.confirm(msg));
    } catch (e) { res(window.confirm(msg)); }
  });
}

var mainHandler = null;
function setMain(text, fn, disabled) {
  var mb = tg.MainButton;
  if (mainHandler) mb.offClick(mainHandler);
  mainHandler = fn;
  mb.hideProgress();
  mb.setText(text);
  mb.onClick(fn);
  if (disabled) mb.disable(); else mb.enable();
  mb.show();
}
function hideMain() {
  if (!tg) return;
  if (mainHandler) tg.MainButton.offClick(mainHandler);
  mainHandler = null;
  tg.MainButton.hideProgress();
  tg.MainButton.hide();
}
function busy(on) {
  if (on) { tg.MainButton.showProgress(false); tg.MainButton.disable(); }
  else { tg.MainButton.hideProgress(); tg.MainButton.enable(); }
}

function applyTheme() {
  var p = tg.themeParams || {};
  var r = document.documentElement;
  var set = function (k, v) { if (v) r.style.setProperty(k, v); else r.style.removeProperty(k); };
  set('--bg', p.bg_color);
  set('--text', p.text_color);
  set('--hint', p.hint_color);
  set('--secondary-bg', p.secondary_bg_color);
  r.setAttribute('data-scheme', tg.colorScheme === 'dark' ? 'dark' : 'light');
  try { tg.setHeaderColor(p.bg_color || '#faf8f4'); tg.setBackgroundColor(p.bg_color || '#faf8f4'); } catch (e) { /* optional */ }
  // one accent colour on purpose: the main button follows it instead of the chat theme button
  try { tg.MainButton.setParams({ color: ACCENT, text_color: '#ffffff' }); } catch (e) { /* optional */ }
}

/* ------------------------------------------------------------------ */
/* api                                                                 */
/* ------------------------------------------------------------------ */

function ApiError(status, code, message) {
  this.status = status; this.code = code; this.message = message;
}
ApiError.prototype = Object.create(Error.prototype);

var initData = '';
var storeId = '';
var ME = null;

function qs(o) {
  return Object.keys(o || {}).filter(function (k) { return o[k] !== '' && o[k] != null && o[k] !== false; })
    .map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(o[k] === true ? '1' : o[k]); }).join('&');
}
function sessionEnded() {
  hideMain();
  $tabs.hidden = true;
  document.body.classList.remove('has-tabs');
  $app.replaceChildren(h('div', { class: 'block', text: S.sessionEnded }));
}
async function api(method, path, opt) {
  opt = opt || {};
  var q = opt.query ? qs(opt.query) : '';
  var url = String(C.API_BASE).replace(/\/$/, '') + path + (q ? '?' + q : '');
  var go = function () {
    var headers = { Authorization: 'tma ' + initData };
    if (storeId) headers['X-Store-Id'] = storeId;
    var body;
    if (opt.form) body = opt.form;
    else if (opt.body !== undefined) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(opt.body); }
    return fetch(url, { method: method, headers: headers, body: body, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' });
  };
  var res;
  try { res = await go(); } catch (e) { throw new ApiError(0, 'network', S.err.network); }
  if (res.status === 401) {
    initData = tg.initData || initData;
    try { res = await go(); } catch (e) { throw new ApiError(0, 'network', S.err.network); }
    if (res.status === 401) { sessionEnded(); throw new ApiError(401, 'unauthorized', S.sessionEnded); }
  }
  var data = null;
  try { data = await res.json(); } catch (e) { /* empty body */ }
  if (!res.ok) {
    var msg = data && typeof data.message_ar === 'string' && data.message_ar ? data.message_ar : (S.err[res.status] || S.err.generic);
    throw new ApiError(res.status, data && data.error, msg);
  }
  return data || {};
}

/* ------------------------------------------------------------------ */
/* navigation                                                          */
/* ------------------------------------------------------------------ */

var stack = [];
var runId = 0;
var tabId = null;

function killAll() { stack.forEach(function (e) { e.run = 0; }); }
function mount() {
  var top = stack[stack.length - 1];
  killAll();
  if (top.cleanup) { try { top.cleanup(); } catch (e) { /* ignore */ } top.cleanup = null; }
  top.dirty = false;
  hideMain();
  $app.replaceChildren();
  var root = stack.length === 1;
  $tabs.hidden = !root;
  document.body.classList.toggle('has-tabs', root);
  try { if (root) tg.BackButton.hide(); else tg.BackButton.show(); } catch (e) { /* optional */ }
  top.run = ++runId;
  var out = top.fn($app, top.args || {}, top);
  if (typeof out === 'function') top.cleanup = out;
  window.scrollTo(0, 0);
}
function push(fn, args) { stack.push({ fn: fn, args: args }); mount(); }
function replaceTop(fn, args) { var o = stack.pop(); if (o) o.run = 0; stack.push({ fn: fn, args: args }); mount(); }
function pop() { var o = stack.pop(); if (o) o.run = 0; mount(); }
async function back() {
  if (stack.length < 2) return;
  var top = stack[stack.length - 1];
  if (top.dirty && !(await ask(S.discard))) return;
  pop();
}
function goTab(id) {
  tabId = id;
  killAll();
  stack.length = 0;
  stack.push({ fn: TABS[id].screen, args: {} });
  renderTabs();
  mount();
}
function renderTabs() {
  $tabs.replaceChildren.apply($tabs, tabList().map(function (id) {
    return h('button', { type: 'button', class: 'tab', 'aria-current': id === tabId ? 'page' : null, onclick: function () { goTab(id); } }, S.tabs[id]);
  }));
}

/* ------------------------------------------------------------------ */
/* roles                                                               */
/* ------------------------------------------------------------------ */

function isOwner() { return ME.role === 'owner'; }
function canManage() { return ME.role === 'owner' || ME.role === 'manager'; }
function flags() { return ME.features || {}; }
function tabList() {
  var t = [];
  if (canManage()) t.push('products');
  if (flags().orders) t.push('orders');
  if (flags().conversations) t.push('conversations');
  t.push('more');
  return t;
}

/* ------------------------------------------------------------------ */
/* shared ui pieces                                                    */
/* ------------------------------------------------------------------ */

function titleBar(text, action) {
  var bk = stack.length > 1 ? h('button', { type: 'button', class: 'backbtn', 'aria-label': S.back, onclick: back }, '→ ' + S.back) : null;
  return h('div', { class: 'top' }, bk, h('h1', { class: 'title', text: text }), action || null);
}
function tap(el, fn) {
  el.setAttribute('role', 'button');
  el.setAttribute('tabindex', '0');
  el.addEventListener('click', fn);
  el.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); fn(); } });
  return el;
}
function skeleton(n, thumbs) {
  var box = h('div', { 'aria-hidden': 'true' });
  for (var i = 0; i < (n || 5); i++) {
    box.append(h('div', { class: 'sk-row' },
      thumbs ? h('div', { class: 'sk-box' }) : null,
      h('div', { class: 'sk-col' }, h('div', { class: 'sk w60' }), h('div', { class: 'sk w35' }))));
  }
  return box;
}
function errorBox(e, retry) {
  return h('div', { class: 'empty' },
    h('p', { text: e instanceof ApiError ? e.message : S.err.generic }),
    retry ? h('button', { type: 'button', class: 'btn', onclick: retry }, S.retry) : null);
}
function loadInto(scr, box, fetcher, render) {
  var run = scr.run;
  box.replaceChildren(skeleton(5, scr.thumbs));
  return fetcher().then(function (d) {
    if (scr.run !== run) return;
    box.replaceChildren();
    render(d);
  }).catch(function (e) {
    if (scr.run !== run) return;
    if (!(e instanceof ApiError)) console.error(e);
    if (e instanceof ApiError && e.status === 401) return;
    box.replaceChildren(errorBox(e, function () { loadInto(scr, box, fetcher, render); }));
  });
}
function block(text, retry) {
  hideMain();
  $tabs.hidden = true;
  document.body.classList.remove('has-tabs');
  $app.replaceChildren(h('div', { class: 'block' }, h('p', { text: text }), retry ? h('button', { type: 'button', class: 'btn gap', onclick: retry }, S.retry) : null));
}
function field(label, control, extra) {
  var err = h('div', { class: 'err' });
  var el = h('label', { class: 'field' }, h('span', { class: 'label', text: label }), control, extra || null, err);
  return {
    el: el, control: control,
    error: function (msg) { err.textContent = msg || ''; control.classList.toggle('invalid', !!msg); }
  };
}
function input(value, attrs) {
  var a = Object.assign({ class: 'in', type: 'text', autocomplete: 'off', value: value == null ? '' : String(value) }, attrs || {});
  return h('input', a);
}
function textarea(value, attrs) {
  var a = Object.assign({ class: 'in', value: value == null ? '' : String(value) }, attrs || {});
  return h('textarea', a);
}
function emptyState(text, buttons) {
  return h('div', { class: 'empty' }, h('p', { text: text }), buttons ? h('div', { class: 'btns' }, buttons) : null);
}
function copyText(text) {
  var done = function () { toast(S.copied); };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(done, function () { legacyCopy(text, done); });
  } else legacyCopy(text, done);
}
function legacyCopy(text, done) {
  var t = h('textarea', { class: 'in', value: text });
  document.body.append(t);
  t.select();
  try { document.execCommand('copy'); done(); } catch (e) { /* ignore */ }
  t.remove();
}
function footerVersion() {
  return h('div', { class: 'footer hint' }, S.version + ' ' + C.VERSION);
}

/* ------------------------------------------------------------------ */
/* products: list                                                      */
/* ------------------------------------------------------------------ */

var PS = { items: [], server: false, cursor: null, cats: [], q: '', cat: '', low: false, offer: false, noimg: false, shown: 50 };

function productQuery(cursor) {
  var q = { limit: PS.server ? 50 : 200 };
  if (PS.server) {
    q.query = PS.q; q.category = PS.cat;
    q.low_stock = PS.low; q.has_offer = PS.offer; q.no_image = PS.noimg;
  }
  if (cursor) q.cursor = cursor;
  return q;
}
function mergeCats(list) {
  var set = new Set(PS.cats);
  list.forEach(function (p) { if (p.category) set.add(p.category); });
  PS.cats = Array.from(set).sort(function (a, b) { return a.localeCompare(b, 'ar'); });
}
async function loadProducts() {
  PS.items = []; PS.cursor = null; PS.server = false; PS.shown = 50;
  var cursor = null, guard = 0, r;
  do {
    r = await api('GET', '/products', { query: productQuery(cursor) });
    PS.items = PS.items.concat(r.items || []);
    cursor = r.next_cursor || null;
    if (r.categories) PS.cats = r.categories;
    guard++;
  } while (cursor && PS.items.length < 2000 && guard < 12);
  mergeCats(PS.items);
  if (cursor) { PS.server = true; await loadServerPage(false); }
}
async function loadServerPage(more) {
  var r = await api('GET', '/products', { query: productQuery(more ? PS.cursor : null) });
  PS.items = more ? PS.items.concat(r.items || []) : (r.items || []);
  PS.cursor = r.next_cursor || null;
  mergeCats(PS.items);
}
function productMatches(p) {
  if (PS.q && norm(p.name).indexOf(norm(PS.q)) < 0) return false;
  if (PS.cat && p.category !== PS.cat) return false;
  if (PS.low && !(Number(p.stock) <= Number(ME.low_stock_threshold || 5))) return false;
  if (PS.offer && !p.offer) return false;
  if (PS.noimg && p.image) return false;
  return true;
}
function letterThumb(p) {
  return h('div', { class: 'thumb', 'aria-hidden': 'true', text: String(p.name || '').trim().charAt(0) });
}
function thumb(p) {
  if (!p.image) return letterThumb(p);
  var im = h('img', { class: 'thumb', src: p.image, alt: '', width: 48, height: 48, loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer' });
  im.addEventListener('error', function () { im.replaceWith(letterThumb(p)); });
  return im;
}
function stockText(p) {
  var n = Number(p.stock);
  if (n === 0) return S.products.out;
  if (n <= Number(ME.low_stock_threshold || 5)) return S.products.lowStock(n);
  return S.products.stock(n);
}
function productRow(p, onTap) {
  var low = Number(p.stock) <= Number(ME.low_stock_threshold || 5);
  var row = h('div', { class: 'row' + (p.active === false ? ' dim' : '') },
    thumb(p),
    h('div', { class: 'main' },
      h('div', { class: 'name' }, p.name, p.offer ? h('span', { class: 'badge', text: S.products.offer }) : null),
      h('div', { class: 'hint' + (low ? ' bad' : '') }, stockText(p), p.active === false ? ' · ' + S.products.inactive : '')),
    h('div', { class: 'end' }, money(p.price)));
  return tap(row, function () { onTap(p); });
}

function Products(root, args, scr) {
  var run = scr.run;
  scr.thumbs = true;
  var listBox = h('div');
  var chipsBox = h('div', { class: 'chips' });
  var search = input(PS.q, { type: 'search', placeholder: S.products.search, 'aria-label': S.products.search, enterkeyhint: 'search' });
  var count = h('div', { class: 'hint', 'aria-live': 'polite' });
  var importBtn = h('button', { type: 'button', class: 'link', onclick: function () { push(Import, {}); } }, S.products.import);
  root.append(titleBar(S.products.title, importBtn),
    h('div', { class: 'search' }, icon('search'), search),
    chipsBox, count, listBox, h('div', { class: 'fab-space' }),
    h('button', { type: 'button', class: 'fab', 'aria-label': S.products.add, onclick: function () { push(ProductEdit, {}); } }, icon('plus')));

  var onSearch = debounce(function () {
    PS.q = search.value; PS.shown = 50;
    if (PS.server) reloadServer(); else paint();
  }, PS.server ? 350 : 120);
  search.addEventListener('input', onSearch);

  function reloadServer() {
    listBox.replaceChildren(skeleton(5, true));
    loadServerPage(false).then(function () { if (scr.run === run) { paintChips(); paint(); } })
      .catch(function (e) { if (scr.run === run) listBox.replaceChildren(errorBox(e, reloadServer)); });
  }
  function toggle(key) {
    PS[key] = !PS[key]; PS.shown = 50;
    paintChips();
    if (PS.server) reloadServer(); else paint();
  }
  function chip(key, label) {
    return h('button', { type: 'button', class: 'chip', 'aria-pressed': PS[key] ? 'true' : 'false', onclick: function () { toggle(key); } }, label);
  }
  function paintChips() {
    chipsBox.replaceChildren();
    if (PS.cats.length) {
      var sel = h('select', { class: 'chip', 'aria-label': S.edit.category },
        h('option', { value: '', text: S.products.allCats }),
        PS.cats.map(function (c) { return h('option', { value: c, text: c }); }));
      sel.value = PS.cat;
      sel.addEventListener('change', function () { PS.cat = sel.value; PS.shown = 50; if (PS.server) reloadServer(); else paint(); });
      chipsBox.append(sel);
    }
    chipsBox.append(chip('low', S.products.low), chip('offer', S.products.hasOffer), chip('noimg', S.products.noImage));
  }
  function paint() {
    listBox.replaceChildren();
    var all = PS.server ? PS.items : PS.items.filter(productMatches);
    count.textContent = S.products.count(PS.server && PS.cursor ? PS.items.length + '+' : all.length);
    if (!all.length) {
      var filtered = PS.q || PS.cat || PS.low || PS.offer || PS.noimg;
      listBox.append(filtered ? emptyState(S.products.noMatch) : emptyState(S.products.empty, [
        h('button', { type: 'button', class: 'btn primary', onclick: function () { push(ProductEdit, {}); } }, S.products.addFirst),
        h('button', { type: 'button', class: 'btn', onclick: function () { push(Import, {}); } }, S.products.import)]));
      return;
    }
    var shown = all.slice(0, PS.shown);
    var list = h('div', { class: 'list' });
    shown.forEach(function (p) { list.append(productRow(p, function (x) { push(ProductEdit, { id: x.id }); })); });
    listBox.append(list);
    if (all.length > shown.length || (PS.server && PS.cursor)) {
      listBox.append(h('div', { class: 'btns' }, h('button', { type: 'button', class: 'btn', onclick: function () {
        if (all.length > shown.length) { PS.shown += 50; paint(); return; }
        loadServerPage(true).then(function () { if (scr.run === run) { PS.shown = PS.items.length; paint(); } }).catch(fail);
      } }, S.more)));
    }
  }

  listBox.replaceChildren(skeleton(6, true));
  loadProducts().then(function () {
    if (scr.run !== run) return;
    paintChips(); paint();
  }).catch(function (e) {
    if (scr.run !== run || (e instanceof ApiError && e.status === 401)) return;
    listBox.replaceChildren(errorBox(e, function () { replaceTop(Products, {}); }));
  });
}

/* ------------------------------------------------------------------ */
/* products: edit / new                                                */
/* ------------------------------------------------------------------ */

async function shrinkImage(file) {
  var bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch (e) { bmp = await createImageBitmap(file); }
  var k = Math.min(1, 1024 / Math.max(bmp.width, bmp.height));
  var w = Math.max(1, Math.round(bmp.width * k)), hh = Math.max(1, Math.round(bmp.height * k));
  var cv = document.createElement('canvas');
  cv.width = w; cv.height = hh;
  var cx = cv.getContext('2d');
  cx.fillStyle = '#fff'; cx.fillRect(0, 0, w, hh);
  cx.drawImage(bmp, 0, 0, w, hh);
  if (bmp.close) bmp.close();
  var enc = function (type, q) { return new Promise(function (r) { cv.toBlob(r, type, q); }); };
  var blob = await enc('image/webp', 0.8);
  if (!blob || blob.type !== 'image/webp') blob = await enc('image/jpeg', 0.8);
  var q = 0.8;
  while (blob && blob.size > 300 * 1024 && q > 0.4) { q -= 0.1; blob = await enc(blob.type, q); }
  if (!blob) throw new Error('encode');
  return blob;
}
function validLink(v) { return /^https?:\/\/[^\s]{3,}$/i.test(v) && v.length <= 500; }

function ProductEdit(root, args, scr) {
  var run = scr.run;
  var isNew = !args.id;
  var box = h('div');
  var objUrl = '';
  root.append(titleBar(isNew ? S.edit.newTitle : S.edit.editTitle), box);
  if (isNew) build({});
  else loadInto(scr, box, function () { return api('GET', '/products/' + encodeURIComponent(args.id)); }, build);

  function build(p) {
    var dirty = function () { scr.dirty = true; };
    var f = {
      name: field(S.edit.name, input(p.name, { maxlength: 200 })),
      price: field(S.edit.price, input(p.price, { inputmode: 'decimal', maxlength: 24 }), h('div', { class: 'hint' })),
      stock: field(S.edit.stock, input(p.stock == null ? '' : p.stock, { inputmode: 'numeric', maxlength: 12 })),
      category: field(S.edit.category, input(p.category, { maxlength: 80, list: 'cats' })),
      features: field(S.edit.features, textarea(p.features, { maxlength: 2000 })),
      offer: field(S.edit.offer, input(p.offer, { maxlength: 200, placeholder: S.edit.offerPh })),
      sale: field(S.edit.saleType, h('select', { class: 'in' },
        h('option', { value: 'packaged', selected: p.sale_type !== 'loose' }, S.edit.packaged),
        h('option', { value: 'loose', selected: p.sale_type === 'loose' }, S.edit.loose))),
      psize: field(S.edit.packSize, input(p.pack_size ? p.pack_size : '', { inputmode: 'decimal', maxlength: 12 })),
      punit: field(S.edit.packUnit, h('select', { class: 'in' },
        [['', S.edit.unitNone], ['g', 'جرام'], ['kg', 'كيلو'], ['ml', 'مل'], ['l', 'لتر'], ['piece', 'حبة']].map(function (u) {
          return h('option', { value: u[0], selected: (p.pack_unit || '') === u[0] }, u[1]);
        })))
    };
    var active = h('input', { type: 'checkbox', checked: p.active !== false });
    var priceHint = f.price.el.querySelector('.hint');
    f.price.control.addEventListener('input', function () {
      var n = parseNum(f.price.control.value);
      priceHint.textContent = isFinite(n) && String(n) !== f.price.control.value.trim() ? S.edit.normalized(n) : '';
    });
    [f.name, f.price, f.stock, f.category, f.features, f.offer, f.sale, f.psize, f.punit].forEach(function (x) { x.control.addEventListener('input', dirty); });
    active.addEventListener('change', dirty);

    var img = { url: p.image || '', file: null, link: null, removed: false, preview: '', info: '' };
    var imgBox = h('div', { class: 'field' });
    var linkErr = h('div', { class: 'err' });
    var fileIn = h('input', { type: 'file', accept: 'image/*', hidden: true });
    fileIn.addEventListener('change', async function () {
      var file = fileIn.files && fileIn.files[0];
      fileIn.value = '';
      if (!file) return;
      try {
        var blob = await shrinkImage(file);
        if (scr.run !== run) return;
        if (objUrl) URL.revokeObjectURL(objUrl);
        objUrl = URL.createObjectURL(blob);
        img.file = blob; img.preview = objUrl; img.link = null; img.removed = false;
        img.info = S.image.size(Math.max(1, Math.round(blob.size / 1024)));
        dirty(); paintImg();
      } catch (e) { fail(new ApiError(0, 'img', S.image.readFail)); }
    });
    function currentSrc() { return img.removed ? '' : (img.preview || img.link || img.url); }
    function paintImg(showLink) {
      imgBox.replaceChildren();
      var src = currentSrc();
      var frame = h('div', { class: 'imgframe' });
      if (src) {
        var im = h('img', { src: src, alt: '', referrerpolicy: 'no-referrer' });
        im.addEventListener('error', function () { frame.replaceChildren(icon('image')); });
        frame.append(im);
      } else frame.append(icon('image'));
      var btns = h('div', { class: 'btns' });
      btns.append(h('button', { type: 'button', class: 'btn', onclick: function () { fileIn.click(); } }, src ? S.image.change : S.image.pick));
      btns.append(h('button', { type: 'button', class: 'link', onclick: function () { paintImg(true); } }, S.image.pasteLink));
      if (src) btns.append(h('button', { type: 'button', class: 'link bad', onclick: function () {
        img.removed = true; img.file = null; img.preview = ''; img.link = null; img.info = ''; dirty(); paintImg();
      } }, S.image.remove));
      var side = h('div', null, btns, img.info ? h('div', { class: 'hint gap' }, img.info + ' · ' + S.image.pending) : null);
      imgBox.append(h('span', { class: 'label', text: S.image.title }), h('div', { class: 'imgrow' }, frame, side), fileIn);
      if (showLink) {
        var li = input('', { type: 'url', placeholder: S.image.linkPh, dir: 'ltr', maxlength: 500 });
        imgBox.append(h('div', { class: 'gap' }, li, linkErr, h('div', { class: 'btns' },
          h('button', { type: 'button', class: 'btn', onclick: function () {
            var v = li.value.trim();
            if (!validLink(v)) { linkErr.textContent = S.v.linkBad; return; }
            linkErr.textContent = '';
            img.link = v; img.file = null; img.preview = ''; img.removed = false; img.info = '';
            dirty(); paintImg();
          } }, S.image.useLink))));
        li.focus();
      }
    }
    paintImg();

    var del = !isNew && isOwner() ? h('button', { type: 'button', class: 'link bad gap-l', onclick: remove }, S.edit.del) : null;
    box.append(
      f.name.el, f.price.el, f.stock.el,
      f.category.el, h('datalist', { id: 'cats' }, PS.cats.map(function (c) { return h('option', { value: c }); })),
      f.features.el, f.offer.el, f.sale.el, h('p', { class: 'hint', text: S.edit.saleHint }), f.psize.el, f.punit.el, imgBox,
      h('label', { class: 'check' }, active, h('span', { text: S.edit.active })),
      !isNew && p.updated_at && fmtTime(p.updated_at) ? h('div', { class: 'hint gap' }, S.edit.lastEdit + ': ' + fmtTime(p.updated_at)) : null,
      del);

    function collect() {
      var ok = true, d = {};
      Object.keys(f).forEach(function (k) { f[k].error(''); });
      var name = f.name.control.value.trim();
      if (!name) { f.name.error(S.v.nameReq); ok = false; } else d.name = name;
      var price = parseNum(f.price.control.value);
      var dec = (String(price).split('.')[1] || '').length;
      if (!(price > 0) || price > 1e9 || dec > 3) { f.price.error(S.v.priceBad); ok = false; } else d.price = price;
      var stock = parseStock(f.stock.control.value);
      if (isNaN(stock)) { f.stock.error(S.v.stockBad); ok = false; } else d.stock = stock;
      d.category = f.category.control.value.trim();
      d.features = f.features.control.value.trim();
      d.offer = f.offer.control.value.trim();
      d.active = active.checked;
      d.sale_type = f.sale.control.value;
      d.pack_unit = f.punit.control.value;
      var ps = parseNum(f.psize.control.value || '0');
      if (!isFinite(ps) || ps < 0 || ps > 1000000) { f.psize.error(S.v.stockBad); ok = false; } else d.pack_size = ps;
      if (d.category.length > 80 || d.features.length > 2000 || d.offer.length > 200) { f.features.error(S.v.tooLong); ok = false; }
      return { ok: ok, data: d };
    }

    async function save() {
      var v = collect();
      if (!v.ok) { buzz('error'); var bad = box.querySelector('.invalid'); if (bad) bad.focus(); return; }
      busy(true);
      try {
        var body = v.data;
        if (img.link != null && img.link !== p.image) body.image = img.link;
        var saved;
        if (isNew) saved = await api('POST', '/products', { body: body });
        else { body.version = p.version; saved = await api('PATCH', '/products/' + encodeURIComponent(p.id), { body: body }); }
        var id = saved.id || p.id;
        var imgFailed = false;
        try {
          if (img.file) {
            var fd = new FormData();
            fd.append('file', img.file, 'photo.' + (img.file.type === 'image/webp' ? 'webp' : 'jpg'));
            await api('POST', '/products/' + encodeURIComponent(id) + '/image', { form: fd });
          } else if (img.removed && (img.url || p.image)) {
            await api('DELETE', '/products/' + encodeURIComponent(id) + '/image');
          }
        } catch (e) { imgFailed = true; }
        scr.dirty = false;
        if (imgFailed) {
          buzz('error'); toast(S.image.afterSaveFail, true);
          replaceTop(ProductEdit, { id: id });
          return;
        }
        buzz('success'); toast(S.saved);
        pop();
      } catch (e) {
        if (e.status === 409) { scr.dirty = false; toast(S.edit.conflict, true); buzz('error'); replaceTop(ProductEdit, { id: p.id }); }
        else fail(e);
        busy(false);
      }
    }

    async function remove() {
      if (!(await ask(S.edit.delAsk))) return;
      try {
        await api('DELETE', '/products/' + encodeURIComponent(p.id));
        scr.dirty = false; buzz('success'); toast(S.edit.deleted); pop();
      } catch (e) { fail(e); }
    }

    setMain(S.save, save);
  }

  return function () { if (objUrl) URL.revokeObjectURL(objUrl); };
}

/* ------------------------------------------------------------------ */
/* import                                                              */
/* ------------------------------------------------------------------ */

async function downloadSample() {
  try {
    await api('POST', '/template/send', { body: {} });
    buzz('success');
    toast(S.imp.templateSent);
  } catch (e) { fail(e); }
}

function Import(root, args, scr) {
  var run = scr.run;
  var box = h('div');
  var sum = null, batchId = null;
  root.append(titleBar(S.imp.title), box);
  pick();

  function staleMsg(e) { return e instanceof ApiError && (e.status === 404 || e.status === 409) ? new ApiError(e.status, e.code, S.imp.stale) : e; }

  function pick(errText) {
    hideMain();
    box.replaceChildren();
    var fileIn = h('input', { type: 'file', accept: '.xlsx,.csv,.txt,.tsv,text/*,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', hidden: true });
    var msg = h('div', { class: 'err', text: errText || '' });
    fileIn.addEventListener('change', function () {
      var file = fileIn.files && fileIn.files[0];
      fileIn.value = '';
      if (!file) return;
      if (file.size > 5 * 1024 * 1024) { msg.textContent = S.imp.fileBig; return; }
      upload(file);
    });
    function step(n, title, body, btn) {
      return h('div', { class: 'stepcard' },
        h('div', { class: 'stepnum', text: String(n) }),
        h('div', { class: 'stepbody' }, h('div', { class: 'steptitle', text: title }), h('div', { class: 'hint', text: body }), btn || null));
    }
    box.append(h('p', { text: S.imp.intro }),
      step(1, S.imp.s1, S.imp.s1d, h('button', { type: 'button', class: 'btn', onclick: downloadSample }, S.imp.sample)),
      step(2, S.imp.s2, S.imp.s2d),
      step(3, S.imp.s3, S.imp.s3d, h('button', { type: 'button', class: 'btn primary', onclick: function () { fileIn.click(); } }, S.imp.pickFile)),
      h('p', { class: 'hint gap', text: S.imp.limits }), h('p', { class: 'hint', text: S.imp.noExcel }), msg, fileIn);
  }

  async function upload(file) {
    hideMain();
    box.replaceChildren(h('p', { class: 'hint', text: S.imp.uploading }), skeleton(3));
    try {
      var fd = new FormData();
      fd.append('file', file, file.name);
      var r = await api('POST', '/imports', { form: fd });
      if (scr.run !== run) return;
      batchId = r.id;
      await page(1);
    } catch (e) {
      if (scr.run !== run || (e instanceof ApiError && e.status === 401)) return;
      pick(e instanceof ApiError ? e.message : S.err.generic);
    }
  }

  async function page(n) {
    box.replaceChildren(skeleton(5));
    try {
      var r = await api('GET', '/imports/' + encodeURIComponent(batchId), { query: { page: n } });
      if (scr.run !== run) return;
      render(r);
    } catch (e) {
      if (scr.run !== run || (e instanceof ApiError && e.status === 401)) return;
      box.replaceChildren(errorBox(staleMsg(e), function () { page(n); }));
      hideMain();
    }
  }

  function render(r) {
    sum = r.summary || {};
    var pg = r.page || 1, pages = Math.max(1, r.pages || 1);
    box.replaceChildren();
    box.append(h('p', { text: S.imp.header(pg, pages, sum.total || 0, sum.ready || 0, sum.rejected || 0) }));
    if (sum.ignored_columns && sum.ignored_columns.length) {
      box.append(h('p', { class: 'hint', text: S.imp.ignored + sum.ignored_columns.join('، ') }));
    }
    if (sum.expires_at) {
      var hrs = Math.max(1, Math.round((new Date(sum.expires_at) - Date.now()) / 36e5));
      if (isFinite(hrs)) box.append(h('p', { class: 'hint', text: S.imp.expires(hrs) }));
    }
    var rows = (r.rows || []).slice().sort(function (a, b) { return (a.ok === false ? 0 : 1) - (b.ok === false ? 0 : 1) || a.n - b.n; });
    var list = h('div', { class: 'list gap' });
    rows.forEach(function (row) { list.append(importRow(row, pg)); });
    box.append(list);
    if (pages > 1) {
      box.append(h('div', { class: 'btns' },
        h('button', { type: 'button', class: 'btn', disabled: pg <= 1, onclick: function () { page(pg - 1); } }, S.prev),
        h('button', { type: 'button', class: 'btn', disabled: pg >= pages, onclick: function () { page(pg + 1); } }, S.next)));
    }
    box.append(h('div', { class: 'gap-l' }, h('button', { type: 'button', class: 'link bad', onclick: cancelBatch }, S.imp.cancelImport)));
    var ready = sum.ready || 0;
    setMain(S.imp.confirmBtn(ready), confirmBatch, ready < 1);
  }

  function importRow(row, pg) {
    var bad = row.ok === false;
    var wrap = h('div');
    var line = h('div', { class: 'row plain' + (bad ? ' rej' : '') },
      h('div', { class: 'main' },
        h('div', { class: 'name wrap', text: row.name || S.noValue }),
        bad
          ? h('div', { class: 'hint bad', text: S.imp.rowReason(row.n, row.reason || S.err[400]) })
          : h('div', { class: 'hint' }, S.imp.row(row.n) + ' · ' + money(row.price) + ' · ' + S.products.stock(row.stock == null ? 0 : row.stock))),
      h('button', { type: 'button', class: 'link', onclick: function () { openEditor(); } }, bad ? S.imp.fix : S.imp.editRow));
    wrap.append(line);
    var open = false;
    function openEditor() {
      if (open) { wrap.querySelector('.editor').remove(); open = false; return; }
      open = true;
      var keys = Object.keys(S.imp.fields);
      var sel = h('select', { class: 'in' }, keys.map(function (k) { return h('option', { value: k, text: S.imp.fields[k] }); }));
      sel.value = row.field && keys.indexOf(row.field) > -1 ? row.field : (bad ? 'price' : 'name');
      var val = input('', { maxlength: 2000 });
      var err = h('div', { class: 'err' });
      function prefill() { var v = row[sel.value]; val.value = v == null ? '' : String(v); }
      sel.addEventListener('change', prefill); prefill();
      wrap.append(h('div', { class: 'editor' },
        h('label', { class: 'field' }, h('span', { class: 'label', text: S.imp.field }), sel),
        h('label', { class: 'field' }, h('span', { class: 'label', text: S.imp.newValue }), val, err),
        h('div', { class: 'btns' },
          h('button', { type: 'button', class: 'btn primary', onclick: async function (ev) {
            var b = ev.currentTarget; b.disabled = true;
            try {
              await api('PATCH', '/imports/' + encodeURIComponent(batchId) + '/rows/' + row.n, { body: { field: sel.value, value: val.value } });
              if (scr.run !== run) return;
              buzz('success'); toast(S.imp.rowFixed);
              page(pg);
            } catch (e) { b.disabled = false; err.textContent = staleMsg(e).message || S.err.generic; buzz('error'); }
          } }, S.save),
          h('button', { type: 'button', class: 'btn', onclick: openEditor }, S.cancel))));
    }
    return wrap;
  }

  async function cancelBatch() {
    try { await api('DELETE', '/imports/' + encodeURIComponent(batchId)); } catch (e) { /* already gone */ }
    if (scr.run !== run) return;
    toast(S.imp.cancelled);
    pop();
  }

  async function confirmBatch() {
    var ready = (sum && sum.ready) || 0;
    if (ready < 1) { toast(S.imp.nothingReady, true); return; }
    if (!(await ask(S.imp.confirmAsk(ready)))) return;
    busy(true);
    try {
      var r = await api('POST', '/imports/' + encodeURIComponent(batchId) + '/confirm');
      if (scr.run !== run) return;
      buzz('success');
      box.replaceChildren(h('p', { class: 'title', text: S.imp.result(r.added || 0, r.updated || 0, r.skipped || 0) }));
      setMain(S.done, function () { goTab('products'); });
    } catch (e) {
      busy(false);
      fail(staleMsg(e));
    }
  }
}

/* ------------------------------------------------------------------ */
/* offers                                                              */
/* ------------------------------------------------------------------ */

async function fetchAllProducts() {
  var items = [], cursor = null, guard = 0, r;
  do {
    r = await api('GET', '/products', { query: { limit: 200, cursor: cursor } });
    items = items.concat(r.items || []);
    cursor = r.next_cursor || null;
    guard++;
  } while (cursor && items.length < 2000 && guard < 12);
  return items;
}

function offerForm(init) {
  var dates = !!flags().offer_dates;
  var text = field(S.offers.text, input(init.offer, { maxlength: 200, placeholder: S.offers.textPh }));
  var pct = field(S.offers.percent, input(init.offer_percent == null ? '' : init.offer_percent, { inputmode: 'numeric', maxlength: 3 }));
  var d1 = field(S.offers.starts, input(String(init.offer_starts || '').slice(0, 10), { type: 'date' }));
  var d2 = field(S.offers.ends, input(String(init.offer_ends || '').slice(0, 10), { type: 'date' }));
  var el = h('div', null, text.el, dates ? [pct.el, d1.el, d2.el] : null, h('p', { class: 'hint', text: S.offers.note }));
  return {
    el: el,
    get: function () {
      var ok = true, d = { text: text.control.value.trim(), percent: null, starts: null, ends: null };
      [text, pct, d1, d2].forEach(function (x) { x.error(''); });
      if (!d.text) { text.error(S.v.textReq); ok = false; }
      else if (d.text.length > 200) { text.error(S.v.tooLong); ok = false; }
      if (dates) {
        var praw = toWestern(pct.control.value).trim();
        if (praw) {
          var pn = /^\d{1,2}$/.test(praw) ? Number(praw) : NaN;
          if (!(pn >= 1 && pn <= 99)) { pct.error(S.v.percentBad); ok = false; } else d.percent = pn;
        }
        d.starts = d1.control.value || null;
        d.ends = d2.control.value || null;
        if (d.starts && d.ends && d.ends < d.starts) { d2.error(S.v.datesBad); ok = false; }
      }
      return ok ? d : null;
    }
  };
}

function Offers(root, args, scr) {
  var run = scr.run;
  scr.thumbs = true;
  var box = h('div');
  var all = [];
  var selectMode = false;
  var sel = new Set();
  var q = '';
  root.append(box);
  load();

  function load() {
    loadInto(scr, box, fetchAllProducts, function (items) { all = items; selectMode = false; sel.clear(); paintList(); });
  }

  function paintList() {
    box.replaceChildren();
    hideMain();
    var withOffer = all.filter(function (p) { return p.offer; });
    box.append(titleBar(S.offers.title, h('button', { type: 'button', class: 'link', onclick: function () { selectMode = true; paintSelect(); } }, S.offers.select)));
    if (!withOffer.length) { box.append(emptyState(S.offers.empty)); return; }
    var list = h('div', { class: 'list' });
    withOffer.forEach(function (p) { list.append(offerRow(p)); });
    box.append(list);
  }

  function offerMeta(p) {
    var bits = [p.offer];
    if (p.offer_percent) bits.push(p.offer_percent + '%');
    if (p.offer_starts) bits.push(S.offers.from(fmtDate(p.offer_starts)));
    if (p.offer_ends) bits.push(S.offers.until(fmtDate(p.offer_ends)));
    return bits.join(' · ');
  }

  function offerRow(p) {
    var wrap = h('div');
    var open = false;
    var row = h('div', { class: 'row' }, thumb(p), h('div', { class: 'main' },
      h('div', { class: 'name', text: p.name }), h('div', { class: 'hint', text: offerMeta(p) })));
    tap(row, function () {
      if (open) { wrap.querySelector('.editor').remove(); open = false; return; }
      open = true;
      var form = offerForm(p);
      var ed = h('div', { class: 'editor' }, form.el, h('div', { class: 'btns' },
        h('button', { type: 'button', class: 'btn primary', onclick: async function (ev) {
          var d = form.get(); if (!d) { buzz('error'); return; }
          var b = ev.currentTarget; b.disabled = true;
          try {
            await api('POST', '/offers/bulk', { body: { ids: [p.id], offer: d } });
            buzz('success'); toast(S.saved);
            if (scr.run === run) load();
          } catch (e) { b.disabled = false; fail(e); }
        } }, S.save),
        h('button', { type: 'button', class: 'btn', onclick: async function () {
          if (!(await ask(S.offers.clearAsk(1)))) return;
          try { await api('POST', '/offers/bulk', { body: { ids: [p.id], clear: true } }); buzz('success'); toast(S.saved); if (scr.run === run) load(); }
          catch (e) { fail(e); }
        } }, S.offers.clearOne)));
      wrap.append(ed);
    });
    wrap.append(row);
    return wrap;
  }

  function paintSelect() {
    box.replaceChildren();
    var form = offerForm({});
    var search = input(q, { type: 'search', placeholder: S.products.search, 'aria-label': S.products.search });
    var listBox = h('div');
    var count = h('div', { class: 'hint' });
    box.append(titleBar(S.offers.title, h('button', { type: 'button', class: 'link', onclick: paintList }, S.offers.exitSelect)),
      form.el, h('div', { class: 'search' }, icon('search'), search),
      h('div', { class: 'top' }, count, h('button', { type: 'button', class: 'link', onclick: function () {
        var v = visible();
        var every = v.every(function (p) { return sel.has(p.id); });
        v.forEach(function (p) { if (every) sel.delete(p.id); else sel.add(p.id); });
        paintRows();
      } }, S.offers.selectAll)),
      listBox,
      h('div', { class: 'gap-l' }, h('button', { type: 'button', class: 'link bad', onclick: clearSelected }, S.offers.clearSel)));
    search.addEventListener('input', debounce(function () { q = search.value; paintRows(); }, 120));

    function visible() { return all.filter(function (p) { return !q || norm(p.name).indexOf(norm(q)) >= 0; }); }
    function paintRows() {
      listBox.replaceChildren();
      var v = visible().slice(0, 300);
      var list = h('div', { class: 'list' });
      v.forEach(function (p) {
        var on = sel.has(p.id);
        var mark = h('span', { class: 'sel', role: 'checkbox', 'aria-checked': on ? 'true' : 'false' }, on ? icon('check') : null);
        var row = h('div', { class: 'row' }, mark, h('div', { class: 'main' },
          h('div', { class: 'name', text: p.name }), p.offer ? h('div', { class: 'hint', text: offerMeta(p) }) : null));
        tap(row, function () { if (sel.has(p.id)) sel.delete(p.id); else sel.add(p.id); paintRows(); });
        list.append(row);
      });
      listBox.append(list);
      count.textContent = S.offers.selected(sel.size);
      setMain(S.offers.applyTo(sel.size), applySel, sel.size < 1);
    }
    async function applySel() {
      var d = form.get();
      if (!d) { buzz('error'); return; }
      if (!sel.size) return;
      busy(true);
      try {
        var r = await api('POST', '/offers/bulk', { body: { ids: Array.from(sel), offer: d } });
        buzz('success'); toast(S.offers.done(r.updated != null ? r.updated : sel.size));
        if (scr.run === run) load();
      } catch (e) { busy(false); fail(e); }
    }
    async function clearSelected() {
      if (!sel.size) return;
      if (!(await ask(S.offers.clearAsk(sel.size)))) return;
      try {
        var r = await api('POST', '/offers/bulk', { body: { ids: Array.from(sel), clear: true } });
        buzz('success'); toast(S.offers.done(r.updated != null ? r.updated : sel.size));
        if (scr.run === run) load();
      } catch (e) { fail(e); }
    }
    paintRows();
  }
}

/* ------------------------------------------------------------------ */
/* orders                                                              */
/* ------------------------------------------------------------------ */

var ORDER_STATES = ['new', 'preparing', 'delivered', 'cancelled'];
var OS = { status: '' };

function Orders(root, args, scr) {
  var run = scr.run;
  var listBox = h('div');
  var chipsBox = h('div', { class: 'chips' });
  var cursor = null;
  root.append(titleBar(S.orders.title), chipsBox, listBox);
  paintChips();
  load(false);

  function paintChips() {
    chipsBox.replaceChildren();
    [''].concat(ORDER_STATES).forEach(function (s) {
      chipsBox.append(h('button', { type: 'button', class: 'chip', 'aria-pressed': OS.status === s ? 'true' : 'false', onclick: function () {
        OS.status = s; paintChips(); load(false);
      } }, s ? S.orders.status[s] : S.all));
    });
  }
  function load(more) {
    var list;
    if (!more) listBox.replaceChildren(skeleton(5));
    var q = { status: OS.status, limit: 50 };
    if (more) q.cursor = cursor;
    api('GET', '/orders', { query: q }).then(function (r) {
      if (scr.run !== run) return;
      cursor = r.next_cursor || null;
      if (!more) listBox.replaceChildren();
      var items = r.items || [];
      if (!more && !items.length) { listBox.append(emptyState(S.orders.empty)); return; }
      list = listBox.querySelector('.list');
      if (!list) { list = h('div', { class: 'list' }); listBox.append(list); }
      var old = listBox.querySelector('.btns'); if (old) old.remove();
      items.forEach(function (o) {
        list.append(tap(h('div', { class: 'row go' },
          h('div', { class: 'main' },
            h('div', { class: 'name', text: o.customer_label || S.noValue }),
            h('div', { class: 'hint', text: S.orders.status[o.status] + ' · ' + fmtTime(o.created_at) })),
          h('div', { class: 'end' }, money(o.total))), function () { push(OrderDetail, { id: o.id }); }));
      });
      if (cursor) listBox.append(h('div', { class: 'btns' }, h('button', { type: 'button', class: 'btn', onclick: function () { load(true); } }, S.more)));
    }).catch(function (e) {
      if (scr.run !== run || (e instanceof ApiError && e.status === 401)) return;
      listBox.replaceChildren(errorBox(e, function () { load(false); }));
    });
  }
}

function OrderDetail(root, args, scr) {
  var box = h('div');
  root.append(box);
  loadInto(scr, box, function () { return api('GET', '/orders/' + encodeURIComponent(args.id)); }, function (o) {
    root.replaceChildren();
    root.append(titleBar(S.orders.ref(o.ref || o.id), h('span', { class: 'hint', text: S.orders.status[o.status] })), box);
    box.replaceChildren();
    box.append(h('div', { class: 'hint', text: (o.customer_label || '') + ' · ' + fmtTime(o.created_at) }));
    if (o.phone) box.append(h('div', { class: 'hint' }, S.orders.phone + ': ', h('span', { class: 'num', text: o.phone })));
    box.append(h('div', { class: 'section gap', text: S.orders.items }));
    var list = h('div', { class: 'list' });
    (o.items || []).forEach(function (it) {
      list.append(h('div', { class: 'row plain' },
        h('div', { class: 'main' }, h('div', { class: 'name wrap', text: it.name }), h('div', { class: 'hint', text: S.orders.qty(it.qty) + ' · ' + money(it.price) })),
        h('div', { class: 'end', text: money(Number(it.price) * Number(it.qty)) })));
    });
    box.append(list, h('div', { class: 'top gap' }, h('span', { text: S.orders.total }), h('span', { text: money(o.total) })));
    if (o.note) box.append(h('div', { class: 'gap' }, h('div', { class: 'label', text: S.orders.note }), h('div', { text: o.note })));

    box.append(h('div', { class: 'section gap-l', text: S.orders.changeTo }));
    var chips = h('div', { class: 'chips gap' });
    ORDER_STATES.forEach(function (s) {
      chips.append(h('button', { type: 'button', class: 'chip', 'aria-pressed': o.status === s ? 'true' : 'false', disabled: o.status === s, onclick: async function () {
        if (s === 'cancelled' && !(await ask(S.orders.cancelAsk))) return;
        try {
          await api('PATCH', '/orders/' + encodeURIComponent(o.id) + '/status', { body: { status: s } });
          buzz('success'); toast(S.orders.changed);
          if (scr.run) replaceTop(OrderDetail, { id: o.id });
        } catch (e) { fail(e); }
      } }, S.orders.status[s]));
    });
    box.append(chips);
    if (canManage() && o.conversation_id) {
      box.append(h('div', { class: 'btns gap-l' }, h('button', { type: 'button', class: 'btn', onclick: function () { push(Reply, { conversation: o.conversation_id }); } }, S.orders.message)));
    }
  });
}

function Reply(root, args, scr) {
  var run = scr.run;
  var t = textarea('', { maxlength: 2000, placeholder: S.orders.replyPh, rows: 5 });
  root.append(titleBar(S.orders.message), t);
  t.addEventListener('input', function () { scr.dirty = !!t.value.trim(); sync(); });
  function sync() { if (t.value.trim()) setMain(S.send, send); else hideMain(); }
  async function send() {
    var text = t.value.trim();
    if (!text) return;
    busy(true);
    try {
      await api('POST', '/conversations/' + encodeURIComponent(args.conversation) + '/reply', { body: { text: text } });
      scr.dirty = false; buzz('success'); toast(S.sent);
      if (scr.run === run) pop();
    } catch (e) { busy(false); fail(e); }
  }
  t.focus();
}

/* ------------------------------------------------------------------ */
/* conversations                                                       */
/* ------------------------------------------------------------------ */

function Conversations(root, args, scr) {
  var box = h('div');
  root.append(titleBar(S.conv.title), box);
  loadInto(scr, box, function () {
    var qs2 = canManage() ? api('GET', '/questions').catch(function () { return { items: [] }; }) : Promise.resolve({ items: [] });
    return Promise.all([qs2, api('GET', '/conversations', { query: { limit: 50 } })]);
  }, function (res) {
    var questions = res[0].items || [], convs = res[1].items || [];
    if (questions.length) {
      box.append(h('div', { class: 'section', text: S.conv.questions + ' (' + questions.length + ')' }));
      var ql = h('div', { class: 'list' });
      questions.forEach(function (qn) {
        ql.append(tap(h('div', { class: 'row go' }, h('div', { class: 'main' },
          h('div', { class: 'name wrap', text: qn.text }),
          h('div', { class: 'hint', text: (qn.customer_label || '') + ' · ' + fmtTime(qn.created_at) }))),
          function () { push(Answer, { q: qn }); }));
      });
      box.append(ql);
    }
    if (!convs.length) { if (!questions.length) box.append(emptyState(S.conv.empty)); return; }
    var list = h('div', { class: 'list' });
    convs.forEach(function (c) {
      list.append(tap(h('div', { class: 'row go' }, h('div', { class: 'main' },
        h('div', { class: 'name', text: c.customer_label || S.noValue }),
        h('div', { class: 'hint', text: c.summary || '' }),
        c.unresolved ? h('div', { class: 'hint bad', text: S.conv.waiting }) : null),
        h('div', { class: 'end hint', text: fmtTime(c.last_at) })),
        function () { push(Conversation, { id: c.id }); }));
    });
    box.append(h('div', { class: 'section gap', text: S.conv.title }), list);
  });
}

function Answer(root, args, scr) {
  var run = scr.run;
  var t = textarea('', { maxlength: 2000, placeholder: S.conv.answerPh, rows: 5 });
  var save = h('input', { type: 'checkbox' });
  root.append(titleBar(S.conv.questions),
    h('p', { class: 'name wrap', text: args.q.text }),
    h('div', { class: 'hint', text: (args.q.customer_label || '') + ' · ' + fmtTime(args.q.created_at) }),
    h('div', { class: 'gap' }, t),
    h('label', { class: 'check' }, save, h('span', { text: S.conv.saveToStore })));
  function sync() { scr.dirty = !!t.value.trim(); if (t.value.trim()) setMain(S.send, send); else hideMain(); }
  t.addEventListener('input', sync);
  async function send() {
    var text = t.value.trim();
    if (!text) return;
    busy(true);
    try {
      await api('POST', '/questions/' + encodeURIComponent(args.q.id) + '/answer', { body: { text: text, save_to_store_data: save.checked } });
      scr.dirty = false; buzz('success'); toast(S.conv.answered);
      if (scr.run === run) pop();
    } catch (e) { busy(false); fail(e); }
  }
}

function Conversation(root, args, scr) {
  var box = h('div');
  root.append(box);
  loadInto(scr, box, function () { return api('GET', '/conversations/' + encodeURIComponent(args.id)); }, function (c) {
    root.replaceChildren();
    root.append(titleBar(c.customer_label || S.conv.title), box);
    box.replaceChildren();
    if (c.summary) box.append(h('div', { class: 'label', text: S.conv.summary }), h('p', { text: c.summary }));
    box.append(h('div', { class: 'section gap', text: S.conv.recent }));
    var msgs = (c.messages || []).slice(-30);
    if (!msgs.length) box.append(h('p', { class: 'hint gap', text: S.conv.noMessages }));
    msgs.forEach(function (m) {
      box.append(h('div', { class: 'msg' }, h('span', { class: 'hint', text: (S.conv.from[m.from] || '') + ' · ' + fmtTime(m.at) }), h('span', { text: m.text })));
    });
    var btns = h('div', { class: 'btns gap-l' });
    if (canManage()) btns.append(h('button', { type: 'button', class: 'btn', onclick: function () { push(Reply, { conversation: c.id }); } }, S.orders.message));
    if (btns.childNodes.length) box.append(btns);
    if (isOwner() && c.customer_id) {
      box.append(h('div', { class: 'gap-l' }, h('button', { type: 'button', class: 'link bad', onclick: async function () {
        if (!(await ask(S.conv.eraseAsk))) return;
        try { await api('DELETE', '/customers/' + encodeURIComponent(c.customer_id) + '/data'); buzz('success'); toast(S.conv.erased); pop(); }
        catch (e) { fail(e); }
      } }, S.conv.eraseBtn)));
    }
  });
}

/* ------------------------------------------------------------------ */
/* staff                                                               */
/* ------------------------------------------------------------------ */

function Staff(root, args, scr) {
  var run = scr.run;
  var box = h('div');
  root.append(titleBar(S.staff.title), box);
  load();
  function load() { loadInto(scr, box, function () { return api('GET', '/staff'); }, render); }

  function render(r) {
    var items = r.items || [];
    var list = h('div', { class: 'list' });
    items.forEach(function (m) { list.append(staffRow(m)); });
    box.append(items.length ? list : emptyState(S.staff.empty));

    box.append(h('div', { class: 'section gap-l', text: S.staff.add }));
    var user = field(S.staff.username, input('', { placeholder: S.staff.usernamePh, dir: 'ltr', maxlength: 33, autocapitalize: 'none' }));
    var role = h('select', { class: 'in' }, ['manager', 'staff'].map(function (k) { return h('option', { value: k, text: S.staff.roles[k] }); }));
    var inviteBox = h('div');
    box.append(h('div', { class: 'gap' }, user.el, field(S.staff.role, role).el,
      h('div', { class: 'btns' },
        h('button', { type: 'button', class: 'btn primary', onclick: async function (ev) {
          var u = user.control.value.trim().replace(/^@/, '');
          if (!/^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(u)) { user.error(S.staff.usernameBad); return; }
          user.error('');
          var b = ev.currentTarget; b.disabled = true;
          try { await api('POST', '/staff', { body: { username: u, role: role.value } }); buzz('success'); toast(S.staff.added); if (scr.run === run) replaceTop(Staff, {}); }
          catch (e) { b.disabled = false; fail(e); }
        } }, S.staff.addBtn),
        h('button', { type: 'button', class: 'btn', onclick: async function (ev) {
          var b = ev.currentTarget; b.disabled = true;
          try {
            var inv = await api('POST', '/staff/invites', { body: { role: role.value } });
            b.disabled = false;
            if (scr.run !== run) return;
            inviteBox.replaceChildren(h('div', { class: 'invite' },
              h('div', { class: 'hint', text: S.staff.inviteInfo }),
              inv.link ? h('div', { class: 'num gap', text: inv.link }) : null,
              inv.code ? h('div', { class: 'hint gap' }, S.staff.inviteCode + ': ', h('span', { class: 'num', text: inv.code })) : null,
              h('div', { class: 'btns' },
                h('button', { type: 'button', class: 'btn', onclick: function () { copyText(inv.link || inv.code); } }, S.copy),
                inv.link ? h('button', { type: 'button', class: 'btn', onclick: function () {
                  try { tg.openTelegramLink('https://t.me/share/url?url=' + encodeURIComponent(inv.link) + '&text=' + encodeURIComponent(S.staff.shareText)); } catch (e) { copyText(inv.link); }
                } }, S.staff.share) : null)));
          } catch (e) { b.disabled = false; fail(e); }
        } }, S.staff.invite)),
      inviteBox));

    box.append(h('div', { class: 'section gap-l', text: S.staff.matrixTitle }));
    var head = h('tr', null, h('th'), ['owner', 'manager', 'staff'].map(function (k) { return h('th', { text: S.staff.roles[k] }); }));
    var body = S.staff.matrix.map(function (row) {
      return h('tr', null, h('td', { text: row[0] }), [1, 2, 3].map(function (i) {
        return h('td', null, row[i] ? icon('check') : h('span', { class: 'no', text: S.noValue }));
      }));
    });
    box.append(h('table', { class: 'matrix gap' }, h('thead', null, head), h('tbody', null, body)));
  }

  function staffRow(m) {
    var wrap = h('div');
    var open = false;
    var label = m.name || (m.username ? '@' + m.username : S.noValue);
    var row = h('div', { class: 'row' + (m.status === 'suspended' ? ' dim' : '') }, h('div', { class: 'main' },
      h('div', { class: 'name', text: label }),
      h('div', { class: 'hint', text: (S.staff.roles[m.role] || '') + ' · ' + (S.staff.status[m.status] || '') })));
    if (m.role === 'owner') { row.classList.add('plain'); wrap.append(row); return wrap; }
    tap(row, function () {
      if (open) { wrap.querySelector('.editor').remove(); open = false; return; }
      open = true;
      var suspended = m.status === 'suspended';
      wrap.append(h('div', { class: 'editor' }, h('div', { class: 'btns' },
        h('button', { type: 'button', class: 'btn', onclick: async function () {
          try { await api('PATCH', '/staff/' + encodeURIComponent(m.id), { body: { status: suspended ? 'active' : 'suspended' } }); buzz('success'); toast(S.staff.updated); if (scr.run === run) replaceTop(Staff, {}); }
          catch (e) { fail(e); }
        } }, suspended ? S.staff.resume : S.staff.suspend),
        h('button', { type: 'button', class: 'btn', onclick: async function () {
          if (!(await ask(S.staff.removeAsk))) return;
          try { await api('DELETE', '/staff/' + encodeURIComponent(m.id)); buzz('success'); toast(S.staff.removed); if (scr.run === run) replaceTop(Staff, {}); }
          catch (e) { fail(e); }
        } }, S.staff.removeBtn))));
    });
    wrap.append(row);
    return wrap;
  }
}

/* ------------------------------------------------------------------ */
/* settings, help, more                                                */
/* ------------------------------------------------------------------ */

function Settings(root, args, scr) {
  var box = h('div');
  root.append(titleBar(S.settings.title), box);
  loadInto(scr, box, function () { return api('GET', '/settings'); }, function (s) {
    var codes = Object.keys(S.currencies);
    if (s.currency && codes.indexOf(s.currency) < 0) codes.push(s.currency);
    var name = field(S.settings.storeName, input(s.store_name, { maxlength: 100 }));
    var currency = h('select', { class: 'in' }, codes.map(function (c) { return h('option', { value: c, text: (S.currencies[c] || c) + ' (' + c + ')' }); }));
    currency.value = s.currency || cur();
    var low = field(S.settings.lowStock, input(s.low_stock_threshold == null ? 5 : s.low_stock_threshold, { inputmode: 'numeric', maxlength: 6 }));
    var hours = field(S.settings.hours, textarea(s.working_hours, { maxlength: 500, placeholder: S.settings.hoursPh }));
    var lang = h('select', { class: 'in' }, Object.keys(S.settings.langs).map(function (k) { return h('option', { value: k, text: S.settings.langs[k] }); }));
    lang.value = s.reply_language || 'ar';
    box.append(name.el, field(S.settings.currency, currency).el, low.el, hours.el, field(S.settings.lang, lang).el, footerVersion());
    var dirty = function () { scr.dirty = true; };
    [name.control, currency, low.control, hours.control, lang].forEach(function (c) { c.addEventListener('input', dirty); });

    async function save() {
      name.error(''); low.error('');
      var n = name.control.value.trim();
      var lo = parseStock(low.control.value);
      var ok = true;
      if (!n) { name.error(S.settings.nameReq); ok = false; }
      if (isNaN(lo)) { low.error(S.settings.lowBad); ok = false; }
      if (!ok) { buzz('error'); return; }
      busy(true);
      try {
        var r = await api('PATCH', '/settings', { body: {
          store_name: n, currency: currency.value, low_stock_threshold: lo,
          working_hours: hours.control.value.trim(), reply_language: lang.value } });
        ME.store = Object.assign({}, ME.store, { name: r.store_name || n, currency: r.currency || currency.value });
        ME.low_stock_threshold = r.low_stock_threshold != null ? r.low_stock_threshold : lo;
        scr.dirty = false; buzz('success'); toast(S.saved);
        busy(false);
      } catch (e) { busy(false); fail(e); }
    }
    setMain(S.save, save);
  });
}

function Help(root) {
  root.append(titleBar(S.help.title));
  S.help.items.forEach(function (it) {
    root.append(h('details', null, h('summary', { text: it[0] }), h('p', { text: it[1] })));
  });
  if (ME.support_contact) root.append(h('p', { class: 'hint gap-l' }, S.help.support, h('span', { class: 'num', text: ME.support_contact })));
}

function StoreLink(root, args, scr) {
  var box = h('div');
  root.append(titleBar(S.link.title), box);
  load();
  function load() { loadInto(scr, box, function () { return api('GET', '/store/link'); }, render); }
  function render(r) {
    box.replaceChildren();
    box.append(h('p', { class: 'hint', text: S.link.info }));
    if (!r.url) { box.append(h('p', { class: 'hint', text: S.link.noBot })); return; }
    var qr = qrcode(0, 'M');
    qr.addData(r.url);
    qr.make();
    var img = h('img', { class: 'qr', alt: S.link.qrAlt, src: qr.createDataURL(8, 16) });
    box.append(h('div', { class: 'qrbox' }, img),
      h('div', { class: 'num gap', dir: 'ltr', text: r.url }),
      h('div', { class: 'btns gap' },
        h('button', { type: 'button', class: 'btn primary', onclick: function () { copyText(r.url); } }, S.copy),
        h('button', { type: 'button', class: 'btn', onclick: function () {
          try { tg.openTelegramLink('https://t.me/share/url?url=' + encodeURIComponent(r.url) + '&text=' + encodeURIComponent(S.link.shareText)); } catch (e) { copyText(r.url); }
        } }, S.link.share)),
      h('div', { class: 'gap-l' }, h('button', { type: 'button', class: 'link bad', onclick: async function () {
        if (!(await ask(S.link.regenAsk))) return;
        try { await api('POST', '/store/link/regenerate', { body: {} }); buzz('success'); toast(S.link.regenDone); load(); }
        catch (e) { fail(e); }
      } }, S.link.regen)));
  }
}

function More(root) {
  root.append(titleBar(S.more.title));
  if (ME.store && ME.store.name) root.append(h('div', { class: 'hint', text: ME.store.name }));
  var list = h('div', { class: 'list gap' });
  var go = function (label, fn) { list.append(tap(h('div', { class: 'row go' }, h('div', { class: 'main', text: label })), fn)); };
  if (canManage()) go(S.more.offers, function () { push(Offers, {}); });
  if (isOwner()) go(S.more.staff, function () { push(Staff, {}); });
  if (isOwner()) go(S.more.link, function () { push(StoreLink, {}); });
  if (isOwner()) go(S.more.settings, function () { push(Settings, {}); });
  go(S.more.help, function () { push(Help, {}); });
  root.append(list, footerVersion());
}

var TABS = {
  products: { screen: Products },
  orders: { screen: Orders },
  conversations: { screen: Conversations },
  more: { screen: More }
};

/* ------------------------------------------------------------------ */
/* boot                                                                */
/* ------------------------------------------------------------------ */

function start() {
  if (ME.role === 'cashier') ME.role = 'staff';
  var t = tabList();
  document.title = (ME.store && ME.store.name) || S.tabs.products;
  goTab(t[0]);
}

async function boot() {
  if (!tg || !tg.initData) { block(S.openInTelegram); return; }
  tg.ready();
  tg.expand();
  applyTheme();
  tg.onEvent('themeChanged', applyTheme);
  tg.BackButton.onClick(back);
  initData = tg.initData;
  try {
    ME = await api('GET', '/me');
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) return;
    if (e instanceof ApiError && e.status === 403) block(S.noAccess);
    else block(e instanceof ApiError ? e.message : S.err.generic, boot);
    return;
  }
  if (ME.stores && ME.stores.length > 1) {
    $app.replaceChildren(titleBar(S.storePick));
    var list = h('div', { class: 'list' });
    ME.stores.forEach(function (s) {
      list.append(tap(h('div', { class: 'row go' }, h('div', { class: 'main', text: s.name })), async function () {
        storeId = String(s.id);
        try { ME = await api('GET', '/me'); start(); } catch (e) { storeId = ''; fail(e); }
      }));
    });
    $app.append(list);
    return;
  }
  start();
}

boot();
})();
